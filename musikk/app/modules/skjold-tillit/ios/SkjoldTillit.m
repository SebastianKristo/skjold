#import "SkjoldTillit.h"

#import <AVFoundation/AVFoundation.h>
#import <CommonCrypto/CommonDigest.h>
#import <Security/Security.h>
#import <objc/runtime.h>

typedef void (^Svar)(NSURLSessionAuthChallengeDisposition, NSURLCredential *_Nullable);

static NSSet<NSString *> *laasteVerter;
static id utsteder; // SecCertificateRef
static BOOL harAvvist;

static NSObject *laas(void) {
  static NSObject *objekt;
  static dispatch_once_t once;
  dispatch_once(&once, ^{ objekt = [NSObject new]; });
  return objekt;
}

/// Privat IPv4 eller skjold.local, som i serverens egen regel. Aldri en offentlig adresse.
static BOOL erLokal(NSString *vert) {
  if ([vert isEqualToString:@"skjold.local"]) return YES;
  NSArray<NSString *> *deler = [vert componentsSeparatedByString:@"."];
  if (deler.count != 4) return NO;
  NSInteger tall[4];
  NSCharacterSet *ikkeSiffer = [[NSCharacterSet characterSetWithCharactersInString:@"0123456789"] invertedSet];
  for (NSUInteger i = 0; i < 4; i++) {
    NSString *d = deler[i];
    if (d.length < 1 || d.length > 3 || [d rangeOfCharacterFromSet:ikkeSiffer].location != NSNotFound) return NO;
    tall[i] = d.integerValue;
    if (tall[i] > 255) return NO;
  }
  return tall[0] == 10 || (tall[0] == 172 && tall[1] >= 16 && tall[1] <= 31) || (tall[0] == 192 && tall[1] == 168);
}

/// Utstederen for en låst vert, eller nil når vanlig kontroll gjelder.
static id utstederFor(NSURLProtectionSpace *omraade) {
  if (![omraade.authenticationMethod isEqualToString:NSURLAuthenticationMethodServerTrust]) return nil;
  @synchronized(laas()) {
    return [laasteVerter containsObject:omraade.host.lowercaseString] ? utsteder : nil;
  }
}

/// Bare en kjede som ender i utstederen godtas. Navn, gyldighet og bruk kontrolleres av systemet som ellers.
static NSURLCredential *godkjenn(NSURLProtectionSpace *omraade, id rot) {
  SecTrustRef trust = omraade.serverTrust;
  if (trust != NULL
      && SecTrustSetAnchorCertificates(trust, (__bridge CFArrayRef)@[ rot ]) == errSecSuccess
      && SecTrustSetAnchorCertificatesOnly(trust, true) == errSecSuccess
      && SecTrustEvaluateWithError(trust, NULL)) {
    return [NSURLCredential credentialForTrust:trust];
  }
  @synchronized(laas()) { harAvvist = YES; }
  return nil;
}

/// Svarer på spørsmålet når verten er låst. NO betyr at den som eier tilkoblingen, svarer som før.
static BOOL besvar(NSURLAuthenticationChallenge *sporsmal, Svar svar) {
  id rot = utstederFor(sporsmal.protectionSpace);
  if (rot == nil) return NO;
  NSURLCredential *bevis = godkjenn(sporsmal.protectionSpace, rot);
  if (bevis) svar(NSURLSessionAuthChallengeUseCredential, bevis);
  else svar(NSURLSessionAuthChallengeCancelAuthenticationChallenge, nil);
  return YES;
}

#pragma mark - NSURLSession (API, bilder og nedlastinger)

/// Gir delegaten svaret for låste verter. Metoden den alt har, brukes for alle andre.
static void forbered(id delegat) {
  if (delegat == nil) return;
  Class klasse = object_getClass(delegat);
  static NSMutableSet *ferdige;
  @synchronized(laas()) {
    if (ferdige == nil) ferdige = [NSMutableSet new];
    NSString *navn = [NSString stringWithFormat:@"%p", (__bridge void *)klasse];
    if ([ferdige containsObject:navn]) return;
    [ferdige addObject:navn];

    SEL forOkt = @selector(URLSession:didReceiveChallenge:completionHandler:);
    SEL forOppgave = @selector(URLSession:task:didReceiveChallenge:completionHandler:);
    Method okt = class_getInstanceMethod(klasse, forOkt);
    Method oppgave = class_getInstanceMethod(klasse, forOppgave);
    if (okt != NULL) {
      void (*gammel)(id, SEL, NSURLSession *, NSURLAuthenticationChallenge *, Svar) = (void *)method_getImplementation(okt);
      IMP ny = imp_implementationWithBlock(^(id selv, NSURLSession *s, NSURLAuthenticationChallenge *c, Svar svar) {
        if (!besvar(c, svar)) gammel(selv, forOkt, s, c, svar);
      });
      class_replaceMethod(klasse, forOkt, ny, method_getTypeEncoding(okt));
    } else if (oppgave != NULL) {
      void (*gammel)(id, SEL, NSURLSession *, NSURLSessionTask *, NSURLAuthenticationChallenge *, Svar) = (void *)method_getImplementation(oppgave);
      IMP ny = imp_implementationWithBlock(^(id selv, NSURLSession *s, NSURLSessionTask *t, NSURLAuthenticationChallenge *c, Svar svar) {
        if (!besvar(c, svar)) gammel(selv, forOppgave, s, t, c, svar);
      });
      class_replaceMethod(klasse, forOppgave, ny, method_getTypeEncoding(oppgave));
    } else if (![delegat respondsToSelector:forOkt] && ![delegat respondsToSelector:forOppgave]) {
      // En delegat som sender videre til en annen, røres ikke: den svarer selv.
      IMP ny = imp_implementationWithBlock(^(id selv, NSURLSession *s, NSURLAuthenticationChallenge *c, Svar svar) {
        if (!besvar(c, svar)) svar(NSURLSessionAuthChallengePerformDefaultHandling, nil);
      });
      class_addMethod(klasse, forOkt, ny, "v@:@@@?");
    }
  }
}

static NSURLSession *(*gammelOkt)(id, SEL, NSURLSessionConfiguration *, id, NSOperationQueue *);
static NSURLSession *nyOkt(id klasse, SEL sel, NSURLSessionConfiguration *oppsett, id delegat, NSOperationQueue *koe) {
  // Før økten lages: NSURLSession husker hvilke metoder delegaten har.
  forbered(delegat);
  return gammelOkt(klasse, sel, oppsett, delegat, koe);
}

@interface SkjoldTillitOkt : NSObject <NSURLSessionDelegate>
@end
@implementation SkjoldTillitOkt
@end

// Systemets delte økt har ingen delegat som kan svare (bildet på låseskjermen hentes slik). Mens noe er låst, brukes en
// vanlig økt med samme oppsett i stedet. Delegaten får svaret sitt av `forbered`.
static NSURLSession *(*gammelDelt)(id, SEL);
static NSURLSession *nyDelt(id klasse, SEL sel) {
  @synchronized(laas()) {
    if (laasteVerter.count == 0) return gammelDelt(klasse, sel);
  }
  static NSURLSession *delt;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    delt = [NSURLSession sessionWithConfiguration:NSURLSessionConfiguration.defaultSessionConfiguration
                                         delegate:[SkjoldTillitOkt new]
                                    delegateQueue:nil];
  });
  return delt;
}

#pragma mark - AVPlayer (avspilling)

@interface SkjoldTillitSpiller : NSObject <AVAssetResourceLoaderDelegate>
@end

@implementation SkjoldTillitSpiller

- (BOOL)resourceLoader:(AVAssetResourceLoader *)laster
    shouldWaitForResponseToAuthenticationChallenge:(NSURLAuthenticationChallenge *)sporsmal {
  id<NSURLAuthenticationChallengeSender> mottaker = sporsmal.sender;
  BOOL besvart = besvar(sporsmal, ^(NSURLSessionAuthChallengeDisposition valg, NSURLCredential *bevis) {
    if (bevis) [mottaker useCredential:bevis forAuthenticationChallenge:sporsmal];
    else [mottaker cancelAuthenticationChallenge:sporsmal];
  });
  if (besvart) return YES;
  // En annen vert, for eksempel etter en videresending: vanlig kontroll.
  if (![mottaker respondsToSelector:@selector(performDefaultHandlingForAuthenticationChallenge:)]) return NO;
  [mottaker performDefaultHandlingForAuthenticationChallenge:sporsmal];
  return YES;
}

@end

// init-metoder eier `self` og gir fra seg svaret. Det må stå her, ellers teller ARC feil.
typedef id (*AssetInit)(__attribute__((ns_consumed)) id, SEL, NSURL *, NSDictionary *) __attribute__((ns_returns_retained));
static AssetInit gammelAsset;
static __attribute__((ns_returns_retained)) id nyAsset(__attribute__((ns_consumed)) id selv, SEL sel, NSURL *url, NSDictionary *valg) {
  AVURLAsset *asset = gammelAsset(selv, sel, url, valg);
  NSString *vert = url.host.lowercaseString;
  BOOL gjelder = NO;
  @synchronized(laas()) {
    gjelder = vert != nil && [url.scheme.lowercaseString isEqualToString:@"https"] && [laasteVerter containsObject:vert];
  }
  if (gjelder && asset != nil && asset.resourceLoader.delegate == nil) {
    static SkjoldTillitSpiller *spiller;
    static dispatch_queue_t koe;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
      spiller = [SkjoldTillitSpiller new];
      koe = dispatch_queue_create("no.kristo.skjold.tillit", DISPATCH_QUEUE_SERIAL);
    });
    [asset.resourceLoader setDelegate:spiller queue:koe];
  }
  return asset;
}

@implementation SkjoldTillit

+ (void)load {
  // Før appen lager sin første tilkobling.
  Method okt = class_getClassMethod(NSURLSession.class, @selector(sessionWithConfiguration:delegate:delegateQueue:));
  if (okt != NULL) gammelOkt = (void *)method_setImplementation(okt, (IMP)nyOkt);
  Method delt = class_getClassMethod(NSURLSession.class, @selector(sharedSession));
  if (delt != NULL) gammelDelt = (void *)method_setImplementation(delt, (IMP)nyDelt);
  Method asset = class_getInstanceMethod(AVURLAsset.class, @selector(initWithURL:options:));
  if (asset != NULL) gammelAsset = (AssetInit)method_setImplementation(asset, (IMP)nyAsset);
}

+ (BOOL)settVerter:(NSArray<NSString *> *)verter der:(NSData *)der pin:(NSString *)pin {
  [self fjern];
  NSMutableSet<NSString *> *nye = [NSMutableSet new];
  for (NSString *v in verter) {
    if (!erLokal(v.lowercaseString)) return NO;
    [nye addObject:v.lowercaseString];
  }
  unsigned char sum[CC_SHA256_DIGEST_LENGTH];
  CC_SHA256(der.bytes, (CC_LONG)der.length, sum);
  NSMutableString *merke = [NSMutableString stringWithString:@"sha256:"];
  for (int i = 0; i < CC_SHA256_DIGEST_LENGTH; i++) [merke appendFormat:@"%02x", sum[i]];
  if (![merke isEqualToString:pin.lowercaseString]) return NO;
  id sertifikat = CFBridgingRelease(SecCertificateCreateWithData(NULL, (__bridge CFDataRef)der));
  if (sertifikat == nil) return NO;
  @synchronized(laas()) {
    laasteVerter = [nye copy];
    utsteder = sertifikat;
  }
  return YES;
}

+ (void)fjern {
  @synchronized(laas()) {
    laasteVerter = nil;
    utsteder = nil;
    harAvvist = NO;
  }
}

+ (BOOL)avvist {
  @synchronized(laas()) {
    BOOL svar = harAvvist;
    harAvvist = NO;
    return svar;
  }
}

@end

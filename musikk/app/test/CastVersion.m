// Kun simulatortest. Bruk samme versjonskonvertering som Cast ved enhetssøk.
#import <Foundation/Foundation.h>

@interface PHTPhenotypeUtil : NSObject
+ (unsigned long long)appVersionAsIntegerWithStandardWidthFromString:(NSString *)version;
@end

int main(int argc, char **argv) {
  @autoreleasepool {
    for (int i = 1; i < argc; i++) {
      NSString *version = [NSString stringWithUTF8String:argv[i]];
      @try {
        unsigned long long code = [PHTPhenotypeUtil appVersionAsIntegerWithStandardWidthFromString:version];
        printf("%s -> %llu\n", argv[i], code);
        if (!code) return 1;
      } @catch (NSException *error) {
        printf("%s -> %s\n", argv[i], error.reason.UTF8String);
        // Bare det gamle byggnummeret fra krasjrapporten kan feile.
        if (i != 1 || ![error.reason containsString:@"6 digits"]) return 1;
      }
    }
  }
  return 0;
}

#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// Låser lokale adresser til installasjonens egen sertifikatutsteder. Ingen avhengighet til Expo eller React Native.
@interface SkjoldTillit : NSObject

/// Svarer NO, og låser ingenting, når en vert ikke er lokal eller sertifikatet ikke har kjennemerket.
+ (BOOL)settVerter:(NSArray<NSString *> *)verter der:(NSData *)der pin:(NSString *)pin NS_SWIFT_NAME(sett(verter:der:pin:));
+ (void)fjern;
/// YES når en låst adresse har svart med et annet sertifikat siden forrige kall.
+ (BOOL)avvist;

@end

NS_ASSUME_NONNULL_END

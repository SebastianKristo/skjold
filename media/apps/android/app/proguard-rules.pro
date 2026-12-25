# R8-regler for Skjold Media. Bibliotekene (kotlinx.serialization, Retrofit, OkHttp, Media3, Coil, Cast) har egne
# regler med i pakkene sine; modellene i :core beskyttes av core/consumer-rules.pro. Her står bare det appen selv trenger.

# Lesbare krasjlogger: linjenumre beholdes, filnavn skjules.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Appikonene byttes ved navn (AppIcon.kt bygger aktivitetsaliasene fra pakkenavnet til MainActivity).
-keepnames class no.skjold.app.MainActivity

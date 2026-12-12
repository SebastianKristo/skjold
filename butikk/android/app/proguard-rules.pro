# kotlinx.serialization: behold serializer() for katalogklassene i :kjerne.
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**
-keepclassmembers @kotlinx.serialization.Serializable class no.kristo.skjold.butikk.** {
    *** Companion;
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class no.kristo.skjold.butikk.**$$serializer { *; }
-keepclasseswithmembers class no.kristo.skjold.butikk.** {
    kotlinx.serialization.KSerializer serializer(...);
}

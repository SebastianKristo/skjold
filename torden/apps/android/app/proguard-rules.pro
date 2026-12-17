# Skjold Torden: JSON leses med org.json (i Android), ingen refleksjon. Ingen egne regler trengs.

# Værlaget uten server (data/Lokal.kt): metodene JavaScript kaller, må beholde navnene sine.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

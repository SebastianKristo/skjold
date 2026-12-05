// Skjold Bifrost for Android (pakkenavn no.kristo.skjold.nettleser).
// :kjerne er ren Kotlin (kryptering, fletting og Skjold Cloud-klienten) og testes på JVM.
// :app er Android-appen (Jetpack Compose + GeckoView fra Mozilla).
pluginManagement {
    repositories {
        google {
            content {
                includeGroupByRegex("com\\.android.*")
                includeGroupByRegex("com\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
        // GeckoView (Firefox-motoren) ligger bare hos Mozilla.
        maven("https://maven.mozilla.org/maven2/") {
            content { includeGroup("org.mozilla.geckoview") }
        }
    }
}

rootProject.name = "SkjoldBifrost"

include(":kjerne")
include(":app")

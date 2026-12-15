// Skjold Ikoner for Android (pakkenavn no.kristo.skjold.ikoner): ikonpakke for Skjold-appene.
// Ikonene, appfilter.xml og drawable.xml lages av ikoner/lag.mjs. Samme oppsett og versjoner som Skjold Torget (butikk/android).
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
    }
}

rootProject.name = "SkjoldIkoner"

include(":app")

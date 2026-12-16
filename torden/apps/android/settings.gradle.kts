// Skjold Torden for Android (pakkenavn no.kristo.skjold.torden): været for stedene dine, fra din egen Torden-server.
// Data fra MET Norway (CC BY 4.0). Samme oppsett og versjoner som Skjold Torget (butikk/android) og Skjold Ikoner.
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

rootProject.name = "SkjoldTorden"

include(":app")

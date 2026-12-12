// Skjold Torget for Android (pakkenavn no.kristo.skjold.butikk): app-butikken for Skjold-appene.
// :kjerne er ren Kotlin (katalogen og hva knappen skal vise) og testes på JVM.
// :app er Android-appen (Jetpack Compose, PackageInstaller og WorkManager).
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

rootProject.name = "SkjoldTorget"

include(":kjerne")
include(":app")

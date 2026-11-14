plugins {
    java
    id("dev.arbjerg.lavalink.gradle-plugin") version "1.0.15"
}

group = "com.swelly"
version = "2.0.0"

lavalinkPlugin {
    name = "swelly-browser-bridge"
    path = "com.swelly.bridge"
    apiVersion = "4.0.6"
    serverVersion = "4.0.6"
}

base { archivesName = "swelly-browser-bridge" }

java {
    toolchain { languageVersion = JavaLanguageVersion.of(17) }
}

tasks.withType<JavaCompile>().configureEach { options.encoding = "UTF-8" }

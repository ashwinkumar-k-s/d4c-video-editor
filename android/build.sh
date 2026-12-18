#!/bin/bash
# Builds D4C.apk with the Debian/Ubuntu Android tools (no Gradle):
#   apt install aapt android-sdk-platform-23 dalvik-exchange zipalign apksigner openjdk-17-jdk
set -euo pipefail
cd "$(dirname "$0")"
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
rm -rf build && mkdir -p build/gen build/classes build/dex
# package resources + assets
aapt package -f -m -J build/gen -M app/AndroidManifest.xml -S app/res -A app/assets -I "$JAR" \
  -F build/d4c.unaligned.apk --min-sdk-version 24 --target-sdk-version 34 --version-code 2 --version-name 1.1 -0 woff2
# stubs for newer Android classes the old platform jar lacks (compile only, not packaged)
mkdir -p build/stubs-classes
javac --release 8 -nowarn -Xlint:-options -classpath "$JAR" -d build/stubs-classes $(find stubs -name '*.java')
javac --release 8 -nowarn -Xlint:-options -classpath "$JAR:build/stubs-classes" -d build/classes $(find app/src build/gen -name '*.java')
dalvik-exchange --dex --output=build/dex/classes.dex build/classes
(cd build/dex && aapt add ../d4c.unaligned.apk classes.dex >/dev/null)
zipalign -f -p 4 build/d4c.unaligned.apk build/d4c.aligned.apk
if [ ! -f d4c-release.jks ]; then
  keytool -genkeypair -keystore d4c-release.jks -storepass d4cd4cd4c -keypass d4cd4cd4c -alias d4c \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=D4C" >/dev/null 2>&1
fi
apksigner sign --ks d4c-release.jks --ks-pass pass:d4cd4cd4c --ks-key-alias d4c --out build/D4C.apk build/d4c.aligned.apk
apksigner verify --print-certs build/D4C.apk | head -3
ls -la build/D4C.apk

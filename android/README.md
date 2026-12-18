# D4C for Android

`D4C.apk` is the D4C editor as a phone app. It is the same editor as the website,
bundled inside the app (fonts included), so it works offline. Nothing is uploaded or
stored: closing the app clears the project. Exported videos go to **Movies/D4C**
(Android 10+) or a folder you pick (Android 7–9).

## Install
1. Copy `D4C.apk` to the phone (or download it there) and tap it.
2. If Android asks, allow "Install unknown apps" for the app you opened it from.
3. Google Play Protect may say it doesn't know the app. Tap "More details" → "Install anyway".

Needs Android 7.0 or newer with an up-to-date "Android System WebView" (Play Store).

## Phone layout
Preview on top, then three tabs: **Timeline**, **Files**, **Edit**. Tap a clip to pick it
(a dot appears on Edit), then drag it to move or drag its edges to trim. Swipe the
timeline to scroll. Back button closes panels; on the main screen it asks before leaving.

## Build it again
1. Bring the web files up to date from the D4C website folder:
   `./sync-web.sh /path/to/d4c` (copies `style.css` and `js/*.js`, and makes the app's
   `index.html` with local fonts, the phone stylesheet and a strict content security policy).
   App-only files stay as they are: `mobile.css`, `fonts.css`, `fonts/`, `js/mobile.js`.
2. `./build.sh` builds with Ubuntu's Android tools (no Gradle or Android Studio):
   `apt install aapt android-sdk-platform-23 dalvik-exchange zipalign apksigner` plus a JDK.
   Raise the version numbers in `build.sh` and `app/AndroidManifest.xml` for each new APK.

Native code: `app/src/app/d4c/MainActivity.java`. `stubs/` holds a compile-only stand-in for
an Android 8 class (used to recover when the page runs out of memory); it is not packaged.

Keep `d4c-release.jks` (password `d4cd4cd4c`) private: a newer APK must be signed with the
same key to install over the old one, and anyone with it could sign an app that replaces D4C.

## Version 1.1
- Export pauses when the app goes to the background and carries on when you come back
  (before, it could save a broken video).
- If a huge file makes the page run out of memory, the app restarts the editor with a message
  instead of crashing.
- Safer: only its own bundled files can load, links open only in the browser, unused web storage off.
- Same editor fixes as the website (export errors recover, memory freed, big GIFs, sound-only videos).

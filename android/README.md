# Stoke for Android

The app contains the whole of Stoke: its server runs inside the app on Node.js, and one window shows its pages. It doesn't need Termux or another computer. Android shows the reminders, even while the app is closed.

## Build it

You need a JDK, the Android SDK (platform 36 and recent build tools), Node.js, Python 3, `dpkg-deb` and `patchelf`.

```
export ANDROID_SDK_ROOT=... STOKE_KEYSTORE=/path/to/key.jks STOKE_KEYPASS=...
android/build.sh            # 64-bit ARM phones
android/build.sh x86_64     # emulators
BUNDLETOOL=/path/to/bundletool-all.jar android/build.sh aab   # Google Play
```

The Google Play build shares the Play Store page instead of the GitHub one. Set `STOKE_CONTACT` to the address that reported AI answers can be emailed to; without it, reports stay on the device.

`engine.py` downloads Node.js for Android from the Termux project and checks each file against the package index.

**Keep the signing key safe and out of this repository.** Android only installs an update signed with the same key.

## How the parts talk

`Engine.java` starts the server with a fresh secret, which signs the window in. The server prints `@stoke {json}` lines for the app, and the app writes JSON lines back (`server/phone.js`). Upcoming reminders are kept in `alarms.json`, so Android can show them while the server is stopped.

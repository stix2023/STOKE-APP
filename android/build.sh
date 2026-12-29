#!/bin/bash
# Builds the Android app: android/build.sh [arm64-v8a|x86_64]. See android/README.md.
set -euo pipefail
abi=${1:-arm64-v8a}; here=$(cd "$(dirname "$0")" && pwd); root=$(dirname "$here"); out=${OUT:-$here/build}/$abi; cache=${OUT:-$here/build}/cache
: "${ANDROID_SDK_ROOT:?Set ANDROID_SDK_ROOT to your Android SDK}" "${STOKE_KEYSTORE:?Set STOKE_KEYSTORE to your signing key file}" "${STOKE_KEYPASS:?Set STOKE_KEYPASS to its password}"; export STOKE_KEYPASS
unset JAVA_TOOL_OPTIONS _JAVA_OPTIONS
bt=$(dirname "$(find "$ANDROID_SDK_ROOT/build-tools" -name aapt2 -type f | sort -V | tail -1)"); jar=$ANDROID_SDK_ROOT/platforms/android-36/android.jar
code=${VERSION_CODE:-$(git -C "$root" rev-list --count HEAD)}; name=${VERSION_NAME:-1.0.$code}
rm -rf "$out"; mkdir -p "$out"/{assets,server,classes,res} "$cache"
python3 "$here/engine.py" "$abi" "$out" "$cache"
cp -r "$root"/{server,public,package.json,package-lock.json,PRIVACY.md,TERMS.md} "$out/server/"; if [ -n "${GOOGLE_CLIENT:-}" ]; then cp "$GOOGLE_CLIENT" "$out/server/google-client.json"; fi
cpu=$([ "$abi" = x86_64 ] && echo x64 || echo arm64)
(cd "$out/server" && npm ci --omit=dev --os=android --cpu=$cpu --ignore-scripts --no-audit --no-fund >/dev/null && find node_modules \( -name '*.map' -o -name '*.d.ts' -o -name '*.d.mts' -o -name '*.d.cts' -o -name .bin \) -prune -exec rm -rf {} + && zip -qr9 ../assets/app.zip .)
"$bt/aapt2" compile --dir "$here/res" -o "$out/res/res.zip"
"$bt/aapt2" link -I "$jar" --manifest "$here/AndroidManifest.xml" --version-code "$code" --version-name "$name" -A "$out/assets" --java "$out/gen" --auto-add-overlay -o "$out/app.apk" "$out/res/res.zip"
javac -Xlint:-options -Xlint:-deprecation -nowarn --release 11 -cp "$jar" -d "$out/classes" $(find "$here/src" "$out/gen" -name '*.java')
"$bt/d8" --release --min-api 26 --lib "$jar" --output "$out" $(find "$out/classes" -name '*.class')
(cd "$out" && zip -q app.apk classes.dex && zip -qr9 app.apk lib)
"$bt/zipalign" -f -P 16 4 "$out/app.apk" "$out/aligned.apk"
"$bt/apksigner" sign --ks "$STOKE_KEYSTORE" --ks-pass env:STOKE_KEYPASS --out "$out/stoke-$name.apk" "$out/aligned.apk"
"$bt/apksigner" verify "$out/stoke-$name.apk"; echo "$out/stoke-$name.apk"

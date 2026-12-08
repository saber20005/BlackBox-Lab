# Stable pilot signing — owner-controlled
Current CI debug APKs use ephemeral keys. The old certificate's private key is not available to recover from the APK. A different certificate cannot update the installed application; uninstall deletes local progress. Do not uninstall without accepting that loss.

For future stable testing, create a dedicated test-only key locally in Android Studio or via JDK keytool, outside Git. Use a strong password, encrypted backup, and never share or commit the key. On Windows (run the key generation once only):
```powershell
$key = Join-Path $env:USERPROFILE 'BlackBox-Lab-pilot.p12'
keytool -genkeypair -keystore $key -storetype PKCS12 -alias pilot -keyalg RSA -keysize 3072 -validity 3650
$signer = Join-Path $env:LOCALAPPDATA 'Android\Sdk\build-tools\36.0.0\apksigner.bat'
& $signer sign --ks $key --ks-key-alias pilot --out app-pilot-signed.apk app-debug.apk
& $signer verify --verbose --print-certs app-pilot-signed.apk
```
Record the public certificate SHA-256 fingerprint; verify each new signed APK matches it. Preserve the package ID and increasing version code. The first migration from ephemeral signing may require reinstall; later updates signed by the same key can update in place. Test on a disposable device. No signing secrets, automatic signing, store release keys, or store publication are configured in this PR.

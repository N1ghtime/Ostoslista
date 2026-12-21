# Ostoslista development

Windows and Android use a single Flutter project in the repository root.
In PowerShell from this folder, run the following. Dot-sourcing applies the paths to this shell.

~~~powershell
. .\dev.ps1
flutter doctor -v
flutter pub get
flutter analyze
flutter test
flutter build windows --debug
flutter build apk --debug
~~~

This PC uses Flutter 3.50.3 stable, Dart 3.14.3, Temurin 21, Android API 36 and Build Tools 36.0.0 under %LOCALAPPDATA%\OstoslistaSDK. Windows needs Visual Studio 2022 Build Tools with Desktop development with C++ and Windows SDK. On a new machine adapt dev.ps1 to the SDK locations. Production signing is out of scope.

## Roadmap

1. Browser transfer proven with five matched products and user-confirmed Android basket addition. Flag weighted items until kilograms survive the transfer. Earlier research notes are historical.
2. Build the Finnish UI, image input, editable local lists and SQLite persistence. Verify Windows and Android after each change.
3. Benchmark offline handwriting recognition on real Finnish lists. Use android-test-01.json for expected items. Keep personal photos out of Git.
4. Review names, categories, quantities and uncertain entries before matching.
5. Match by store and remember confirmed SOK identifiers locally.
6. Generate a shareable S-kaupat link on device. Keep link encoding isolated. Test duplicate rows, weighted items and 15 products. Let the user handle basket and checkout.
7. Test offline recovery and unavailable products.
8. Verify the standalone Android workflow. Defer meal planning and cross-device sync.

Do not commit credentials, private invitations, shopping history or signing files. Only publish synthetic test data.

## Android SDK provisioning

Flutter pins NDK 28.2.13676358. If automatic installation splits package names at semicolons on Windows, use a plain ASCII package file with one package per line and pass it with --package_file to sdkmanager.bat. Include platforms;android-36, build-tools;36.0.0, ndk;28.2.13676358 and cmake;3.22.1. Use the standard SDK license flow.

The family transcription android-test-01.json stays local and is optional. Do not upload it to run the launch test.

## Windows plugin setup and tests

After dot-sourcing dev.ps1, run flutter pub get. If Flutter reports missing symbolic link support after resolving packages, run .\windows-plugins.ps1 and repeat flutter pub get. The script creates directory junctions only in the generated Windows plugin directory. Use it only with a trusted local Flutter dependency manifest.

Run flutter test for database reopen, transfer encoding and widget coverage. Run flutter test integration_test/windows_test.dart -d windows for the native desktop workflow. The integration test uses a temporary in-memory database and never opens a real basket.

For manual verification, import a test JPG, check zoom, restart the app and reopen the saved list. Check the copy action and product quantities in S-kaupat. Test Android camera capture on a physical phone.

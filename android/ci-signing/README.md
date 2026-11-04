# Test-build signing key

`crown-cascade-test.jks` signs every debug/test APK, whether it is built on GitHub
(`.github/workflows/android.yml`) or on the computer (`npm run apk:debug`). Because every build
carries the same signature, a new APK installs over the old one and keeps the save.

- Store and key password: `crowncascade-test`, alias `crowncascade`.
- It is a test key for side-loading only (the repository is private). A Google Play release
  needs its own upload key, kept out of git (see docs/apk-setup-proposal.md).

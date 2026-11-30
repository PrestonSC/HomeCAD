# Releasing HomeCAD

## Making a release
1. Update the version in `apps/desktop/package.json` (what the app shows and compares in Check for Updates), `apps/desktop/src-tauri/tauri.conf.json` and `apps/desktop/src-tauri/Cargo.toml`, and merge it.
2. `git tag v1.0.0 && git push origin v1.0.0`.
3. The **Release** workflow builds installers for macOS (Apple silicon and Intel), Linux (`.deb`, `.AppImage`) and Windows (`.msi`, `.exe`) and attaches them to a **draft** release on GitHub. Check them, then publish the draft.

You can also run the workflow by hand from the Actions tab.

## What you get without any setup
Unsigned installers. They work, but:
- **Windows** shows "Windows protected your PC": choose *More info*, then *Run anyway*.
- **macOS** says the app cannot be opened because it is from an unidentified developer: right-click the app and choose *Open*.

## Signing (optional, needs accounts)
- **macOS** needs an Apple Developer account (US$99 a year). Add these repository secrets: `APPLE_CERTIFICATE` (the base64 of your Developer ID `.p12`), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD` (an app-specific password) and `APPLE_TEAM_ID`. The workflow then signs and notarises.
- **Windows** needs a code-signing certificate from a certificate authority; see the Tauri guide "Windows code signing". Not wired yet.

## Update checking (built)
Help → Check for Updates asks GitHub for the latest release (`https://api.github.com/repos/PrestonSC/HomeCAD/releases/latest`), compares its tag with the running version, and, if it is newer, shows the release notes and a button that opens the release page in the browser. The person downloads and installs the new version themselves: nothing is installed by the app, so no signing key or update manifest is needed. "Look for updates when HomeCAD starts" is off until turned on; then a newer version shows as a message in the status bar. The request carries no identifiers or project data. It works only while the repository's releases are public. Draft and pre-releases are never offered (publish the release for it to count).

If one-click updating is wanted later, it needs the Tauri updater plugin, a signing key (`npx tauri signer generate`), the secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, the public key in `tauri.conf.json` under `plugins.updater.pubkey`, and the release's `latest.json` as the endpoint.

## Opening `.hcad` files by double-click
The installers register the `.hcad` file type. Opening a file that way starts the app, but the app does not yet read the file path it is started with: use File → Open for now.

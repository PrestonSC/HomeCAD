# Releasing HomeCAD

## Making a release
1. Update the version in `apps/desktop/src-tauri/tauri.conf.json` and `apps/desktop/src-tauri/Cargo.toml`, and merge it.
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

## Auto-update (not built yet)
Updating from inside the app needs the Tauri updater plugin, a signing key and a published manifest:
1. `pnpm --filter @homecad/desktop tauri signer generate -w ~/.tauri/homecad.key` makes a key pair. Keep the private key private.
2. Put the private key in the secrets `TAURI_SIGNING_PRIVATE_KEY` (and its password in `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`); put the public key in `tauri.conf.json` under `plugins.updater.pubkey`.
3. Add `tauri-plugin-updater` (Rust) and `@tauri-apps/plugin-updater` (JS), point `plugins.updater.endpoints` at the release's `latest.json`, and add a "Check for updates" action.

## Opening `.hcad` files by double-click
The installers register the `.hcad` file type. Opening a file that way starts the app, but the app does not yet read the file path it is started with: use File → Open for now.

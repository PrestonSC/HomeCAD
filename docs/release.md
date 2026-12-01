# Releasing

Releases are automatic. Every merge to `main` that changes more than documentation or examples becomes the next version:

| What you want | How |
|---|---|
| The next patch (0.0.1 → 0.0.2), the default | merge as usual |
| A minor version (0.0.9 → 0.1.0) | put `[minor]` in the pull request title |
| A major version (0.9.3 → 1.0.0) | put `[major]` in the pull request title, or run the Release workflow by hand and choose `major` |
| No release for this merge | put `[skip release]` in the title |
| Attach installers to a release that has none (v0.0.1) | run the Release workflow by hand and type the version, for example `0.0.1` |
| Include macOS installers | run the Release workflow by hand and tick "macos" (macOS minutes cost ten times Linux's, so they are off for automatic releases) |

The first release is 0.0.1. The workflow (`.github/workflows/release.yml`) picks the version from the latest `v*` tag, tags the merge commit, makes a draft release with generated notes (the merged pull requests), builds the Windows and Linux installers with the version stamped in (`package.json`, `tauri.conf.json`, `Cargo.toml` in the build only; nothing is committed back), attaches them, and then publishes the release. The release is a draft until its installers are attached, so Help → Check for Updates is never offered a release with nothing to download.

The version the app shows, and compares with the latest release, is `apps/desktop/package.json` as stamped by the workflow; a build from a checkout says 0.0.0.

To install a release: download the installer for your system from the Releases page and run it over the old version (your projects are not touched). Installers are not signed, so Windows SmartScreen and macOS Gatekeeper will warn the first time: on Windows choose More info, then Run anyway; on macOS right-click the app and choose Open.

## Update checking (built)
Help → Check for Updates asks GitHub for the latest release (`https://api.github.com/repos/PrestonSC/HomeCAD/releases/latest`), compares its tag with the running version, and, if it is newer, shows the release notes and a button that opens the release page in the browser. The person downloads and installs the new version themselves: nothing is installed by the app, so no signing key or update manifest is needed. "Look for updates when HomeCAD starts" is off until turned on; then a newer version shows as a message in the status bar. The request carries no identifiers or project data. It works only while the repository's releases are public. Draft and pre-releases are never offered (publish the release for it to count).

If one-click updating is wanted later, it needs the Tauri updater plugin, a signing key (`npx tauri signer generate`), the secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, the public key in `tauri.conf.json` under `plugins.updater.pubkey`, and the release's `latest.json` as the endpoint.

## Opening `.hcad` files by double-click
The installers register the `.hcad` file type. Opening a file that way starts the app, but the app does not yet read the file path it is started with: use File → Open for now.

## Send to phone needs the Supabase address in the build

The app reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` when it is built. Without them, Send to phone says the copy "was built without a Supabase address". The release workflow takes them from repository **variables** with those names (Settings → Secrets and variables → Actions → Variables). Use the project's URL and its anon (public) key from the Supabase dashboard (Project Settings → API); never the service key. Installers built before the variables were set do not have them: release again, or build locally with `.env.local` in `apps/desktop`.

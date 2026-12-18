# Xanar Bot

A desktop app for running multiple AI bots on NVIDIA's API. Create as many bots as you like, name them,
give each an icon (emoji or a colored shape), a personality prompt and its own model. Switch models any
time from the dropdown. Models are pulled live from your NVIDIA account.

## Get the app (nothing else to install)

1. Go to the **Releases** page of this repo and download the installer for your system:
   - Windows: `Xanar-Bot-Setup-x.y.z.exe`
   - macOS: `Xanar-Bot-x.y.z.dmg`
   - Linux: `Xanar-Bot-x.y.z.AppImage`
2. Open it. On first launch click 🔑 and paste your NVIDIA API key (free at build.nvidia.com).

The installers are built by GitHub Actions (`.github/workflows/build.yml`), so Electron is only used at
build time on GitHub. To make a release: **Actions → Build app → Run workflow**, or push a tag
(`git tag v1.0.0 && git push origin v1.0.0`).

The app is unsigned, so Windows SmartScreen may say "Windows protected your PC": click
**More info → Run anyway**.

## Notes
- Your key is stored encrypted by your OS (Windows DPAPI / macOS Keychain) and only sent to NVIDIA.
- Bots and chats are saved locally in the app.
- Developers: `npm install && npm start` runs it in Electron; `npm run web` serves it in a browser
  (reads `NVIDIA_API_KEY` from `.env`).

# Tauri for the Microsoft Store

Start with a Windows desktop app built with Tauri 2, TypeScript and Vite. Try it locally before creating a Store listing. The release workflow builds an unsigned x64 Store package and a separate NSIS installer.

## Run the starter

Create a repository from this template and clone your copy. On Windows, install [Node.js](https://nodejs.org/) 22.12 or newer, [Rust via rustup](https://rustup.rs/) with the stable MSVC toolchain, Visual Studio Build Tools with **Desktop development with C++** and a Windows SDK, and WebView2. See [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/).

Run these commands in PowerShell from the repository root.

```powershell
npm ci --include=optional
npm run tauri:dev
```

The first native build downloads and compiles Rust dependencies. For a faster browser preview, run `npm run dev`. Test native behavior in the desktop app.

## Configure your app

Reserve your product name in [Partner Center](https://partner.microsoft.com/dashboard). Open **Product management → Product identity** and copy the [identity values](https://learn.microsoft.com/en-us/windows/apps/publish/view-app-identity-details) exactly.

| Setup option | Value |
| --- | --- |
| `--name` | Reserved app display name |
| `--identifier` | Package/Identity/Name, including any numeric prefix |
| `--publisher` | Package/Identity/Publisher including `CN=` |
| `--publisher-display-name` | Package/Properties/PublisherDisplayName |
| `--description` | A short description of your app |
| `--version` | Three numeric components, for example `1.0.0` |

Start with a clean working tree. Replace the example values below. Run once with `--dry-run` to preview affected files, then remove that flag to apply.

```powershell
npm run setup -- --name "Cloud Notes" --identifier "12345Vendor.CloudNotes" --publisher "CN=12345678-1234-1234-1234-123456789abc" --publisher-display-name "Vendor" --description "Organize notes offline" --version 1.0.0 --dry-run
```

Review `git diff` and run `npm run store:check`. The check rejects template placeholders and inconsistent local settings. It cannot verify your Partner Center account. For later submissions, rerun setup with the same identity and a higher version. Review any custom metadata before committing the changes.

## Make it yours

- Replace the starter in `index.html`, `src/main.ts` and `src/styles.css`. Native code lives in `src-tauri/src`.
- Generate desktop icons with `npm run tauri:icon -- ./logo.png` using a square PNG. Also replace the four Store images in `src-tauri/gen/windows/Assets`, preserving their filenames and dimensions.
- Review window settings and content security policy in `src-tauri/tauri.conf.json`, Windows overrides in `tauri.windows.conf.json` and native permissions in `src-tauri/capabilities`.
- Review the MSIX manifest and capabilities in `src-tauri/gen/windows`. The bundler is already initialized. Keep the existing configuration when customizing your app.

## Build and submit

Run each step separately and fix any failures before continuing.

```powershell
npm test
npm run build
npm run store:check
npm run msix:build -- --arch x64
```

Find the unsigned package under `src-tauri/target/msix/`. Inspect the packaged manifest, icons, executable and version before submission. Upload the resulting `.msixbundle` (or single `.msix` if no bundle was produced) to your product submission in Partner Center. Complete the listing, pricing, ratings and required declarations, then submit for certification.

For a separate local installer, run `npm run tauri:build -- --bundles nsis --target x86_64-pc-windows-msvc`. Look under `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`. Test a clean install, launch and uninstall. The NSIS installer does not exercise the Store package identity.

## GitHub Actions

To test the unconfigured template, run **Build and Release** with **sample** checked. This configures Cloud Notes in the runner checkout only. Never submit the sample package. Leave **sample** unchecked to verify your own app. The workflow checks the packaged identity, x64 architecture and executable before uploading.

Commit your configured project and lockfiles. Pull requests and pushes to main or master run frontend and Rust checks. For a rehearsal, open **Actions → Build and Release → Run workflow** and download the **windows-x64** artifact. Pushing a `v*` tag also creates a GitHub Release with both files. Choose a tag matching your configured version. Partner Center submission remains manual.

## Troubleshooting

- **Setup rejects a value** — run `npm run setup -- --help` for supported options. Keep the assigned Store identity unchanged.
- **Missing native npm module** — run `npm ci --include=optional` on the build machine. Avoid sharing node_modules across platforms.
- **Native build fails** — run `npm run tauri -- info` and check the MSVC tools, Windows SDK and WebView2. Restart PowerShell after installing tools.
- **Unexpected package output** — check the build log and separate previous artifacts from the current build before uploading.

Packaging uses [tauri-windows-bundle](https://github.com/Choochmeque/tauri-windows-bundle).

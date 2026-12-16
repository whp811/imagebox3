# WSI Hive

WSI Hive is an offline whole-slide viewer for UHN patients and caregivers. **Electron is the primary app.** Tauri and Electrobun are optional desktop targets sharing the React viewer.

## Run Electron

From the repository root, use Node.js 22 and npm.

```sh
cd wsi-viewer
npm ci
npm run dev
```

The repository includes an empty slide folder with a placement guide. Use de-identified test data for development.

Run `npm ci` on first setup or after changing platforms. Use `npm start` or `npm run dev` for subsequent launches. The app scans `Slides/` recursively. Click the folder icon beside Slides seven times in quick succession to reveal the folder picker for this session.

| Command in wsi-viewer | Result |
| --- | --- |
| `npm run typecheck` | Check TypeScript |
| `npm run build` | Build Electron main, preload and renderer into `out/` |
| `npm run pack` | Make an unpacked Electron app under `dist/` |
| `npm run dist:win` | Build the Windows x64 portable executable |
| `npm run dist:usb` | Build the Electron Mac universal and Windows x64 handout on a configured Mac |
| `npm run usb:assemble` | Assemble existing Mac and Windows outputs using Bash and Python 3 |
| `npm run universal:assemble` | Collect prebuilt Mac, Windows and Linux apps from `dist/` with platform launchers and a slide folder template |
| `npm run tauri:dev` | Alternative Rust/Tauri app |
| `npm run electrobun:dev` | Alternative Bun/Electrobun app |

## Sharing the source

From the repository root, export the committed project with Git. This keeps local slides, installed packages, build output and repository history out of the archive.

```sh
git archive --format=zip --prefix=WSI-Hive/ -o WSI-Hive-source.zip HEAD
```

The archive contains source code. To distribute a runnable app, use one of the packaging commands above.

## Code map

Paths are relative to [wsi-viewer](wsi-viewer/).

| Folder | Responsibility |
| --- | --- |
| [src/main](wsi-viewer/src/main/) | Electron window, IPC, file protocol, slide discovery, labels, ZIPs and cache selection |
| [src/preload](wsi-viewer/src/preload/) | Electron bridge exposing `window.wsiApi` |
| [src/renderer](wsi-viewer/src/renderer/) | React interface, notice, guide, sidebar and viewer |
| [src/shared](wsi-viewer/src/shared/) | Slide types, metadata, byte ranges, file handles and temporary URLs |
| [src/electrobun](wsi-viewer/src/electrobun/) | Alternative Bun shell and loopback file server |
| [src-tauri/src](wsi-viewer/src-tauri/src/) | Alternative Rust commands, scanner and protocol |
| [scripts](wsi-viewer/scripts/) and [packaging](wsi-viewer/packaging/) | Guide generation, slide preparation and platform assembly |

[App.tsx](wsi-viewer/src/renderer/App.tsx) asks the desktop bridge for a slide URL. [WsiOsdView](wsi-viewer/src/renderer/components/WsiOsdView.tsx) mounts OpenSeadragon. The [tile source](wsi-viewer/src/renderer/lib/openslide-tilesource.ts) uses OpenSlide WASM workers to decode the visible regions. File extensions accepted by the viewer are SVS, NDPI, TIF, TIFF and GTIFF. ZIPs containing supported slides are also accepted. MRXS is currently unsupported.

## USB handouts and privacy

The standard Electron output in `release/WSI-Hive-USB/` contains `Start Here.html`, `Slides/`, `WSI Hive.app` and `WSI Hive.exe`. Edit [Start Here.template.html](wsi-viewer/Start%20Here.template.html) and run `npm run start-here:embed` to regenerate the standalone guide. The guide uses artwork in [start-here-assets](wsi-viewer/start-here-assets/), including the logo shared with the viewer.

The universal bundle uses separate launchers and starts with a placeholder in its Slides folder. It requires an empty output directory. Set `UNIVERSAL_OUT` to choose a new location when a previous handout exists.

**Check the contents of Slides before assembly.** The production USB scripts replace their output folder and copy slides and associated files into the handout. Use only material intended for the recipient. Never store originals in generated output or cache folders.

- USB assembly stores supported slide entries without ZIP compression. The viewer can then read regions directly. Scanning does not extract compressed slides. Opening a deflated slide can temporarily require its full uncompressed size.
- The app first tries `.wsi-hive-data/` beside the application. If this is unwritable, it tries the host cache. Electron uses an in-memory viewer session. Chromium can keep profile files in `electron-profile/`. The OS or portable launcher may also use local temporary storage.
- Each run owns a separate `session-*` subfolder. Normal quit attempts to remove this folder. A crash, locked file or disconnected drive can leave data behind. Never remove a session in use.
- Set `WSI_HIVE_FORCE_PORTABLE_CACHE=1` to require a portable app cache or `0` to prefer the host for slow media. A writable `WSI_HIVE_CACHE_ROOT` explicitly overrides either setting. These options govern app-managed cache files only.

The alternative builds use `npm run tauri:build` and `npm run electrobun:build`. Each requires its native toolchain. Tauri's Windows bundle uses an installer. Electrobun needs a build for each target OS. Verify both before distributing.

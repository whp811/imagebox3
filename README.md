# WSI Hive

WSI Hive is an offline whole-slide viewer for UHN patients and caregivers. The desktop app runs from a USB drive. This repository contains the source and the scripts that prepare the drive.

## Run locally

You'll need Node.js 22 and npm. If you received a source ZIP, extract it first. Open a terminal in the folder containing this README.

```sh
cd wsi-viewer
npm ci
npm run dev
```

Run all npm commands from `wsi-viewer/`. After the first install, `npm start` is a shortcut for `npm run dev`.

The slide list starts empty. Add a de-identified test slide to [Slides/](wsi-viewer/Slides/) and click **Slides** in the sidebar to rescan. The scanner looks in subfolders and ZIPs for `.svs`, `.ndpi`, `.tif`, `.tiff` and `.gtiff` files. MRXS and encrypted ZIP entries aren't supported.

To use another folder for the current session, click the folder icon beside **Slides** seven times quickly, then select **change folder path**. Changing folders in the viewer doesn't affect USB packaging.

## Build and check Electron

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Checks TypeScript without writing build output. |
| `npm run build` | Compiles the main process, preload script and renderer into `out/`. |
| `npm run preview` | Runs the last Electron build. |
| `npm run pack` | Builds an unpacked app in `dist/` for the current platform. |
| `npm run dist:win` | Builds the portable Windows x64 executable in `dist/`. |

For a quick smoke test, open a slide and check that you can zoom and pan. Try the same slide in a ZIP. Quit and relaunch the app to check that it starts with no slide selected.

## Prepare a USB drive

**Check the entire `Slides/` folder before packaging.** The standard USB build copies labels and other files even if the viewer doesn't list them. Include only files meant for the recipient. Keep originals outside the output directory, which the scripts replace on each run.

The [assembly scripts](wsi-viewer/scripts/) use Bash and Python 3.

- Run `npm run dist:usb` on a Mac configured to build both the universal macOS app and the Windows x64 executable.
- If you already have both builds in `dist/`, run `npm run usb:assemble` to skip compilation.

Copy the contents of `release/WSI-Hive-USB/` to the root of the drive. Keep `Start Here.html`, `Slides/`, `WSI Hive.app` and `WSI Hive.exe` together.

### Universal bundle

For separate Windows, macOS and Linux [launchers](wsi-viewer/packaging/universal/), run `npm run universal:assemble`. It collects prebuilt apps from `dist/` into `release/WSI-Hive-universal/`. The output directory must be empty. Set `UNIVERSAL_OUT` to choose a different path.

The universal bundle's `Slides/` folder contains only `PUT-SLIDES-HERE.txt`. Add the recipient's slides, then copy the whole bundle to the drive, including the hidden `.wsi-usb/` folder. Test each launcher you plan to ship.

### Editing the guide

Edit [Start Here.template.html](wsi-viewer/Start%20Here.template.html). The images live in [start-here-assets/](wsi-viewer/start-here-assets/). Run `npm run start-here:embed` and open `Start Here.html` in a browser to preview the standard guide. USB assembly regenerates the guide with the right filenames for each bundle.

## ZIP files and temporary storage

The viewer reads uncompressed ZIP entries directly. For deflated entries, it waits until you open the slide to extract it. That can take several gigabytes of temporary space. The production USB scripts avoid this by storing slide entries without compression.

WSI Hive creates a `session-*` folder under `.wsi-hive-data/` beside the app. If it can't write there, it falls back to the computer's cache. A crash, a locked file or an unplugged drive can interrupt cleanup on quit. Close the app before deleting leftover sessions.

- `WSI_HIVE_FORCE_PORTABLE_CACHE=1` requires a writable cache on the drive.
- `WSI_HIVE_FORCE_PORTABLE_CACHE=0` tries the computer's cache first.
- `WSI_HIVE_CACHE_ROOT` takes precedence when it points to a writable directory.

These settings apply only to the app's cache. Electron keeps the viewer session in memory, but Chromium can leave files in `electron-profile/`. The operating system and portable launcher may also write temporary files to the computer.

## How a slide opens

1. The Electron [main process](wsi-viewer/src/main/) runs [scan-slides.ts](wsi-viewer/src/main/scan-slides.ts) to find slides and read their labels.
2. When you select a slide, [App.tsx](wsi-viewer/src/renderer/App.tsx) requests a temporary URL through `window.wsiApi`. The [preload script](wsi-viewer/src/preload/index.ts) connects React to Electron.
3. [WsiOsdView.tsx](wsi-viewer/src/renderer/components/WsiOsdView.tsx) opens the slide in OpenSeadragon. As you zoom and pan, the [tile source](wsi-viewer/src/renderer/lib/openslide-tilesource.ts) asks OpenSlide's WebAssembly workers to decode the visible regions.

If a slide appears in the list but won't load, check the [file protocol](wsi-viewer/src/main/wsi-protocol.ts) and [byte-range helpers](wsi-viewer/src/shared/slide-files.ts).

## Other desktop builds

[Tauri](wsi-viewer/src-tauri/src/) and [Electrobun](wsi-viewer/src/electrobun/) share the React viewer. Each requires its own toolchain.

| Target | Development | Build | Distribution |
| --- | --- | --- | --- |
| Tauri | `npm run tauri:dev` | `npm run tauri:build` | The Windows bundle uses an installer. |
| Electrobun | `npm run electrobun:dev` | `npm run electrobun:build` | Build on each target OS. |

If Electrobun times out at startup, check the console for a failed WebSocket connection to `localhost`. Run `npm run electrobun:renderer` to rebuild the renderer after changing its configuration.

## Export a source ZIP

From a Git checkout, run these commands at the repository root. Check that the first command lists only `wsi-viewer/Slides/PUT-SLIDES-HERE.txt`. The archive includes every file in the last commit.

```sh
git ls-tree -r --name-only HEAD -- wsi-viewer/Slides/
git archive --format=zip --prefix=WSI-Hive/ -o WSI-Hive-source.zip "HEAD^{tree}"
```

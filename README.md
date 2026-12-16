# WSI Hive

WSI Hive lets UHN patients and caregivers view whole-slide images from a USB drive without an internet connection. The main app uses Electron and React. OpenSeadragon handles zooming and panning, and OpenSlide runs in WebAssembly workers to decode the visible part of each slide.

## Run locally

Start in the repository root with Node.js 22 and npm installed.

```sh
cd wsi-viewer
npm ci
npm run dev
```

After setup, run `npm run dev` or `npm start` from `wsi-viewer/`.

No slides are included. Put a de-identified test slide in [Slides/](wsi-viewer/Slides/), then click **Slides** in the sidebar to rescan. The viewer searches subfolders and ZIP archives for `.svs`, `.ndpi`, `.tif`, `.tiff` and `.gtiff` files. It doesn't support MRXS or encrypted ZIP entries.

To test another directory, click the folder icon beside **Slides** seven times in quick succession, then select **change folder path**. The selection lasts until you close the window. This setting doesn't change what the USB scripts copy.

## Build and check Electron

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Checks TypeScript without writing build output. |
| `npm run build` | Compiles the main process, preload script and renderer into `out/`. |
| `npm run preview` | Runs the last Electron build. |
| `npm run pack` | Builds an unpacked app in `dist/` for the current platform. |
| `npm run dist:win` | Builds the portable Windows x64 executable in `dist/`. |

To check the viewer, open a test slide, zoom in and drag the image. Repeat with a zipped slide. Quit and reopen the app. Neither slide should reopen automatically.

## Prepare a USB drive

**Check `Slides/` before you build.** The production scripts copy the folder, including labels and other files that don't appear in the viewer. Include only the intended recipient's files. The scripts replace the output directory on each run, so keep originals elsewhere.

USB assembly requires Bash and Python 3.

- On a Mac set up to build both platforms, `npm run dist:usb` builds a universal macOS app and a Windows x64 executable, then assembles the drive folder.
- If you already have both builds in `dist/`, run `npm run usb:assemble` to skip compilation.

Copy the contents of `release/WSI-Hive-USB/` to the root of the drive. Keep `Start Here.html`, `Slides/`, `WSI Hive.app` and `WSI Hive.exe` together.

### Universal bundle

For separate Windows, macOS and Linux launchers, run `npm run universal:assemble`. It collects prebuilt apps from `dist/` into `release/WSI-Hive-universal/`. The output directory must be empty. Set `UNIVERSAL_OUT` to choose a different path.

This command only copies the placeholder into `Slides/`. Add the slides for the recipient, copy the whole bundle (including the hidden `.wsi-usb/` folder) and test the launchers on each platform.

### Editing the guide

Edit [Start Here.template.html](wsi-viewer/Start%20Here.template.html) and the images in [start-here-assets/](wsi-viewer/start-here-assets/). Run `npm run start-here:embed`, then open `Start Here.html` in a browser. USB assembly regenerates the guide.

## ZIP files and temporary storage

The viewer reads uncompressed ZIP entries directly. For deflated entries, it waits until you open the slide to extract it. That can take several gigabytes of temporary space. The production USB scripts avoid this by storing slide entries without compression.

WSI Hive creates a `session-*` folder under `.wsi-hive-data/` beside the app. If it can't write there, it falls back to the computer's cache. A crash, a locked file or an unplugged drive can interrupt cleanup on quit. Close the app before deleting leftover sessions.

- `WSI_HIVE_FORCE_PORTABLE_CACHE=1` requires a writable cache on the drive.
- `WSI_HIVE_FORCE_PORTABLE_CACHE=0` tries the computer's cache first.
- `WSI_HIVE_CACHE_ROOT` takes precedence when it points to a writable directory.

These settings apply only to the app's cache. Electron keeps the viewer session in memory, but Chromium can leave files in `electron-profile/`. The operating system and portable launcher may also write temporary files to the computer.

## Where to make changes

- [src/main/](wsi-viewer/src/main/) handles the Electron window, slide discovery, ZIP access and file requests. Start with [scan-slides.ts](wsi-viewer/src/main/scan-slides.ts) if a slide is missing from the list.
- [src/preload/](wsi-viewer/src/preload/) exposes `window.wsiApi` to React. [src/shared/](wsi-viewer/src/shared/) contains the slide types, metadata parsing and byte-range helpers.
- [App.tsx](wsi-viewer/src/renderer/App.tsx) manages the sidebar, dialogs and slide selection. [WsiOsdView.tsx](wsi-viewer/src/renderer/components/WsiOsdView.tsx) mounts OpenSeadragon and the [tile source](wsi-viewer/src/renderer/lib/openslide-tilesource.ts) requests image regions from OpenSlide.
- The build scripts in [scripts/](wsi-viewer/scripts/) prepare the guide, slide archives and USB bundles. The launchers live in [packaging/](wsi-viewer/packaging/).

## Other desktop builds

[Tauri](wsi-viewer/src-tauri/src/) and [Electrobun](wsi-viewer/src/electrobun/) share the React viewer. Each requires its own toolchain.

| Target | Development | Build | Distribution |
| --- | --- | --- | --- |
| Tauri | `npm run tauri:dev` | `npm run tauri:build` | The Windows bundle uses an installer. |
| Electrobun | `npm run electrobun:dev` | `npm run electrobun:build` | Build on each target OS. |

## Share the source

Run this from the repository root to export the committed files without Git history. Check that `git ls-files wsi-viewer/Slides` lists only `PUT-SLIDES-HERE.txt` before sharing the ZIP.

```sh
git archive --format=zip --prefix=WSI-Hive/ -o WSI-Hive-source.zip HEAD
```

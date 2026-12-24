# Publishing Paperplane TO

[Play the browser game](https://alex-unnippillil.github.io/paperplaneTO/) · [Deployment runs](https://github.com/Alex-Unnippillil/paperplaneTO/actions) · [Publishing branch](https://github.com/Alex-Unnippillil/paperplaneTO/tree/gh-pages)

GitHub Pages serves the root of `gh-pages`. The site contains the WebGL game, its map data and notices. It needs no application server, environment variables or API key. The C++ Unreal project and the Windows packaging instructions stay on `main`.

## Preview and verify a release

Use Node.js 24 with the checked-in lockfile. From the repository root, run

```sh
cd Web
npm ci
npm test
npm run pages
python -m http.server 8000 --bind 127.0.0.1 --directory ../Releases/Pages
```

Open [the preview](http://127.0.0.1:8000/). The output directory is generated from scratch on each run. Keep custom files elsewhere. The page uses relative URLs so the same build loads under the repository subpath.

- On a cold visit, check that the skyline progress screen reaches 100% and the flight menu appears without a folder prompt.
- Press Enter, boost with Space, pause with P and jump to the Islands with 2. Switch to High with Q if necessary. Fly toward the tower and change the weather with Y.
- Test a jump to Scarborough Centre with 9 and a quick return to Harbourfront with 1. Verify ground coverage during the transition. Small objects fade in as cells finish.
- In the browser network panel, test a blocked high-resolution JPEG. Existing aerial images should remain in place. A repeatedly failed required map download should show a retry button.
- Press B and fly straight through the first star. Pause and resume. Restart with R, then switch to G. Alternate Z and X for two rolls and press C for a loop. Check that the multiplier increases. Hold Shift to brake. N toggles the camera.
- Press 0 for the Financial District. Check that the caption reads Bay Street, including while you pass Wellington. Look for the Wellington St W sign. Climb above 120 m and confirm that the caption clears. Use Q to compare graphics presets and R to restart. Watch for crosswalks, lit signals, street trees and lobby glazing. Block a Close or Survey WebP request and check that the base map still renders. Jump to a distant district while a tile is in flight.
- Check both touch and mouse input. Use V during flight to display the frame counter. Measure hardware frame times separately from download speed.

## Check water coverage in WebGL

The optional browser test samples 160 frames across two headings and five heights from 1.2 to 1,200 metres. It uses a black clear colour to expose uncovered lake pixels. Shadows, city geometry and reflections are disabled to isolate the sky and lake. It also checks for shader and WebGL errors. Run the following in `Web` to install Playwright locally for this test and launch it with Chromium.

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run test:water
```

To use an existing Chromium installation, pass the executable path after `npm run test:water --`. This test checks coverage on software WebGL. For the complete effect, launch Harbour dash and fly towards downtown in Clear and Rain. Check the reflection along the banks while rolling past the Islands. Measure frame times separately on target hardware.

## Check the harbour in a browser

1. Press **I** and hold **E** without steering. The first letter should leave the glider as the rings align. Press **O** while the letter is flying. The countdown and ferry should stop together.
2. Drag to orbit, zoom in, hide the glider and choose **Save PNG**. Check that the image contains no interface. Press **O** to return and check that the delivery advances exactly once. Press **R** and check for a fresh 90 seconds and three letters to deliver.
3. Press **L** to start the runway pass. Check the moving turboprop and switch to dusk for the runway lights. Use **0** to return to the Financial District and inspect nearby traffic. Repeat in the other quality setting with **Q**.
4. On a phone, use the envelope button for deliveries and the pause menu for photo mode. Check that the steering buttons are clear of the delivery hint in both orientations.

## Publish changes

Commit the source changes and rebuilt `Play.html` to `main`. From `Web` on a computer with Git push access to the repository's `origin`, run

```sh
npm run deploy
```

This runs the Pages build and its asset tests, stages only the generated site in a temporary Git index, and pushes a fast-forward commit to `gh-pages`. It does not check out that branch or change your normal index. Run `node publish.mjs --dry-run` after building to inspect the site tree without a push. If another publisher updates the branch first, Git rejects the conflicting push. Review the newer release before publishing again.

GitHub starts its Pages deployment when `gh-pages` changes. A push to `main` alone does not republish the live game. Check the Pages run and open the public URL in a fresh browser window. If the source setting changes, restore **Settings → Pages → Deploy from a branch → gh-pages → / (root)**. Keep `.nojekyll` at the publishing root.

## Loading and recovery

The build writes a compact archive containing the local street geometry and all the original collision footprints. It reuses the permanent skyline, compresses the remaining raw layers and creates smaller survey texture levels for launch. The asset test compares the generated local mesh and building records for each of the 731 cells against the source archive. Asset names include a content digest. The browser checks download lengths and, where Web Crypto is available, the digest before decoding data.

Up to four map requests run together. Geometry workers can start when the terrain and skyline arrive. The optional original photographs load one at a time in High after the local detail queue settles. Performance mode skips new large photograph requests. Switching back to Performance retains photographs that have already loaded.

The 73 Survey panels and 52 Close panels add about 64.2 MB and 45.2 MB respectively to the complete site. They are outside the launch set. The first frame uses the base map. The renderer requests at most two nearby tiles concurrently, uploads at most one per frame and blends adjacent images over the base. It releases old textures and decoded bitmaps on eviction. High retains up to nine full Survey tiles and two Close tiles. Performance retains up to four Survey tiles at half width and height, and one Close panel at three-quarter dimensions. The close pass starts below 165 m over terrain on High or 120 m on Performance. Its textures fade out on ascent, then release after another 24 m to avoid repeated downloads near the threshold. Both use the same files on the wire. Browsers indicating a data saver preference skip this extra layer.

The separate offline `Play.html` reads the original files in `Content/City`, including `Detail` when present. The single-file offline build omits the optional tiles to keep the page smaller. For a single-file offline copy, run `npm run build -- --offline` and open `Releases/PaperplaneTO.html` from the repository root.

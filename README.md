# Paperplane TO

Fly a folded paper glider from Toronto Harbour past the CN Tower. Beat your time through 14 orange gates or launch from nine spots across the city in free flight.

**[Download the playable repository](https://github.com/Alex-Unnippillil/paperplaneTO/archive/refs/heads/main.zip)** · [Unreal Windows build instructions](Docs/Unreal.md) · [Map credits](NOTICE.md)

## Waterfront update · 0.2

Try **2** for the Islands, then bank left toward Billy Bishop Airport. The new aerial layer covers both runways, the marina and the island beaches. Seven structures that covered open water have been removed. The rebuilt map includes 69 pier segments and 102,043 representative tree sites. Press **Q** to compare the two browser graphics settings in the same location.

**Upgrading an existing checkout** requires a fresh Unreal bake. The old downtown-only mesh packages cannot supply the new streaming system. For browser play, extract the whole update and keep its new **Content/City** folder together.

## Play on a desktop

1. Extract the entire ZIP. Open **Play.html** in Chrome or Edge with WebGL 2 and hardware acceleration enabled.
2. Click **Select Content / City folder** and choose the extracted project's **Content/City** folder. The browser reads the map locally. No data is uploaded. The game works offline.
3. Press **Enter** to start. Leave the controls neutral for about 11 seconds to clear the first ring. As you pass through it, bank slightly right to clear the CN Tower on its east side. Press **F** to explore without a timer objective.

If you have a standalone copy of **PaperplaneTO.html**, open it directly. It already includes the map.

| Browser controls | Action |
| --- | --- |
| W / S or ↑ / ↓ | Climb / dive |
| A / D or ← / → | Bank and turn |
| Space | Boost. Release to recharge |
| P or Esc | Pause and resume |
| R / M | Restart / return to menu |
| F | Switch between free flight and the course |
| 1–9 | Start free flight in another district |
| T | Change between late sun, daylight and dusk |
| Q | Toggle high detail and performance mode |
| V / H | Toggle the frame counter / flight instruments |

Each gate refills your boost and sets a checkpoint. A collision adds three seconds and sends you back to the last checkpoint on the course. If your browser permits local storage, the game saves your best time on this device.

| 1–3 | 4–6 | 7–9 |
| --- | --- | --- |
| 1 Harbourfront | 4 High Park | 7 Humber Bay |
| 2 Toronto Islands | 5 Scarborough Bluffs | 8 Rosedale |
| 3 Yorkville | 6 North York | 9 Scarborough Centre |

## Two builds share the Toronto map

**Play.html** is the ready-to-run WebGL edition, built with Three.js. There is no game server, online tile subscription or API key. It includes a chase camera, keyboard and touch controls, a moving lake surface, time trials and free flight. Lower detail reduces the streaming radius, disables dynamic shadows and caps rendering resolution. Large district changes can take a moment while the browser builds new tiles.

**PaperplaneTO.uproject** contains the Unreal Engine 5.9 C++ game and an asset-baking commandlet. Windows packaging requires a local Unreal installation and Windows C++ toolchain. The project requests DirectX 12, SM6, Nanite batches across all 731 mapped cells, Lumen GI and hit lighting for reflections, Virtual Shadow Maps and TSR. No Unreal executable is included. The Windows build and GPU performance have yet to be verified. The WebGL renderer is independent of Unreal.

From PowerShell on a configured Windows build machine, run the following command at the project root.

```powershell
.\Build-Windows.ps1 -Configuration Development -SmokeTest
```

See [building, controls and profiling](Docs/Unreal.md) for prerequisites, expected package layout, the commandlet and the 4K/60 test plan. A 16.67 ms frame is the target. The browser frame counter cannot establish Unreal performance.

## Map fidelity

The game uses a local metric coordinate system centred near the CN Tower. One metre in the map is 100 Unreal units. The city data spans about 636 km² of mapped land, including the islands. The glider is deliberately oversized for visibility and uses arcade flight physics.

- 731 one-kilometre tile positions contain 483,679 extruded building sections. Individual towers can contain several sections. The packer replaces approximate landmark outlines with 20,297 triangles from the City’s CN Tower, Rogers Centre and City Hall models.
- Roof and podium geometry comes from 301 detailed high-rise models. Most low-rise buildings have simplified roofs. Window patterns and glass colours are generated. The game has no building interiors, moving traffic or street-level photogrammetry.
- The City’s LiDAR terrain is resampled at 32 m. Detailed aerial coverage spans 6.2 × 5 km downtown. A new 8192 × 6400 layer covers 4.608 × 3.584 km around Billy Bishop Airport and the Islands. A lower-resolution layer covers the wider area. The aerial photography can show shadows, cars or displaced roofs from its capture date.
- Road widths, cliff edges and some collision shapes are approximate. The city boundary limits the coverage. This is a playable geographic model with known gaps in visual fidelity and no survey-grade accuracy guarantee.

## Keeping the city in view

The Unreal project requests cells within 7.9 km, also looking up to 1.25 km ahead. It retains loaded cells out to 9.7 km. Terrain, buildings, tree crowns and transport surfaces share the same tile origin. The flight camera retracts at obstructions. Run the packaged game with `-PaperPerformance` for a less expensive Lumen configuration.

In the browser, the permanent layer holds 626,146 land polygons and 18,690 building sections with their real footprints. It includes buildings at least 18 m tall plus the island grid. A worker prepares smaller buildings and surface overlays before they become visible. The shader fades those meshes over the last 850 m in High and 650 m in Performance. The shorter-range meshes use a separate unloading distance to avoid repeatedly rebuilding scenery during turns.

The first launch needs more memory and preparation time. The browser scales its textures on touch devices and software renderers. Software rendering can be very slow. The game can still show changes in fine detail, especially on a district jump or a slow device. The trees are illustrative and have no collision volume. The camera, nose, keel and wings test against terrain, building footprints and simplified landmark volumes.

## Build and test the browser edition

Use Node.js 24 and npm. The following commands rebuild the browser executable and a self-contained copy in **Releases/PaperplaneTO.html**.

```sh
cd Web
npm ci
npm run build
npm test
npm run build -- --offline
```

To skip the folder chooser during development, run the command below from the repository root and visit [the local game](http://127.0.0.1:8000/Play.html).

```sh
python -m http.server 8000 --bind 127.0.0.1
```

The JavaScript and [portable C++ tests](Tests/NativeFlight.cpp) independently decode all the tiles and steer the glider through the circuit. Both passed all 14 gates with no collision on this map. The [continuity checks](Web/continuity.mjs) compare the permanent layer against the source tiles, test sloped sites, exercise the camera and wing probes, and verify the loading margins and district changes. The C++ test exercises shared flight and geometry code outside Unreal. A Chromium smoke test covered loading, starting a flight, bank and boost, pause, jumping to Scarborough Bluffs, lighting changes and the finish screen.

## Rebuild Toronto

All packed data ships in **Content/City**. To regenerate it, follow the [ground](Docs/Ground.md) and [building](Docs/Buildings.md) guides, including the packing commands. The three **Toronto.*.bin** files form a single indexed archive and belong together. Run `python Tools/orthos.py` from the repository root with pyproj, curl and the GDAL command line utilities to reproject the aerial imagery. Regenerate the tree layer using the ground guide. Rebuild the web edition to refresh **Horizon.bin** and its embedded route. Bake the Unreal assets after changing the map.

Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/).

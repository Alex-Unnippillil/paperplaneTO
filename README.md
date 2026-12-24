# Paperplane TO

Fly a folded paper glider from Toronto Harbour past the CN Tower. Beat your time through 14 orange gates or launch from nine spots across the city in free flight.

**[Download the playable repository](https://github.com/Alex-Unnippillil/paperplaneTO/archive/refs/heads/main.zip)** · [Unreal Windows build instructions](Docs/Unreal.md) · [Map credits](NOTICE.md)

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

**PaperplaneTO.uproject** contains the Unreal Engine 5.9 C++ game and an asset-baking commandlet. Windows packaging requires a local Unreal installation and Windows C++ toolchain. The project requests DirectX 12, SM6, Nanite building batches around downtown, Lumen, Virtual Shadow Maps and TSR. No Unreal executable is included. The Windows build and GPU performance have yet to be verified. The WebGL renderer is independent of Unreal.

From PowerShell on a configured Windows build machine, run the following command at the project root.

```powershell
.\Build-Windows.ps1 -Configuration Development -SmokeTest
```

See [building, controls and profiling](Docs/Unreal.md) for prerequisites, expected package layout, the commandlet and the 4K/60 test plan. A 16.67 ms frame is the target. The browser frame counter cannot establish Unreal performance.

## Map fidelity

The game uses a local metric coordinate system centred near the CN Tower. One metre in the map is 100 Unreal units. The city data spans about 636 km² of mapped land, including the islands. The glider is deliberately oversized for visibility and uses arcade flight physics.

- 731 one-kilometre tile positions contain 484,044 extruded building sections. Individual towers can contain several sections. The packer replaces approximate landmark outlines with 20,297 triangles from the City’s CN Tower, Rogers Centre and City Hall models.
- Roof and podium geometry comes from 301 detailed high-rise models. Most low-rise buildings have simplified roofs. Window patterns and glass colours are generated. The game has no building interiors, moving traffic or street-level photogrammetry.
- The City’s LiDAR terrain is resampled at 32 m. Detailed aerial coverage spans 6.2 × 5 km downtown. A lower-resolution layer covers the wider area. The aerial photography can show shadows, cars or displaced roofs from its capture date.
- Road widths, cliff edges and some collision shapes are approximate. The city boundary limits the coverage. This is a playable geographic model with known gaps in visual fidelity and no survey-grade accuracy guarantee.

## Build and test the browser edition

Use Node.js 24 and npm. The following commands rebuild the browser executable and a self-contained copy in **Releases/PaperplaneTO.html**.

```sh
cd Web
npm ci
npm test
npm run build
npm run build -- --offline
```

To skip the folder chooser during development, run the command below from the repository root and visit [the local game](http://127.0.0.1:8000/Play.html).

```sh
python -m http.server 8000 --bind 127.0.0.1
```

The JavaScript and [portable C++ tests](Tests/NativeFlight.cpp) independently decode all the tiles and steer the glider through the circuit. Both passed all 14 gates with no collision on this map. The C++ test exercises shared flight and geometry code outside Unreal. A Chromium smoke test covered loading, starting a flight, bank and boost, pause, jumping to Scarborough Bluffs, lighting changes and the finish screen.

## Rebuild Toronto

All packed data ships in **Content/City**. To regenerate it, follow the [ground](Docs/Ground.md) and [building](Docs/Buildings.md) guides, including the packing commands. The three **Toronto.*.bin** files form a single indexed archive and belong together. Run `python Tools/orthos.py` from the repository root with pyproj, curl and the GDAL command line utilities to reproject the aerial imagery. Rebuild the web edition and bake Unreal assets after changing the map.

Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/).

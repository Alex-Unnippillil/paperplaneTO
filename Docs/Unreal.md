# Flying in Unreal Engine 5.9

This project targets single-player Windows x64. The game constructs its scene when you press Play. The starting map is Unreal's empty Entry level. The editor viewport stays empty before play.

## Build on Windows

Install the release version of [Unreal Engine 5.9](https://www.unrealengine.com/download) with Windows support and its [C++ toolchain](https://dev.epicgames.com/documentation/en-us/unreal-engine/setting-up-visual-studio-development-environment-for-cplusplus-projects-in-unreal-engine). Use Visual Studio 2026 with Game development with C++, MSVC and a compatible Windows SDK. Check out the full repository including the images and binary map data. Use an SSD with room for the engine, shader cache, generated assets and packaged output. Close the Unreal editor before running the script.

Run from a PowerShell prompt in the repository root.

```powershell
.\Build-Windows.ps1 -Configuration Development -SmokeTest
.\Releases\Windows\PaperplaneTO.exe
```

The script looks for UE_ROOT, then the standard Launcher installation and the UE 5.9 registry entry. For a custom installation or build, pass the engine root containing the Engine subdirectory.

```powershell
.\Build-Windows.ps1 -EngineDirectory "D:\Epic\UE_5.9" -BakeOnly
```

After a successful bake, open PaperplaneTO.uproject and press Play. The script preserves earlier generated content under Saved/Bakes before creating a fresh Content/TOBaked folder. These generated assets are local and can be rebuilt. Run the bake again whenever the data or material code changes. For a distributable directory, use the following command and keep the entire Releases/Windows folder together.

```powershell
.\Build-Windows.ps1 -Configuration Shipping -SmokeTest
```

**Validation status.** The portable C++ tests exercised the actual data, flight model and collisions on Linux. The editor module, cooker and Windows game require Unreal Engine and a Windows SDK. This source checkout does not include a precompiled Windows game. A standalone shader syntax check does not validate Unreal's generated shader permutations.

## Flight controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Launch or replay | Enter | Bottom face button |
| Bank left and right | A / D or arrows | Left stick X |
| Climb / dive | W / S or arrows | Left stick Y |
| Boost | Space | Right trigger or bottom face button |
| Restart current mode | R | Left face button |
| Switch between circuit and free flight | F | Top face button |
| Jump to a district in free flight | 1–9 | Keyboard |
| Cycle weather | Y | D-pad right |
| Pause / resume | P | Menu |
| Quit packaged game | Esc | Keyboard |

The circuit starts over the harbour, pointing toward the first orange hoop. Fly inside the scoring radius of each gate in order. Release boost to recharge. Passing a gate refills your boost. A collision costs three seconds and returns you to the previous gate. The fastest finished circuit is saved under the project's Saved directory. Free flight resets to the chosen launch point after a collision.

The number keys select Harbourfront, Toronto Islands, Yorkville, High Park, Scarborough Bluffs, North York, Humber Bay, Rosedale and Scarborough Centre in order. These locations and the gate coordinates are editable in Content/City/Route.json.

### Weather and the waterfront

Press **Y** to cycle through **Auto → Clear → Mist → Rain → Storm → Auto**. Auto begins with 20 seconds of clear flight. Mist peaks near 50 seconds, rain arrives by 85 seconds and the storm peaks near 105 seconds. Conditions ease back to clear by 170 seconds. The cycle repeats every three minutes of flight. Selecting Auto restarts the forecast. Pausing freezes the effects. Weather leaves steering, scoring and collision rules unchanged.

Try **1** for Harbourfront, **2** for the Islands or **4** for High Park. Switch from Storm to Clear and watch the reflections settle as the rain stops. Roads, runways, decks and roofs dry more slowly. The forecast is simulated locally.

## Rendering and flight stability

**Rebake after upgrading.** Run the Windows build script once before inspecting this revision in the editor. It regenerates the city and rain materials and every city tile. The previous nine-cell building bake is incompatible. The script compares the number of generated city packages with the tile count in `Content/City/Toronto.json`. It stops before cooking on a mismatch. The expanded bake takes more disk space and build time.

### Geometry and streaming

The local world uses metres east and north of the CN Tower reference and metres above lake level. UE X points north, Y east and Z up. One metre maps to 100 Unreal units.

- Each 1 km cell has one [Nanite mesh](https://dev.epicgames.com/documentation/unreal-engine/nanite-virtualized-geometry-in-unreal-engine) containing structures, land, shoreline, transport surfaces and sampled tree crowns. The 731 source cells are baked on Windows. Geometry uses a common 0.5 cm quantization grid, kilometre-aligned origins and full-precision source UVs. The mesh requests a 32 KB minimum residency target. Nanite controls cluster detail once a cell loads.
- On launch and district changes, the game prioritizes nearby cells and fades in after geometry within 3.5 km and local collision data are available. Distant requests continue during flight. The renderer keeps up to eight asynchronous requests in flight and prioritizes nearby completions. A cached queue is rebuilt after 80 m of horizontal travel, a 160 m change in the projected flight vector, or a respawn. A jump cancels obsolete loads outside the retention radius. The game registers at most three batches per tick during initial loading and two in flight. Registration and retirement share a soft budget of 3 ms during loading and 1.5 ms in flight, with at most four retirements per tick. A single registration or destruction can exceed the budget. It requests geometry within 7.9 km of the glider or a point up to 1.25 km ahead. Loaded meshes remain until their centres are more than 9.7 km away. This overlap limits repeated unloading during turns. A permanent coarse terrain layer covers the horizon.
- The CPU loads a smaller set of building footprints for collision checks. On baked builds it skips generating duplicate render buffers. Each tile has a 16 × 16 spatial lookup grid. The glider tests its nose, keel, centre and wingtips at short intervals. The camera checks the interpolated path after damping and pulls in when blocked. The glider hides at very close camera distances.
- Walls extend one metre below the lowest sampled corner. Shoreline skirts close exposed edges below lake level. The docks have raised timber decks and sides. Trees are decorative approximations of mapped canopy, without individual collision volumes. The CN Tower and stadium use simplified collision volumes. Thin obstacles, steep slopes, irregular rooftops and camera transitions still warrant inspection.
- For troubleshooting, `-SkipBlocks` builds the materials alone and uses the procedural renderer at shorter range. This omits the baked canopy and Nanite. Use the full bake for visual evaluation.

### Lighting and imagery

The project requests DX12, SM6, TSR at a 67% internal resolution baseline, Virtual Shadow Maps, Lumen GI and hardware ray tracing where supported. The camera requests [Lumen](https://dev.epicgames.com/documentation/unreal-engine/lumen-global-illumination-and-reflections-in-unreal-engine) hit lighting for reflections with a 650 m scene view distance and 460 m maximum trace distance. The material blends regional, downtown and Islands imagery with 95 m of overlap at the edges of the detailed panel. The airport surface preserves photographed runway markings. Smooth distance filtering reduces shimmer from window frames, road paint and small waves. The building facades are procedural. The photography can contain shadows and displaced roofs.

The sky uses atmospheric scattering, changing sunlight and skylight intensity, exponential height fog and a 220 m near-camera volumetric fog region. Sky updates are limited to ten per second during changes. A single translucent mesh draws up to 1,792 wind-driven rain streaks. Streaks wrap outside their visible range and taper with distance. Scene depth hides them behind solid surfaces. Rain does not simulate collisions with every rooftop.

All city cells share one dynamic material. Tree crowns use local coordinates, individual wind phases, animated leaf normals, dappled colour and a wet surface response. Distant canopies lose leaf detail gradually. The geometry stays fixed, so leaf motion does not deform the building and terrain meshes in the same Nanite batch.

The harbour uses an opaque lit water surface. Crossed swell, wind chop, small waves and rain rings perturb the reflection normals at different viewing distances. The source water polygons and lake plane share world-space wave coordinates. The water material uses roughly 2% normal-incidence reflectance. The project requests a 460 m ray tracing culling radius to keep nearby offscreen geometry available for reflections. Distant reflections can still lose detail as screen coverage and Lumen scene coverage change.

Compare the normal launch with a lighter lighting profile on the same flight path.

```powershell
.\Releases\Windows\PaperplaneTO.exe -PaperPerformance
```

This profile uses Lumen Surface Cache lighting, 350 m scene view distance, 240 m trace distance and lower reflection quality. It keeps height fog, disables volumetric fog and limits rain to 768 streaks. The values are requests. Scalability, hardware and ray tracing culling affect actual coverage. The game does not require frame generation.

## Tests

Use a C++20 compiler with zlib development headers on Linux. Run from the repository root.

```bash
g++ -std=c++20 -O2 -Wall -Wextra -Wpedantic -Werror Tests/NativeFlight.cpp -lz -o /tmp/pto-test
/tmp/pto-test
g++ -std=c++20 -O2 -Wall -Wextra -Wpedantic -Werror Tests/StreamPlan.cpp -o /tmp/pto-stream
/tmp/pto-stream
```

The flight test builds every mesh input and compares it to the collision-only decode. It checks camera retraction, wing contacts, canopy grouping, shoreline closure panels, dock heights, roof clearances and runway UVs. It exercises two full weather cycles, preset transitions, drying, rain projection and tree UV bounds. It also tests all launch points and steers the flight model around the circuit. The streaming test checks which cells stay in range while flying at 88 m/s, turning back and switching districts. These tests run without the editor or a graphics device.

The Windows script's `-SmokeTest` starts the packaged game in Storm mode. It requires both materials, a populated rain buffer, a new per-run receipt after two seconds of simulated flight, at least two active tiles, no crash and more than 55 metres of movement. Use `-Headless` with `-SmokeTest` only for a CPU-only startup check. That option disables rendering. A successful launch still requires visual inspection of the skyline, water, terrain seams, gate visibility and camera.

To profile the 4K/60 target, use the Development build, a 3840 × 2160 desktop and a supported DX12 GPU. Disable caps while measuring. In the console, enter one command at a time.

```text
r.SetRes 3840x2160wf
r.VSync 0
t.MaxFPS 0
r.ScreenPercentage 67
stat unit
stat unitgraph
stat gpu
```

Check a cold launch, the harbour approach, downtown turns and district jumps. Repeat the same route in Clear and Storm. Check streak visibility in front of glass, leaf shimmer at High Park and the stability of the reflected skyline while banking. Press **2** to start over the Islands. Circle Billy Bishop Airport at 300 m, descend along the shoreline, then bank past the marina. Look for water crossing the airfield, disappearing docks, suspended walls and tile seams. Hold boost toward downtown and repeat the turn near a building corner. Use the editor’s Nanite visualization and Lumen Scene view to inspect coverage. A 60 fps frame has 16.67 ms. Inspect long frames with [Unreal Insights](https://dev.epicgames.com/documentation/en-us/unreal-engine/trace-quick-start-guide-in-unreal-engine). Verification on an RTX 5080 remains outstanding.

Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/). See [the project notice](../NOTICE.md) for the source details.

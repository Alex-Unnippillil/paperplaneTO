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
| Pause / resume | P | Menu |
| Quit packaged game | Esc | Keyboard |

The circuit starts over the harbour, pointing toward the first orange hoop. Fly inside the scoring radius of each gate in order. Release boost to recharge. Passing a gate refills your boost. A collision costs three seconds and returns you to the previous gate. The fastest finished circuit is saved under the project's Saved directory. Free flight resets to the chosen launch point after a collision.

The number keys select Harbourfront, Toronto Islands, Yorkville, High Park, Scarborough Bluffs, North York, Humber Bay, Rosedale and Scarborough Centre in order. These locations and the gate coordinates are editable in Content/City/Route.json.

## How it works

- The local world is measured in metres east and north of the CN Tower reference and metres above lake level. UE X points north, Y east and Z up. The renderer converts metres to centimetres. The glider is an oversized, controllable paper aircraft with an arcade lift model. It uses short simulation steps, banking, a climb penalty, downhill speed recovery and a rechargeable boost.
- The editor commandlet creates a two-sided material with aerial imagery, procedural glazing, animated water normals and emissive route markers. The central nine 1 km grid positions are candidates for [Nanite](https://dev.epicgames.com/documentation/en-us/unreal-engine/nanite-virtualized-geometry-in-unreal-engine) building batches. Empty cells are skipped. The `-SkipBlocks` switch keeps the generated material and uses procedural geometry everywhere to isolate static mesh bake problems.
- The runtime reads the compressed city archive, with up to three background tile jobs and at most one completed tile upload per tick. Tiles enter within 3.9 km and leave beyond 4.3 km. Nearby data loads before movement resumes. Flight uses its own footprint and elevation collision checks. A 16 × 16 lookup grid per tile keeps these checks local. The CN Tower and stadium use simplified collision volumes. Glass, lit windows, roof finishes, road widths and props are illustrative. Aerial imagery can contain baked shadows or roof displacement.
- The configuration requests DirectX 12, SM6, TSR, Virtual Shadow Maps, Lumen GI and reflections, hardware ray tracing where supported, and a 67% internal resolution baseline. Individual procedural meshes and Nanite batches have different ray tracing and distance field support. The quality and cost of these settings need measurement on the target GPU.

## Tests

Use a C++20 compiler with zlib development headers on Linux. Run from the repository root.

```bash
g++ -std=c++20 -O2 -Wall -Wextra -Wpedantic -Werror Tests/NativeFlight.cpp -lz -o /tmp/pto-test
/tmp/pto-test
```

The test decodes every city tile, checks mesh indices and finite values, confirms that all launch positions are clear and steers the flight model around the course using simulated inputs. This is a logic and data test. It does not boot the editor or draw frames.

The Windows script's `-SmokeTest` starts the packaged game. It requires a new per-run receipt after two seconds of simulated flight, at least two active tiles, no crash and more than 55 metres of movement. Use `-Headless` with `-SmokeTest` only for a CPU-only startup check. That option disables rendering. A successful launch still requires visual inspection of the skyline, water, terrain seams, gate visibility and camera.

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

Check a cold launch, the harbour approach, downtown turns and district jumps. A 60 fps frame has 16.67 ms. Inspect long frames with [Unreal Insights](https://dev.epicgames.com/documentation/en-us/unreal-engine/trace-quick-start-guide-in-unreal-engine). Verification on an RTX 5080 remains outstanding.

Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/). See [the project notice](../NOTICE.md) for the source details.

# Paperplane TO

Fly a folded paper glider from Toronto Harbour past the CN Tower. Deliver letters to moving ferries, race the waterfront, collect stars, fly aerobatics or explore from eleven free flight launch points.

**[Play in your browser](https://alex-unnippillil.github.io/paperplaneTO/)** · [Publishing guide](Docs/Pages.md) · **[Download the playable repository](https://github.com/Alex-Unnippillil/paperplaneTO/archive/refs/heads/main.zip)** · [Unreal Windows build instructions](Docs/Unreal.md) · [Map credits](NOTICE.md)

## Browser edition · 0.8

[![Paperplane TO title screen with the CN Tower and Rogers Centre](Docs/FlightDeck.png)](https://alex-unnippillil.github.io/paperplaneTO/)

[Open Paperplane TO](https://alex-unnippillil.github.io/paperplaneTO/) in a WebGL 2 browser. Pick a mode on the title screen or use a shortcut. **Controls** opens the flight guide and district selector. The hosted game loads the Toronto data directly. To play without a network connection, use the [offline instructions](#play-offline-on-a-desktop).

| Mode | Start | Goal |
| --- | --- | --- |
| Waterfront run | Enter | Clear all 14 gates as fast as possible. Each one refills boost and saves a checkpoint. |
| Island mail | I | Reach three moving ferries in 90 seconds. Hold **E** to send a letter when the rings line up. |
| Free flight | F, 0–9, L | Explore the skyline and switch districts. Press **0** for a low pass between Financial District towers. |
| Skyline stunts | G | Score 4,000 points in 60 seconds. Alternate rolls and loops within five seconds to build a 5× multiplier. Finish a trick within 50 m of the ground for double points. |
| Harbour dash | B | Collect 12 stars in 75 seconds. The arrow points to the nearest one. Collect them in any order for a full boost refill per star. |

Rolls earn 100 points and loops earn 160 before bonuses. A collision costs three seconds and breaks a stunt combo. Harbour Dash puts you back at your last star. Each mode stores its own best result locally when your browser allows it. To try again press **R**. Press **M** to return to the title screen.

## Fly at street level

Press **0** to start about 18 m above **Bay Street**, looking towards Wellington Street West. Hold **W** to climb as the ground rises. Use **R** to repeat the pass and **N** to switch to the nose camera.

| Bay Street approaching Wellington | King Street West at Bay |
| --- | --- |
| [![The Bay Street caption above the flight instruments](Docs/BayStreet.png)](Docs/BayStreet.png) | [![King Street West with the blue Bay St sign at the lights](Docs/KingStreetWest.png)](Docs/KingStreetWest.png) |

The location pin shows a nearby street when you descend to 105 m above terrain. It uses your heading to hold the same name through intersections. The caption disappears above 120 m or away from mapped roads. **H** hides it with the rest of the instruments. On small screens the name takes the place of the wordmark. At major intersections look for blue signs naming the cross street.

The game downloads 32.4 MB of map data plus the game page before takeoff. The street names work offline from **Streets.bin**. No location permission or geocoding service is needed. Two optional sets of aerial images sharpen selected areas as you approach. The camera's height over terrain controls the extra detail on roads, parks and buildings throughout the city.

| Graphics setting | Local aerial images | Close-up aerial images |
| --- | --- | --- |
| High | Up to nine at 25 cm per pixel | Up to two at 12.5 cm per pixel |
| Performance | Up to four at 50 cm per pixel | One at about 16.7 cm per pixel |

Use **Q** to switch. The extra 52 close-up tiles cover parts of downtown, the airport and selected district starts. The pixel sizes are sample spacings. The original photographs vary in sharpness and date. Where a tile is missing, the game keeps the coarser imagery visible.

## Fly the harbour

| Island mail, approaching the first ferry | Billy Bishop, looking across the apron |
| --- | --- |
| [![The delivery marker ahead of the Hanlan’s Point ferry](Docs/IslandMail.png)](Docs/IslandMail.png) | [![The glider over the aircraft stands with the skyline beyond](Docs/BillyBishop.png)](Docs/BillyBishop.png) |

**Try Island mail.** Press **I**, hold **E** or the envelope button and keep the wings level for your first delivery. Turn towards each new envelope. Stay 18–110 m above the lake and bring the white landing circle into the ferry’s gold ring. Wind, altitude and speed affect the predicted landing. Once you line up, the letter glides to the deck and your boost refills. Deliver to Hanlan’s Point, Centre Island and Ward’s Island in 50 seconds for gold, 65 for silver or within the 90-second limit for bronze.

**Fly runway 08.** Press **L** or pick Billy Bishop in Controls. Look for the turboprop flying touch-and-go circuits, four parked aircraft and a baggage tug. Try dusk for the runway lighting. Three double-ended ferries and nine sailboats cross the harbour with wakes and moving reflections. The boats, aircraft and ground vehicles follow simulated routes and have no collision volumes.

**Take a picture.** Press **O** in flight or pick **Photo mode** while paused. Drag or use the arrow keys to orbit, then use the wheel or **+** and **−** to zoom. Hide the glider for an unobstructed view. **Save PNG** exports the current render without interface elements. Press **O** to resume with the flight clock unchanged.

## City details and performance

| Financial District at street level | Approach from the harbour |
| --- | --- |
| [![Glass towers, sidewalk and transit shelter seen from the plane](Docs/FinancialDistrict.png)](Docs/FinancialDistrict.png) | [![The downtown skyline in daylight](Docs/HarbourApproach.png)](Docs/HarbourApproach.png) |

Both captures show the browser game in daylight on High, with nearby detail tiles loaded.

The browser uses the original 3D faces from 90 building complexes across the city in place of 760 simplified sections. Look for the changes in the stepped roofs, angled glazing and colonnades. Their collision shapes still use the original outlines. Some spaces under overhangs are closed to the glider.

Around Union Station, three animated double-deck trains run along selected portions of the mapped rail network. Sidewalks follow the road geometry, with concrete joints and dropped curbs. Street trees, slatted benches, bins, bus shelters and working signal lights are placed procedurally. Lower passes reveal parked bicycles, hydrants, planters and projecting ledges on nearby buildings. The signal timing is independent of vehicle movement. Shops, lobby doors and plaza paving are visual approximations.

Look down through the open roof at Rogers Centre to see the seats, aisles, diamond and striped outfield. Fly past the CN Tower for deck railings, observation windows and animated lift lighting. The curved City Hall wings have distinct inner glazing and ribbed outer walls. Six downtown tower groups have location-specific finishes. Building shaders add masonry joints, recessed windows, office blinds, shallow interior parallax and rooftop details. These finishes are artistic interpretations.

Sedans, taxis, SUVs and red-and-white buses slow near intersections on the mapped road network. Look for brake lights, rotating wheels and mirrors on nearby vehicles. Road paint, lane arrows, crossings, drains, manhole covers, tire wear and curb edges share the road shader. One extra instanced draw adds close details to at most 56 vehicles. Street placement follows the packed map and nearby geometry is reused as the player crosses tile boundaries. Directions, bus routes, speeds and lane counts are simulated. Vehicles do not follow a live feed or simulate signals and right of way. Vehicles and lights are decorative and have no collision volume. The original simplified stadium collision volume still covers the open bowl.

The sky and lake now share one screen-sized triangle. The shader reconstructs the water intersection per pixel, avoiding the large clipped lake polygons that could leave gaps on a turn. It filters wave detail according to projected size. Radial fog lets the renderer skip permanent city blocks once their contribution is below 1/512. The animated title is capped at 30 Hz and respects reduced motion. Active flight follows the browser refresh rate.

## Harbour weather

| Clear at dusk | Rain at dusk |
| --- | --- |
| [![Toronto skyline reflected in the harbour](Docs/HarbourDusk.png)](Docs/HarbourDusk.png) | [![Rain and fog over the same stretch of water](Docs/HarbourRain.png)](Docs/HarbourRain.png) |

Both images are in-game captures from the WebGL edition, looking north from about 69 metres above the lake.

Press **Y** to cycle through Auto, Clear, Mist, Rain and Storm. Auto runs a three-minute forecast during flight. The first 20 seconds are clear, fog rolls in and a storm peaks around 1:45. The sky clears before the roads dry. Weather is simulated locally and leaves the flight controls and race physics unchanged.

For a low waterfront pass, start in free flight with **1**, circle south over the lake, then turn north towards the tower. In the browser, press **T** twice for dusk and **Y** three times from Auto for rain. Try **2** to skim the Islands or **4** for the tree canopy in High Park.

**Upgrading an existing checkout** requires a fresh Unreal bake for both the city and rain materials. Keep the browser's new **Play.html** and **Content/City/Horizon.bin** together. The rebuilt permanent layer includes long highway sections that cross several map cells.

## Play offline on a desktop

1. Extract the entire ZIP. Use the matching **Content/City** folder from this release. Open **Play.html** in Chrome or Edge with WebGL 2 and hardware acceleration enabled.
2. Click **Select Content / City folder** and choose the extracted project's **Content/City** folder. The browser reads the map locally. No data is uploaded. The game works offline.
3. Press **Enter** to start. Leave the controls neutral for about 11 seconds to clear the first ring. As you pass through it, bank slightly right to clear the CN Tower on its east side. Press **F** to explore without a timer objective.

If you have a standalone copy of **PaperplaneTO.html**, open it directly. It already includes the map.

| Browser controls | Action |
| --- | --- |
| W / S or ↑ / ↓ | Climb / dive |
| A / D or ← / → | Bank and turn |
| Space / Shift | Boost / airbrake. Release boost to recharge |
| Z / X | Left / right corkscrew. Each stunt uses one of the five boost segments |
| C | Vertical loop. Leave enough clearance below the flight ceiling |
| N | Toggle chase and nose cameras |
| I / E | Start Island mail / hold to send a letter |
| O | Open photo mode / resume flight |
| L | Fly along runway 08 at Billy Bishop |
| G / B | Skyline stunts / Harbour dash |
| P or Esc | Pause and resume |
| R / M | Restart / return to menu |
| F | Switch between free flight and the course |
| 0 | Fly at street level through the Financial District |
| 1–9 | Start free flight in another district |
| Y | Auto, Clear, Mist, Rain or Storm |
| T | Change between late sun, daylight and dusk |
| Q | Toggle high detail and performance mode |
| V / H | Toggle the frame counter / flight instruments |

On touchscreens, use the on-screen buttons to steer, boost, brake and perform tricks. The default chase view keeps the horizon steady during aerobatics. With reduced motion enabled the nose view also stays level during a roll.

| 1–3 | 4–6 | 7–9 |
| --- | --- | --- |
| 1 Harbourfront | 4 High Park | 7 Humber Bay |
| 2 Toronto Islands | 5 Scarborough Bluffs | 8 Rosedale |
| 3 Yorkville | 6 North York | 9 Scarborough Centre |

## Two builds share the Toronto map

**Play.html** is the ready-to-run WebGL edition, built with Three.js. There is no game server, online tile subscription or API key. It includes a chase camera, keyboard and touch controls, a moving lake surface, time trials and free flight. Lower detail reduces the streaming radius, disables dynamic shadows and caps rendering resolution. The main skyline and ground remain visible while smaller buildings and street details load around the new camera.

**PaperplaneTO.uproject** contains the Unreal Engine 5.9 C++ game and an asset-baking commandlet. Windows packaging requires a local Unreal installation and Windows C++ toolchain. The project requests DirectX 12, SM6, Nanite batches across all 731 mapped cells, Lumen GI and hit lighting for reflections, Virtual Shadow Maps and TSR. No Unreal executable is included. The Windows build and GPU performance have yet to be verified. The WebGL renderer is independent of Unreal.

From PowerShell on a configured Windows build machine, run the following command at the project root.

```powershell
.\Build-Windows.ps1 -Configuration Development -SmokeTest
```

See [building, controls and profiling](Docs/Unreal.md) for prerequisites, expected package layout, the commandlet and the 4K/60 test plan. A 16.67 ms frame is the target. The browser frame counter cannot establish Unreal performance.

## Map fidelity

The game uses a local metric coordinate system centred near the CN Tower. One metre in the map is 100 Unreal units. The city data spans about 636 km² of mapped land, including the islands. The glider is deliberately oversized for visibility and uses arcade flight physics.

- 731 one-kilometre tile positions contain 483,679 extruded building sections. Individual towers can contain several sections. The packer replaces approximate landmark outlines with 20,297 triangles from the City’s CN Tower, Rogers Centre and City Hall models.
- Roof and podium geometry comes from 301 detailed high-rise models. Most low-rise buildings have simplified roofs. Window patterns and glass colours are generated. The window depth is a shader effect. There are no playable building interiors or street-level photogrammetry.
- The City’s LiDAR terrain is resampled at 32 m. Detailed aerial coverage spans 6.2 × 5 km downtown. An 8192 × 6400 layer covers 4.608 × 3.584 km around Billy Bishop Airport and the Islands. A lower-resolution layer covers the wider area. The aerial photography can show shadows, cars or displaced roofs from its capture date.
- Road widths, cliff edges and some collision shapes are approximate. The city boundary limits the coverage. This is a playable geographic model with known gaps in visual fidelity and no survey-grade accuracy guarantee.

## Reflections, weather and foliage

In the browser, a second camera mirrored across lake level renders permanent buildings, landmark models, harbour vessels, piers, shore walls and nearby tree silhouettes. Waves distort the projected image. Reflections weaken with distance and fog, and raindrops create expanding rings near the camera. The reflection pass uses simplified materials and omits the plane, gates and streamed low-rise buildings. Its long edge is capped at 896 pixels in High and 416 in Performance. The cap on refresh rate is 30 and 12 updates per simulated second respectively. Inland areas can skip the pass.

The browser has a base layer of 102,043 instanced trees. Their branches and crowns respond to gusts, wet surfaces and low-angle light. The same cutouts and wind motion feed the shadow shader. In Unreal, the baked tree crowns use animated shading on static Nanite geometry. Lumen traces water reflections. See the [Unreal notes](Docs/Unreal.md) for the native budget and coverage limits.

## Keeping the city in view

The Unreal project requests cells within 7.9 km, also looking up to 1.25 km ahead. It retains loaded cells out to 9.7 km. Terrain, buildings, tree crowns and transport surfaces share the same tile origin. The flight camera retracts at obstructions. Run the packaged game with `-PaperPerformance` for a less expensive Lumen configuration.

In the browser, the permanent layer holds 626,146 land polygons and 18,690 building sections with their real footprints. It includes buildings at least 18 m tall, the island grid and 2,322 highway sections. The browser predicts up to nine seconds of travel while keeping coverage in every direction. A worker prepares geometry, normals and bounds. Each draw installs one or two cells with a soft 2 MiB budget. A missing or stalled worker falls back to small batches on the main thread. The detail radius expands only as nearby tiles finish. The shader fades those meshes over the last 850 m in High and 650 m in Performance. The shorter-range meshes use a separate unloading distance to avoid repeatedly rebuilding scenery during turns.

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

The JavaScript and [portable C++ tests](Tests/NativeFlight.cpp) independently decode all the tiles and steer the glider through the circuit. Both passed all 14 gates with no collision on this map. The [continuity checks](Web/continuity.mjs) compare the permanent layer against the source tiles, test sloped sites, exercise the camera and wing probes, and verify the loading margins and district changes. The [weather tests](Web/weather-test.mjs) cover the repeating forecast, fog density, drying, rain visibility and the reflected camera at multiple heights and bank angles. The [streaming test](Tests/StreamPlan.cpp) checks queue reuse, coverage, rapid turns and resets. The C++ tests exercise shared game code outside Unreal. A Chromium smoke test covered loading, starting a flight, bank and boost, pause, jumping to Scarborough Bluffs, lighting changes and the finish screen.

For a hosted build, run `npm run pages` from `Web`. The [Pages guide](Docs/Pages.md) covers the optional WebGL water test and explains local preview, the separate publishing branch and repeat deployments. [Download tests](Web/download-test.mjs) exercise retries and corrupt responses. [Collision tests](Web/collision-test.mjs) cover camera sweeps and tile boundaries. The browser suite also checks the [aerial tile cache](Web/survey-test.mjs), [downtown models](Web/structures-test.mjs), [rail corridor](Web/rail-test.mjs) and [street furniture](Web/furniture-test.mjs).

## Rebuild Toronto

All packed data ships in **Content/City**. To regenerate it, follow the [ground](Docs/Ground.md) and [building](Docs/Buildings.md) guides, including the packing commands. The three **Toronto.*.bin** files form a single indexed archive and belong together. Run `python Tools/orthos.py` from the repository root with pyproj, curl and the GDAL command line utilities to reproject the aerial imagery. Regenerate the tree layer using the ground guide. Rebuild the web edition to refresh **Horizon.bin** and its embedded route. Bake the Unreal assets after changing the map.

Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/).

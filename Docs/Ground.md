# Toronto terrain and ground vectors

Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/).

## Geography

The flight origin is latitude 43.642566° N, longitude 79.387057° W. Plan coordinates are metres east and grid north of (630090.916737, 4833438.603139) in WGS 84 / UTM 17N (EPSG 32617). The local metric grid preserves neighbourhood scale, with the usual small projection distortions. Coordinates are rounded to 0.1 m for transport. That precision does not imply decimetre survey accuracy.

| Source | Use | Snapshot or observation |
|---|---|---|
| [Triangular Irregular Network](https://open.toronto.ca/dataset/triangular-irregular-network-tin/) | 2,628,358 triangles from a 2.5 m bare-earth LiDAR product, sampled by barycentric interpolation onto the game grid | 2023 LiDAR, released September 2024 |
| [Regional Municipal Boundary](https://open.toronto.ca/dataset/regional-municipal-boundary/) | Outer footprint | 2019 distribution of historical administrative geometry |
| [Waterbodies and Rivers](https://open.toronto.ca/dataset/topographic-mapping-waterbodies-and-rivers/) | Lake Ontario, harbour, islands, channels and inland water | September 2026 distribution |
| [Green Spaces](https://open.toronto.ca/dataset/green-spaces/) | Greenspace outlines excluding building grounds and civic squares | December 2026 distribution |
| [Toronto Centreline](https://open.toronto.ca/dataset/toronto-centreline-tcl/) | Existing road, lane and expressway alignments | December 2026 distribution |
| [Topographic Mapping – Railway](https://open.toronto.ca/dataset/topographic-mapping-railway/) | Surface tracks including streetcars | November 2026 distribution |
| [City orthophotos](https://gis.toronto.ca/arcgis/rest/services/basemap/cot_ortho/MapServer) | Marina checks, short dock centre lines and the browser’s detailed ground imagery | Level 18 for marinas and UTM exports for ground tiles, December 2026 |
| [OurAirports](https://ourairports.com/data/) | CYTZ active runway centreline endpoints and widths, public domain | December 2026 download |

File dates refer to publication snapshots. Individual surveys and features can be older. The City does not endorse this game. Never use this data for flight planning or navigation.

## Rendering assumptions

- Ground relief uses 32 m samples. The original MTM 10 coordinates (EPSG 2952) are transformed into the same local UTM frame as the buildings. The reference for zero is 74.7 m CGVD2013, an approximate lake level. Negative or missing heights are clamped to zero. Narrow valleys, seawalls, terrain under structures and cliff edges can be smoothed or misplaced.
- The land mask uses the mapped lake, inner harbour and several connected channels. The older municipal boundary can expand by up to 250 m near mapped coastal water to include newer waterfront features. The land footprint is about 636 km² and includes inland waterways as an overlay. Beyond city limits the game has no regional land model.
- Shoreline simplification tolerance is 0.55 m, inland water 1.4 m, greenspace 1.25 m, roads 0.65 m and tracks 0.5 m. Surface polygons are clipped at grid lines with holes split before packing. Tiny fragments can disappear. Some source layers overlap.
- Street widths are assigned from road classes. Rail and streetcar widths are approximate. Road, rail and runway lines have intermediate nodes spaced under 20 m so they can follow relief. Bridges, viaducts, tunnel grades, and track switches are simplified. The browser generates sidewalks and dropped curbs from road widths. Green-space polygons include recreation land, cemeteries and some utility corridors.

## Street names

The browser resolves labels locally from `Content/City/Streets.bin`. The 0.8 import matched 46,279 named records to actual packed streets by projected point sequence and road width, representing 10,873 full-name and sign-label pairs. Unmatched streets and administrative codes for unnamed lanes are omitted. These labels do not distinguish the elevation of overlapping roads.

To regenerate with the ground tool dependencies, run `python Tools/ground/street_names.py work/roads.gpkg` from the repository root. Use the [Toronto Centreline](https://open.toronto.ca/dataset/toronto-centreline-tcl/) Version 2 GeoPackage URL in `Tools/ground/sources.json`. The label snapshot has SHA-256 `a3503bb1deb596b83ef372770159ad2fe1f60ca492a5aed6de0d0fc1684b16f6`. Its file digest differs from the original road bake. Keep the packed map as the geometry reference and review the match counts if the source changes.

The file stores a compressed dictionary and delta-coded polylines in 512 m cells with 40 m of overlap. Distance is measured to the closest point along a segment. The caption considers roads within 17 m beyond the modelled edge, giving the existing name another 5 m of clearance. Heading and a small continuity preference disambiguate intersections. The caption appears at or below 105 m above local terrain and clears above 120 m. The same data supplies the short labels on cross-street signs.

## Street and aerial detail in the browser

The first optional detail layer uses 73 squares, each 512 m across. Together they cover 19.14 km² of the map including water. The central group covers downtown, the inner harbour, the Island airport and ferry approaches. The other squares cover the starting areas for seven more district launches. Each request to the City’s orthophoto service uses a 528 m square in EPSG 32617. Its 2,112 × 2,112 export has 25 cm sample spacing and an 8 m filtering margin on each edge. Actual source resolution, date, shadows and offsets vary. Tall building images can lean over streets. Close to the ground the game blends in stone paving for exposed plazas in the Financial District.

To regenerate missing WebP tiles, install the browser dependencies and run `node survey-bake.mjs` from `Web` with curl available. The script caches JPEG exports in `work/ortho` at the repository root and writes game files in `Content/City/Detail`. Keep the distributed tiles to reproduce the current release. Online imagery can change. The running game only reads packaged assets.

A second pass loads 52 smaller panels with 256 m cores, a total of 3.41 km². Each 2,112-pixel panel spans 264 m with a 4 m filtering margin and a sample spacing of 12.5 cm. Use `node survey-bake.mjs --close` to regenerate missing panels. The set covers selected parts of downtown, Billy Bishop and district starts. It complements the broader aerial layers and does not cover every street. The game fades the sharper images into the coarser layer at coverage edges. It also increases the detail on materials across the city as the camera descends.

The rail layer follows 531 lines in the packed railway survey around Union Station. Generate the compressed browser subset from `Web` with `node rail-test.mjs --bake`. Three trains travel along selected clear stretches. The models and movements are illustrative. Nearby streets use the same mapped road strips for curbs, trees, stops, signal poles and traffic. Placement checks use the local render geometry to avoid most building and water overlaps. Street furniture is decorative.

## Toronto Islands marinas

Seven outlines from the 2026 massing release placed solid buildings over open water, boats or dock surfaces. The largest covered 10,181 m² near local coordinates (−38, −2190), southeast of Billy Bishop Airport. The City’s shoreline polygons and detailed aerial images agree that this spot is a marina. The packer excludes those seven outlines from rendering and collision while preserving the mapped shoreline. The [filter](../Tools/ground/shore.py) checks height, vertex count and bounds. Recheck the matches when updating the massing release.

The same file contains 69 dock centre lines traced from two marinas in the City’s ortho tiles at level 18, columns 73262–73269, rows 95700–95703. The deck widths are estimates. The binary format reserves widths up to 3.5 m in line type 5 for docks. Ordinary streets in this dataset are at least 4 m wide. A geometry test builds the individual strips and verifies that every connected assembly reaches land. This layer represents selected piers and fingers. It does not model each boat.

## Rebuild the source layers

The game loads packed assets. These commands are for regenerating the map, and are unnecessary for play. Run in a clean Python 3.12 environment from the repository root.

```sh
python -m pip install numpy==2.5.5 shapely==2.2.0 pyproj==3.8.0 pyshp==3.2.0
python Tools/ground/download.py work/ground
python Tools/ground/terrain.py work/ground/tin.zip Content/City/Terrain.bin
python Tools/ground/ground.py work/ground work/ground.jsonl
python Tools/ground/check.py work/ground.jsonl Content/City/Terrain.bin
```

After preparing [building outlines](Buildings.md), append `work/buildings.jsonl` to the last command to verify the seven marine exclusions against the regenerated shoreline.

The downloader reuses existing files and verifies the SHA-256 values recorded in [sources.json](../Tools/ground/sources.json). Providers refresh several files frequently. To adopt a later release, check source provenance and schema changes, then use `--accept-updates` on the download command. Geographic results may change. After generating the building input, run the city packer from the project root.

`Terrain.bin` stores five signed little-endian 32-bit integers followed by 1,569,249 signed little-endian 16-bit heights in centimetres. The header contains the origin (-22528, -9216), spacing (32), width (1441), and height (1089). X varies fastest, then Y increases northward. The downtown reference height at (0,0) is 4.79 m above the assumed lake level.

`work/ground.jsonl` has one array per line, with feature type, full width in metres (zero for polygons) and a sequence of [east, north] coordinates. Rings are counterclockwise with an implicit closing edge. Complete rectangular cells begin at the southwest corner. The packer splits those on the southwest-to-northeast diagonal.

## Airport imagery and tree samples

The [Treed Area layer](https://open.toronto.ca/dataset/topographic-mapping-treed-area/) contains 45,638 aerially interpreted polygons in its 2019 archive. The tree builder chooses deterministic sample sites with denser coverage around the Islands. Spatial checks reject points outside the mapped land and near building footprints, road edges, railway tracks, mapped water, docks and runways. The resulting 102,043 sites include 6,843 in the airport image area. The individual positions and tree heights are illustrative. The game stores each site as two little-endian signed 32-bit coordinates in decimetres.

The municipal image service supplies six panels in EPSG 32617 with 0.5 m sampling. The importer combines them and resamples the full panel to 8192 × 6400 pixels. The southwest and northeast corners in metres are (−1792, −4096) and (2816, −512). Keep the `detail` bounds in **Route.json** in sync with the importer.

After building the city outlines and ground vectors, run these commands in the repository root. The tree builder checks the source archive's SHA-256. The aerial step needs GDAL command line tools, pyproj and curl.

```bash
curl -fL 'https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/3fcbeed4-faff-4d19-a4b7-1bc1a16d3774/resource/6344050d-adb1-4706-a220-a4d934c1a206/download/treed-area-wgs84.zip' -o work/treed.zip
python Tools/trees.py work/treed.zip work/ground.jsonl work/buildings.jsonl
python Tools/orthos.py Islands
```

## Airport and harbour in the browser

The runway surfaces in `Web/src/airport.js` follow the two OurAirports centre lines in the local map. The Pages archive drops those polylines, so the module stores their endpoints directly. The paint and lights follow the terrain mesh. If you regenerate the ground vectors, run `node airport-test.mjs` in `Web` to compare the endpoints with the archive and check the flight path.

The three ferry crossings cover the open water between the city and the Islands. They stop short of the docks. The routes, sailboats, aircraft, tug and terminal finishes are illustrative. Run `node ferries-test.mjs` in `Web` to check vessel clearance against the mapped shore. The game and the delivery predictor use the same ferry positions, even when the boats are outside the camera view.

# Toronto buildings and landmarks

Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/).

The [City of Toronto 3D Massing release](https://open.toronto.ca/dataset/3d-massing/) supplies both the citywide footprints and the 3D faces of the most prominent landmarks. These December 2026 files describe an illustrative planning model. A publication date does not tell you when each structure was observed, built or removed. The City does not endorse this game.

## What the geometry represents

| Layer before game packing | Count | Construction |
|---|---:|---|
| Geospatial Competency Centre | 474,795 outlines | Exterior polygons with their individual reported heights |
| City Planning general coverage | 5,661 outlines | Union of projected surfaces with matching identifiers and heights |
| City Planning high rises | 3,598 stepped sections from 301 models | Roof and podium boundaries from the 3D multipatch, with their vertical offsets preserved |
| CN Tower | 9,992 triangles | 3D surface model, ID 2612 in tile 50G_SOUTH_2 |
| Rogers Centre | 9,073 triangles | 3D surface model, ID 2681 in tile 50G_SOUTH_2 |
| Toronto City Hall | 1,232 triangles | 3D surface model, ID 3786 in tile 50H_SOUTH_3 |

The intermediate city file contains 484,054 outlines. One building can have several outlines, including nested sections. The game packer removes 10 outlines where it substitutes detailed landmarks, 7 misplaced maritime structures and 358 duplicate extrusions. It compares rings after snapping and normalizing winding and vertex order. This leaves 483,679 building sections. Each wall extends below the lowest footprint vertex. Each roof clears the highest sampled corner by at least half a metre. The 3,221,737 input shapefile records include repeated projections, partial surfaces and triangles, so none of these counts measures the number of distinct buildings.

### Citywide surface models in the browser

The WebGL renderer substitutes 90 City Planning multipatch models for 760 ordinary sections. The 187,591 triangles preserve inclined walls, columns, setbacks and roof slopes. These models reuse the permanent mesh buffers and harbour reflection pass. A compact index suppresses the overlapping sections, including 191 streamed sections. Conservative collision outlines stay in place. The entrance glazing, columns on shop fronts, door handles and awning colours are shader details.

Each surface lookup key holds two 20-bit centre coordinates and a 12-bit height. This extends the original downtown coverage to sites including North York, Scarborough and the western waterfront. `Web/structures-test.mjs` checks the whole archive against the permanent layer, including uniqueness of the selected sections, non-degenerate triangle normals, roof height and ground contact. Five candidates with ambiguous section keys retain their original outlines.

The close layer adds projecting stone courses to nearby ordinary low-rise facades. It matches the orientation and lengths of installed wall quads. The browser limits this pass to 1,450 ledges and batches them into one draw. The window shader fades in trim, recessed edges and blinds as the camera descends. These decorative details have no collision volumes.

### Geometry and scale

- The source archive names mention WGS84, but their embedded horizontal CRS is EPSG 3857. The importer converts coordinates to WGS 84 / UTM zone 17N, EPSG 32617. It subtracts the projected position of 43.642566° N, 79.387057° W. The output uses metres east and grid north of this origin, matching [the terrain grid](Ground.md).
- The shapefile includes many superimposed views of the same area at different levels. A naive extrusion would turn a tower's whole podium into a skyscraper. The converter selects the 301 unique City Planning model and height pairs at least 100 m tall other than CN Tower. It projects faces from each model, joins levels within 2.5 m and drops hidden surfaces. The highest remaining crown retains the published building height. For example, model 2620 has a roughly 28,449 m² projected footprint and a reported height of 287.4 m. The stepped model has 21 sections, with roughly 3,120 m² at the top.
- Outlines use a 0.1 m horizontal grid. The source accuracy is lower and variable. The converter drops tiny surfaces, invalid or missing heights, and all but the first exterior in multipart shapefile records. It fills courtyards and simplifies edges. Commercial podiums, overhangs and multi-building complexes can differ from the street view. Most buildings use a flat top and an approximate material. The data does not provide window textures or interiors.
- The three landmark meshes preserve vertical walls by triangulating each face in its dominant plane. The triangles are intended for two-sided rendering. The source includes some below-grade geometry and varying base elevations. The converter subtracts a nominal lake reference of 74.7 m. The landmark packer then fits the local bases to the sampled terrain. Estimated local bases before fitting are −2.87 m for CN Tower, −4.03 m for Rogers Centre and 15.54 m for City Hall. The selected game colours are design choices.

## Rebuild

The game uses prepared binary assets. The following steps are only for rebuilding the data. Use a scratch directory with at least 6 GB free. Run from the repository root. The two source downloads are pinned to the City’s December 9 and 10, 2026 resources.

```bash
mkdir -p work/massing
cd work/massing
base='https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/387b2e3b-2a76-4199-8b3b-0b7d22e2ec10/resource'
curl -fL "$base/41b2075d-1aad-4b17-9f61-7bf2de404cd8/download/3dmassingshapefile_2026_wgs84.zip" -o footprints.zip
curl -fL "$base/9925f118-2bae-4da5-aa23-41797e33eb5c/download/3dmassingmultipatch_2026_wgs84.zip" -o surfaces.zip
sha256sum -c <<'HASHES'
051d6131b9714df59742e440cee628cbc81f4f71140a14bed156b7c910d3467b  footprints.zip
0c9a3023e02604f6638e30618bf97738e18f33e0d3527d5b42a468435018dacb  surfaces.zip
HASHES
unzip -q footprints.zip -d shp
unzip -q surfaces.zip -d multi
cd ../..
```

Stop if an archive hash differs. The shapefile reader depends on the exact DBF schema and the index offsets in this snapshot. Recheck the City metadata before adopting a different release.

The first stage uses a Python installation with GDAL and the OpenFileGDB driver. On the build machine, this was the system Python with GDAL 3.10.3. The second stage used Python 3.12 in a separate environment. To work from Windows, the commands below can run under WSL.

```bash
/usr/bin/python3 Tools/read_multipatch.py work/massing/multi/3DMassingMultipatch_2026_WGS84.gdb work/massing/stage
python -m pip install numpy==2.3.5 shapely==2.2.0 pyproj==3.8.0 mapbox-earcut==2.1.0
python Tools/buildings.py work/massing/shp work/massing/stage work
python Tools/structure_data.py work/massing/stage Web/src/structure-data.js
```

For a quick comparison, check the intermediate files against the following SHA-256 values. Different GDAL, PROJ and GEOS versions can change vertex order or numerical rounding.

```text
043a5b74756db5e81e4da310c3afe130f5e925201e89be18ec4d1ae83d69425c  work/buildings.jsonl
1784065f8d2d84dd528c8f1b0b4e4da251eee9cd64a26e5ed0b1304becf37c94  work/landmarks.jsonl
```

After generating the [ground layers](Ground.md), package the two files with the project’s existing terrain and route.

```bash
python Tools/pack_city.py --inputs work
python Tools/pack_landmarks.py work/landmarks.jsonl
```

The intermediate building format uses `[heightMetres, [[east, north], ...]]` with an implicit closing edge and counterclockwise exterior. Each landmark record uses `[name, [[east, north, z], ...]]` with three vertices. The `.wkbpack` files contain a succession of little-endian `int32` IDs, two `float64` values for height and maximum Z, then a `uint32` byte count and that many bytes of ISO WKB MultiPolygonZ.

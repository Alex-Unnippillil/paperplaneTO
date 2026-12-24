# Paperplane TO credits

Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/).

The City of Toronto provides the [3D Massing model](https://open.toronto.ca/dataset/3d-massing/), including the CN Tower, Rogers Centre and City Hall models, as well as [aerial photography](https://open.toronto.ca/dataset/web-map-services/), bare-earth terrain, municipal boundaries, surface water, [Toronto Centreline street names and alignments](https://open.toronto.ca/dataset/toronto-centreline-tcl/), tracks and green spaces. The [building notes](Docs/Buildings.md) and [ground notes](Docs/Ground.md) identify the datasets and transformations.

The game reprojects, simplifies and triangulates municipal geometry. It adjusts landmark base heights to fit the terrain grid. The imagery comes from the [City orthophoto service](https://gis.toronto.ca/arcgis/rest/services/basemap/cot_ortho/MapServer). The importer resamples that imagery onto three regional metric grids and 125 additional local tiles at two resolutions. The browser uses selected City Planning multipatch surfaces for 90 building complexes across Toronto. Shop fronts, transit stops, traffic signals, curb profiles and train movements are illustrative. The [Treed Area dataset](https://open.toronto.ca/dataset/topographic-mapping-treed-area/) supplies canopy polygons. Tree positions, sizes and colours are inferred. The project traces selected pier centre lines from the municipal aerial photography. [OurAirports](https://ourairports.com/data/) supplied public-domain runway geometry for Billy Bishop Toronto City Airport.

Flight rules, colours, materials and lighting are artistic choices. The City does not endorse this project. The map is for entertainment. Do not use it for navigation, surveying or flight planning.

The browser build bundles Three.js and fflate. Their software licence notices appear under **Map data** on the menu and in the HTML. Unreal Engine is obtained separately from Epic Games.

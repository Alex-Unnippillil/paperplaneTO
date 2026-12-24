"""Extract requested roof and landmark faces with GDAL's OpenFileGDB driver.

This step uses only Python and GDAL. It can run with a system Python while
the geometry processing in buildings.py uses a different Python environment.
"""

import argparse
import struct
from pathlib import Path

from osgeo import ogr

# Feature IDs repeat across municipal layers. Include the layer in each key.
LANDMARKS = {
    "Multipatch_50G_SOUTH_2": (2612, 2681),
    "Multipatch_50H_SOUTH_3": (3786,),
}


def write_feature(feature, target):
    geometry = feature.GetGeometryRef()
    if not geometry:
        raise ValueError(f"Missing geometry for {feature['buildingid']}")
    max_z = geometry.GetEnvelope3D()[-1]
    # Flatten top-level TIN/GeometryCollection into 3D faces, keeping Z.
    poly = ogr.ForceTo(geometry.Clone(), ogr.wkbMultiPolygon25D)
    if poly.GetGeometryName() != "MULTIPOLYGON":
        raise ValueError(f"Unexpected geometry for {feature['buildingid']}")
    data = poly.ExportToIsoWkb(ogr.wkbNDR)
    target.write(
        struct.pack("<iddI", int(feature["buildingid"]), feature["bldheight"], max_z, len(data))
    )
    target.write(data)


def export(gdb, target, only_landmarks=False):
    ogr.UseExceptions()
    ds = ogr.Open(str(gdb))
    layers = [layer for layer in ds if layer.GetName().startswith("Multipatch_")]
    layers.sort(key=lambda l: ("50G" not in l.GetName(), l.GetFeatureCount(), l.GetName()))
    if not layers:
        raise ValueError("No multipatch layers found. Pass the directory ending in .gdb")
    target.mkdir(parents=True, exist_ok=True)
    with (target / "landmarks.wkbpack").open("wb") as out:
        for name, ids in LANDMARKS.items():
            layer = ds.GetLayerByName(name)
            if layer.GetSpatialRef().GetAuthorityCode(None) != "3857":
                raise ValueError("Expected EPSG:3857 multipatch coordinates")
            for bid in ids:
                layer.SetAttributeFilter(f"buildingid = {bid}")
                feature = layer.GetNextFeature()
                if not feature:
                    raise ValueError(f"Missing {bid} in {name}")
                write_feature(feature, out)
                print("Landmark", bid, flush=True)
            layer.SetAttributeFilter(None)
    if only_landmarks:
        return
    seen = set()
    with (target / "towers.wkbpack").open("wb") as out:
        for layer in layers:
            # The CN Tower is already included in the dedicated landmark pass.
            layer.SetAttributeFilter(
                "source = 'City Planning' AND bldheight >= 100 AND buildingid <> 2612"
            )
            for feature in layer:
                key = (int(feature["buildingid"]), feature["bldheight"])
                # Three high-rise models are repeated on adjacent tiles.
                if key in seen:
                    continue
                write_feature(feature, out)
                seen.add(key)
            print(layer.GetName(), len(seen), "tall models to date", flush=True)
    if len(seen) != 301:
        raise ValueError(f"Expected 301 tall models plus CN Tower, got {len(seen)} tall models")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("geodatabase", type=Path)
    parser.add_argument("stage", type=Path)
    parser.add_argument("--landmarks-only", action="store_true")
    args = parser.parse_args()
    export(args.geodatabase, args.stage, args.landmarks_only)

# Timber Pavilion — source, credit and changes

This is a third-party architecture sample, **not** an original HJ.FORM building design. The independent Timber Pavilion preview is a generative-particle interpretation of its real geometry.

## Source and licence

- **Asset:** `timber-pavilion.ifc` (IFC4)
- **Publisher / author:** [Innerscene](https://www.innerscene.com/) — Innerscene's Free Parts Library describes the IFC4 sample as written by hand with posts, beams, rafters, stair and railing.
- **Source file:** <https://www.innerscene.com/samples/timber-pavilion.ifc>
- **Source catalogue:** <https://www.innerscene.com/samples/SOURCES.md> (Buildings table; retrieved 2026-12-18)
- **Licence:** [CC0 1.0 Universal (public domain dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- **Original file SHA-256:** `33edfe771cf1b8ffcbfb8fcd7b2ae3555be52c95952eec720fa6b1dcb032e2ff`
- **Retained raw copy:** `timber-pavilion.ifc` (unmodified download, 18,877 bytes)

CC0 does not require attribution. Innerscene is credited here and in the dedicated preview because source provenance matters. HJ.FORM does not claim authorship of this building model or its design.

## What HJ.FORM added

- **Parsing/conversion:** `scripts/build/convert_timber_pavilion.py` reads the IFC's `IfcExtrudedAreaSolid` / `IfcRectangleProfileDef` bodies and `IfcLocalPlacement` hierarchy into `scripts/particle-lab/timber-pavilion-data.js`. Actual measured dimensions stay in metres in the JSON. For display, IFC Z-up is mapped to Three.js Y-up, centred, scaled by 0.58 and lifted to the existing pavilion sightline.
- **Real-geometry sampling:** `scripts/particle-lab/timber-pavilion.js` samples points on the actual polygon faces and polygon edges (documented as surface/edge particles, not a new source building). Each sampled particle remembers its IFC body and one of six architecture groups. Sampling is deterministic for a given count.
- **Presentation/interaction:** a restrained palette, per-group decomposition vectors, and the existing HJ.FORM particle field's pinch-to-decompose interaction. The original procedural HJ.FORM pavilion remains separately available in the main lab; this dedicated page isolates the third-party Timber Pavilion preview.

## Preview

`timber-pavilion.html` at the local HJ.FORM site root. The shared loader/engine files retain their existing query-string cache-busting pattern. No official cover, daily poster, modelling workspace or other studio tool is replaced.

## Notes

- Geometry is a visual/generative representation for the particle field; engineering quantities in the converted data are display-normalised, not a construction or fabrication model.
- The IFC is CC0; Three.js, fonts and other existing site components retain their own terms.

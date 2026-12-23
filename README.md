# VectorTunich

English | [Español](README.es.md)

**Semi-automated stone-by-stone plan drawing of archaeological structures from photogrammetric orthomosaics, using Segment Anything (SAM 2.1).**

VectorTunich loads an orthomosaic (GeoPackage or GeoTIFF), outlines the stones with SAM 2.1, and lets you clean up, classify and export the drawing to DXF and GeoPackage. It runs in the browser, on your own computer or server. The interface is in Spanish.

## Installation

You need:

- Docker with Compose (Docker Desktop on Windows and Mac) and Git.
- Free disk space: 15 GB with an NVIDIA GPU, or 5 GB without one. Once installed, the application takes about 7 GB or 2 GB, respectively.
- To use an NVIDIA GPU on Linux, also the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html).

Download the repository and enter the folder:

```bash
git clone https://github.com/Anuar-Bar/VectorTunich.git && cd VectorTunich
```

Create your settings file. If you **do not have an NVIDIA GPU**, open `.env` and put a `#` at the start of the last line (`COMPOSE_FILE=...`). It works, but detection is much slower:

```bash
cp .env.example .env
```

Build and start (without `sudo` on Windows and Mac):

```bash
sudo docker compose up -d --build
```

The first build downloads several GB, including the SAM 2.1 model. Then open `http://localhost:8097`, or `http://COMPUTER-IP:8097` from another computer on the network.

To check the installation, this test creates a synthetic orthomosaic, detects its stones, exports them, and deletes what it created:

```bash
sudo docker compose exec -T vectortunich python - < pruebas/humo.py
```

### Other tasks

- **Open orthomosaics without uploading them:** set their folder as `ORTOFOTOS` in `.env`. It is mounted read-only.
- **Update:** run `git pull` and build again. Then reload the page with Ctrl+F5.
- **Stop:** `sudo docker compose down`. Your drawings are kept in `datos`.

## Workflow

Button names are given in Spanish, as they appear on screen.

1. **Load:** type the drawing ID and choose the orthomosaic. It must be in UTM; a TIFF in latitude and longitude is converted automatically.
2. **Detect** (*Detectar*): the whole orthomosaic or a rectangle. A rectangle is faster, and you can repeat it in other areas.
3. **Clean up** (*Limpiar*): set the minimum stone length, then select stones with the brush, rectangle or lasso and delete them. The brush goes from a single click to 150 pixels. You can also add or remove stones directly, or start the clean-up over.
4. **Classify** (*Clasificar*): outline one or more structures. Stones inside that reach the given length get the wall code, and the rest get the fill code. Correct them by hand with the buttons or keys 1 to 9; manual changes are kept.
5. **Grid** (*Cuadrícula*): mark the excavated squares on the UTM grid. If the excavation was not laid out to the north, enter the rotation, align the grid with two vertices (the distance snaps to 1, 1.5, 2, 3 or 4 m) or drag it into place.
6. **Export** (*Exportar*): `.dxf`, for AutoCAD and other CAD software, or `.gpkg`, for GIS.

Shortcuts: wheel to zoom; right button or space bar to pan; Shift to add with the rectangle or lasso; Ctrl with the brush to deselect; Delete to remove; Esc to clear the selection; Ctrl+Z and Ctrl+Y.

**Several monuments in one orthomosaic:** in *Exportar*, create another drawing from the same orthomosaic. It gets its own ID and reuses the detected stones.

## Using your own codes

The application comes with generic example codes (`MURO`, wall; `RELLENO`, fill; `CUADRO`, excavated square; `CUADRICULA`, grid). To use your own, copy the example to `datos` and edit it:

```bash
cp app/glosario.ejemplo.json datos/glosario.json
```

Each code has:

- `codigo` and `nombre`: code and name.
- `color`: AutoCAD color number, from 1 to 255.
- `grosor`: line weight in hundredths of a millimeter (9 is 0.09 mm).
- `uso`: role, one of `muro` (wall), `relleno` (fill), `cuadro` (square) or `reticula` (grid). Exactly one code must have each role; the others have none.
- `grupo` (optional): heading under which the code is listed.
- `inicial` (optional): `true` shows the code as a button from the start.

Apply the changes with `sudo docker compose restart`.

## Limitations

- Detection is a starting point: review every drawing before using it.
- There are no users or passwords. Anyone on the network can see and delete drawings, so do not expose it to the internet.
- If two people edit the same drawing at once, the last save wins.

## Citation

If you use VectorTunich in your work, please cite it. On GitHub, "Cite this repository" gives the reference in APA and BibTeX, taken from [CITATION.cff](CITATION.cff). Please also state the version you used.

## License

Copyright (C) 2026 Anuar Barajas Castro. VectorTunich is released under the [AGPL-3.0](LICENSE) license: you may use, modify and share it, including commercially. If you distribute a modified version, or offer it to others over a network, you must share its source code under the same license.

It uses [SAM 2.1](https://github.com/facebookresearch/sam2) (Apache 2.0) through [Ultralytics](https://github.com/ultralytics/ultralytics) (AGPL-3.0). The model is downloaded during installation and is not part of this repository.

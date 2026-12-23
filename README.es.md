# VectorTunich

[English](README.md) | Español

**Dibujo semiautomático, piedra por piedra, de plantas arqueológicas a partir de ortofotos, con Segment Anything (SAM 2.1).**

Carga una ortofoto (GPKG o TIFF), traza las piedras con SAM 2.1, y deja limpiarlas, clasificarlas y exportar el dibujo a DXF y GPKG.

## Instalar

Necesitas:

- Docker con Compose (en Windows y Mac, Docker Desktop) y Git.
- Espacio libre en disco: 15 GB si usas tarjeta NVIDIA, o 5 GB si no. La aplicación instalada ocupa unos 7 GB o 2 GB, respectivamente.
- Para usar la tarjeta NVIDIA en Linux, también [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html).

Descarga el repositorio y entra a la carpeta:

```bash
git clone https://github.com/Anuar-Bar/VectorTunich.git && cd VectorTunich
```

Crea tu configuración. Si **no tienes tarjeta NVIDIA**, edita `.env` como se indica adentro:

```bash
cp .env.example .env
```

Construye y arranca (en Windows y Mac, sin `sudo`):

```bash
sudo docker compose up -d --build
```

La primera vez descarga varios GB, incluido el modelo SAM 2.1. Después abre `http://localhost:8097`, o `http://IP-DEL-EQUIPO:8097` desde otra computadora de la red.

Para comprobar que todo funciona, esta prueba crea una ortofoto inventada, detecta y exporta. Al final borra lo que creó:

```bash
sudo docker compose exec -T vectortunich python - < pruebas/humo.py
```

### Otros casos

- **Abrir ortofotos del equipo sin subirlas:** pon la carpeta en `ORTOFOTOS` dentro de `.env`. Se monta en solo lectura.
- **Actualizar:** `git pull` y repite el comando para construir. Luego recarga la página con Ctrl+F5.
- **Detener:** `sudo docker compose down`. Los dibujos se conservan en `datos`.

## Usar

1. **Carga:** escribe el ID y elige la ortofoto. Debe estar en UTM; un TIFF en latitud y longitud se convierte solo.
2. **Detectar:** toda la ortofoto o un recuadro. El recuadro tarda menos y se puede repetir en otras zonas.
3. **Limpiar:** ajusta el largo mínimo y selecciona con pincel, recuadro o mano alzada para eliminar. El grosor del pincel va desde un clic hasta 150 píxeles: arrástralo y selecciona lo que toque. También puedes agregar o quitar piedras directo, y reiniciar la limpieza.
4. **Clasificar:** delimita una o varias estructuras. Lo de adentro que alcance el largo indicado pasa al código de muro y el resto queda en el de relleno. Corrige a mano con los botones o las teclas 1 a 9. Si tu glosario tiene más códigos, agrégalos desde la lista; se guardan con el dibujo. Lo corregido a mano ya no cambia.
5. **Cuadrícula:** marca los cuadros excavados sobre la cuadrícula UTM. Si la excavación no se trazó al norte, escribe el giro, alinéala con dos vértices (la distancia se clava en 1, 1.5, 2, 3 o 4 m) o arrástrala a su lugar.
6. **Exportar:** `.dxf` (AutoCAD lo abre directamente) o `.gpkg`.

Atajos: rueda para acercar; botón derecho o barra espaciadora para mover; Mayús para sumar con recuadro o mano alzada; Ctrl con el pincel para quitar de la selección; Supr elimina; Esc quita la selección; Ctrl+Z y Ctrl+Y.

**Varios monumentos en una ortofoto:** en Exportar, crea otro dibujo con la misma ortofoto. Lleva su propio ID y reutiliza las piedras detectadas.

## Tus propios códigos

La aplicación trae un ejemplo con códigos genéricos (`MURO`, `RELLENO`, `CUADRO` y `CUADRICULA`). Para usar los de tu proyecto, copia el ejemplo a `datos` y edítalo:

```bash
cp app/glosario.ejemplo.json datos/glosario.json
```

Cada código lleva:

- `codigo` y `nombre`.
- `color`: número de color de AutoCAD, de 1 a 255.
- `grosor`: en centésimas de milímetro (9 es 0.09 mm).
- `uso`: `muro`, `relleno`, `cuadro` o `reticula`. Debe haber exactamente uno de cada uno; los demás códigos no lo llevan.
- `grupo` (opcional): título bajo el que aparece en la lista para agregar.
- `inicial` (opcional): con `true` aparece como botón desde el principio.

Aplica los cambios con `sudo docker compose restart`.

## Límites

- La detección es un punto de partida: revisa cada dibujo antes de usarlo.
- No tiene usuarios ni contraseña: cualquiera en la red puede ver y borrar dibujos. No lo publiques en internet.
- Si dos personas editan el mismo dibujo a la vez, se queda lo último que se guardó.

## Cómo citar

Si usas VectorTunich en un trabajo, cítalo. En GitHub, «Cite this repository» da la cita en APA y BibTeX, a partir de [CITATION.cff](CITATION.cff). Indica también la versión que usaste.

## Licencia

Copyright (C) 2026 Anuar Barajas Castro. VectorTunich se distribuye con la licencia [AGPL-3.0](LICENSE): puedes usarlo, modificarlo y compartirlo, también con fines comerciales. Si distribuyes una versión modificada, o la ofreces a otros a través de una red, debes compartir su código con la misma licencia.

Usa [SAM 2.1](https://github.com/facebookresearch/sam2) (Apache 2.0) por medio de [Ultralytics](https://github.com/ultralytics/ultralytics) (AGPL-3.0). El modelo se descarga al instalar y no forma parte de este repositorio.

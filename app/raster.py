"""Lectura de la ortofoto (GeoPackage o GeoTIFF) y piramide de imagenes para la pantalla. Los originales solo se leen."""
import io, os, re, sqlite3
import numpy as np, cv2
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
LADO = 512


class ErrorOrto(Exception):
    """Mensaje pensado para mostrarse al usuario."""


def _gpkg(p):
    q = p.replace('%', '%25').replace('?', '%3f').replace('#', '%23')
    c = sqlite3.connect(f'file:{q}?mode=ro&immutable=1', uri=True)
    try:
        caps = c.execute("select table_name, srs_id from gpkg_contents where data_type='tiles'").fetchall()
    except sqlite3.DatabaseError:
        raise ErrorOrto('El archivo no es un GeoPackage válido o está incompleto.')
    if not caps:
        raise ErrorOrto('El GeoPackage no trae una ortofoto (solo vectores o relieve).')
    caps.sort(key=lambda t: not re.search('ORTO', t[0].upper()))
    n, srs = caps[0]
    f = c.execute('select organization, organization_coordsys_id, definition from gpkg_spatial_ref_sys where srs_id=?', (srs,)).fetchone()
    crs = f'EPSG:{f[1]}' if f and f[0].upper() == 'EPSG' else (f[2] if f else None)
    z, tw, th, px, py = c.execute('select zoom_level, tile_width, tile_height, pixel_x_size, pixel_y_size from gpkg_tile_matrix '
                                  'where table_name=? order by zoom_level desc limit 1', (n,)).fetchone()
    x0, y1 = c.execute('select min_x, max_y from gpkg_tile_matrix_set where table_name=?', (n,)).fetchone()
    t = '"' + n.replace('"', '""') + '"'
    i0, i1, j0, j1 = c.execute(f'select min(tile_column), max(tile_column), min(tile_row), max(tile_row) from {t} where zoom_level=?', (z,)).fetchone()
    if i0 is None:
        raise ErrorOrto('La ortofoto del GeoPackage está vacía.')
    A = np.zeros(((j1 - j0 + 1) * th, (i1 - i0 + 1) * tw, 4), np.uint8)
    for i, j, b in c.execute(f'select tile_column, tile_row, tile_data from {t} where zoom_level=?', (z,)):
        im = np.array(Image.open(io.BytesIO(b)).convert('RGBA'))
        A[(j - j0) * th:(j - j0) * th + im.shape[0], (i - i0) * tw:(i - i0) * tw + im.shape[1]] = im
    c.close()
    return A[..., :3], A[..., 3] > 0, x0 + i0 * tw * px, y1 - j0 * th * py, px, py, crs


def _tif(p):
    import rasterio
    from rasterio.vrt import WarpedVRT
    from rasterio.enums import Resampling
    try:
        r = rasterio.open(p)
    except rasterio.errors.RasterioError:
        raise ErrorOrto('No se pudo leer el TIFF; puede estar incompleto.')
    if r.crs is None:
        raise ErrorOrto('El TIFF no trae sistema de coordenadas. Expórtalo georreferenciado (UTM).')
    v, t = r, r.transform
    if r.crs.is_geographic or abs(t.b) > 1e-12 or abs(t.d) > 1e-12 or abs(abs(t.a) - abs(t.e)) > 1e-3 * abs(t.a):
        dst = r.crs
        if r.crs.is_geographic:                      # a su zona UTM (WGS84)
            lon, lat = (r.bounds.left + r.bounds.right) / 2, (r.bounds.top + r.bounds.bottom) / 2
            dst = rasterio.crs.CRS.from_epsg((32600 if lat >= 0 else 32700) + int((lon + 180) // 6) + 1)
        v = WarpedVRT(r, crs=dst, resampling=Resampling.bilinear, add_alpha=r.count in (1, 3) and r.nodata is None)
    bandas = [1, 2, 3] if v.count >= 3 else [1, 1, 1]
    a = v.read(bandas); m = v.dataset_mask() > 0
    if a.dtype != np.uint8:
        q = a[:, m][:, ::max(1, m.sum() // 500000)]
        lo, hi = np.percentile(q, [.5, 99.5])
        a = np.clip((a.astype(np.float32) - lo) * 255 / max(hi - lo, 1e-6), 0, 255).astype(np.uint8)
    if m.all():                                      # exportaciones sin alfa: el fondo suele ser blanco puro
        m = ~((a == 255).all(0))
    e = v.crs.to_epsg(); w = v.transform
    return np.moveaxis(a, 0, -1).copy(), m, w.c, w.f, w.a, -w.e, f'EPSG:{e}' if e else v.crs.to_wkt()


def leer(p):
    """dict con rgb, mask, x0, y1, px, crs, metros=True."""
    rgb, m, x0, y1, px, py, crs = _gpkg(p) if p.lower().endswith('.gpkg') else _tif(p)
    if not m.any():
        raise ErrorOrto('La ortofoto está vacía.')
    if crs is None:
        raise ErrorOrto('La ortofoto no trae sistema de coordenadas.')
    from rasterio.crs import CRS
    q = CRS.from_user_input(crs)
    if q.is_geographic or abs(q.linear_units_factor[1] - 1) > 1e-6:
        raise ErrorOrto('La ortofoto debe estar en coordenadas UTM en metros.')
    if abs(py - px) > 1e-3 * px:                     # pixel no cuadrado
        h = round(rgb.shape[0] * py / px)
        rgb = cv2.resize(rgb, (rgb.shape[1], h), interpolation=cv2.INTER_AREA)
        m = cv2.resize(m.astype(np.uint8), (rgb.shape[1], h), interpolation=cv2.INTER_NEAREST) > 0
    ys, xs = np.where(m.any(1))[0], np.where(m.any(0))[0]
    a, b, c, d = ys[0], ys[-1] + 1, xs[0], xs[-1] + 1
    return dict(rgb=np.ascontiguousarray(rgb[a:b, c:d]), mask=m[a:b, c:d], x0=float(x0 + c * px), y1=float(y1 - a * px), px=float(px), crs=crs)


def guardar(o, carpeta):
    """Guarda la imagen y sus reducciones a la mitad; devuelve el numero de niveles."""
    rgb, m = o['rgb'], o['mask'].astype(np.uint8) * 255; n = 0
    while True:
        np.save(f'{carpeta}/rgb{n}.npy', rgb); np.save(f'{carpeta}/mask{n}.npy', m); n += 1
        if max(rgb.shape[:2]) <= LADO:
            return n
        t = (max(1, (rgb.shape[1] + 1) // 2), max(1, (rgb.shape[0] + 1) // 2))
        # se reduce pesando por la mascara para que el borde no se manche de negro
        w = cv2.resize(m, t, interpolation=cv2.INTER_AREA)
        z = rgb.copy(); z[m == 0] = 0
        z = cv2.resize(z, t, interpolation=cv2.INTER_AREA).astype(np.float32) * 255 / np.maximum(w, 1)[..., None]
        rgb, m = np.clip(z, 0, 255).astype(np.uint8), np.where(w > 127, 255, 0).astype(np.uint8)


def mosaico(carpeta, n, i, j):
    """Recuadro (columna i, fila j) del nivel n en WebP con transparencia."""
    a = np.load(f'{carpeta}/rgb{n}.npy', mmap_mode='r')[j * LADO:(j + 1) * LADO, i * LADO:(i + 1) * LADO]
    if not a.size:
        return None
    m = np.load(f'{carpeta}/mask{n}.npy', mmap_mode='r')[j * LADO:(j + 1) * LADO, i * LADO:(i + 1) * LADO]
    b = io.BytesIO(); Image.fromarray(np.dstack([a, m])).save(b, 'WEBP', quality=88, method=2)
    return b.getvalue()

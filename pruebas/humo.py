"""Prueba rapida dentro del contenedor: ortofoto inventada -> deteccion -> DXF y GPKG. Borra lo que crea."""
import io, json, os, time, urllib.request as u
import cv2, ezdxf, numpy as np, rasterio
from rasterio.transform import from_origin
B = os.environ.get('URL_VECTORTUNICH', 'http://127.0.0.1:8000') + '/api/'
def api(r, m='GET', d=None, js=True):
    d = json.dumps(d).encode() if isinstance(d, dict) else d
    with u.urlopen(u.Request(B + r, d, {'Content-Type': 'application/json'}, method=m), timeout=120) as q: b = q.read()
    return json.loads(b) if js else b
def espera(p, fase):
    for _ in range(900):
        m = api('p/' + p)
        if m['fase'] != fase: break
        time.sleep(1)
    assert m['fase'] == 'listo' and not m.get('error'), m
    return m
r = np.random.default_rng(3); im = np.full((500, 500, 3), (120, 95, 75), np.uint8); n = 0
for y in range(70, 460, 120):
    for x in range(70, 460, 120):
        t = np.sort(r.uniform(0, 6.28, 9)); R = r.uniform(28, 42, 9); cv2.fillPoly(im, [np.c_[x + R * np.cos(t), y + R * np.sin(t)].astype(np.int32)], (205, 200, 190)); n += 1
im = np.clip(cv2.GaussianBlur(im, (3, 3), 0) + r.normal(0, 5, im.shape), 0, 255).astype(np.uint8); f = '/tmp/humo.tif'
with rasterio.open(f, 'w', driver='GTiff', width=500, height=500, count=3, dtype='uint8', crs='EPSG:32616', transform=from_origin(300000, 2000000, .005, .005)) as d: d.write(im.transpose(2, 0, 1))
p = api('proyectos?id=HUMO_1&nombre=humo.tif', 'PUT', open(f, 'rb').read())['pid']
try:
    espera(p, 'leyendo'); t = time.time(); api(f'p/{p}/detectar', 'POST', {'zona': None}); m = espera(p, 'detectando'); print(f"{m['n']} piedras detectadas de {n} dibujadas, en {time.time() - t:.0f} s con {m['equipo']}"); assert m['n'] >= n / 2
    d = ezdxf.read(io.StringIO(api(f'p/{p}/exportar/dxf', js=False).decode())); assert len(d.modelspace().query('LWPOLYLINE')) == m['n'] and not d.audit().errors
    assert api(f'p/{p}/exportar/gpkg', js=False)[:6] == b'SQLite'; print('TODO BIEN')
finally:
    api('p/' + p, 'DELETE'); os.remove(f)

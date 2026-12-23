"""VectorTunich: de la ortofoto al dibujo de planta. Un proyecto = un dibujo (un ID)."""
import json, os, re, secrets, shutil, threading, time, traceback
from pathlib import Path
import numpy as np
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from shapely.geometry import Polygon, box
from shapely.strtree import STRtree
from starlette.background import BackgroundTask
from starlette.concurrency import run_in_threadpool
import exportar, glosario, raster

DATOS = Path(os.environ.get('DATOS', '/datos')); ENTRADA = Path(os.environ.get('ENTRADA', '/entrada')).resolve()
AQUI = Path(__file__).parent; EXT = ('.gpkg', '.tif', '.tiff')
DATOS.mkdir(parents=True, exist_ok=True)
app = FastAPI(title='VectorTunich', version='0.1.2'); _cand = threading.RLock(); _cancelar = set(); _orto = {}


def ruta(pid):
    if not re.fullmatch(r'[0-9a-f]{12}', pid) or not (DATOS / pid / 'meta.json').exists():
        raise HTTPException(404, 'Ese dibujo ya no existe.')
    return DATOS / pid


def lee(p, d=None):
    return json.loads(p.read_text('utf8')) if p.exists() else d


def escribe(p, v):
    t = p.with_suffix(f'.{secrets.token_hex(4)}.tmp'); t.write_text(json.dumps(v, ensure_ascii=False, separators=(',', ':')), 'utf8'); os.replace(t, p)


def ediciones(c):
    e = lee(c / 'estado.json'); return e and {glosario.ALIAS.get(k, k): v for k, v in e.items()}


def meta(c, **k):
    with _cand:
        m = lee(c / 'meta.json'); m.update(k); escribe(c / 'meta.json', m); return m


def valida_id(i):
    i = (i or '').strip()
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,40}', i):
        raise HTTPException(422, 'Escribe un ID con letras, números y guiones, por ejemplo T1_00001.')
    return i


def _nuevo(idr, archivo):
    pid = secrets.token_hex(6); c = DATOS / pid; c.mkdir()
    escribe(c / 'meta.json', dict(pid=pid, id=idr, archivo=archivo, creado=time.time(), fase='leyendo', avance=0, error=None, n=0)); return c


def _leer(c, origen, borrar):
    try:
        o = raster.leer(str(origen)); h, w = o['mask'].shape; n = raster.guardar(o, c)
        escribe(c / 'piedras.json', []); meta(c, fase='listo', x0=o['x0'], y1=o['y1'], px=o['px'], ancho=w, alto=h, crs=o['crs'], niveles=n)
    except raster.ErrorOrto as e:
        meta(c, fase='error', error=str(e))
    except MemoryError:
        meta(c, fase='error', error='La ortofoto es demasiado grande para la memoria de este equipo.')
    except Exception:
        traceback.print_exc(); meta(c, fase='error', error='No se pudo leer el archivo. Revisa que sea una ortofoto GPKG o TIFF completa.')
    finally:
        if borrar: Path(origen).unlink(missing_ok=True)


def orto(c):
    """Ortofoto completa en memoria; solo se conserva la ultima usada."""
    with _cand:
        if c.name not in _orto:
            _orto.clear(); _orto[c.name] = dict(rgb=np.load(c / 'rgb0.npy'), mask=np.load(c / 'mask0.npy'), px=lee(c / 'meta.json')['px'])
        return _orto[c.name]


plano = lambda g: [round(1000 * v) for q in g.simplify(.003).exterior.coords[:-1] for v in q]          # milimetros locales


def ficha(g, **k):
    """Piedra como se guarda: contorno y largo (lado mayor del rectangulo que la encierra), en mm."""
    p = plano(g)
    if len(p) < 6: return None
    r = np.array(Polygon(np.array(p).reshape(-1, 2)).minimum_rotated_rectangle.exterior.coords)
    return dict(p=p, l=round(float(max(np.hypot(*(r[1] - r[0])), np.hypot(*(r[2] - r[1])))), 1), **k)


def poli(v):
    g = Polygon(np.array(v, float).reshape(-1, 2) / 1000).buffer(0)
    return max(g.geoms, key=lambda s: s.area) if g.geom_type == 'MultiPolygon' else g


def _detectar(c, zona):
    import motor
    pid = c.name; ult = [0.]; ini = [None, 0.]
    def avance(f, n):
        if f == 1 or time.time() - ult[0] > .7: ult[0] = time.time(); ini[0] = ini[0] or ult[0]; meta(c, avance=round(f, 3), n=n, resta=round((ult[0] - ini[0]) * (1 - f) / f) if f > .02 else None)
    try:
        G = motor.detectar(orto(c), zona, avance, lambda: pid in _cancelar)
        with _cand:
            P = lee(c / 'piedras.json', []) if zona else []
            if zona:                                 # se suma a lo que ya habia, sin repetir
                E = lee(c / 'estado.json', {}) or {}; fuera = set(E.get('eliminadas', [])); V = [poli(q['p']) for i, q in enumerate(P) if i not in fuera]
                t = STRtree(V) if V else None
                G = [g for g in G if t is None or not any(g.intersection(V[j]).area > .35 * min(g.area, V[j].area) for j in t.query(g))]
            else:
                (c / 'estado.json').unlink(missing_ok=True)
            P += [q for q in map(ficha, G) if q]; escribe(c / 'piedras.json', P)
        meta(c, fase='listo', avance=1, n=len(P), nuevas=len(G), detectado=True, equipo=motor.DISP)
    except motor.Cancelado:
        meta(c, fase='listo', avance=0, n=len(lee(c / 'piedras.json', [])))
    except Exception as e:
        traceback.print_exc(); sin = 'out of memory' in str(e).lower()
        meta(c, fase='listo', avance=0, error='La tarjeta gráfica no tiene memoria libre. Cierra otros procesos que la usen e intenta de nuevo.' if sin else 'La detección falló. Revisa el registro del contenedor.')
    finally:
        _cancelar.discard(pid)


@app.get('/api/estado')
def estado():
    return dict(entrada=ENTRADA.is_dir(), cuadro=glosario.CUADRO, reticula=glosario.RETICULA,
                glosario=[dict(k=q['codigo'], nombre=q['nombre'], grupo=q.get('grupo', 'Otros'), inicial=bool(q.get('uso') or q.get('inicial'))) for q in glosario.PIEDRAS])


@app.get('/api/entrada')
def entrada(sub: str = ''):
    p = (ENTRADA / sub).resolve()
    if not p.is_relative_to(ENTRADA) or not p.is_dir(): raise HTTPException(404, 'Esa carpeta no existe.')
    D, F = [], []
    with os.scandir(p) as it:
        for e in it:
            if e.name.startswith('.'): continue
            if e.is_dir(): D.append(e.name)
            elif e.name.lower().endswith(EXT): F.append(dict(nombre=e.name, mb=round(e.stat().st_size / 1e6, 1)))
    return dict(sub='' if p == ENTRADA else str(p.relative_to(ENTRADA)), carpetas=sorted(D), archivos=sorted(F, key=lambda f: f['nombre']))


@app.get('/api/proyectos')
def proyectos():
    return sorted((lee(m) for m in DATOS.glob('*/meta.json')), key=lambda m: -m['creado'])


@app.put('/api/proyectos')
async def subir(req: Request, id: str, nombre: str):
    idr = valida_id(id); x = Path(nombre).suffix.lower()
    if x not in EXT: raise HTTPException(422, 'El archivo debe ser .gpkg, .tif o .tiff.')
    c = _nuevo(idr, Path(nombre).name); d = c / ('origen' + x)
    try:
        with open(d, 'wb') as f:
            async for b in req.stream(): await run_in_threadpool(f.write, b)
    except BaseException:
        shutil.rmtree(c, ignore_errors=True); raise
    threading.Thread(target=_leer, args=(c, d, True), daemon=True).start(); return lee(c / 'meta.json')


@app.post('/api/proyectos')
def abrir(v: dict):
    idr = valida_id(v.get('id')); p = (ENTRADA / str(v.get('archivo', ''))).resolve()
    if not p.is_relative_to(ENTRADA) or not p.is_file() or p.suffix.lower() not in EXT: raise HTTPException(404, 'No se encontró ese archivo.')
    c = _nuevo(idr, p.name); threading.Thread(target=_leer, args=(c, p, False), daemon=True).start(); return lee(c / 'meta.json')


@app.post('/api/p/{pid}/copia')
def copia(pid: str, v: dict):
    """Otro monumento en la misma ortofoto: nuevo ID, mismas piedras detectadas, sin las ediciones."""
    a = ruta(pid); m = lee(a / 'meta.json'); idr = valida_id(v.get('id'))
    if m['fase'] != 'listo': raise HTTPException(409, 'Espera a que termine el proceso actual.')
    c = _nuevo(idr, m['archivo'])
    for f in a.glob('*.npy'):
        try: os.link(f, c / f.name)
        except OSError: shutil.copy2(f, c / f.name)
    shutil.copy2(a / 'piedras.json', c / 'piedras.json')
    return meta(c, **{k: m[k] for k in m if k not in ('pid', 'id', 'creado')})


@app.get('/api/p/{pid}')
def ver(pid: str): return lee(ruta(pid) / 'meta.json')


@app.patch('/api/p/{pid}')
def renombrar(pid: str, v: dict): return meta(ruta(pid), id=valida_id(v.get('id')))


@app.delete('/api/p/{pid}')
def borrar(pid: str):
    c = ruta(pid)
    if lee(c / 'meta.json')['fase'] in ('leyendo', 'detectando'): raise HTTPException(409, 'Espera a que termine el proceso actual.')
    _orto.pop(pid, None); shutil.rmtree(c); return {}


@app.get('/api/p/{pid}/piedras')
def piedras(pid: str):
    c = ruta(pid); return dict(piedras=lee(c / 'piedras.json', []), estado=ediciones(c))


@app.get('/api/p/{pid}/m/{n}/{i}/{j}')
def mosaico(pid: str, n: int, i: int, j: int):
    c = ruta(pid)
    b = raster.mosaico(c, n, i, j) if min(n, i, j) >= 0 and (c / f'rgb{n}.npy').exists() else None
    if b is None: raise HTTPException(404)
    return Response(b, media_type='image/webp', headers={'Cache-Control': 'max-age=86400'})


@app.post('/api/p/{pid}/detectar')
def detectar(pid: str, v: dict):
    c = ruta(pid); z = v.get('zona')
    if z is not None:
        z = [float(q) for q in z]
        if len(z) != 4 or z[2] - z[0] < .2 or z[3] - z[1] < .2: raise HTTPException(422, 'El recuadro es demasiado chico.')
    with _cand:
        if lee(c / 'meta.json')['fase'] != 'listo': raise HTTPException(409, 'Ya hay un proceso corriendo en este dibujo.')
        m = meta(c, fase='detectando', avance=0, resta=None, error=None)
    threading.Thread(target=_detectar, args=(c, z), daemon=True).start(); return m


@app.post('/api/p/{pid}/cancelar')
def cancelar(pid: str):
    if lee(ruta(pid) / 'meta.json')['fase'] == 'detectando': _cancelar.add(pid)
    return {}


@app.post('/api/p/{pid}/agregar')
def agregar(pid: str, v: dict):
    import motor
    c = ruta(pid)
    if lee(c / 'meta.json')['fase'] != 'listo': raise HTTPException(409, 'Espera a que termine la detección.')
    g = motor.en_punto(orto(c), float(v['x']), float(v['y'])); q = ficha(g, m=1) if g is not None else None
    if q is None: raise HTTPException(404, 'SAM no encontró una piedra en ese punto. Prueba más al centro.')
    with _cand:
        P = lee(c / 'piedras.json', []); P.append(q); escribe(c / 'piedras.json', P); meta(c, n=len(P))
    return dict(i=len(P) - 1, piedra=P[-1])


@app.put('/api/p/{pid}/estado')
def guardar(pid: str, v: dict):
    c = ruta(pid)
    with _cand: escribe(c / 'estado.json', v)
    return {}


def final(c):
    """Geometrias finales en UTM, tal como se ven en pantalla."""
    m = lee(c / 'meta.json'); P = lee(c / 'piedras.json', []); E = ediciones(c) or {}
    fuera = set(E.get('eliminadas', [])); K = E.get('clases', {}); mn = float(E.get('minimo', 0)) * 10; paso = float(E.get('paso', 2)); giro = float(E.get('giro') or 0); org = E.get('origen'); L = []
    from shapely.affinity import affine_transform
    for i, q in enumerate(P):
        if i in fuera: continue
        if not q.get('m') and q['l'] < mn: continue
        g = poli(q['p'])
        if g.is_empty: continue
        k = K.get(str(i)); L.append((k if k in glosario.CLASES else glosario.RELLENO, affine_transform(g, [1, 0, 0, -1, m['x0'], m['y1']])))
    U = [box(a * paso, b * paso, (a + 1) * paso, (b + 1) * paso) for a, b in E.get('cuadros', [])]
    if giro or org: U = [affine_transform(u, exportar.ejes(giro, org)[0]) for u in U]
    return m, L, U, exportar.reticula([g for _, g in L] + U, paso, giro, org) if E.get('reticula', True) else []


@app.get('/api/p/{pid}/exportar/{f}')
def exporta(pid: str, f: str):
    c = ruta(pid)
    if f not in ('dxf', 'gpkg'): raise HTTPException(404)
    m, L, U, R = final(c)
    if not L and not U: raise HTTPException(422, 'Todavía no hay nada que exportar.')
    d = c / f'salida_{secrets.token_hex(4)}.{f}'
    try:
        if f == 'gpkg': exportar.gpkg(str(d), m['id'], L, U, R, m['crs'])
        else: exportar.dxf(str(d), m['id'], L, U, R)
    except Exception:
        d.unlink(missing_ok=True); traceback.print_exc(); raise HTTPException(500, f'No se pudo crear el {f.upper()}.')
    return FileResponse(d, filename=f"{m['id']}.{f}", background=BackgroundTask(d.unlink, missing_ok=True))


# al reiniciar: lo que quedo a medias
for _m in DATOS.glob('*/meta.json'):
    _v = lee(_m)
    if _v['fase'] == 'leyendo': meta(_m.parent, fase='error', error='La carga se interrumpió. Elimina este dibujo y vuelve a cargarlo.')
    elif _v['fase'] == 'detectando': meta(_m.parent, fase='listo', avance=0, error='La detección se interrumpió. Vuelve a iniciarla.')
app.mount('/', StaticFiles(directory=AQUI / 'static', html=True))

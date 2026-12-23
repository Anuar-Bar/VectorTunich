"""SAM 2.1 (base+) sobre la ortofoto: detectar todas las piedras, o una sola a partir de un clic."""
import os, threading
os.environ.setdefault('YOLO_CONFIG_DIR', '/tmp')
import numpy as np, cv2, torch
from torchvision.ops import nms
from shapely.geometry import Polygon
from shapely.strtree import STRtree
T, PASO, GSD, MALLA = 1024, 864, .0025, 40       # recuadro (px), avance, metros por pixel de trabajo, puntos por lado
AMIN, AMAX = 4e-4, 1.5                           # m2
DISP = 'cuda' if torch.cuda.is_available() else 'cpu'
MODELO = os.environ.get('MODELO_SAM', '/modelos/sam2.1_b.pt')
# filtros elegidos con dibujos manuales del T7: priorizan no omitir piedras
FILTRO = dict(area=.001, solidez=.8, alarg=.25, calidad=.5, contraste=0, verde=10)
_candado, _p = threading.Lock(), None            # un trabajo de GPU a la vez


class Cancelado(Exception):
    pass


def _sam():
    global _p
    if _p is None:
        from ultralytics.models.sam import SAM2Predictor
        p = SAM2Predictor(overrides=dict(conf=.25, task='segment', mode='predict', imgsz=T, model=MODELO, device=0 if DISP == 'cuda' else 'cpu', verbose=False, save=False))
        p.set_image(np.zeros((T, T, 3), np.uint8))   # fija los tamanos internos
        _p = p
    return _p


def _recorte(o, ox, oy):
    k = o['px'] / GSD
    A = np.float32([[1 / k, 0, ox / k], [0, 1 / k, oy / k]])
    m = cv2.warpAffine(o['mask'], A, (T, T), flags=cv2.INTER_NEAREST | cv2.WARP_INVERSE_MAP)
    if m.mean() < .02 * 255:
        return None, m
    return cv2.warpAffine(o['rgb'], A, (T, T), flags=(cv2.INTER_LINEAR if k < .8 else cv2.INTER_CUBIC) | cv2.WARP_INVERSE_MAP), m


def _rasgos_img(p, t):
    M = torch.tensor([123.675, 116.28, 103.53], device=DISP).view(3, 1, 1); S = torch.tensor([58.395, 57.12, 57.375], device=DISP).view(3, 1, 1)
    return p.get_im_features(((torch.from_numpy(t).to(DISP).permute(2, 0, 1).float() - M) / S)[None])


def _mascaras(p, fe, pts, sc_min=.55, st_min=.7):
    if len(pts) == 1:
        pts = pts.repeat(2, 1)
    c = pts.to(DISP)[:, None]
    lo, sc = p._inference_features(fe, c, torch.ones(len(c), 1, dtype=torch.int32, device=DISP), multimask_output=True)
    lo, sc = lo.float(), sc.float()
    a = (lo > 0).sum((1, 2)) * (GSD * 4) ** 2
    st = (lo > 1).sum((1, 2)) / (lo > -1).sum((1, 2)).clamp(min=1)
    ok = (sc > sc_min) & (st > st_min) & (a > AMIN) & (a < AMAX)
    lo, sc, st = lo[ok], sc[ok], st[ok]
    if not len(lo):
        return None
    b = lo > 0; fx, fy = b.any(1), b.any(2)
    bb = torch.stack([fx.float().argmax(1), fy.float().argmax(1), 255 - fx.flip(1).float().argmax(1), 255 - fy.flip(1).float().argmax(1)], 1).float()
    en = (bb[:, :2] > 1).all(1) & (bb[:, 2:] < 254).all(1)          # lo cortado por el borde sale completo en el recuadro vecino
    return (lo[en], torch.stack([sc, st], 1)[en], bb[en]) if en.any() else None


def _contorno(lo, b, ox, oy):
    """Mascara de baja resolucion -> contorno en pixeles de trabajo de toda la imagen."""
    X, Y = max(b[0] - 2, 0), max(b[1] - 2, 0)
    u = cv2.resize(lo[Y:b[3] + 3, X:b[2] + 3], None, fx=8, fy=8, interpolation=cv2.INTER_CUBIC)
    cs, _ = cv2.findContours((u > 0).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not cs:
        return None
    c = max(cs, key=cv2.contourArea)[:, 0].astype(float)
    return None if len(c) < 8 else (((c + .5) / 8 + [X, Y]) * 4 + [ox, oy]) * GSD      # metros desde la esquina superior izquierda, y hacia abajo


def _pol(c):
    g = Polygon(c).buffer(0)
    if g.geom_type == 'MultiPolygon':
        g = max(g.geoms, key=lambda s: s.area)
    return g if g.geom_type == 'Polygon' and not g.is_empty else None


def _pasa(c, sc, st, o, f=FILTRO):
    """Filtro por tamano, forma, color y confianza. Devuelve el puntaje o None."""
    px = o['px']; q = (c / px).astype(np.float32)
    a = abs(cv2.contourArea(q)) * px * px; hu = cv2.contourArea(cv2.convexHull(q)) * px * px; (_, _), (w, h), _ = cv2.minAreaRect(q)
    if a < f['area'] or a / max(hu, 1e-9) < f['solidez'] or min(w, h) / max(w, h, 1e-6) < f['alarg'] or sc * st < f['calidad']:
        return None
    pad = int(.03 / px) + 2; i0, j0 = np.maximum(np.floor(q.min(0)).astype(int) - pad, 0); i1, j1 = np.ceil(q.max(0)).astype(int) + pad
    r = o['rgb'][j0:j1, i0:i1]; v = o['mask'][j0:j1, i0:i1] > 0
    if not r.size:
        return None
    s = cv2.cvtColor(np.ascontiguousarray(r), cv2.COLOR_RGB2LAB).astype(np.float32)
    z = np.zeros(s.shape[:2], np.uint8); cv2.fillPoly(z, [np.round(q - [i0, j0] - .5).astype(np.int32)], 1)
    an = (cv2.dilate(z, np.ones((3, 3), np.uint8), iterations=max(1, int(.025 / px))) > 0) & (z == 0) & v; de = (z > 0) & v
    if not de.any() or not an.any():
        return None
    con = s[de][:, 0].mean() - s[an][:, 0].mean()
    return sc * st + .01 * con if con >= f['contraste'] and 128 - s[de][:, 1].mean() <= f['verde'] else None


def _sin_duplicados(L):
    L.sort(key=lambda v: -v[1]); G = [g for g, _ in L]
    if not G:
        return []
    t = STRtree(G); fuera = np.zeros(len(G), bool); out = []
    for i, g in enumerate(G):
        if fuera[i]:
            continue
        out.append(g)
        for j in t.query(g):
            if j > i and not fuera[j] and g.intersection(G[j]).area > .35 * min(g.area, G[j].area):
                fuera[j] = True
    return out


@torch.inference_mode()
def detectar(o, zona=None, avance=lambda f, n: None, cancelado=lambda: False):
    """Poligonos en metros locales. zona=(xa, ya, xb, yb) limita el trabajo."""
    with _candado:
        p = _sam(); H, W = o['mask'].shape; k = o['px'] / GSD
        g = (np.arange(MALLA) + .5) * T / MALLA; pts = torch.tensor(np.stack(np.meshgrid(g, g), -1).reshape(-1, 2), dtype=torch.float32)
        L = []
        def eje(largo, a, b):
            xs = np.arange(0, max(1, largo * k - (T - PASO)), PASO)
            return [x for x in xs if zona is None or (x * GSD < b and (x + T) * GSD > a)]
        z = zona or (0, 0, 0, 0); R = [(x, y) for y in eje(H, z[1], z[3]) for x in eje(W, z[0], z[2])]
        for n, (ox, oy) in enumerate(R):
            if cancelado():
                raise Cancelado
            avance(n / len(R), len(L)); t, mt = _recorte(o, ox, oy)
            if t is None:
                continue
            q = pts[torch.from_numpy(mt[pts[:, 1].long().numpy(), pts[:, 0].long().numpy()] > 0)]; M = []
            if not len(q):
                continue
            with torch.autocast(DISP, dtype=torch.float16 if DISP == 'cuda' else torch.bfloat16, enabled=DISP == 'cuda'):
                fe = _rasgos_img(p, t)
                for i in range(0, len(q), 128):
                    r = _mascaras(p, fe, q[i:i + 128])
                    if r: M.append(r)
            if not M:
                continue
            lo, Q, B = map(torch.cat, zip(*M)); s = nms(B, Q[:, 0] * Q[:, 1], .7)
            for l, (sc, st), b in zip(lo[s].cpu().numpy(), Q[s].cpu().numpy(), B[s].int().cpu().numpy()):
                c = _contorno(l, b, ox, oy); v = None if c is None else _pasa(c, sc, st, o)
                if v is None: continue
                r = _pol(c)
                if r is not None and (zona is None or (zona[0] <= r.centroid.x <= zona[2] and zona[1] <= r.centroid.y <= zona[3])):
                    L.append((r, v))
        avance(1, len(L))
        return _sin_duplicados(L)


@torch.inference_mode()
def en_punto(o, x, y):
    """La piedra que esta debajo del punto (metros locales), o None. Aqui no se filtra por color ni tamano: la eligio el usuario."""
    with _candado:
        p = _sam(); ox, oy = x / GSD - T / 2, y / GSD - T / 2; t, _ = _recorte(o, ox, oy)
        if t is None:
            return None
        with torch.autocast(DISP, dtype=torch.float16 if DISP == 'cuda' else torch.bfloat16, enabled=DISP == 'cuda'):
            r = _mascaras(p, _rasgos_img(p, t), torch.tensor([[T / 2, T / 2]]), .3, .4)
        if r is None:
            return None
        lo, Q, B = r
        for i in (Q[:, 0] * Q[:, 1]).argsort(descending=True).tolist():
            c = _contorno(lo[i].cpu().numpy(), B[i].int().cpu().numpy(), ox, oy); g = None if c is None else _pol(c)
            if g is not None and g.buffer(.01).contains(__import__('shapely').Point(x, y)):
                return g
    return None

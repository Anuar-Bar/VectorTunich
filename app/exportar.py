"""Dibujo final -> DXF y GeoPackage, con los layers y colores del glosario."""
import os
import numpy as np, ezdxf
from ezdxf.colors import aci2rgb
from glosario import CUADRO, LAYERS, RETICULA


def ejes(giro=0, origen=None):
    """Matrices de shapely (a UTM, a la cuadricula). Giro en grados desde el norte, positivo hacia el este; sin origen, multiplos UTM."""
    t = np.radians(giro); c, s = float(np.cos(t)), float(np.sin(t)); x, y = origen or (0, 0)
    return [c, s, -s, c, x, y], [c, -s, s, c, y * s - x * c, -x * s - y * c]


def reticula(geoms, paso, giro=0, origen=None):
    """Lineas de la cuadricula que cubren todo el dibujo."""
    if not geoms:
        return []
    if giro or origen:
        from shapely.affinity import affine_transform
        (a, b, d, e, x, y), inv = ejes(giro, origen); f = lambda p: (a * p[0] + b * p[1] + x, d * p[0] + e * p[1] + y)
        return [(f(p), f(q)) for p, q in reticula([affine_transform(g, inv) for g in geoms], paso)]
    b = np.array([g.bounds for g in geoms]); x0, y0 = np.floor(b[:, :2].min(0) / paso) * paso; x1, y1 = np.ceil(b[:, 2:].max(0) / paso) * paso
    n, m = round((x1 - x0) / paso) + 1, round((y1 - y0) / paso) + 1
    return [((float(x0 + i * paso), float(y0)), (float(x0 + i * paso), float(y1))) for i in range(n)] + \
           [((float(x0), float(y0 + j * paso)), (float(x1), float(y0 + j * paso))) for j in range(m)]


def dxf(ruta, idr, piedras, cuadros, lineas):
    """piedras: [(layer, poligono)]"""
    d = ezdxf.new('R2010'); d.header['$INSUNITS'] = 6; m = d.modelspace(); suf = '_' + idr.split('_')[-1]
    usa = {c for c, _ in piedras} | ({CUADRO} if cuadros else set()) | ({RETICULA} if lineas else set())
    for k, (c, w) in LAYERS.items():
        if k in usa: d.layers.add(k + suf, color=c, lineweight=w)
    for a, b in lineas: m.add_line(a, b, dxfattribs={'layer': RETICULA + suf})
    for k, g in [*piedras, *((CUADRO, g) for g in cuadros)]:
        m.add_lwpolyline([(float(x), float(y)) for x, y in g.exterior.coords[:-1]], close=True, dxfattribs={'layer': k + suf})
    P = [q for _, g in piedras for q in g.exterior.coords] + [q for g in cuadros for q in g.exterior.coords] + [q for l in lineas for q in l]
    if P:                                            # abre centrado: las coordenadas UTM quedan muy lejos del origen
        a, b = np.min(P, 0), np.max(P, 0); e0, e1 = (float(a[0]), float(a[1]), 0), (float(b[0]), float(b[1]), 0)
        d.set_modelspace_vport(height=float(max(b[1] - a[1], (b[0] - a[0]) / 1.8) * 1.1), center=(float((a[0] + b[0]) / 2), float((a[1] + b[1]) / 2)))
        d.header['$EXTMIN'], d.header['$EXTMAX'] = e0, e1; m.reset_extents(e0, e1)
    d.saveas(ruta)


def gpkg(ruta, idr, piedras, cuadros, lineas, crs):
    import shapely
    from pyogrio.raw import write
    from shapely.geometry import LineString
    if os.path.exists(ruta): os.remove(ruta)
    hexa = lambda k: '#%02x%02x%02x' % tuple(aci2rgb(LAYERS[k][0])); n = 0
    def capa(nombre, gs, tipo, campos):
        nonlocal n
        if not gs: return
        write(ruta, shapely.to_wkb(np.array(gs, object)), [np.array(v) for v in campos.values()], list(campos), layer=nombre, driver='GPKG', geometry_type=tipo, crs=crs, append=n > 0); n += 1
    G = [g for _, g in piedras]; K = [k for k, _ in piedras]
    lados = [sorted(np.hypot(*(np.diff(np.array(g.minimum_rotated_rectangle.exterior.coords)[:3], axis=0).T))) for g in G]
    capa('piedras', G, 'Polygon', dict(id_registro=[idr] * len(G), layer=K, largo_cm=[round(100 * l[1], 1) for l in lados], ancho_cm=[round(100 * l[0], 1) for l in lados], area_cm2=[round(1e4 * g.area, 1) for g in G], color=[hexa(k) for k in K]))
    capa(CUADRO.lower(), cuadros, 'Polygon', dict(id_registro=[idr] * len(cuadros), layer=[CUADRO] * len(cuadros), color=[hexa(CUADRO)] * len(cuadros)))
    capa('reticula', [LineString(l) for l in lineas], 'LineString', dict(id_registro=[idr] * len(lineas), layer=[RETICULA] * len(lineas), color=[hexa(RETICULA)] * len(lineas)))

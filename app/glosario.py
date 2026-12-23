"""Codigos de layer: los de DATOS/glosario.json si existe; si no, los del ejemplo."""
import json, os, re
from pathlib import Path
from ezdxf.lldxf.const import VALID_DXF_LINEWEIGHTS
USOS = ('muro', 'relleno', 'cuadro', 'reticula')


def leer(p):
    try:
        v = json.loads(p.read_text('utf-8-sig')); L = v['codigos']; N = [q['codigo'] for q in L]
        for q in L:
            if not re.fullmatch(r'[A-Za-z0-9_-]{1,30}', q['codigo']): raise ValueError(f"el código «{q['codigo']}» solo puede llevar letras, números y guiones")
            if not q.get('nombre'): raise ValueError(f"a {q['codigo']} le falta el nombre")
            if q.get('color') not in range(1, 256): raise ValueError(f"el color de {q['codigo']} debe ser un número de AutoCAD, de 1 a 255")
            if q.get('grosor', 0) not in VALID_DXF_LINEWEIGHTS: raise ValueError(f"el grosor de {q['codigo']} va en centésimas de mm y debe ser uno de AutoCAD: {', '.join(map(str, VALID_DXF_LINEWEIGHTS))}")
        if len({n.upper() for n in N}) < len(N): raise ValueError('hay códigos repetidos')
        for u in USOS:
            if sum(q.get('uso') == u for q in L) != 1: raise ValueError(f'debe haber exactamente un código con "uso": "{u}"')
        return L, v.get('alias', {})
    except (ValueError, KeyError, TypeError, AttributeError) as e:
        raise SystemExit(f'No se pudo leer {p}: ' + (f'falta {e}' if isinstance(e, KeyError) else str(e)))


_p = Path(os.environ.get('DATOS', '/datos')) / 'glosario.json'
CODIGOS, ALIAS = leer(_p if _p.exists() else Path(__file__).parent / 'glosario.ejemplo.json')      # ALIAS: nombres de campos en dibujos guardados con otra version
MURO, RELLENO, CUADRO, RETICULA = (next(q['codigo'] for q in CODIGOS if q.get('uso') == u) for u in USOS)
LAYERS = {q['codigo']: (q['color'], q.get('grosor', 0)) for q in CODIGOS}
# para la pantalla: relleno, muro, los iniciales y despues los que se agregan de la lista
PIEDRAS = sorted((q for q in CODIGOS if q.get('uso') not in ('cuadro', 'reticula')), key=lambda q: 0 if q.get('uso') == 'relleno' else 1 if q.get('uso') == 'muro' else 2 if q.get('inicial') else 3)
CLASES = {q['codigo'] for q in PIEDRAS}

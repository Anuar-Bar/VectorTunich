'use strict';
const $ = s => document.querySelector(s), el = (t, a = {}, ...h) => { const e = document.createElement(t); for (const k in a) k in e ? e[k] = a[k] : e.setAttribute(k, a[k]); e.append(...h); return e; };
const nf = new Intl.NumberFormat('es-MX'), CL = [], NOM = {};      // CL: 0 relleno, 1 muro, despues los demas codigos del glosario
const TINTA = ['#fff04d', '#4d7dff', '#b36bff', '#ffffff', '#ffb3a7', '#00b894', '#c08a1e', '#ff9ecf', '#8fb8d8', '#a8a800', '#a0522d', '#c7a6ff'];      // para los codigos agregados; en DXF y GPKG va el color del glosario
let GLOS = [], BASE = 2, CUADRO = '', RETICULA = '';
const COL = ['#00d9f5', '#ff8c00', '#ff3cdc', '#7dff3c'], VERDE = '#00e676', PASOS = ['1. Detectar', '2. Limpiar', '3. Clasificar', '4. Cuadrícula', '5. Exportar'];
async function api(u, o = {}) {
  if (o.json) { o.body = JSON.stringify(o.json); o.headers = { 'Content-Type': 'application/json' }; delete o.json; }
  let r; try { r = await fetch('api/' + u, o); } catch { throw Error('No hay conexión con el servidor.'); }
  if (!r.ok) { let d; try { d = (await r.json()).detail; } catch { } throw Error(typeof d === 'string' ? d : 'El servidor no pudo completar la acción.'); }
  return r.json();
}
function preguntar(texto, boton, valor) {            // devuelve true / texto, o null si se cancela
  const d = $('#dlg'), i = $('#din'); $('#dtx').textContent = texto; $('#dsi').textContent = boton; i.hidden = valor === undefined; i.required = !i.hidden; i.value = valor ?? ''; d.returnValue = 'no'; d.showModal(); i.hidden ? $('#dsi').focus() : i.select();
  return new Promise(r => d.onclose = () => r(d.returnValue !== 'si' ? null : i.hidden ? true : i.value.trim()));
}
let tAviso; function aviso(t, mal) { const a = $('#aviso'); a.textContent = t; a.className = mal ? 'mal' : ''; clearTimeout(tAviso); tAviso = setTimeout(() => a.textContent = '', mal ? 6000 : 3200); }

/* ---------- inicio ---------- */
let tLista;
async function listar() {
  clearTimeout(tLista); if ($('#inicio').hidden) return;
  try {
    const L = await api('proyectos'), u = $('#lista'); u.replaceChildren();
    if (!L.length) u.append(el('li', {}, 'Aún no hay dibujos.'));
    for (const m of L) {
      const f = { leyendo: 'Leyendo la ortofoto…', detectando: `Detectando, ${Math.round(100 * m.avance)} %`, listo: m.detectado ? `${nf.format(m.n)} piedras detectadas` : 'Sin detectar', error: m.error }[m.fase];
      u.append(el('li', {}, el('button', { className: 'abre', disabled: m.fase === 'leyendo' || m.fase === 'error', onclick: () => location.hash = m.pid }, el('b', {}, m.id), el('small', { className: m.fase === 'error' ? 'error' : '' }, f), el('small', {}, m.archivo)),
        el('button', { className: 'plano', ariaLabel: 'Eliminar ' + m.id, onclick: async () => { if (await preguntar(`¿Eliminar el dibujo ${m.id} de la aplicación? La ortofoto original no se toca.`, 'Eliminar')) { try { await api('p/' + m.pid, { method: 'DELETE' }); } catch (e) { $('#einicio').textContent = e.message; } listar(); } } }, 'Eliminar')));
    }
    if (L.some(m => ['leyendo', 'detectando'].includes(m.fase))) tLista = setTimeout(listar, 1200);
  } catch (e) { $('#einicio').textContent = e.message; }
}
function idNuevo() {
  const v = $('#nid').value.trim(); $('#einicio').textContent = '';
  if (/^[A-Za-z0-9][\w-]{0,40}$/.test(v)) return v;
  $('#einicio').textContent = 'Primero escribe el ID del dibujo, por ejemplo T1_00001.'; $('#nid').focus(); return null;
}
async function esperar(pid) {
  $('#subida').hidden = false; $('#psub').removeAttribute('value'); $('#tsub').textContent = 'Leyendo la ortofoto…';
  for (; ;) { const m = await api('p/' + pid); if (m.fase === 'error') throw Error(m.error); if (m.fase !== 'leyendo') break; await new Promise(r => setTimeout(r, 700)); }
  $('#nid').value = ''; location.hash = pid;
}
async function cargarCon(f) { try { await esperar((await f()).pid); } catch (e) { $('#einicio').textContent = e.message; } $('#subida').hidden = true; $('#archivo').value = ''; listar(); }
function subir(f) {
  if (!f) return; const id = idNuevo(); if (!id) { $('#archivo').value = ''; return; }
  cargarCon(() => new Promise((ok, mal) => {
    const x = new XMLHttpRequest(); $('#subida').hidden = false; x.open('PUT', `api/proyectos?id=${encodeURIComponent(id)}&nombre=${encodeURIComponent(f.name)}`);
    x.upload.onprogress = e => { $('#psub').value = e.loaded / e.total; $('#tsub').textContent = `Subiendo ${f.name}: ${Math.round(100 * e.loaded / e.total)} %`; };
    x.onerror = () => mal(Error('Se cortó la conexión al subir el archivo.')); x.onload = () => { let r = {}; try { r = JSON.parse(x.response); } catch { } x.status < 300 ? ok(r) : mal(Error(typeof r.detail === 'string' ? r.detail : 'No se pudo subir el archivo.')); }; x.send(f);
  }));
}
$('#archivo').onchange = e => subir(e.target.files[0]);
for (const n of ['dragover', 'dragleave', 'drop']) $('#soltar').addEventListener(n, e => { e.preventDefault(); $('#soltar').classList.toggle('encima', n === 'dragover'); if (n === 'drop') subir(e.dataTransfer.files[0]); });
async function arbol(sub) {
  try {
    const r = await api('entrada?sub=' + encodeURIComponent(sub)), j = n => r.sub ? r.sub + '/' + n : n; $('#ruta').textContent = '/' + r.sub; const u = $('#arbol'); u.replaceChildren();
    if (r.sub) u.append(el('li', {}, el('button', { onclick: () => arbol(r.sub.split('/').slice(0, -1).join('/')) }, 'Subir un nivel')));
    for (const c of r.carpetas) u.append(el('li', {}, el('button', { onclick: () => arbol(j(c)) }, c + '/')));
    for (const a of r.archivos) u.append(el('li', {}, el('button', { onclick: () => { const id = idNuevo(); if (id) cargarCon(() => api('proyectos', { method: 'POST', json: { id, archivo: j(a.nombre) } })); } }, a.nombre, el('span', {}, nf.format(a.mb) + ' MB'))));
    if (!u.children.length) $('#ruta').textContent += '  (vacía: aquí aparecen las ortofotos de la carpeta «entrada»)';
  } catch (e) { $('#einicio').textContent = e.message; }
}
$('#serv').ontoggle = e => e.target.open && !$('#arbol').children.length && arbol('');

/* ---------- taller: datos ---------- */
let M = null, P = [], E = null, sel = new Set(), paso = 0, herr = 'mover', pasado = [], futuro = [], V = { x: 0, y: 0, s: 100 };
const vacio = () => ({ del: [], cls: [], man: [], zonas: [], cuadros: new Set(), min: 0, largo_muro: 15, paso: 2, giro: 0, org: null, ret: true, cod: [] });
const visible = i => !E.del[i] && (P[i].m || P[i].l >= E.min * 10);
const copiaE = e => ({ ...e, del: e.del.slice(), cls: e.cls.slice(), man: e.man.slice(), cod: e.cod.slice(), zonas: e.zonas.map(z => z.slice()), cuadros: new Set(e.cuadros) });
function preparar(q) {
  const v = q.p, n = v.length / 2, xy = new Float64Array(v.length), d = new Path2D(); let a = 1e9, b = 1e9, c = -1e9, e = -1e9, A = 0, cx = 0, cy = 0;
  for (let i = 0; i < n; i++) { const x = xy[2 * i] = v[2 * i] / 1000, y = xy[2 * i + 1] = v[2 * i + 1] / 1000; i ? d.lineTo(x, y) : d.moveTo(x, y); a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); e = Math.max(e, y); }
  for (let i = 0, j = n - 1; i < n; j = i++) { const X = xy[2 * j] - a, Y = xy[2 * j + 1] - b, x = xy[2 * i] - a, y = xy[2 * i + 1] - b, k = X * y - x * Y; A += k; cx += (X + x) * k; cy += (Y + y) * k; }
  d.closePath(); return { xy, d, b: [a, b, c, e], c: [a + cx / (3 * A), b + cy / (3 * A)], A: Math.abs(A / 2), l: q.l, m: !!q.m };
}
function dentro(xy, x, y) { let r = false; const n = xy.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) { const yi = xy[2 * i + 1], yj = xy[2 * j + 1]; if (yi > y !== yj > y && x < (xy[2 * j] - xy[2 * i]) * (y - yi) / (yj - yi) + xy[2 * i]) r = !r; } return r; }
/* cambios con deshacer */
let ultTipo = null;
function cambiar(f, tipo = null) { if (!tipo || tipo !== ultTipo) { pasado.push(copiaE(E)); if (pasado.length > 60) pasado.shift(); } ultTipo = tipo; futuro = []; f(E); tocar(); }
function tocar() { for (const i of sel) if (!visible(i)) sel.delete(i); guardar(); barra(); refrescar(); pintar(); }
function mover_historia(a, b) {
  if (!a.length) return; b.push(copiaE(E)); const n = a.pop(); ultTipo = null;
  for (let i = n.del.length; i < P.length; i++) { n.del[i] = 1; n.cls[i] = 0; n.man[i] = 0; }      // piedras agregadas despues de esa foto
  E = n; tocar(); panel();
}
$('#deshacer').onclick = () => mover_historia(pasado, futuro); $('#rehacer').onclick = () => mover_historia(futuro, pasado);
function barra() { $('#deshacer').disabled = !pasado.length; $('#rehacer').disabled = !futuro.length; }
const plano = () => { const clases = {}; E.cls.forEach((c, i) => { if (c) clases[i] = CL[c]; }); return { version: 1, eliminadas: E.del.flatMap((d, i) => d ? [i] : []), clases, manuales: E.man.flatMap((d, i) => d ? [i] : []), zonas: E.zonas, cuadros: [...E.cuadros].map(k => k.split(',').map(Number)), minimo: E.min, largo_muro: E.largo_muro, paso: E.paso, giro: E.giro, origen: E.org, reticula: E.ret, codigos: E.cod }; };
let tG, pend = false, enVuelo = Promise.resolve();
function guardar() { pend = true; $('#guardado').textContent = 'Guardando…'; clearTimeout(tG); tG = setTimeout(() => volcar().catch(() => { }), 500); }
function volcar() {
  clearTimeout(tG); if (!pend || !M) return enVuelo; pend = false; const pid = M.pid, json = plano();
  return enVuelo = enVuelo.catch(() => { }).then(() => api(`p/${pid}/estado`, { method: 'PUT', json })).then(() => { if (!pend) $('#guardado').textContent = 'Guardado'; }, e => { pend = true; $('#guardado').textContent = 'Sin guardar'; aviso(e.message, 1); throw e; });
}
addEventListener('beforeunload', e => { if (pend) { volcar(); e.preventDefault(); } });
async function traer(conservar) {
  const r = await api(`p/${M.pid}/piedras`); P = r.piedras.map(preparar); const e = r.estado;
  if (!conservar) { E = vacio(); pasado = []; futuro = []; if (e) { for (const i of e.eliminadas) E.del[i] = 1; for (const i in e.clases) E.cls[i] = Math.max(0, CL.indexOf(e.clases[i])); for (const i of e.manuales) E.man[i] = 1; E.zonas = e.zonas; E.cuadros = new Set(e.cuadros.map(k => k.join())); E.min = e.minimo; E.largo_muro = e.largo_muro; E.paso = e.paso; E.giro = e.giro || 0; E.org = e.origen || null; E.ret = e.reticula; E.cod = (e.codigos || []).filter(q => CL.includes(q.k)); } }
  for (let i = 0; i < P.length; i++) { E.del[i] ??= 0; E.cls[i] ??= 0; E.man[i] ??= 0; }
  sel.clear();
}
async function abrir(pid) {
  try { M = await api('p/' + pid); if (M.fase === 'error' || M.fase === 'leyendo') throw Error(M.error || 'La ortofoto aún se está leyendo.'); $('#inicio').hidden = true; $('#taller').hidden = false; await traer(); }
  catch (e) { M = null; $('#taller').hidden = true; $('#inicio').hidden = false; $('#einicio').textContent = e.message; history.replaceState(0, '', location.pathname); return listar(); }
  document.title = M.id; $('#tid').textContent = M.id; $('#guardado').textContent = ''; tejas.clear(); medir(); encuadrar(); barra(); ir(M.detectado ? 1 : 0); if (M.fase === 'detectando') vigilar();
}
async function ruta() {
  if (M) { try { await volcar(); } catch { } } const h = location.hash.slice(1); clearTimeout(tV);
  if (h) return abrir(h); M = null; document.title = 'VectorTunich'; $('#taller').hidden = true; $('#inicio').hidden = false; listar();
}
addEventListener('hashchange', ruta); $('#volver').onclick = () => location.hash = '';
$('#tid').onclick = async () => { const v = await preguntar('ID del dibujo', 'Guardar', M.id); if (v) try { M = await api('p/' + M.pid, { method: 'PATCH', json: { id: v } }); $('#tid').textContent = document.title = M.id; } catch (e) { aviso(e.message, 1); } };
let tV;
async function vigilar() {
  clearTimeout(tV); const pid = M?.pid; if (!pid) return;
  try { const m = await api('p/' + pid); if (M?.pid !== pid) return; M = m; if (m.fase === 'detectando') { const b = $('#pdet'); if (b) { b.value = m.avance; $('#tdet').textContent = `${Math.round(100 * m.avance)} %` + (m.resta == null ? '' : m.resta < 60 ? ', falta menos de un minuto' : `, faltan unos ${Math.ceil(m.resta / 60)} minutos`); } else if (paso === 0) panel(); tV = setTimeout(vigilar, 800); return; } }
  catch (e) { aviso(e.message, 1); tV = setTimeout(vigilar, 3000); return; }
  if (M.error) aviso(M.error, 1);
  if (M.avance === 1) { const parcial = zonaPed; await volcar().catch(() => { }); await traer(parcial); if (parcial) { zonificar(E); guardar(); } barra(); aviso(`${nf.format(M.nuevas)} piedras detectadas`); if (!P.length) { panel(); pintar(); } else ir(1); } else { panel(); pintar(); }
}
let zonaPed = false;
async function detectar(z) {
  if (!z && P.length && !await preguntar('Se reemplazarán las piedras y todas las ediciones de este dibujo.', 'Volver a detectar')) return;
  try { await volcar(); zonaPed = !!z; M = await api(`p/${M.pid}/detectar`, { method: 'POST', json: { zona: z || null } }); usar('mover'); panel(); vigilar(); } catch (e) { aviso(e.message, 1); }
}
/* clasificacion por estructura: respeta lo que se cambio a mano */
function zonificar(e) { const Z = e.zonas.map(z => Float64Array.from(z)); for (let i = 0; i < P.length; i++) if (!e.man[i]) e.cls[i] = P[i].l >= e.largo_muro * 10 && Z.some(z => dentro(z, ...P[i].c)) ? 1 : 0; }

/* ---------- panel ---------- */
const h3 = t => el('h3', {}, t), txt = t => el('p', {}, t), bot = (t, f, c = '', d = false) => el('button', { className: c, onclick: f, disabled: d }, t);
function ir(n) { paso = n; $('#pasos').replaceChildren(...PASOS.map((t, i) => { const b = bot(t, () => ir(i), '', i > 0 && !P.length); if (i === n) b.setAttribute('aria-current', 'step'); return b; })); usar(['mover', 'clic', 'clic', 'cuadro', 'mover'][n]); if (n === 0 || n > 2) sel.clear(); panel(); pintar(); }
function herramientas(L) { return el('div', { className: 'fila herr' }, ...L.map(([k, t, tip]) => { const b = bot(t, () => usar(k)); b.dataset.h = k; b.title = tip; b.setAttribute('aria-pressed', herr === k); return b; })); }
let grosor = 1, usada = false, pos = null;                       // diametro del pincel en pixeles de pantalla; usada: la seleccion ya se clasifico
const SELE = [['clic', 'Pincel', 'Haz clic o arrastra sobre las piedras'], ['rect', 'Recuadro', 'Arrastra un rectángulo'], ['lazo', 'Mano alzada', 'Rodea las piedras con el ratón'], ['mover', 'Mover', 'Arrastra el plano']];
function pincel() {
  const o = el('output', {}), r = el('input', { type: 'range', min: 1, max: 150, step: 1, value: grosor, id: 'gro' }), f = () => { grosor = +r.value; o.textContent = grosor === 1 ? 'Clic' : grosor + ' px'; circulo(); }; r.oninput = f; f();
  return el('div', { className: 'pincel' }, el('div', { className: 'desl' }, el('label', { htmlFor: 'gro' }, 'Grosor del pincel'), o), r);
}
function usar(h) { herr = h; trazo = null; circulo(); if (h !== 'zona' || paso === 3) vert = []; for (const b of document.querySelectorAll('[data-h]')) b.setAttribute('aria-pressed', b.dataset.h === h); $('#c').style.cursor = h === 'mover' ? 'grab' : h === 'reti' ? 'move' : h === 'clic' ? 'default' : 'crosshair'; pintar(); }
const cuenta = () => { let n = 0; const k = CL.map(() => 0); for (let i = 0; i < P.length; i++) if (visible(i)) { n++; k[E.cls[i]]++; } return { n, k }; };
const elegidas = f => cambiar(e => { for (const i of sel) f(e, i); });
const eliminar = () => { if (!sel.size) return; const n = sel.size; elegidas((e, i) => e.del[i] = 1); aviso(`${nf.format(n)} ${n === 1 ? 'piedra eliminada' : 'piedras eliminadas'}`); };
const reiniciar = () => { sel.clear(); cambiar(e => { e.min = 0; for (let i = 0; i < P.length; i++) e.del[i] = P[i].m ? 1 : 0; }); aviso('Limpieza reiniciada. Con Deshacer la recuperas'); };
const clasificar = c => { if (sel.size) { elegidas((e, i) => { e.cls[i] = c; e.man[i] = 1; }); usada = true; } };
const color = k => { if (k === CUADRO) return VERDE; const i = CL.indexOf(k); return i < BASE ? COL[i] || TINTA[(TINTA.length - 1 - i % TINTA.length)] : TINTA[(E.cod.find(q => q.k === k)?.c ?? 0) % TINTA.length]; }, orden = () => [1, 0, ...CL.map((k, i) => i).slice(2, BASE), ...E.cod.map(q => CL.indexOf(q.k))];
function agregarCodigo(k) { if (!k || E.cod.some(q => q.k === k)) return; let c = 0; while (E.cod.some(q => q.c === c)) c++; cambiar(e => e.cod.push({ k, c })); aviso(`${k} agregado`); }
const icono = k => { const i = el('i'); i.style.background = color(k); return i; }, dato = (k, v, ic) => { const s = el('span'); if (ic) s.append(icono(ic)); s.append(k); return el('div', { className: 'dato' }, s, el('b', {}, v)); };
let refrescar = () => { };
function panel() {
  const p = $('#panel'), A = (...x) => p.append(...x); p.replaceChildren(); refrescar = () => { };
  if (paso === 0) {
    A(h3('Ortofoto'), dato('Tamaño', `${(M.ancho * M.px).toFixed(1)} × ${(M.alto * M.px).toFixed(1)} m`), dato('Resolución', `${(1000 * M.px).toFixed(1)} mm/px`), dato('Coordenadas', M.crs.length < 20 ? M.crs : 'Definidas en el archivo'), h3('Detección con SAM 2.1'));
    if (M.fase === 'detectando') return A(el('progress', { id: 'pdet', max: 1, value: M.avance }), el('p', { id: 'tdet' }, 'Preparando el modelo…'), bot('Cancelar', () => api(`p/${M.pid}/cancelar`, { method: 'POST' }).catch(e => aviso(e.message, 1))));
    A(txt('Si solo te interesa una parte, detecta por recuadro: tarda menos y puedes repetirlo.'), bot('Detectar toda la ortofoto', () => detectar(null), 'fuerte ancho')); const r = bot('Detectar en un recuadro', () => { usar('zonadet'); aviso('Arrastra el recuadro sobre la ortofoto'); }, 'ancho'); r.dataset.h = 'zonadet'; A(el('div', { className: 'herr' }, r));
    if (P.length) A(bot('Continuar', () => ir(1), 'ancho'));
  } else if (paso === 1) {
    const o = el('output', {}, E.min + ' cm'), r = el('input', { type: 'range', min: 0, max: 80, step: 1, value: E.min, id: 'tam' }), n = txt(''); r.oninput = () => cambiar(e => { e.min = +r.value; }, 'min'); r.onchange = () => ultTipo = null;
    A(h3('Tamaño'), el('div', { className: 'desl' }, el('label', { htmlFor: 'tam' }, 'Largo mínimo de piedra'), o), r, n, h3('Seleccionar'), herramientas(SELE), pincel(), txt('El pincel va sumando piedras; con Ctrl las quita de la selección. En recuadro y mano alzada, suma con Mayús.'));
    const d = bot('Eliminar selección', eliminar, 'fuerte ancho'), k = bot('Conservar solo la selección', () => cambiar(e => { for (let i = 0; i < P.length; i++) if (visible(i) && !sel.has(i)) e.del[i] = 1; }), 'ancho'), q = bot('Quitar selección', () => { sel.clear(); refrescar(); pintar(); }, 'ancho');
    A(d, k, q, h3('Corregir directo'), herramientas([['agregar', 'Agregar piedra', 'Haz clic en una piedra que falte'], ['quitar', 'Quitar piedra', 'Haz clic o arrastra para eliminar']]), txt('Agregar: SAM traza la piedra que señales. Quitar: elimina al momento lo que toque el pincel.'));
    const re = bot('Reiniciar limpieza', reiniciar, 'ancho'); A(h3('Empezar de nuevo'), re, txt('Deja las piedras como salieron de la detección. No cambia estructuras ni cuadros.'));
    (refrescar = () => { const c = cuenta(); o.textContent = E.min + ' cm'; r.value = E.min; n.textContent = `${nf.format(c.n)} piedras a la vista` + (sel.size ? `, ${nf.format(sel.size)} seleccionadas` : ''); d.disabled = k.disabled = q.disabled = !sel.size; re.disabled = !E.min && !P.some((v, i) => v.m ? !E.del[i] : E.del[i]); })();
  } else if (paso === 2) {
    const zb = bot('Delimitar estructura', () => { usar('zona'); aviso('Marca los vértices con clics; cierra con doble clic o Intro'); }, 'ancho'); zb.dataset.h = 'zona'; const zl = el('div'), lm = el('input', { type: 'number', id: 'lq', min: 0, max: 100, value: E.largo_muro }); lm.style.width = '5rem'; lm.onchange = () => cambiar(e => { e.largo_muro = Math.min(100, Math.max(0, +lm.value || 0)); zonificar(e); });
    A(h3('Estructura'), txt(`Las piedras dentro del contorno pasan a ${CL[1]}; las demás quedan en ${CL[0]}.`), el('div', { className: 'herr' }, zb), zl, el('div', { className: 'zona' }, el('label', { htmlFor: 'lq' }, `${CL[1]} desde (cm de largo)`), lm), h3('Corregir a mano'), herramientas(SELE), pincel(), h3('Pasar la selección a'));
    let B = [], pin = null; const lc = el('div'), mas = el('select', { id: 'mas', ariaLabel: 'Agregar código del glosario' }), n = txt(''); mas.onchange = () => { mas.blur(); agregarCodigo(mas.value); }; A(lc, mas, n);
    const botones = () => {
      pin = E.cod.slice(); B = orden().map((c, i) => { const k = CL[c], b = bot('', () => clasificar(c), 'clase'), s = el('span'), f = el('div', { className: 'codigo' }, b); b.append(icono(k), el('span', {}, el('b', {}, k), ' ' + NOM[k]), s, el('kbd', {}, i < 9 ? i + 1 : '')); let x = null; if (i >= BASE) { x = bot('×', () => cambiar(e => { e.cod = e.cod.filter(q => q.k !== k); }), 'plano'); x.ariaLabel = 'Quitar ' + k + ' de la lista'; f.append(x); } return [b, c, s, x, f]; });
      mas.hidden = GLOS.length <= orden().length; lc.replaceChildren(...B.map(q => q[4])); mas.replaceChildren(el('option', { value: '' }, 'Agregar código del glosario…'), ...[...new Set(GLOS.map(q => q.grupo))].map(t => el('optgroup', { label: t }, ...GLOS.filter(q => q.grupo === t && !orden().includes(CL.indexOf(q.k))).map(q => el('option', { value: q.k }, `${q.k} · ${q.nombre}`)))).filter(q => q.children.length));
    };
    (refrescar = () => { if (!pin || pin.length !== E.cod.length || pin.some((q, i) => q.k !== E.cod[i].k)) botones(); const c = cuenta(); lm.value = E.largo_muro; n.textContent = sel.size ? `${nf.format(sel.size)} seleccionadas` : 'Selecciona piedras para cambiarlas de layer.'; for (const [b, k, s, x] of B) { b.disabled = !sel.size; s.textContent = nf.format(c.k[k]); if (x) { x.disabled = E.cls.includes(k); x.title = x.disabled ? 'Tiene piedras asignadas' : 'Quitar de la lista'; } }
      zl.replaceChildren(...E.zonas.map((z, i) => el('div', { className: 'zona' }, `Estructura ${i + 1}`, bot('Quitar', () => cambiar(e => { e.zonas.splice(i, 1); zonificar(e); }), 'plano')))); })();
  } else if (paso === 3) {
    const n = txt(''), s = el('select', { id: 'ps' }, ...[1, 1.5, 2, 3, 4, 5].map(v => el('option', { value: v, selected: v === E.paso }, v + ' m'))); s.style.font = 'inherit'; s.onchange = () => cambiar(e => { e.paso = +s.value; e.cuadros.clear(); });
    const gi = el('input', { type: 'number', id: 'giro', min: -45, max: 45, step: .1, value: E.giro }), no = bot('Volver a la cuadrícula UTM', () => { cambiar(e => { e.giro = 0; e.org = null; e.cuadros.clear(); }); usar('cuadro'); }, 'ancho'), al = bot('Alinear con dos puntos', () => { usar('alinear'); aviso('Marca un vértice de la cuadrícula y luego otro sobre la misma línea'); }), mv = bot('Mover cuadrícula', () => { usar('reti'); aviso('Arrastra la cuadrícula; los cuadros marcados van con ella'); });
    al.dataset.h = 'alinear'; mv.dataset.h = 'reti'; gi.style.width = '5rem'; gi.oninput = () => { if (gi.value !== '' && gi.checkValidity()) cambiar(e => girar(e, +gi.value), 'giro'); }; gi.onchange = () => { ultTipo = null; gi.value = E.giro; };
    A(h3('Cuadrícula'), el('div', { className: 'zona' }, el('label', { htmlFor: 'ps' }, 'Tamaño del cuadro'), s), el('div', { className: 'zona' }, el('label', { htmlFor: 'giro' }, 'Giro desde el norte (°)'), gi), el('div', { className: 'fila herr' }, al, mv), no, txt('Giro positivo hacia el este, negativo hacia el oeste. Entre dos vértices, la distancia se clava en 1, 1.5, 2, 3 o 4 m y da el tamaño del cuadro; más lejos, cuenta cuadros del tamaño elegido. Alinear o volver a UTM quita los cuadros marcados.'), h3(`Cuadros excavados (${CUADRO})`), txt('Haz clic en cada cuadro excavado, o arrastra para marcar varios. Otro clic lo quita.'), herramientas([['cuadro', 'Marcar cuadros', ''], ['mover', 'Mover plano', '']]), n);
    const q = bot('Quitar todos', () => cambiar(e => e.cuadros.clear()), 'ancho'), ch = el('input', { type: 'checkbox', checked: E.ret }); ch.onchange = () => cambiar(e => e.ret = ch.checked); A(q, el('label', { className: 'chk' }, ch, `Incluir la cuadrícula (${RETICULA}) al exportar`));
    (refrescar = () => { n.textContent = `${E.cuadros.size} cuadros marcados`; q.disabled = !E.cuadros.size; ch.checked = E.ret; s.value = E.paso; if (document.activeElement !== gi) gi.value = E.giro; no.disabled = !E.giro && !E.org; })();
  } else {
    const c = cuenta(); A(h3('Contenido del dibujo')); for (const k of orden()) if (c.k[k]) A(dato(CL[k], nf.format(c.k[k]), CL[k])); A(dato(CUADRO, E.cuadros.size, CUADRO), dato(RETICULA, E.ret ? `cada ${E.paso} m${E.giro ? `, giro ${E.giro}°` : ''}` : 'no se incluye'), h3('Exportar'));
    const f = el('div', { className: 'fila' }); for (const x of ['dxf', 'gpkg']) { const b = bot('.' + x, () => bajar(x, b), 'fuerte', !c.n && !E.cuadros.size); f.append(b); } A(f, h3('¿Hay otro monumento en la ortofoto?'), txt('Crea otro dibujo con su propio ID. Reutiliza las piedras ya detectadas, sin tus ediciones.'), bot('Nuevo dibujo con esta ortofoto', async () => { const id = await preguntar('ID del nuevo dibujo', 'Crear', ''); if (id) try { location.hash = (await api(`p/${M.pid}/copia`, { method: 'POST', json: { id } })).pid; } catch (e) { aviso(e.message, 1); } }, 'ancho'));
  }
}
async function bajar(x, b) {
  b.disabled = true; try { await volcar(); const r = await fetch(`api/p/${M.pid}/exportar/${x}`); if (!r.ok) throw Error((await r.json().catch(() => ({}))).detail || 'No se pudo exportar.'); const a = el('a', { href: URL.createObjectURL(await r.blob()), download: `${M.id}.${x}` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); aviso(`${M.id}.${x} listo`); } catch (e) { aviso(e.message, 1); } b.disabled = false;
}

/* ---------- lienzo ---------- */
const cv = $('#c'), g = cv.getContext('2d'), tejas = new Map(); let W = 1, H = 1, dpr = 1, pedido = 0, trazo = null, vert = [], raton = null;
function medir() { dpr = devicePixelRatio || 1; W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; pintar(); }
new ResizeObserver(medir).observe(cv);
function encuadrar() { let b = [0, 0, M.ancho * M.px, M.alto * M.px]; V.s = Math.min(W / (b[2] - b[0]), H / (b[3] - b[1])) * .95 || 1; V.x = (b[0] + b[2]) / 2; V.y = (b[1] + b[3]) / 2; pintar(); }
$('#encuadrar').onclick = encuadrar; $('#vorto').onchange = $('#vrell').onchange = pintar;
function aM(x, y) { return [(x - W / 2) / V.s + V.x, (y - H / 2) / V.s + V.y]; }
function pintar() { if (!pedido) pedido = requestAnimationFrame(dibujar); }
function teja(n, i, j) { const k = `${n}/${i}/${j}`; let t = tejas.get(k); if (!t) { t = new Image(); t.onload = () => { t.ok = 1; pintar(); }; t.src = `api/p/${M.pid}/m/${k}`; } else tejas.delete(k); tejas.set(k, t); if (tejas.size > 500) tejas.delete(tejas.keys().next().value); return t; }
function capaOrto(n, a) { const e = M.px * 2 ** n * 512, w = Math.ceil(M.ancho / 2 ** n), h = Math.ceil(M.alto / 2 ** n); for (let j = Math.max(0, Math.floor(a[1] / e)); j * 512 < h && j * e < a[3]; j++) for (let i = Math.max(0, Math.floor(a[0] / e)); i * 512 < w && i * e < a[2]; i++) { const t = teja(n, i, j); if (t.ok) g.drawImage(t, i * e, j * e, t.width * e / 512, t.height * e / 512); } }
function linea(xy, cerrar) { g.beginPath(); for (let i = 0; i < xy.length; i += 2) i ? g.lineTo(xy[i], xy[i + 1]) : g.moveTo(xy[i], xy[i + 1]); if (cerrar) g.closePath(); }
function dibujar() {
  pedido = 0; if (!M || !E) return; const u = 1 / V.s, o = $('#vorto').checked, rel = $('#vrell').checked, a = [...aM(0, 0), ...aM(W, H)];
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = o ? '#2b3230' : '#fff'; g.fillRect(0, 0, W, H); g.setTransform(dpr * V.s, 0, 0, dpr * V.s, dpr * (W / 2 - V.x * V.s), dpr * (H / 2 - V.y * V.s)); g.lineJoin = 'round';
  if (o) { const n = Math.max(0, Math.min(M.niveles - 1, Math.floor(Math.log2(1 / (M.px * V.s * dpr))))); if (n < M.niveles - 1) capaOrto(M.niveles - 1, a); capaOrto(n, a); }
  const al = herr === 'alinear' && vert.length && raton && Math.hypot(vert[0] - raton[0], vert[1] - raton[1]) * V.s > 10 ? clavar(...vert, ...raton) : null;
  if (paso >= 3) { const real = E; if (al) E = { ...E, ...al.e, cuadros: new Set() }; reticula(a, u, o); E = real; }
  const G = CL.map(() => []), S = [];
  for (let i = 0; i < P.length; i++) { const b = P[i].b; if (b[2] < a[0] || b[0] > a[2] || b[3] < a[1] || b[1] > a[3] || !visible(i)) continue; sel.has(i) ? S.push(P[i]) : G[paso > 1 ? E.cls[i] : 0].push(P[i]); }
  const fina = V.s < 60;
  G.forEach((L, k) => { if (!L.length) return; const tono = color(CL[k]); g.fillStyle = tono + (o ? '40' : '90'); if (rel) for (const q of L) g.fill(q.d); if (!fina && o) { g.strokeStyle = '#000a'; g.lineWidth = 3.4 * u; for (const q of L) g.stroke(q.d); } g.strokeStyle = o ? tono : '#17211f'; g.lineWidth = (fina ? 1 : 1.6) * u; for (const q of L) g.stroke(q.d); });
  g.fillStyle = '#ff2b2b80'; for (const q of S) g.fill(q.d); for (const [c, w] of [['#000', 5], ['#fff', 2.4]]) { g.strokeStyle = c; g.lineWidth = w * u; for (const q of S) g.stroke(q.d); }
  if (paso === 2) for (const z of E.zonas) { linea(z, 1); g.strokeStyle = '#000'; g.lineWidth = 5 * u; g.stroke(); g.strokeStyle = '#ffe600'; g.lineWidth = 2.5 * u; g.stroke(); }
  if (vert.length) { linea(al ? [...vert, ...al.q] : raton ? [...vert, ...raton] : vert, 0); g.strokeStyle = '#ffe600'; g.lineWidth = 2.5 * u; g.stroke(); g.fillStyle = '#ffe600'; for (let i = 0; i < vert.length; i += 2) { g.beginPath(); g.arc(vert[i], vert[i + 1], 4 * u, 0, 7); g.fill(); } if (al) { g.beginPath(); g.arc(...al.q, 5 * u, 0, 7); g.fill(); etiqueta(al); } }
  if (trazo && trazo.v) { if (trazo.t === 'lazo') linea(trazo.v, 1); else { const [x, y, X, Y] = trazo.v; linea([x, y, X, y, X, Y, x, Y], 1); } g.fillStyle = '#ffffff30'; g.fill(); g.setLineDash([6 * u, 4 * u]); g.strokeStyle = '#fff'; g.lineWidth = 1.6 * u; g.stroke(); g.setLineDash([]); }
  escala(o);
}
/* cuadricula: u, v en metros sobre sus ejes; sin origen propio son los multiplos UTM */
const aUV = (x, y) => { const t = E.giro * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), [ox, oy] = E.org || [0, 0], dx = M.x0 + x - ox, dy = M.y1 - y - oy; return [dx * c - dy * s, dx * s + dy * c]; };
const deUV = (u, v) => { const t = E.giro * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), [ox, oy] = E.org || [0, 0]; return [ox + u * c + v * s - M.x0, M.y1 - (oy - u * s + v * c)]; };
const celda = (x, y) => aUV(x, y).map(q => Math.floor(q / E.paso));
const correr = (e, i, j) => { e.cuadros = new Set([...e.cuadros].map(k => { const [a, b] = k.split(',').map(Number); return [a + i, b + j].join(); })); };
function fijar(e) { if (e.org) return; const p = e.paso, i = Math.round((M.x0 + M.ancho * M.px / 2) / p), j = Math.round((M.y1 - M.alto * M.px / 2) / p); e.org = [i * p, j * p]; correr(e, -i, -j); }      // origen propio: un nodo al centro de la ortofoto
function girar(e, t) {                                            // los cuadros marcados giran con la cuadricula
  const p = e.paso; if (t) fijar(e);
  e.giro = t; if (!t && e.org && e.org.every(q => q % p === 0)) { correr(e, e.org[0] / p, e.org[1] / p); e.org = null; }
}
function clavar(x, y, X, Y) {                                     // segundo vertice: 1, 1.5, 2, 3 o 4 m; mas lejos, cuadros completos del tamano elegido
  const d = Math.hypot(X - x, Y - y) || 1e-9; let p = E.paso, n = 1; if (d <= 4.5) p = [1, 1.5, 2, 3, 4].reduce((a, b) => Math.abs(b - d) < Math.abs(a - d) ? b : a); else n = Math.max(1, Math.round(d / p));
  let t = Math.atan2(X - x, y - Y) * 180 / Math.PI; t -= 90 * Math.round(t / 90); const k = n * p / d;
  return { d, p, n, q: [x + (X - x) * k, y + (Y - y) * k], e: { giro: Math.round(t * 100) / 100 || 0, org: [M.x0 + x, M.y1 - y], paso: p } };
}
function alinear(...v) { const r = clavar(...v); cambiar(e => { Object.assign(e, r.e); e.cuadros.clear(); }); usar('cuadro'); aviso(`Cuadrícula alineada: ${r.e.giro}°, cuadros de ${r.p} m`); }
function etiqueta(r) { const t = `${r.n * r.p} m` + (r.n > 1 ? ` = ${r.n} cuadros de ${r.p} m` : '') + `   (medido ${r.d.toFixed(2)})`, x = (r.q[0] - V.x) * V.s + W / 2, y = (r.q[1] - V.y) * V.s + H / 2; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.font = '600 14px "Segoe UI",system-ui,sans-serif'; g.textAlign = 'left'; const w = g.measureText(t).width + 16, X = Math.max(4, Math.min(W - w - 4, x + 14)), Y = Math.max(4, Math.min(H - 30, y - 34)); g.fillStyle = '#17211f'; g.fillRect(X, Y, w, 26); g.fillStyle = '#ffe600'; g.fillText(t, X + 8, Y + 18); }
function reticula(a, u, o) {
  const p = E.paso; for (const k of E.cuadros) { const [i, j] = k.split(',').map(Number), q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].flatMap(([a, b]) => deUV(a * p, b * p)); linea(q, 1); g.fillStyle = VERDE + '38'; g.fill(); g.strokeStyle = o ? VERDE : '#00883e'; g.lineWidth = 3 * u; g.stroke(); }
  if (!E.ret && paso === 4 || p * V.s < 5) return; const w = M.ancho * M.px, h = M.alto * M.px, A = Math.max(a[0], -p), B = Math.min(a[2], w + p), C = Math.max(a[1], -p), D = Math.min(a[3], h + p); const Q = [[A, C], [B, C], [B, D], [A, D]].map(q => aUV(...q)), [u0, v0, u1, v1] = [Math.min, Math.max].flatMap(f => [0, 1].map(k => f(...Q.map(q => q[k])))); if (B <= A || D <= C) return;
  g.save(); g.beginPath(); g.rect(A, C, B - A, D - C); g.clip(); g.strokeStyle = o ? '#ffffffb0' : '#8a9793'; g.lineWidth = u; g.beginPath(); const raya = (...q) => { g.moveTo(...deUV(q[0], q[1])); g.lineTo(...deUV(q[2], q[3])); };
  for (let i = Math.ceil(u0 / p); i * p <= u1; i++) raya(i * p, v0, i * p, v1); for (let j = Math.ceil(v0 / p); j * p <= v1; j++) raya(u0, j * p, u1, j * p); g.stroke(); g.restore();
}
function escala(o) { const L = [50, 20, 10, 5, 2, 1, .5, .2, .1, .05].find(v => v * V.s < 160) || .05, w = L * V.s; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#fffffff0'; g.fillRect(W - w - 30, H - 40, w + 20, 32); g.fillStyle = '#17211f'; g.fillRect(W - w - 20, H - 17, w, 4); g.font = '13px "Segoe UI",system-ui,sans-serif'; g.textAlign = 'center'; g.fillText(L < 1 ? L * 100 + ' cm' : L + ' m', W - w / 2 - 20, H - 23); }
function acercar(f, x, y) { const [a, b] = aM(x, y); V.s = Math.min(4000, Math.max(2, V.s * f)); V.x = a - (x - W / 2) / V.s; V.y = b - (y - H / 2) / V.s; pintar(); }
cv.addEventListener('wheel', e => { e.preventDefault(); acercar(Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0015)), e.offsetX, e.offsetY); }, { passive: false });
let barraEsp = false;
function bajo(x, y) { let r = -1; for (let i = 0; i < P.length; i++) { const b = P[i].b; if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && visible(i) && dentro(P[i].xy, x, y) && (r < 0 || P[i].A < P[r].A)) r = i; } return r; }
/* pincel: piedras a menos de r del tramo a-b */
const aSeg = (px, py, ax, ay, bx, by) => { const x = bx - ax, y = by - ay, k = x * x + y * y, t = k ? Math.max(0, Math.min(1, ((px - ax) * x + (py - ay) * y) / k)) : 0; return Math.hypot(px - ax - t * x, py - ay - t * y); };
const lado = (ax, ay, bx, by, x, y) => (bx - ax) * (y - ay) - (by - ay) * (x - ax) > 0;
function tocadas(ax, ay, bx, by, r) {
  const x0 = Math.min(ax, bx) - r, x1 = Math.max(ax, bx) + r, y0 = Math.min(ay, by) - r, y1 = Math.max(ay, by) + r, R = [];
  for (let i = 0; i < P.length; i++) {
    const { b, xy } = P[i]; if (b[0] > x1 || b[2] < x0 || b[1] > y1 || b[3] < y0 || !visible(i)) continue; let si = dentro(xy, bx, by) || dentro(xy, ax, ay);
    for (let n = xy.length, k = 0, j = n - 2; !si && k < n; j = k, k += 2) { const cx = xy[j], cy = xy[j + 1], dx = xy[k], dy = xy[k + 1]; si = aSeg(dx, dy, ax, ay, bx, by) <= r || aSeg(ax, ay, cx, cy, dx, dy) <= r || aSeg(bx, by, cx, cy, dx, dy) <= r || lado(ax, ay, bx, by, cx, cy) !== lado(ax, ay, bx, by, dx, dy) && lado(cx, cy, dx, dy, ax, ay) !== lado(cx, cy, dx, dy, bx, by); }
    if (si) R.push(i);
  }
  return R;
}
function aplicar(L) {
  if (trazo.t === 'quitar') { if (L.length) { trazo.n += L.length; cambiar(e => { for (const i of L) e.del[i] = 1; }, 'pincel'); } return; }
  const n = sel.size; for (const i of L) trazo.menos ? sel.delete(i) : sel.add(i); if (sel.size !== n) { refrescar(); pintar(); }
}
function circulo() { const c = $('#circ'); c.hidden = !pos || grosor < 4 || herr !== 'clic' && herr !== 'quitar'; if (!c.hidden) { c.style.width = c.style.height = grosor + 'px'; c.style.transform = `translate(${pos[0] - grosor / 2}px,${pos[1] - grosor / 2}px)`; } }
cv.onpointerdown = e => {
  if (!M) return; cv.focus({ preventScroll: true }); cv.setPointerCapture(e.pointerId); const m = aM(e.offsetX, e.offsetY);
  if (e.button || barraEsp || herr === 'mover') { trazo = { t: 'mover', x: e.offsetX, y: e.offsetY }; cv.style.cursor = 'grabbing'; return; }
  if (herr === 'rect' || herr === 'zonadet') trazo = { t: herr, v: [...m, ...m], mas: e.shiftKey }; else if (herr === 'lazo') trazo = { t: 'lazo', v: [...m], mas: e.shiftKey };
  else if (herr === 'cuadro') { const k = celda(...m).join(), pon = !E.cuadros.has(k); cambiar(x => pon ? x.cuadros.add(k) : x.cuadros.delete(k)); trazo = { t: 'cuadro', pon }; }
  else if (herr === 'clic' || herr === 'quitar') {
    if (usada && herr === 'clic') { sel.clear(); refrescar(); pintar(); } usada = false; ultTipo = null; const i = bajo(...m), L = grosor > 1 ? tocadas(...m, ...m, grosor / 2 / V.s) : i < 0 ? [] : [i];
    trazo = { t: herr, m, n: 0, menos: e.ctrlKey || e.metaKey, ya: L.length && L.every(i => sel.has(i)) ? L : null }; aplicar(L);
  }
  else if (herr === 'reti') { ultTipo = null; trazo = { t: 'reti', a: m }; }
  else if (herr === 'alinear') { if (!vert.length) { vert.push(...m); pintar(); } else if (Math.hypot(vert[0] - m[0], vert[1] - m[1]) * V.s > 10) { const v = vert; vert = []; alinear(...v, ...m); } }
  else if (herr === 'agregar') agregar(...m);
  else if (herr === 'zona' && e.detail < 2) { if (vert.length >= 6 && Math.hypot(vert[0] - m[0], vert[1] - m[1]) * V.s < 10) cerrarZona(); else { vert.push(...m); pintar(); } }
};
cv.onpointermove = e => {
  if (!M) return; const m = aM(e.offsetX, e.offsetY); raton = m; pos = [e.offsetX, e.offsetY]; circulo(); $('#coord').textContent = `E ${(M.x0 + m[0]).toFixed(2)}   N ${(M.y1 - m[1]).toFixed(2)}`;
  if (trazo) { const t = trazo; if (t.m) { if (!t.arr && Math.hypot(t.m[0] - m[0], t.m[1] - m[1]) * V.s < 3) return; t.arr = true; const L = tocadas(...t.m, ...m, grosor / 2 / V.s); t.m = m; aplicar(L); return; } if (t.t === 'mover') { V.x -= (e.offsetX - t.x) / V.s; V.y -= (e.offsetY - t.y) / V.s; t.x = e.offsetX; t.y = e.offsetY; } else if (t.t === 'lazo') { const n = t.v.length; if (Math.hypot(t.v[n - 2] - m[0], t.v[n - 1] - m[1]) * V.s > 3) t.v.push(...m); } else if (t.t === 'cuadro') { const k = celda(...m).join(); if (E.cuadros.has(k) !== t.pon) { t.pon ? E.cuadros.add(k) : E.cuadros.delete(k); tocar(); } } else if (t.t === 'reti') cambiar(e => { if (!t.o) { fijar(e); t.o = e.org; } e.org = [t.o[0] + m[0] - t.a[0], t.o[1] - m[1] + t.a[1]]; }, 'reti'); else { t.v[2] = m[0]; t.v[3] = m[1]; } pintar(); } else if (vert.length) pintar();
};
cv.onpointerup = cv.onpointercancel = e => {
  const t = trazo; trazo = null; if (!t) { const m = aM(e.offsetX, e.offsetY), v = vert; if (herr === 'alinear' && v.length && e.type === 'pointerup' && Math.hypot(v[0] - m[0], v[1] - m[1]) * V.s > 10) { vert = []; alinear(...v, ...m); } return; }      // tambien vale arrastrar de un vertice al otro
  if (t.t === 'reti') { ultTipo = null; return pintar(); }
  if (t.m) { ultTipo = null; if (t.t === 'quitar') { if (t.n) aviso(`${nf.format(t.n)} ${t.n === 1 ? 'piedra eliminada' : 'piedras eliminadas'}`); } else if (t.ya && !t.arr) { for (const i of t.ya) sel.delete(i); refrescar(); pintar(); } return; } if (t.t === 'mover') { usarCursor(); return; } if (e.type === 'pointercancel' || t.t === 'cuadro') return pintar();
  const r = t.t !== 'lazo' && [Math.min(t.v[0], t.v[2]), Math.min(t.v[1], t.v[3]), Math.max(t.v[0], t.v[2]), Math.max(t.v[1], t.v[3])]; if (t.t === 'zonadet') { (r[2] - r[0]) * V.s > 5 ? detectar(r) : pintar(); return; }
  if (!t.mas || usada) sel.clear(); usada = false; for (let i = 0; i < P.length; i++) { const [x, y] = P[i].c; if (visible(i) && (r ? x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3] : t.v.length > 5 && dentro(t.v, x, y))) sel.add(i); } refrescar(); pintar();
};
const usarCursor = () => cv.style.cursor = herr === 'mover' ? 'grab' : herr === 'reti' ? 'move' : herr === 'clic' ? 'default' : 'crosshair';
cv.oncontextmenu = e => e.preventDefault(); cv.onpointerleave = () => { raton = pos = null; circulo(); $('#coord').textContent = ''; pintar(); };
cv.ondblclick = () => herr === 'zona' && cerrarZona();
function cerrarZona() { const z = vert; if (z.length < 6) return aviso('Marca al menos tres vértices', 1); vert = []; cambiar(e => { e.zonas.push(z); zonificar(e); }); usar('clic'); aviso(`Estructura ${E.zonas.length} delimitada`); }
let agregando = false;
async function agregar(x, y) {
  if (agregando) return; if (bajo(x, y) >= 0) return aviso('Ahí ya hay una piedra'); agregando = true; aviso('Trazando…'); const pid = M.pid;
  try { const r = await api(`p/${pid}/agregar`, { method: 'POST', json: { x, y } }); if (M?.pid !== pid) return; if (r.i !== P.length) { await volcar(); await traer(); } else { pasado.push(copiaE(E)); futuro = []; P.push(preparar(r.piedra)); E.del.push(0); E.cls.push(0); E.man.push(0); zonificar(E); tocar(); } aviso('Piedra agregada'); } catch (e) { aviso(e.message, 1); } finally { agregando = false; }
}
addEventListener('keydown', e => {
  if (!M || $('#dlg').open || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') return; const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) { e.preventDefault(); k === 'y' || e.shiftKey ? $('#rehacer').click() : $('#deshacer').click(); }
  else if (e.ctrlKey || e.metaKey) return;
  else if (k === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); barraEsp = true; } else if ((k === 'delete' || k === 'backspace') && (paso === 1 || paso === 2)) { e.preventDefault(); eliminar(); }
  else if (k === 'escape') { if (vert.length) vert = []; else sel.clear(); trazo = null; refrescar(); pintar(); } else if (k === 'enter' && herr === 'zona' && vert.length) { e.preventDefault(); cerrarZona(); } else if (paso === 2 && /^[1-9]$/.test(k) && orden()[k - 1] !== undefined) clasificar(orden()[k - 1]);
});
addEventListener('keyup', e => { if (e.key === ' ') barraEsp = false; });
api('estado').then(r => { GLOS = r.glosario; CUADRO = r.cuadro; RETICULA = r.reticula; BASE = GLOS.filter(q => q.inicial).length; for (const q of GLOS) { CL.push(q.k); NOM[q.k] = q.nombre; } ruta(); }, e => $('#einicio').textContent = e.message);

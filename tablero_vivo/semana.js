/* Semana lista para analizar, a partir de una hoja leída en vivo o del historial guardado */
(function (root) {
"use strict";
const M = typeof module !== "undefined" ? require("./motor.js") : root.Motor;
function deHoja(h, viva) {
  const ap = h.apertura(); const s = { nombre: h.nombre, ini: h.ini, fin: h.fin, actual: h.actual, cerrada: h.cerrada, viva: viva && !h.cerrada, ops: h.operaciones(viva), saldados: [], pend: [], own0: null, enc: viva ? h.encabezado() : null };
  if (ap) { s.own0 = {}; for (const k in ap.fisico) { const x = ap.fisico[k] + (ap.pend[k] || 0); if (Math.abs(x) > 0.004) s.own0[k] = x; }
    const c = h.cerrada; h.cerrada = false; const top = h.pendientes(); h.cerrada = c;
    s.saldados = top.filter(p => Object.keys(p.imp).length && (p.fin || !s.viva)); s.pend = s.viva ? top.filter(p => !p.fin) : []; }
  if (viva && h.cerrada) s.pend = h.pendientes().filter(p => !p.fin);
  if (viva) { s.fisHoja = h.fisicoVivo(); s.cierres = h.fechasCierres(h.cerrada ? h.iniPend : h.n).map(([r, f]) => [r + 1, f]); }
  return s;
}
function codificar(sems) {
  const T = { caja: [""], det: [""], cli: [""], oper: [""], info: [""] }, I = {}; for (const k in T) I[k] = new Map([["", 0]]);
  const id = (k, x) => { x = x || ""; if (!I[k].has(x)) { I[k].set(x, T[k].length); T[k].push(x); } return I[k].get(x); };
  const imp = (o) => { const ks = Object.keys(o.imp); if (!ks.length) return 0; if (ks.length === 2 && o.imp[o.cajaD] === o.debe && o.imp[o.cajaH] === -o.haber && o.cajaD !== o.cajaH) return 1; const a = []; for (const k of ks) a.push(id("caja", k), +o.imp[k].toFixed(4)); return a; };
  const op = (o, ini) => [o.fila, o.ope || 0, o.fecha == null ? 0 : Math.round((o.fecha - ini) / M.DIA), (o.fin ? 1 : 0) | (o.pen ? 2 : 0) | (o.can ? 4 : 0) | (o.q ? 8 : 0), id("det", o.detalle), id("cli", o.cliente), id("oper", o.operador), id("info", o.info), o.debe, id("caja", o.cajaD), o.cot, o.haber, id("caja", o.cajaH), imp(o)];
  const caj = o => { if (!o) return null; const a = []; for (const k in o) a.push(id("caja", k), +o[k].toFixed(4)); return a; };
  const S = sems.map(s => ({ n: s.nombre, i: s.ini, f: s.fin, a: s.actual ? 1 : 0, c: s.cerrada ? 1 : 0, v: s.viva ? 1 : 0, w: caj(s.own0), o: s.ops.map(o => op(o, s.ini)), s: (s.saldados || []).map(o => op(o, s.ini)), p: (s.pend || []).map(o => op(o, s.ini)) }));
  return { T, S };
}
function decodificar(E) {
  const { T, S } = E;
  const op = (a, ini) => { const o = { fila: a[0], ope: a[1] || null, fecha: ini + a[2] * M.DIA, fin: !!(a[3] & 1), pen: !!(a[3] & 2), can: !!(a[3] & 4), q: !!(a[3] & 8), detalle: T.det[a[4]], cliente: T.cli[a[5]], operador: T.oper[a[6]], info: T.info[a[7]], debe: a[8], cajaD: T.caja[a[9]], cot: a[10], haber: a[11], cajaH: T.caja[a[12]], imp: {} };
    if (a[13] === 1) { o.imp[o.cajaD] = o.debe; o.imp[o.cajaH] = -o.haber; } else if (a[13]) for (let i = 0; i < a[13].length; i += 2) o.imp[T.caja[a[13][i]]] = a[13][i + 1]; return o; };
  const caj = a => { if (!a) return null; const o = {}; for (let i = 0; i < a.length; i += 2) o[T.caja[a[i]]] = a[i + 1]; return o; };
  return S.map(s => ({ nombre: s.n, ini: s.i, fin: s.f, actual: !!s.a, cerrada: !!s.c, viva: !!s.v, own0: caj(s.w), ops: s.o.map(o => op(o, s.i)), saldados: s.s.map(o => op(o, s.i)), pend: s.p.map(o => op(o, s.i)) }));
}
const api = { deHoja, codificar, decodificar }; if (typeof module !== "undefined") module.exports = api; else root.Semana = api;
})(typeof window !== "undefined" ? window : globalThis);

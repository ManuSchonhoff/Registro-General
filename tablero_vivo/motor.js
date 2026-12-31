/* Motor del tablero: convierte lo que devuelve get_values (texto con formato) en semanas, operaciones y saldos.
   Solo lee. Mismas reglas que registro/leer.py y registro/analisis.py. */
(function (root) {
"use strict";
const J = root.TABLERO_CFG || (typeof require !== "undefined" ? require("../config.json") : null);   // en la página lo inyecta armar.py
const V = J.tablero_vivo, COT = J.cotizaciones;
const CFG = { moneda: {}, volumenDetalle: J.detalles_que_son_volumen, excluir: J.excluir_clientes_de_volumen, rangoArs: J.rango_cotizacion_ars,
  eur: V.eur_dueno, brl: COT.brl_por_usd, gbp: COT.gbp_en_usd, pyg: V.columnas_egresos, umbrales: V.umbrales, conc: J.tablero_v2.umbrales, refresco: V.refresco_seg, sinValor: V.cajas_sin_valor || [] };
for (const t of [J.moneda_por_caja, V.cajas_extra]) for (const k in t) CFG.moneda[k] = t[k] === "USD Exterior" ? "EXT" : t[k];
/* Cómo agrupa las cajas el dueño en "Calculo Semanal" */
const GRUPO = {}; for (const g in V.grupos_dueno) for (const k of V.grupos_dueno[g]) GRUPO[k] = g;

function num(s) {
  if (typeof s === "number") return s;
  if (s == null) return null;
  let t = String(s).trim();
  if (!t || !/\d/.test(t)) return null;
  let neg = /^\(.*\)$/.test(t) || /^[^\d]*-/.test(t);
  const pct = /%$/.test(t);
  t = t.replace(/^[^\d,.]+/, "").replace(/[)%\s]+$/, "");
  if (!/^[\d.,]+(E[+-]?\d+)?$/i.test(t)) return null;
  t = t.replace(/\./g, "").replace(",", ".");
  let x = parseFloat(t);
  if (!isFinite(x)) return null;
  if (pct) x /= 100;
  return neg ? -x : x;
}
const low = s => (s == null ? "" : String(s)).trim().toLowerCase();
const norm = s => String(s == null ? "" : s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const RE_SEM = /^(\d{2})\/?(\d{2}) - (\d{2})\/?(\d{2})/;
const DIA = 864e5;
const iso = d => new Date(d).toISOString().slice(0, 10);
const utc = (y, m, d) => Date.UTC(y, m - 1, d);

function rangoSemana(nombre, anio) {
  const m = RE_SEM.exec(String(nombre).trim()); if (!m) return null;
  const ini = utc(anio, +m[2], +m[1]); let fin = utc(anio, +m[4], +m[3]);
  if (fin < ini) fin = utc(anio + 1, +m[4], +m[3]);
  return { ini, fin };
}

/* Pestañas semanales con su año: si una pestaña empieza antes que la anterior, pasó a otro año */
function pestanas(titulos, anioBase) {
  let anio = anioBase, prev = null; const out = [];
  for (const t of titulos) { const m = RE_SEM.exec(String(t).trim()); if (!m) continue; let r = rangoSemana(t, anio); if (prev != null && r.ini < prev - 60 * DIA) { anio++; r = rangoSemana(t, anio); } prev = r.ini; out.push({ titulo: t, anio, ini: r.ini, fin: r.fin }); }
  return out.sort((a, b) => a.ini - b.ini);
}
class Hoja {
  constructor(nombre, valores, anio) {
    this.nombre = nombre; this.v = valores; this.n = valores.length;
    const r = rangoSemana(nombre, anio); this.ini = r.ini; this.fin = r.fin;
    let f = -1; for (let i = 0; i < 8 && i < this.n; i++) if (this.c(i, 0) === "Fin") { f = i; break; }
    if (f < 1) throw new Error("La hoja " + nombre + " no tiene la fila de títulos (Fin / Pen / Can)");
    this.hdrRow = f - 1; this.d0 = f + 1; this.hdr = [];
    const H = valores[this.hdrRow] || [];
    for (let c = 17; c < H.length; c++) {
      const h = String(H[c] || "").trim(); if (h === "Data") break;
      if (h && h !== "1" && h !== "1.0") this.hdr.push([c, h.toUpperCase()]);
    }
    this.actual = this.c(4, 6) === "Cambio General";
    this._estructura();
  }
  c(r, c) { const f = this.v[r]; const x = f && f[c]; return x == null ? "" : String(x).trim(); }
  n_(r, c) { return num(this.v[r] && this.v[r][c]); }
  imp(r) { const o = {}; const f = this.v[r]; if (!f) return o;
    for (const [c, h] of this.hdr) { const x = num(f[c]); if (x && Math.abs(x) > 1e-6) o[h] = (o[h] || 0) + x; } return o; }
  _estructura() {
    const cier = [], bal = [];
    for (let r = this.d0; r < this.n; r++) { const F = this.c(r, 5); if (F === "Cierre") cier.push(r); else if (F === "Balance") bal.push(r); }
    this.cierres = cier; const primero = cier.length ? cier[0] : this.d0 - 1; this.primero = primero;
    const aps = bal.filter(r => low(this.c(r, 6)).startsWith("apertura") && r > primero);
    let iniPend, ultOps;
    if (aps.length) { iniPend = aps[aps.length - 1]; ultOps = Math.max(...cier.filter(r => r < iniPend)); }
    else if (this.actual && cier.length > 1) { iniPend = cier[cier.length - 2]; ultOps = iniPend; }
    else { iniPend = this.n; ultOps = cier.length ? cier[cier.length - 1] : primero; }
    const ultimo = cier.length ? cier[cier.length - 1] : primero;
    this.cerrada = aps.length > 0 && ultimo > aps[aps.length - 1];
    const antes = bal.filter(r => r < primero);
    this.iniOps = this.actual ? primero + 1 : (antes.length ? Math.max(...antes) : this.d0 - 1) + 1;
    this.iniPend = iniPend; this.cierreFinal = ultimo; this.bal = bal; this.ultOps = ultOps;
    this.finPend = ultimo > iniPend ? ultimo : this.n;
  }
  fechasCierres(finBloque) {
    const res = []; let prev = null;
    for (const r of this.cierres) {
      if (r <= this.iniOps && !(this.actual && r >= this.iniOps)) continue;
      if (r > finBloque) continue;
      const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(this.c(r, 16)); let d = null;
      if (m) for (const y of (m[3] ? [+m[3]] : [new Date(this.ini).getUTCFullYear(), new Date(this.fin).getUTCFullYear()])) {
        const t = utc(y, +m[2], +m[1]); if (t >= this.ini && t <= this.fin && (prev == null || t >= prev)) { d = t; break; } }
      if (d == null) d = prev == null ? this.ini : Math.min(prev + DIA, this.fin);
      res.push([r, d]); prev = d;
    }
    return res;
  }
  /* vivo = semana en curso: las operaciones llegan hasta el final de la hoja */
  operaciones(vivo) {
    const hasta = vivo && !this.cerrada ? this.n : this.iniPend;
    const fechas = this.fechasCierres(vivo && !this.cerrada ? this.n : this.iniPend);
    const out = []; let k = 0;
    for (let r = this.iniOps; r < hasta; r++) {
      while (k < fechas.length && fechas[k][0] <= r) k++;
      const F = this.c(r, 5), G = this.c(r, 6);
      if (!G || F === "Cierre" || F === "Balance") continue;
      const D = this.c(r, 3); if (!/^(\d+([.,]\d+)?|#.*)$/.test(D)) continue;
      const fecha = k < fechas.length ? fechas[k][1] : (fechas.length ? fechas[fechas.length - 1][1] + DIA : this.ini);
      let op = this.c(r, 7); if (op === "coco") op = "Coco";
      out.push({ fila: r + 1, ope: num(D), fecha: Math.min(fecha, this.fin), fin: this.c(r, 0) === "TRUE", pen: this.c(r, 1) === "TRUE", can: this.c(r, 2) === "TRUE",
        info: this.c(r, 4), detalle: F, cliente: G, operador: op || "Sin operador",
        debe: this.n_(r, 8), cajaD: this.c(r, 9).toUpperCase(), cot: this.n_(r, 10), haber: this.n_(r, 11), cajaH: this.c(r, 12).toUpperCase(),
        q: this.c(r, 8) === "?" || this.c(r, 10) === "?" || this.c(r, 11) === "?", imp: this.imp(r) });
    }
    return out;
  }
  fila(r) { const o = {}; const f = this.v[r] || []; for (const [c, h] of this.hdr) { const x = num(f[c]); o[h] = (o[h] || 0) + (x || 0); } return o; }
  fisicoVivo() { return this.actual ? this.fila(3) : null; }
  apertura() { return this.actual ? { fisico: this.fila(4), pend: this.fila(5) } : null; }
  pendientes(vivo) {
    let ini, fin;
    if (this.cerrada) { ini = this.iniPend + 1; const cp = this.bal.filter(r => low(this.c(r, 6)).includes("cierre") && r > this.iniPend); fin = cp.length ? cp[0] : this.finPend; }
    else { ini = 6; const cp = this.bal.filter(r => low(this.c(r, 6)).includes("cierre") && r < this.primero); fin = cp.length ? cp[0] : this.primero; }
    const out = [];
    for (let r = ini; r < fin; r++) {
      const F = this.c(r, 5), G = this.c(r, 6); if (!G || F === "Cierre" || F === "Balance") continue;
      out.push({ fila: r + 1, fin: this.c(r, 0) === "TRUE", pen: this.c(r, 1) === "TRUE", can: this.c(r, 2) === "TRUE", ope: num(this.c(r, 3)), info: this.c(r, 4), detalle: F, cliente: G,
        operador: this.c(r, 7), debe: this.n_(r, 8), cajaD: this.c(r, 9).toUpperCase(), cot: this.n_(r, 10), haber: this.n_(r, 11), cajaH: this.c(r, 12).toUpperCase(),
        q: this.c(r, 8) === "?" || this.c(r, 10) === "?" || this.c(r, 11) === "?", imp: this.imp(r) });
    }
    return out;
  }
  encabezado() {
    const t = (r, c) => this.c(r, c); const o = {};
    for (let r = 0; r < 3; r++) for (let c = 0; c < 17; c++) {
      const s = low(t(r, c)); const sig = () => { for (let k = 1; k < 4; k++) { const x = num(t(r, c + k)); if (x != null) return x; } return null; };
      if (s === "volumen") o.volumen = sig(); else if (s === "operaciones") o.operaciones = sig();
      else if (s === "ingreso pendiente") o.ingresoPend = sig(); else if (s === "egreso pendiente") o.egresoPend = sig();
      else if (s === "pesos libres") o.pesosLibres = sig();
    }
    const buscar = (r, k) => { for (let c = 0; c < 8; c++) if (low(t(r, c)) === k) return num(t(r, c + 1)); return null; };
    o.blueC = buscar(0, "compra"); o.blueV = buscar(1, "venta"); if (o.blueV == null) o.blueV = buscar(0, "venta");
    o.usdtC = buscar(2, "compra"); o.usdtV = buscar(2, "venta"); return o;
  }
}
const api = { CFG, GRUPO, num, low, norm, iso, utc, DIA, RE_SEM, rangoSemana, pestanas, Hoja };
if (typeof module !== "undefined") module.exports = api; else root.Motor = api;
})(typeof window !== "undefined" ? window : globalThis);

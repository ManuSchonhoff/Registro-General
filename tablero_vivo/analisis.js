/* Análisis del tablero: categorías, valuación, resultado, costo del stock y alertas. Sin acceso a red. */
(function (root) {
"use strict";
const M = typeof module !== "undefined" ? require("./motor.js") : root.Motor;
const { CFG, GRUPO, norm, DIA } = M;
const FAM_USD = new Set(["USD", "CAMBIO", "CARA CHICA", "MALOS", "DETONADOS", "USD BSAS", "BSAS"]);
const PYG = new Set(CFG.pyg);
const mon = c => CFG.moneda[c] || null;
const esArs = x => x != null && x >= CFG.rangoArs[0] && x <= CFG.rangoArs[1];
const mediana = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const suma = (a, b, s = 1) => { for (const k in b) a[k] = (a[k] || 0) + s * b[k]; return a; };

const _disp = {};
function grupoCliente(n) { const base = String(n).replace(/\(.*?\)/g, "").trim() || String(n); const k = norm(base); if (!(k in _disp)) _disp[k] = base; return _disp[k]; }

const PRODUCTOS = [
  ["billete", "Dólar ↔ pesos billete"], ["transfer", "Dólar ↔ transferencia"], ["usdt", "USDT"], ["recaudacion", "Recaudación y pesos ↔ transferencia"],
  ["exterior", "Dólar exterior"], ["canje", "Canje de billetes (cara chica, malos, BsAs)"], ["divisas", "Euros, reales y libras"], ["cheques", "Cheques"], ["otros", "Otros"]];
const NOMBRE_PROD = Object.fromEntries(PRODUCTOS);
function producto(o) {
  if (o.detalle === "Recaudadora") return "recaudacion";
  const a = mon(o.cajaD), b = mon(o.cajaH), m = new Set([a, b]);
  if (/^CHEQUE/.test(o.cajaD) || /^CHEQUE/.test(o.cajaH)) return "cheques";
  if (m.has("USDT")) return "usdt";
  if (m.has("EXT")) return "exterior";
  if (m.has("EUR") || m.has("BRL") || m.has("GBP")) return "divisas";
  if (m.has("USD") && m.has("ARS")) return (/^TRANSFER/.test(o.cajaD) || /^TRANSFER/.test(o.cajaH)) ? "transfer" : "billete";
  if (a === "USD" && b === "USD") return "canje";
  if (a === "ARS" && b === "ARS") return "recaudacion";
  return "otros";
}
/* Renglón del resultado al que va cada movimiento */
const LINEAS = [
  ["billete", "Dólar ↔ pesos billete"], ["circuito", "Transferencias y USDT (un solo circuito)"], ["recaudacion", "Recaudación y pesos ↔ transferencia"],
  ["exterior", "Dólar exterior"], ["canje", "Canje de billetes (cara chica, malos, BsAs)"], ["divisas", "Euros, reales y libras"], ["cheques", "Cheques"],
  ["intereses", "Intereses"], ["alquileres", "Alquileres"], ["comisiones", "Comisiones"], ["inversiones", "Inversiones y dividendos"], ["prestamos", "Préstamos y deudas"], ["ajustes", "Ajustes, faltantes y sobrantes"], ["cuentas", "Cargos y pagos en una sola caja"], ["otros", "Otros"]];
const NOMBRE_LINEA = Object.fromEntries(LINEAS);
function linea(o) {
  const d = norm(o.detalle), n = norm(o.cliente + " " + (o.info || ""));
  if (o.cajaD === o.cajaH && (d === "cajas" || d === "")) return /interes/.test(n) ? "intereses" : /alquiler/.test(n) ? "alquileres" : "cuentas";
  if (d === "cajas" || d === "recaudadora" || d === "") { const p = producto(o); return (p === "transfer" || p === "usdt" || o.cliente === "USDT General") ? "circuito" : p; }
  if (d.startsWith("interes")) return "intereses"; if (d.startsWith("alquiler")) return "alquileres"; if (d.startsWith("comision")) return "comisiones";
  if (d.startsWith("prestamo") || d.startsWith("deuda") || d.startsWith("garantia")) return "prestamos";
  if (d.startsWith("inversion") || d.startsWith("dividendo") || d.startsWith("poligono")) return "inversiones";
  if (d.startsWith("ajuste") || d.startsWith("faltante") || d.startsWith("sobrante") || d.startsWith("error") || d.startsWith("diferencia")) return "ajustes";
  return "otros";
}
const CAT_GASTO = [["Movilidad (nafta, uber, cochera)", /nafta|uber|traslado|cochera|peaje|remis|taxi|combustible|estacionamiento|cabify/], ["Comidas y reuniones", /reuni|havanna|chipa|almuerzo|panader|pedidos ya|cena|cafe|comida|factura|medialuna|super|coca/],
  ["Limpieza", /limpieza|marta/], ["Servicios e impuestos", /edes|agua|simes|cimes|expensa|wi-?fi|internet|\bluz\b|\bgas\b|\babl\b|bvc|telef|municip|personal|movistar/], ["Costos fijos y oficina", /costo|fijo|operativ|alquiler|oficina|librer|sistema/], ["Sueldos y personas", /sueldo|dante|macre|aguinaldo|contador/]];
const DET = { comision: "Comisiones", intereses: "Intereses pagados", inversion: "Inversión", sueldos: "Sueldos y personas", cajas: "Cargado en Cajas" };
const catGasto = c => { const n = norm(c); for (const [k, re] of CAT_GASTO) if (re.test(n)) return k; return "Otros"; };

/* valor de una caja a precio de mercado (p) y según el método del dueño (c = su cotización) */
function valMercado(k, x, p) {
  const m = mon(k);
  if (PYG.has(k)) return x;
  if (k === "TRX" || k === "ALMAFUERTE" || k === "POLIGONO" || k === "POLIGONO 20+13") return x;
  if (m === "USD" || m === "EXT") return x;
  if (m === "ARS" || k === "DEUDA PESOS") return x / p.ars; if (m === "USDT") return x * p.usdt; if (m === "EUR") return x * p.eur;
  if (m === "BRL") return x / CFG.brl; if (m === "GBP") return x * CFG.gbp; return 0;
}
function valDueno(k, x, c) { const g = GRUPO[k]; return g === "USD" ? x : g === "ARS" ? x / c : g === "EUR" ? x * CFG.eur : 0; }

/* Precios de referencia de la semana y del día */
function preparar(sem, prev, cotOficial) {
  const excl = new Set(CFG.excluir), dias = {}; const cots = [], uq = [];
  for (const o of sem.ops) {
    o.vol = false; o.prod = producto(o); o.linea = linea(o); o.cg = grupoCliente(o.cliente); o.lado = null; o.canal = null;
    if (!o.fin || o.can) continue;
    if (o.cliente === "USDT General" && esArs(o.cot)) { const s = new Set([o.cajaD, o.cajaH]); if (s.has("USDT") && s.has("TRANSFER")) { uq.push(o.cot); o.uq = o.cajaH === "USDT" ? "venta" : "compra"; } }
    if (o.detalle !== "Cajas" || !esArs(o.cot) || excl.has(o.cliente)) continue;
    const canal = k => k === "PESOS" ? "billete" : k === "TRANSFER" ? "transfer" : null;
    if (o.cajaD === "USD" && canal(o.cajaH) && o.debe) { o.lado = "compra"; o.canal = canal(o.cajaH); o.usdL = o.debe; }
    else if (o.cajaH === "USD" && canal(o.cajaD) && o.haber) { o.lado = "venta"; o.canal = canal(o.cajaD); o.usdL = o.haber; }
    if (mon(o.cajaD) && mon(o.cajaH) && new Set([mon(o.cajaD), mon(o.cajaH)]).has("USD") && new Set([mon(o.cajaD), mon(o.cajaH)]).has("ARS")) cots.push(o.cot);
    if (o.lado) { const d = dias[o.fecha] = dias[o.fecha] || { compra: [0, 0], venta: [0, 0] }; d[o.lado][0] += o.usdL; d[o.lado][1] += o.usdL * o.cot; }
  }
  const tot = { compra: [0, 0], venta: [0, 0] };
  for (const f in dias) for (const l of ["compra", "venta"]) { tot[l][0] += dias[f][l][0]; tot[l][1] += dias[f][l][1]; }
  const pr = x => x[0] ? x[1] / x[0] : null; const C = pr(tot.compra), V = pr(tot.venta);
  const ars = mediana(cots) || (prev && prev.ref.ars) || 1500;
  const medio = C && V && V > C ? (V - C) / 2 : 10;
  const refDia = {}; let ult = null;
  for (const f of Object.keys(dias).map(Number).sort((a, b) => a - b)) { const c = pr(dias[f].compra), v = pr(dias[f].venta); ult = c && v ? (c + v) / 2 : c ? c + medio : v - medio; refDia[f] = ult; }
  const primera = Object.keys(refDia).map(Number).sort((a, b) => a - b)[0];
  const usdt = uq.length ? mediana(uq) / ars : (prev ? prev.ref.usdt : 1.04);
  let e0 = 0, e1 = 0;
  for (const o of sem.ops) if (o.fin && o.detalle === "Cajas" && o.debe && o.haber) { if (o.cajaD === "EUROS" && FAM_USD.has(o.cajaH)) { e0 += o.debe; e1 += o.haber; } else if (o.cajaH === "EUROS" && FAM_USD.has(o.cajaD)) { e0 += o.haber; e1 += o.debe; } }
  let eur = e0 ? e1 / e0 : null; if (!eur || eur < 0.95 || eur > 1.45) eur = prev ? prev.ref.eur : 1.17;
  const refDe = f => { if (refDia[f]) return refDia[f]; let r = null; for (const k of Object.keys(refDia).map(Number).sort((a, b) => a - b)) if (k <= f) r = refDia[k]; return r || (primera ? refDia[primera] : ars); };
  sem.ref = { ars, usdt: Math.min(1.12, Math.max(0.98, usdt)), eur, compra: C, venta: V, refDe };
  sem.cot = cotOficial || ars;
  const precio = {};
  const aUsd = (m, x) => { if (x == null || !m) return null; const p = sem.ref; return m === "USD" || m === "EXT" ? x : m === "USDT" ? x * p.usdt : m === "ARS" ? x / p.ars : m === "EUR" ? x * p.eur : m === "BRL" ? x / CFG.brl : x * CFG.gbp; };
  const marcar = o => {
    const p = precio[o.fecha] = precio[o.fecha] || { ars: refDe(o.fecha), usdt: sem.ref.usdt, eur: sem.ref.eur };
    const du = aUsd(mon(o.cajaD), o.debe), hu = aUsd(mon(o.cajaH), o.haber);
    o.usd = ((du || 0) + (hu || 0)) / 2; o.du = du; o.hu = hu;
    let mar = 0, eg = 0, dc = 0, dv = 0;
    for (const k in o.imp) { const x = o.imp[k], v = valMercado(k, x, p), w = valDueno(k, x, sem.cot); mar += v; if (PYG.has(k)) eg += x; if (GRUPO[k] === "ARS" && (mon(k) === "ARS" || k === "DEUDA PESOS")) dc += w - v; else dv += w - v; }
    /* precio contra precio, sin mirar en qué fila se imputó cada caja (cliente y USDT General suelen repartirse la imputación) */
    const dos = o.debe != null && o.haber != null && mon(o.cajaD) && mon(o.cajaH) && o.cajaD !== o.cajaH; o.mp = dos ? valMercado(o.cajaD, o.debe, p) - valMercado(o.cajaH, o.haber, p) : mar;
    if (dos && Math.abs(o.mp) > .6 * o.usd) { o.mp = mar; o.cajaRara = o.usd > 50; }   // montos que no se corresponden: casi seguro una caja mal elegida
    o.margen = mar; o.egreso = eg; o.difCot = dc; o.difVal = dv;
  };
  for (const o of sem.ops) {
    marcar(o);
    o.vol = o.fin && !o.can && CFG.volumenDetalle.includes(o.detalle) && !excl.has(o.cliente) && !!mon(o.cajaD) && !!mon(o.cajaH) && o.cajaD !== o.cajaH;
    o.cuenta = sem.viva ? o.fin && !o.can : true;   // en la hoja cerrada suma toda fila imputada, igual que el Cierre
  }
  for (const o of sem.saldados || []) { o.fecha = sem.ini; o.previa = true; o.linea = linea(o); o.prod = producto(o); o.cg = grupoCliente(o.cliente); o.vol = false; o.cuenta = true; marcar(o); }
  return sem;
}
const movimientos = sem => sem.ops.concat(sem.saldados || []).filter(o => o.cuenta);

/* Caja propia al inicio y ahora, por caja */
function cajas(sem) {
  if (!sem.own0) return null;
  const own = Object.assign({}, sem.own0); for (const o of movimientos(sem)) suma(own, o.imp);
  const abiertos = {}; if (sem.viva) { for (const o of sem.ops) if (!o.fin || o.can) suma(abiertos, o.imp); for (const p of sem.pend || []) suma(abiertos, p.imp); }
  const fis = suma(Object.assign({}, own), abiertos);
  return { own, abiertos, fis };
}
function netoDe(own, cot, manual) { let usd = 0, ars = 0, eur = 0, pyg = 0; for (const k in own) { const g = GRUPO[k]; if (PYG.has(k)) { pyg += own[k]; continue; } if (g === "USD") usd += own[k]; else if (g === "ARS") ars += own[k]; else if (g === "EUR") eur += own[k]; }
  return { usd, ars, eur, egresos: pyg, neto: usd + ars / cot + eur * CFG.eur + manual }; }

/* Resultado de una semana con el método del dueño, abierto en renglones que suman exacto.
   c = Calculo Semanal de esa semana (o null), p = {neto, cot, manual} de la anterior. */
function resultadoSemana(sem, c, p) {
  const cot = sem.cot, L = {}, N = {}, egr = {}; let dc = 0, dv = 0, eg = 0, bankz = 0;
  for (const o of movimientos(sem)) { L[o.linea] = (L[o.linea] || 0) + o.margen; N[o.linea] = (N[o.linea] || 0) + 1; dc += o.difCot; dv += o.difVal; eg += o.egreso; if (o.linea === "intereses" && /bankz/i.test(o.cliente)) bankz += o.margen; for (const k in o.imp) if (PYG.has(k)) egr[k] = (egr[k] || 0) + o.imp[k]; }
  const cotPrev = p && p.cot || cot; let ars0 = 0; const base = sem.own0 || (p && p.cajas); if (base) for (const k in base) if (GRUPO[k] === "ARS") ars0 += base[k];
  const r = { nombre: sem.nombre, ini: sem.ini, fin: sem.fin, viva: sem.viva, cot, cotPrev, lineas: L, cuentas: N, egresos: eg, egr, bankz, valuacion: dv, cotiz: dc + ars0 / cot - ars0 / cotPrev };
  r.operar = Object.values(L).reduce((a, b) => a + b, 0); 
  r.estimado = r.operar + r.cotiz + r.valuacion - eg;
  r.oficial = !!(c && c.neto != null);
  if (r.oficial) { r.neto = c.neto; r.neta = p && p.neto != null ? c.neto - p.neto : null; if (c.egresos) r.egresos = -c.egresos; }
  else if (p && p.neto != null) { r.neta = r.estimado; r.neto = p.neto + r.estimado; } else { r.neta = null; r.neto = null; }
  r.bruta = r.neta == null ? null : r.neta + r.egresos;
  r.ajuste = r.neta == null ? null : r.neta - (r.operar + r.cotiz + r.valuacion - r.egresos);
  r.sig = { neto: r.neto, cot, manual: c ? c.manual : p ? p.manual : 0, cajas: c && c.cajas };
  return r;
}
/* Prepara todas las semanas en orden y devuelve su resultado. cotViva = cotización para la semana en curso */
function procesar(sems, calc, cotViva) {
  const res = []; let p = null, hubo = false;
  sems.forEach((s, i) => { const c = calc[s.nombre] || null; const cot = (c && c.cot) || (s.viva && cotViva) || (p && p.cot) || null; preparar(s, sems[i - 1], cot); const r = resultadoSemana(s, c, p); if (c && c.neto != null) hubo = true; s.sinRes = !hubo; res.push(r); p = r.neto != null ? r.sig : null; });
  return res;
}
/* Suma de resultados de varias semanas */
function sumarResultados(rs) {
  const t = { lineas: {}, cuentas: {}, egr: {}, operar: 0, egresos: 0, cotiz: 0, valuacion: 0, ajuste: 0, bankz: 0, neta: 0, bruta: 0, n: rs.length, oficial: rs.every(r => r.oficial), conNeta: rs.filter(r => r.neta != null).length };
  for (const r of rs) { if (r.neta == null) continue; suma(t.lineas, r.lineas); suma(t.cuentas, r.cuentas); suma(t.egr, r.egr); for (const k of ["operar", "egresos", "cotiz", "valuacion", "ajuste", "bankz", "neta", "bruta"]) t[k] += r[k]; }
  const u = rs[rs.length - 1]; if (u) { t.neto = u.neto; t.cot = u.cot; } return t;
}
/* Caja propia al cierre de un día (semanas con el formato actual) */
function propiaAl(sems, fecha) { const s = sems.find(x => x.ini <= fecha && x.fin >= fecha && x.own0); if (!s) return null; const own = Object.assign({}, s.own0); for (const o of movimientos(s)) if (o.fecha <= fecha) suma(own, o.imp); return { own, sem: s }; }

/* Costo del stock: las compras más recientes que alcanzan a cubrir lo que hay */
function costoStock(caja, stock, sems) {
  if (!(stock > 0)) return null;
  /* compra y venta del mismo monto en filas vecinas: pasó de largo, no quedó en caja */
  const calzada = (s, j) => { const o = s.ops[j]; for (let k = Math.max(0, j - 4); k <= Math.min(s.ops.length - 1, j + 4); k++) { const q = s.ops[k]; if (k !== j && q.fin && !q.can && q.detalle === "Cajas" && q.cajaH === caja && q.haber > 0 && Math.abs(q.haber / o.debe - 1) < .005) return true; } return false; };
  let falta = stock, q = 0, usd = 0, n = 0, desde = null; const ult = [];
  for (let i = sems.length - 1; i >= 0 && falta > 1e-6; i--) { const s = sems[i];
    for (let j = s.ops.length - 1; j >= 0 && falta > 1e-6; j--) { const o = s.ops[j]; if (!o.fin || o.can || o.detalle !== "Cajas" || o.cajaD !== caja || !(o.debe > 0) || !(o.haber > 0) || calzada(s, j)) continue;
      let c = null; if (FAM_USD.has(o.cajaH) && o.cajaH !== "USD BSAS" || mon(o.cajaH) === "EXT") c = o.haber; else if (o.cajaH === "USDT" && caja === "TRANSFER") c = o.haber * s.ref.usdt; if (c == null) continue;
      const pr = o.debe / c; if (caja === "PESOS" || caja === "TRANSFER") { if (!esArs(pr)) continue; } else if (pr < 0.6 || pr > 1.2) continue;
      const t = Math.min(falta, o.debe); q += t; usd += c * t / o.debe; falta -= t; n++; desde = o.fecha; if (ult.length < 8) ult.push(o); } }
  if (!q) return null; return { q, usd, n, desde, falta, porUsd: q / usd, enUsd: usd / q, ult };
}

/* Agregados de un período [a, b] en ms (inclusive) */
function agregar(sems, a, b, f) {
  const R = { ops: [], n: 0, vol: 0, prod: {}, oper: {}, cli: {}, dia: {}, lin: {}, egr: 0, egCat: {}, egMov: [], margen: 0, cot: {}, tam: [0, 0, 0, 0, 0, 0], tamV: [0, 0, 0, 0, 0, 0], sinRes: 0, brS: {} };
  const inc = (o, k, v, n, m) => { const x = o[k] = o[k] || { v: 0, n: 0, m: 0 }; x.v += v; x.n += n; x.m += m || 0; };
  let nSem = ""; const cz = (k, usd, cot) => { const w = R.brS[nSem] = R.brS[nSem] || {}, q = w[k] = w[k] || [0, 0]; q[0] += usd; q[1] += usd * cot;  const x = R.cot[k] = R.cot[k] || { u: 0, k: 0, n: 0, min: Infinity, max: -Infinity }; x.u += usd; x.k += usd * cot; x.n++; x.min = Math.min(x.min, cot); x.max = Math.max(x.max, cot); };
  for (const s of sems) { if (s.fin < a || s.ini > b) continue; if (s.sinRes) R.sinRes++; nSem = s.nombre;
    for (const o of s.ops.concat(s.saldados || [])) { if (o.fecha < a || o.fecha > b) continue; if (f && !f(o)) continue;
      if (!o.previa) R.ops.push(o);
      const d = R.dia[o.fecha] = R.dia[o.fecha] || { v: 0, n: 0, m: 0, e: 0, p: {}, c: [0, 0], vt: [0, 0] };
      if (o.cuenta && !s.sinRes) { R.margen += o.margen; inc(R.lin, o.linea, 0, 1, o.margen); d.m += o.margen;
        if (o.egreso) { R.egr += o.egreso; d.e += o.egreso; inc(R.egCat, norm(o.detalle).startsWith("gasto") ? catGasto(o.cliente) : DET[norm(o.detalle)] || o.detalle || "Otros", o.egreso, 1); R.egMov.push(o); } }
      if (o.vol) { R.n++; R.vol += o.usd; const mm = s.sinRes ? 0 : o.mp; inc(R.prod, o.prod, o.usd, 1, mm); inc(R.oper, o.operador, o.usd, 1, mm); inc(R.cli, o.cg, o.usd, 1, mm); d.v += o.usd; d.n++; d.p[o.prod] = (d.p[o.prod] || 0) + o.usd;
        const t = o.usd < 500 ? 0 : o.usd < 1000 ? 1 : o.usd < 5000 ? 2 : o.usd < 20000 ? 3 : o.usd < 50000 ? 4 : 5; R.tam[t]++; R.tamV[t] += o.usd; }
      if (o.lado) { cz(o.canal + "." + o.lado, o.usdL, o.cot); const q = o.lado === "compra" ? d.c : d.vt; q[0] += o.usdL; q[1] += o.usdL * o.cot; }
      if (o.uq && o.debe && o.haber) cz("usdtArs." + o.uq, o.cajaH === "USDT" ? o.haber : o.debe, o.cot);
      if (o.fin && !o.can && o.detalle === "Cajas" && o.debe > 0 && o.haber > 0) {
        if (o.cajaD === "USDT" && (FAM_USD.has(o.cajaH) || mon(o.cajaH) === "EXT")) cz("usdt.compra", o.debe, o.haber / o.debe); else if (o.cajaH === "USDT" && (FAM_USD.has(o.cajaD) || mon(o.cajaD) === "EXT")) cz("usdt.venta", o.haber, o.debe / o.haber);
        if (o.cajaD === "EUROS" && FAM_USD.has(o.cajaH)) cz("eur.compra", o.debe, o.haber / o.debe); else if (o.cajaH === "EUROS" && FAM_USD.has(o.cajaD)) cz("eur.venta", o.haber, o.debe / o.haber);
        if (o.cajaD === "CARA CHICA" && o.cajaH === "USD") cz("cchica.compra", o.debe, o.haber / o.debe); else if (o.cajaH === "CARA CHICA" && o.cajaD === "USD") cz("cchica.venta", o.haber, o.debe / o.haber); }
    } }
  for (const k in R.cot) R.cot[k].p = R.cot[k].k / R.cot[k].u;
  /* brecha: cada semana compara su propia compra y venta; así un período largo no mezcla precios de distintos meses */
  R.brecha = k => { let u = 0, x = 0; for (const n in R.brS) { const c = R.brS[n][k + ".compra"], v = R.brS[n][k + ".venta"]; if (!c || !v) continue; const m = Math.min(c[0], v[0]); u += m; x += m * (v[1] / v[0] / (c[1] / c[0]) - 1); } return u ? x / u : null; };
  return R;
}

/* Cuentas corrientes agrupadas por cliente. + les debemos, − nos deben */
function cuentas(sem) {
  const g = {}; const p = { ars: sem.cot, usdt: sem.ref.usdt, eur: sem.ref.eur };
  const items = (sem.pend || []).concat(sem.viva ? sem.ops.filter(o => (!o.fin || o.can) && Object.keys(o.imp).length).map(o => Object.assign({}, o, { deHoy: true })) : []);
  for (const i of items) { let u = 0, gar = 0; for (const k in i.imp) { if (mon(k) || GRUPO[k] === "USD") u += valMercado(k, i.imp[k], p); else gar += i.imp[k]; }
    if (!Object.keys(i.imp).length) continue;
    const cg = grupoCliente(i.cliente); const x = g[norm(cg)] = g[norm(cg)] || { cliente: cg, usd: 0, det: {}, items: [], garantia: false }; x.usd += u; suma(x.det, i.imp); x.items.push(Object.assign({ usd: u }, i)); if (gar) x.garantia = true; }
  return Object.values(g).sort((a, b) => a.usd - b.usd);
}
const api = { M, mon, esArs, mediana, suma, FAM_USD, PYG, PRODUCTOS, NOMBRE_PROD, LINEAS, NOMBRE_LINEA, producto, linea, catGasto, valMercado, valDueno, preparar, movimientos, cajas, netoDe, resultadoSemana, procesar, sumarResultados, propiaAl, costoStock, agregar, cuentas, grupoCliente };
if (typeof module !== "undefined") module.exports = api; else root.Analisis = api;
})(typeof window !== "undefined" ? window : globalThis);

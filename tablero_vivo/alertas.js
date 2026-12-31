/* Alertas: lo que requiere mirada, con la fila exacta. Nada se corrige solo. */
(function (root) {
"use strict";
const A = typeof module !== "undefined" ? require("./analisis.js") : root.Analisis; const M = A.M; const { mon, FAM_USD } = A;
const U = M.CFG.umbrales, UC = M.CFG.conc;
const n0 = x => Math.round(x).toLocaleString("es-AR"); const f1 = x => x.toLocaleString("es-AR", { maximumFractionDigits: 1 });
const dm = f => { const d = new Date(f); return String(d.getUTCDate()).padStart(2, "0") + "/" + String(d.getUTCMonth() + 1).padStart(2, "0"); };
const fam = k => FAM_USD.has(k) ? "USD" : mon(k);
/* Diferencia entre lo imputado y Debe/Haber, por moneda (misma regla que el análisis de calidad de carga) */
function difImputacion(o) {
  const a = mon(o.cajaD), b = mon(o.cajaH); if (!a || !b || a === b || o.debe == null || o.haber == null || !Object.keys(o.imp).length) return null;
  const act = {}; for (const k in o.imp) { const m = fam(k); act[m] = (act[m] || 0) + o.imp[k]; }
  let dd = (act[a] || 0) - o.debe, dh = (act[b] || 0) + o.haber;
  if (b === "USDT" && dh >= -1.6 && dh <= -1.4) dh = 0; if (a === "USDT" && dd >= -1.6 && dd <= -1.4) dd = 0;
  if (Math.abs(dd) <= Math.max(1, Math.abs(o.debe) * .001)) dd = 0; if (Math.abs(dh) <= Math.max(1, Math.abs(o.haber) * .001)) dh = 0;
  return dd || dh ? { dd, dh, a: o.cajaD, b: o.cajaH } : null;
}
const compensan = (p, q) => { const ks = new Set([...Object.keys(p), ...Object.keys(q)]); let comun = false; for (const k of ks) { if (k in p && k in q) comun = true; if (k !== "USDT" && Math.abs((p[k] || 0) + (q[k] || 0)) >= 2) return false; } return ks.size > 0 && comun; };
const desc = o => (o.debe != null ? n0(o.debe) + " " + o.cajaD : "?") + " → " + (o.haber != null ? n0(o.haber) + " " + o.cajaH : "?");

function alertas(ctx) {
  const { sems, calc, calcTabs, hoy, cot, manual, cheques, tieneHojaHoy } = ctx; const out = []; const s = sems[sems.length - 1];
  const add = (sev, grupo, id, titulo, detalle, filas) => out.push({ sev, grupo, id, titulo, detalle, filas: filas || [] });
  const sem = s.nombre; const ref = o => ({ sem, fila: o.fila, ope: o.ope, cliente: o.cliente, txt: desc(o), fecha: o.fecha });
  /* ---- carga ---- */
  const porFila = {}; s.ops.forEach(o => porFila[o.fila] = o);
  const lista = (sev, id, titulo, detalle, arr) => { if (arr.length) add(sev, "Carga", id + ":" + sem + ":" + arr.map(o => o.fila).join(","), titulo.replace("#", arr.length), detalle, arr.map(ref)); };
  lista("alta", "canimp", "# canceladas que siguen imputadas", "La operación está tildada como cancelada, pero sus montos siguen sumando en las columnas de caja.", s.ops.filter(o => o.can && Object.keys(o.imp).length));
  lista("alta", "sinimp", "# finalizadas sin imputar", "Están tildadas Fin y tienen montos en dos cajas distintas, pero no mueven ninguna caja.", s.ops.filter(o => o.fin && !o.can && !Object.keys(o.imp).length && o.debe && o.haber && o.cajaD !== o.cajaH && (o.detalle === "Cajas" || o.detalle === "Recaudadora")));
  const nuevas = {}; for (const o of s.ops) if (o.fin && !o.can) for (const k in o.imp) if (!mon(k) && !M.GRUPO[k] && !M.CFG.sinValor.includes(k)) (nuevas[k] = nuevas[k] || []).push(o);
  for (const k in nuevas) add("alta", "Carga", "nueva:" + k, "La caja " + k + " es nueva y no se cuenta en el capital", "El tablero no sabe cuánto vale: lo que sale de otra caja hacia " + k + " aparece como una pérdida. Hay que agregarla a config.json.", nuevas[k].map(ref));
  const dif = []; for (const o of s.ops) { if (!o.fin || o.can) continue; const d = difImputacion(o); if (!d) continue; let comp = false; for (const k of [1, -1, 2, -2]) { const q = porFila[o.fila + k]; if (q && q.fin && Object.keys(q.imp).length && compensan(o.imp, q.imp)) comp = true; } if (!comp) { const u = Math.abs(d.dd ? d.dd * (mon(d.a) === "ARS" ? 1 / s.ref.ars : 1) : 0) + Math.abs(d.dh ? d.dh * (mon(d.b) === "ARS" ? 1 / s.ref.ars : 1) : 0); if (u >= 10) dif.push(Object.assign({}, o, { difU: u, d })); } }
  if (dif.length) add(dif.some(o => o.difU >= 100) ? "alta" : "media", "Carga", "dif:" + sem + ":" + dif.map(o => o.fila).join(","), dif.length + " con imputación distinta del Debe o el Haber", "Lo que se cargó en las columnas de caja no coincide con los montos de la operación. Las que se compensan con la fila vecina no aparecen.",
    dif.map(o => Object.assign(ref(o), { txt: desc(o) + " · diferencia " + [o.d.dd ? (o.d.dd > 0 ? "+" : "") + n0(o.d.dd) + " " + o.d.a : "", o.d.dh ? (o.d.dh > 0 ? "+" : "") + n0(o.d.dh) + " " + o.d.b : ""].filter(Boolean).join(" y ") })));
  const malCaja = []; for (const w of sems.slice(-10)) for (const o of w.ops) if (o.fin && !o.can && o.cajaRara && o.vol) malCaja.push(Object.assign(ref(o), { sem: w.nombre }));
  if (malCaja.length) add("baja", "Carga", "caja:" + malCaja.map(o => o.sem + o.fila).join(","), malCaja.length + (malCaja.length > 1 ? " operaciones" : " operación") + " con una caja que no corresponde al monto", "El Debe y el Haber no valen lo mismo ni de cerca: revisá la columna Caja de esa fila. Si las imputaciones están bien no cambia la caja, pero sí el volumen.", malCaja);
  const raras = s.ops.filter(o => o.fin && !o.can && o.lado && Math.abs(o.cot / s.ref.refDe(o.fecha) - 1) > U.cotizacion_desvio);
  if (raras.length) add("media", "Carga", "cot:" + sem + ":" + raras.map(o => o.fila).join(","), raras.length + (raras.length > 1 ? " cotizaciones" : " cotización") + " a más de " + f1(U.cotizacion_desvio * 100) + "% del precio del día", "Puede ser un error de tipeo o un precio especial.", raras.map(o => Object.assign(ref(o), { txt: desc(o) + " a " + n0(o.cot) + " (día: " + n0(s.ref.refDe(o.fecha)) + ")" })));
  const perd = s.ops.filter(o => o.cuenta && o.vol && !raras.includes(o) && !dif.some(d => d.fila === o.fila) && o.mp < -Math.max(U.perdida_min_usd, o.usd * U.perdida_pct) && o.cliente !== "USDT General");
  if (perd.length) add("media", "Carga", "perd:" + sem + ":" + perd.map(o => o.fila).join(","), perd.length + (perd.length > 1 ? " operaciones" : " operación") + " por debajo del precio del día", "Dejaron un resultado negativo de más de " + f1(U.perdida_pct * 100) + "% contra el precio medio de ese día. Revisá el signo de la comisión o el precio.", perd.map(o => Object.assign(ref(o), { txt: desc(o) + " · resultado " + n0(o.mp) + " USD" })));
  const vistos = {}, dup = []; for (const o of s.ops) { if (o.can || !o.debe || !o.haber || o.cliente === "USDT General") continue; const k = [M.norm(o.cliente), o.debe, o.cajaD, o.haber, o.cajaH, o.fecha].join("|"); if (vistos[k]) dup.push(o); else vistos[k] = o; }
  if (dup.length) add("media", "Carga", "dup:" + sem + ":" + dup.map(o => o.fila).join(","), dup.length + " posiblemente repetidas", "Mismo cliente, mismos montos y mismo día que otra fila.", dup.map(ref));
  const viejas = s.viva ? s.ops.filter(o => !o.fin && !o.can && (o.debe || o.haber) && o.fecha < hoy) : [];
  if (viejas.length) add("media", "Carga", "ab:" + sem + ":" + viejas.map(o => o.fila).join(","), viejas.length + " sin cerrar de días anteriores", "No están finalizadas ni canceladas.", viejas.map(ref));
  const sinop = s.ops.filter(o => !o.can && o.operador === "Sin operador" && (o.debe || o.haber));
  if (sinop.length) add("baja", "Carga", "op:" + sem + ":" + sinop.map(o => o.fila).join(","), sinop.length + " sin operador", "No se pueden asignar a nadie en los resultados.", sinop.map(ref));
  /* ---- caja ---- */
  const C = A.cajas(s);
  if (C && s.fisHoja) { const ks = new Set([...Object.keys(C.fis), ...Object.keys(s.fisHoja)]); const mal = [...ks].filter(k => Math.abs((C.fis[k] || 0) - (s.fisHoja[k] || 0)) > 1);
    if (mal.length) add("media", "Caja", "fis:" + mal.join(","), "La fila de totales no coincide con la suma de movimientos", "Diferencias: " + mal.map(k => k + " " + n0((s.fisHoja[k] || 0) - (C.fis[k] || 0))).join(", ") + ". Suele ser una fila con texto en la columna Q o fuera del rango de la suma."); }
  if (C) { const f = s.fisHoja || C.fis; const neg = Object.keys(f).filter(k => mon(k) && f[k] < -1); if (neg.length) add("alta", "Caja", "neg:" + neg.join(","), "Caja física en negativo: " + neg.join(", "), neg.map(k => k + " " + n0(f[k])).join(" · ") + ". No puede haber menos de cero en una caja: falta un ingreso o sobra un egreso.");
    const pend = {}; s.ops.filter(o => !o.fin && !o.can && !Object.keys(o.imp).length).forEach(o => { if (o.cajaH && o.haber) pend[o.cajaH] = (pend[o.cajaH] || 0) + o.haber; });
    for (const k of ["PESOS", "USD", "EUROS", "TRANSFER"]) if (pend[k] && pend[k] > (f[k] || 0) + 1) add("alta", "Caja", "falta:" + k + ":" + Math.round(pend[k]), "No alcanza la caja de " + k + " para lo que falta entregar", "Hay que entregar " + n0(pend[k]) + " y en caja hay " + n0(f[k] || 0) + ".");
    const N = A.netoDe(C.own, cot, manual); const parte = N.ars / cot / N.neto;
    if (parte > U.pesos_pct_propio) add(parte > .5 ? "alta" : "media", "Caja", "ars:" + Math.round(parte * 20), Math.round(parte * 100) + "% de lo propio está en pesos", "Son $" + n0(N.ars) + ". Si el dólar sube 1%, perdés USD " + n0(N.ars / cot * .01) + ".");
    ctx.neto = N; }
  /* ---- crédito ---- */
  const cu = A.cuentas(s); const neto = ctx.neto ? ctx.neto.neto : 0; const deud = cu.filter(x => x.usd < -1), acre = cu.filter(x => x.usd > 1);
  ctx.nosDeben = -deud.reduce((a, x) => a + x.usd, 0); ctx.debemos = acre.reduce((a, x) => a + x.usd, 0); ctx.cuentas = cu;
  if (neto) deud.filter(x => -x.usd > neto * U.deudor_pct_propio).forEach(x => add("alta", "Crédito", "deu:" + x.cliente, x.cliente + " debe el equivalente a " + Math.round(-x.usd / neto * 100) + "% de lo propio", "Nos debe USD " + n0(-x.usd) + " y lo propio es USD " + n0(neto) + ". Si no paga, se pierde esa parte."));
  if (neto && C) { const pol = (C.own["POLIGONO"] || 0) + (C.own["POLIGONO 20+13"] || 0); ctx.poligono = pol; if (pol > neto * U.deudor_pct_propio) add("alta", "Crédito", "pol:" + Math.round(pol / neto * 20), "Polígono es " + Math.round(pol / neto * 100) + "% de lo propio", "USD " + n0(pol) + " de los USD " + n0(neto) + " propios están en las columnas de Polígono: no es plata disponible."); }
  const netoUg = cu.find(x => x.cliente === "USDT General");
  const ug = (s.pend || []).filter(p => p.cliente === "USDT General" && p.q && Object.keys(p.imp).length);
  if (ug.length) { const t = -ug.reduce((a, p) => a + (p.imp.TRANSFER || 0), 0); const ini = {}; for (const w of sems) for (const o of w.ops) if (o.ope && !(o.ope in ini)) ini[o.ope] = o.fecha; const ed = ug.map(p => ini[p.ope]).filter(Boolean).sort((a, b) => a - b); ctx.ugQ = { n: ug.length, ars: t, desde: ed[0], items: ug.map(p => Object.assign({ desde: ini[p.ope] }, p)) };
    add("media", "Crédito", "ugq:" + ug.length, ug.length + " transferencias a USDT General sin USDT confirmado", "Suman $" + n0(t) + " (USD " + n0(t / cot) + ")" + (ed[0] ? "; la más vieja es del " + dm(ed[0]) : "") + ". Siguen con “?”: falta cargar cuántos USDT entregaron o reclamarlos." + (netoUg ? " Contando el resto de su cuenta, hoy " + (netoUg.usd > 0 ? "le debemos" : "nos debe") + " USD " + n0(Math.abs(netoUg.usd)) + "." : "")); }
  if (cheques) { const v = cheques.filter(c => !c.cobrado && !c.colocado && c.cobro != null && c.cobro < hoy); if (v.length) { const t = v.reduce((a, c) => a + c.monto, 0); add("media", "Crédito", "cq:" + v.length + ":" + Math.round(t), v.length + " cheques vencidos sin tildar", "Suman $" + n0(t) + ". Si ya se cobraron, falta tildarlos en la hoja CQ.", v.slice(0, 12).map(c => ({ sem: "CQ", fila: c.fila, cliente: c.titular, txt: "$" + n0(c.monto) + " · vencía " + dm(c.cobro) }))); } }
  /* ---- concentración ---- */
  const ini4 = (sems[Math.max(0, sems.length - 5)] || s).ini; const R = A.agregar(sems, ini4, s.fin); const cl = Object.entries(R.cli).sort((a, b) => b[1].v - a[1].v); ctx.conc = { desde: ini4, top1: cl[0] ? cl[0][1].v / R.vol : 0, top1n: cl[0] && cl[0][0], top5: cl.slice(0, 5).reduce((a, x) => a + x[1].v, 0) / (R.vol || 1), n: cl.length, op1: null };
  const oper = Object.entries(R.oper).sort((a, b) => b[1].v - a[1].v); if (oper[0]) ctx.conc.op1 = [oper[0][0], oper[0][1].v / R.vol];
  if (ctx.conc.top1 > UC.top1_max) add("media", "Concentración", "top1:" + ctx.conc.top1n, ctx.conc.top1n + " hace " + Math.round(ctx.conc.top1 * 100) + "% del volumen", "Medido desde el " + dm(ini4) + ". Si se va, cae una cuarta parte o más del movimiento.");
  if (ctx.conc.top5 > UC.top5_max) add("media", "Concentración", "top5:" + Math.round(ctx.conc.top5 * 20), "Los 5 primeros clientes hacen " + Math.round(ctx.conc.top5 * 100) + "% del volumen", "Medido desde el " + dm(ini4) + ".");
  /* ---- planilla ---- */
  if (tieneHojaHoy === false) add("alta", "Planilla", "hoja:" + sem, "No hay una hoja para la fecha de hoy", "La última es " + sem + ". Si abriste un Registro nuevo, pegá su link en Ajustes.");
  if (s.viva && s.cierres && s.cierres.length && ctx.hoyReal > hoy) { const falta = dm(hoy); add("baja", "Planilla", "cierre:" + hoy, "Falta la fila de Cierre del " + falta, "Las operaciones que siguen al último Cierre se cuentan como del " + falta + "."); }
  const cerr = sems.filter(x => !x.viva && x.actual); const ulti = cerr[cerr.length - 1]; if (ulti && calcTabs && !calcTabs.includes(ulti.nombre)) add("media", "Planilla", "calc:" + ulti.nombre, "Falta la pestaña " + ulti.nombre + " en Calculo Semanal", "Hasta que la cargues, el resultado de esa semana es una estimación del tablero.");
  const cv = sems.map(x => [x.nombre, calc[x.nombre]]).filter(x => x[1] && x[1].volumen); if (cv.length > 2) { const u = cv[cv.length - 1][1].volumen; let k = 0; for (let i = cv.length - 1; i >= 0 && cv[i][1].volumen === u; i--) k++; if (k > 1) add("media", "Planilla", "volcalc:" + Math.round(u), "Calculo Semanal arrastra el mismo volumen hace " + k + " semanas", "Volumen Prom quedó en " + n0(u) + " desde " + cv[cv.length - k][0] + ", así que los porcentajes de ganancia sobre volumen de esa planilla no son los reales. El tablero usa el volumen de cada semana."); }
  for (let i = 1; i < sems.length; i++) { const c = calc[sems[i].nombre], p = calc[sems[i - 1].nombre]; if (!c || !p || c.ganBruta == null || c.bruto == null || p.neto == null) continue; const bien = c.bruto - p.neto; if (Math.abs(bien - c.ganBruta) > 1 && i > sems.length - 6) add("baja", "Planilla", "gb:" + sems[i].nombre, "Ganancia Bruta mal calculada en " + sems[i].nombre, "En Calculo Semanal da " + n0(c.ganBruta) + " porque resta el Bruto anterior; contra el Neto anterior, como en las otras semanas, da " + n0(bien) + ". La Ganancia Neta está bien."); }
  const peso = { alta: 0, media: 1, baja: 2 }; return out.sort((a, b) => peso[a.sev] - peso[b.sev]);
}
const api = { alertas, difImputacion, desc }; if (typeof module !== "undefined") module.exports = api; else root.Alertas = api;
})(typeof window !== "undefined" ? window : globalThis);

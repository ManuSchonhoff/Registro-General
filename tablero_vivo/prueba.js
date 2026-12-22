/* Prueba del motor: node prueba.js registro.json calculo.json   (los genera volcar.py; no se versionan) */
const fs = require("fs"), M = require("./motor.js"), A = require("./analisis.js"), SM = require("./semana.js"), leer = require("./calculo.js"), AL = require("./alertas.js");
const leerJ = f => JSON.parse(fs.readFileSync(f)); const hojas = leerJ(process.argv[2]), calc = Object.fromEntries(leerJ(process.argv[3]).map(([t, r]) => [t, leer(r)]));
const T = Object.fromEntries(hojas); const tabs = M.pestanas(hojas.map(x => x[0]), 2026);
let sems = tabs.map((t, i) => SM.deHoja(new M.Hoja(t.titulo, T[t.titulo], t.anio), i === tabs.length - 1));
sems = SM.decodificar(JSON.parse(JSON.stringify(SM.codificar(sems)))).map((s, i) => Object.assign(s, { fisHoja: sems[i].fisHoja, cierres: sems[i].cierres }));
const t0 = Date.now(); const res = A.procesar(sems, calc, null); const n = x => x == null ? "—" : Math.round(x).toLocaleString("de");
let malas = 0; for (const r of res) { if (!r.oficial || r.neta == null) continue; if (Math.abs(r.ajuste) > 50) malas++; }
res.forEach((r, i) => console.log(r.nombre.slice(0, 13), "neto", n(r.neto), "| neta", n(r.neta), "bruta", n(r.bruta), "| operar", n(r.operar), "cotiz", n(r.cotiz), "valuación", n(r.valuacion), "egresos", n(r.egresos), "| a mano y ajustes", n(r.ajuste)));
console.log("semanas con más de USD 50 a mano o en ajustes:", malas, "de", res.filter(r => r.oficial && r.neta != null).length, "·", Date.now() - t0, "ms");
const s = sems[sems.length - 1], C = A.cajas(s); const dif = Object.keys({ ...C.fis, ...s.fisHoja }).filter(k => Math.abs((C.fis[k] || 0) - (s.fisHoja[k] || 0)) > 1); console.log("caja física motor = fila 4 de la planilla:", dif.length ? "NO " + dif : "sí");
module.exports = { sems, res, calc, M, A, AL, SM };

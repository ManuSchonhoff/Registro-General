/* ================= lectura en vivo (solo lectura) ================= */
const SRV = "Google Sheets"; const L = { mcp: null, db: null, ocupado: false, t: {}, firmas: {}, fallas: 0, listo: false, info: {} };
const copia = x => JSON.parse(JSON.stringify(x)); const fuentes = () => copia(E.aj.fuentes || (E.hist && E.hist.fuentes) || { registros: [], calculo: "" });
function carga(r) { let p = r && (r.payload !== undefined ? r.payload : r.structuredContent); const j = x => { try { return JSON.parse(x); } catch (e) { return null; } }; if (typeof p === "string") p = j(p); if (!p && r && Array.isArray(r.content)) for (const b of r.content) if (b.type === "text" && (p = j(b.text))) break; return p || {}; }
const hondo = (p, k) => p[k] !== undefined ? p[k] : p.content && p.content[k] !== undefined ? p.content[k] : p.result && p.result[k] !== undefined ? p.result[k] : undefined;
const espera = ms => new Promise(r => setTimeout(r, ms));
async function llamar(tool, input, cache) { for (let i = 0; ; i++) try { return carga(await L.mcp.callTool(SRV, tool, input, { cache: cache || { staleTime: 0, gcTime: 864e5, refresh: true } })); } catch (e) { if (i || !e || !e.retryable) throw e; await espera(Math.min(6e4, e.retryAfterMs || 1500) + Math.random() * 900); } }
const cita = t => "'" + t.replace(/'/g, "''") + "'";
async function leerHoja(id, t, cache, ancho = "BZ") {
  const uno = async (a, b) => hondo(await llamar("get_values", { spreadsheetId: id, range: `${cita(t)}!A${a}:${ancho}${b}` }, cache), "values") || [];
  if (!L.partido) try { return await uno(1, 3000); } catch (e) { if (!e || e.code !== "response_too_large") throw e; L.partido = true; }
  const out = []; for (let a = 1; a < 3000; a += 220) { const v = await uno(a, a + 219); if (!v.length) break; while (out.length < a - 1) out.push([]); out.push(...v); } return out;
}
const pestanasDe = async id => { const p = await llamar("get_spreadsheet", { spreadsheetId: id, fields: ["properties.title", "sheets.properties.title"] }); return { titulo: (hondo(p, "properties") || {}).title || "", tabs: (hondo(p, "sheets") || []).map(s => s.properties.title) }; };
const ERR = { needs_reauth: ["Google Sheets pide que vuelvas a conectarte: en claude.ai, Configuración → Conectores → Google Sheets.", "Reintentar"], server_not_connected: ["Falta conectar Google Sheets en claude.ai (Configuración → Conectores) para leer la planilla en vivo.", "Reintentar"], selection_required: ["Tenés más de un conector Google Sheets. Elegí cuál usar cuando claude.ai lo pregunte.", "Reintentar"],
  not_in_manifest: ["No está permitido leer Google Sheets en esta vista. Podés habilitarlo en los permisos del artifact.", "Pedir permiso"], approval_required: ["Falta tu permiso para leer la planilla.", "Dar permiso"], consent_required: ["Falta tu permiso para leer la planilla.", "Dar permiso"], blocked_by_policy: ["La lectura de Google Sheets no está disponible para tu cuenta."], tool_error: ["Google Sheets no dejó leer la planilla. Fijate que tu cuenta de Google tenga acceso al Registro.", "Reintentar"], server_unavailable: ["Google Sheets no responde. Reintento solo en un momento.", "Reintentar ahora"] };
const APARTE = new Set(["needs_reauth", "server_not_connected", "selection_required", "not_in_manifest", "approval_required", "consent_required", "blocked_by_policy", "not_granted", "capability_disabled", "capability_removed", "held_export", "user_changed"]);
const fresco = (k, ms) => L.t[k] && Date.now() - L.t[k] < ms;
function falla(e) {
  L.fallas++; const c = e && e.code; const m = ERR[c] || ["No pude leer la planilla en vivo." + (c === "held_export" && e.message ? " " + e.message : ""), "Reintentar"]; if (APARTE.has(c)) L.parado = true;
  est("mal", E.leido ? "Sin conexión · último dato " + hora(E.leido) : "Datos guardados del " + E.hist.generado); if (L.parado || L.fallas > 1 || !E.leido) { E.aviso = { t: m[0] + " Mientras tanto ves los datos " + (E.leido ? "leídos a las " + hora(E.leido) : "guardados el " + E.hist.generado) + ".", b: m[1] }; if (E.vista !== "ajustes") pintar(true); }
}
/* trabaja de a pocos para no pasarse del cupo de Google */
async function deA(n, items, f) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const x = items[i++]; await f(x); } })); }
function poner(sem) { const i = E.sems.findIndex(s => s.ini === sem.ini && s.nombre === sem.nombre); if (i >= 0) E.sems[i] = sem; else E.sems.push(sem); E.sems.sort((a, b) => a.ini - b.ini); }
async function sincronizar(forzar) {
  if (!L.mcp || L.ocupado) return; L.ocupado = true; if (forzar || !E.leido) est("lee", E.leido ? "Leyendo la planilla…" : "Conectando con la planilla…");
  try {
    const f = fuentes(); let cambio = false;
    if (forzar || !fresco("tabs", 3e5)) { const w = []; for (const r of f.registros) { const p = await pestanasDe(r.id); const an = +(/20\d\d/.exec(p.titulo) || [r.anio || new Date().getFullYear()])[0]; w.push(...M.pestanas(p.tabs, an).map(t => Object.assign(t, { id: r.id }))); } w.sort((a, b) => a.ini - b.ini); L.semanas = w; L.t.tabs = Date.now(); }
    const w = L.semanas, hoy = hoyLocal(); if (!w.length) throw { code: "tool_error" }; let k = w.length - 1; while (k > 0 && w[k].ini > hoy) k--;
    const leer = w.filter((t, i) => i <= k && (i === k || (i === k - 1 && (forzar || !fresco("prev", 3e5))) || (i < k - 1 && t.ini >= E.hist.desde && !L.firmas[t.titulo]) || !E.sems.some(s => s.nombre === t.titulo)));
    await deA(3, leer, async t => { const i = w.indexOf(t); const v = await leerHoja(t.id, t.titulo, i < k - 1 ? { staleTime: 6048e5, gcTime: 6048e5 } : null); const fi = JSON.stringify(v); const clave = fi + (i === k); if (L.firmas[t.titulo] === clave) return; const antes = i === k && E.leido ? new Set(viva().ops.map(claveOp)) : null; const s = Semana.deHoja(new M.Hoja(t.titulo, v, t.anio), i === k); L.firmas[t.titulo] = clave; poner(s); cambio = true; if (antes) { const n = s.ops.filter(o => (o.debe || o.haber) && !antes.has(claveOp(o))); if (n.length) { E.nuevos = new Set(n.map(claveOp)); avisar(n.length === 1 ? "Movimiento nuevo: " + n[0].cliente + ", " + movTx(n[0]) : n.length + " movimientos nuevos"); } } });
    if (w[k].titulo !== viva().nombre) E.sems = E.sems.filter(s => s.ini <= w[k].ini); L.t.prev = L.t.prev && fresco("prev", 3e5) && !forzar ? L.t.prev : Date.now();
    if (f.calculo && (forzar || !fresco("calc", 6e5))) try { const p = await pestanasDe(f.calculo); const cs = p.tabs.filter(t => M.RE_SEM.test(t)); const lee = cs.filter((t, i) => i >= cs.length - 2 || !E.calc[t]); await deA(3, lee, async t => { const v = await leerHoja(f.calculo, t, null, "AS"); const x = leerCalculo(v); if (x.neto != null && JSON.stringify(x) !== JSON.stringify(E.calc[t])) { E.calc[t] = x; cambio = true; } }); L.t.calc = Date.now(); } catch (e) { if (APARTE.has(e && e.code)) throw e; L.t.calc = Date.now() - 48e4; }
    if (forzar || !fresco("inv", 9e5)) try { const v = await leerHoja(f.registros[f.registros.length - 1].id, "Inversores", null, "J"); E.inv = v.slice(2).filter(r => r[4] && !/^total$/i.test(r[4]) && M.num(r[5]) && !E.excluir.includes(r[4].trim())).map(r => ({ dest: r[3] || "", inv: r[4], cap: M.num(r[5]) || 0, det: r[6] || "", tasa: M.num(r[8]) || 0, men: M.num(r[9]) || 0 })); L.t.inv = Date.now(); cambio = true; } catch (e) { L.t.inv = Date.now(); }
    const era = E.fuente; E.fuente = "vivo"; E.leido = Date.now(); L.fallas = 0; L.parado = false; const av = E.aviso; E.aviso = null; if (cambio || era !== "vivo" || av) { recalcular(); const a = document.activeElement, ocup = a && $("#vista").contains(a) && (a.tagName === "SELECT" || a.type === "date" || a.type === "range"); if (E.vista !== "ajustes" && !ocup || av) pintar(true); }
    est("vivo", "En vivo · leído " + hora(E.leido));
  } catch (e) { console.warn("lectura", e); falla(e); } finally { L.ocupado = false; L.ult = Date.now(); }
}
async function conectar(clic) {
  if (!L.mcp) { const c = window.claude && window.claude.use; L.mcp = E.mcp = c ? await window.claude.use("mcp").catch(() => null) : null; }
  if (!L.mcp) { est("mal", "Datos guardados del " + E.hist.generado); E.aviso = { t: "Esta vista no puede leer Google Sheets, así que muestra los datos guardados el " + E.hist.generado + ". Abrilo en claude.ai con tu cuenta para verlo en vivo." }; pintar(true); return; }
  L.parado = false; await sincronizar(!!clic);
}
const tic = () => { if (document.visibilityState !== "visible" || !L.mcp || L.parado || L.ocupado) return; if (Date.now() - (L.ult || 0) > CFG.refresco * 1e3 * Math.min(8, 1 + L.fallas)) sincronizar(false); };
document.addEventListener("visibilitychange", tic);
async function releerTodo() {
  if (!L.mcp || L.ocupado) return avisar("Esperá a que termine la lectura en curso."); L.ocupado = true; const ac = new Set(E.sems.filter(s => s.actual).map(s => s.nombre)); const w = (L.semanas || []).filter(t => ac.has(t.titulo)); let n = 0, mal = 0; const ult = w[w.length - 1];
  try { await deA(2, w, async t => { try { const v = await leerHoja(t.id, t.titulo); poner(Semana.deHoja(new M.Hoja(t.titulo, v, t.anio), t === ult)); L.firmas[t.titulo] = JSON.stringify(v) + (t === ult); } catch (e) { mal++; if (APARTE.has(e && e.code)) throw e; } est("lee", `Releyendo el año: ${++n} de ${w.length} semanas`); await espera(900); }); E.leido = Date.now(); recalcular(); pintar(true); est("vivo", "En vivo · leído " + hora(E.leido)); avisar(mal ? `Releí ${w.length - mal} semanas; ${mal} no respondieron y quedaron como estaban.` : "Releí las " + w.length + " semanas."); } catch (e) { falla(e); } finally { L.ocupado = false; L.ult = Date.now(); }
}
async function agregarFuente(u) {
  const m = /\/d\/([\w-]{20,})/.exec(u || "") || /^([\w-]{30,})$/.exec((u || "").trim()); if (!m) return avisar("Pegá el link completo de la planilla de Google Sheets."); if (!L.mcp) return avisar("Primero tiene que conectarse con Google Sheets."); const f = fuentes(); if (f.registros.some(r => r.id === m[1])) return avisar("Esa planilla ya está en la lista.");
  try { const p = await pestanasDe(m[1]); if (!p.tabs.some(t => M.RE_SEM.test(t))) return avisar("Esa planilla no tiene pestañas semanales como “21/12 - 28/12”."); f.registros.push({ id: m[1], nombre: p.titulo, anio: +(/20\d\d/.exec(p.titulo) || [new Date().getFullYear()])[0] }); E.aj.fuentes = f; guardar("aj"); L.t = {}; avisar("Agregada: " + p.titulo); await sincronizar(true); pintar(true); } catch (e) { avisar((ERR[e && e.code] || ["No pude abrir esa planilla."])[0]); }
}
/* ajustes y alertas revisadas: compartidos si la vista tiene base de datos; si no, en este navegador */
const local = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem("cg-" + k) || "null"); localStorage.setItem("cg-" + k, JSON.stringify(v)); } catch (e) { return null; } };
async function guardar(k) {
  const v = k === "aj" ? { cot: E.aj.cot || null, fuentes: E.aj.fuentes || null, intereses: E.aj.intereses || null } : { ids: Object.keys(E.vistas).filter(x => E.vistas[x]).slice(-400) }; local(k, v);
  if (L.db) { if (!L.listo) return avisar("Quedó en este navegador; los ajustes compartidos todavía se están abriendo."); try { await L.db.doc("ajustes/" + k).set(v); } catch (e) { avisar("Quedó guardado solo en este navegador."); } }
}
const aplicar = (k, v) => { if (!v) return; if (k === "aj") E.aj = { cot: v.cot || null, fuentes: v.fuentes || null, intereses: v.intereses || null }; else { E.vistas = {}; (v.ids || []).forEach(x => E.vistas[x] = true); } };
async function abrirAjustes() {
  aplicar("aj", local("aj")); aplicar("vistas", local("vistas")); const c = window.claude && window.claude.use; if (!c) return; L.db = await window.claude.use("db").catch(() => null); if (!L.db) return;
  let n = 0; for (const k of ["aj", "vistas"]) L.db.doc("ajustes/" + k).onSnapshot(s => { if (!s.metadata || !s.metadata.fromCache) { if (++n >= 2) L.listo = true; } if (!s.exists) return; const a = JSON.stringify([E.aj, E.vistas]); aplicar(k, copia(s.data())); if (JSON.stringify([E.aj, E.vistas]) !== a && E.sems.length && E.vista !== "ajustes") { recalcular(); pintar(true); } }, () => { });
}
async function traerHistoria() {
  const r = await fetch("historia.json"); if (!r.ok) throw new Error("historia " + r.status); const rd = r.body && r.body.getReader ? r.body.getReader() : null; if (!rd) return r.json(); const p = []; let n = 0; for (; ;) { const { done, value } = await rd.read(); if (done) break; p.push(value); n += value.length; est("lee", "Abriendo el historial: " + nf(n / 1e6, 1) + " MB"); } return JSON.parse(await new Blob(p).text());
}
async function arrancar() {
  try { const g = JSON.parse(localStorage.getItem("cg-vista") || "null"); if (g && V[g.v]) E.vista = g.v; if (g && ["dia", "semana", "mes", "anio"].includes(g.t)) E.per.tipo = g.t; } catch (e) { }
  pintar(); let h; try { h = await traerHistoria(); } catch (e) { $("#vista").innerHTML = '<p>No pude abrir el historial. Recargá la página.</p>'; est("mal", "Sin historial"); return; }
  E.hist = h; E.excluir = CFG.excluir; E.sems = Semana.decodificar(h); E.calc = h.calc; const u = E.sems[E.sems.length - 1]; if (h.viva) { u.fisHoja = h.viva.fis; u.enc = h.viva.enc; u.cierres = h.viva.cierres; } E.inv = h.inv || null;
  abrirAjustes(); recalcular(); est("lee", "Conectando con la planilla…"); pintar(); await conectar(false); setInterval(tic, 4000);
}

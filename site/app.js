/* Finance Dashboard – frontend statico (legge i JSON in /data) */
"use strict";

const Q = {
  espansione:   { label: "Goldilocks",                  axes: "Crescita in accelerazione · Inflazione in calo",   color: "#199e70" },
  reflazione:   { label: "Reflazione",                  axes: "Crescita in accelerazione · Inflazione in salita", color: "#c9b300" },
  stagflazione: { label: "Rallentamento inflattivo",    axes: "Crescita in rallentamento · Inflazione in salita", color: "#d95926" },
  deflazione:   { label: "Rallentamento disinflattivo", axes: "Crescita in rallentamento · Inflazione in calo",   color: "#3987e5" },
};
const QORDER = ["reflazione", "espansione", "stagflazione", "deflazione"]; // disposizione 2x2: alto sx, alto dx, basso sx, basso dx
const C = { pos: "#22b14c", neg: "#e66767", text: "#eef2f8", text2: "#b4bfd3", muted: "#7f8ba3", line: "#1f2b45",
  line2: "#2a3857", s1: "#3987e5", s2: "#d95926", s3: "#199e70", gray: "#7f8ba3" };

const state = {
  tab: "mercati", regGroup: "indici", asset: null, period: "3A", region: "US", cmp: false,
  statsWin: "3A", cmpFund: "", corrWin: "1A", eqGroup: "paesi", mkt: "usa",
  sort: {}, profOpen: new Set(),
};
const D = {};
const charts = {};

/* ------------------------------------------------------------------ utils */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const isNum = (x) => typeof x === "number" && isFinite(x);
const PCT = (x, d = 1, sign = true) => (isNum(x) ? `${sign && x > 0 ? "+" : ""}${(x * 100).toFixed(d)}%` : "—");
const pct = PCT;
const num = (x, d = 2) => (isNum(x) ? x.toLocaleString("it-IT", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—");
const sgn = (x, d = 1, suf = "") => (isNum(x) ? `${x > 0 ? "+" : ""}${x.toFixed(d)}${suf}` : "—");
const cls = (x) => (isNum(x) ? (x > 0 ? "pos" : x < 0 ? "neg" : "") : "");
const bn = (x) => {
  if (!isNum(x)) return "—";
  const a = Math.abs(x);
  const s = x < 0 ? "-" : "";
  if (a >= 1e12) return `${s}$${(a / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(0)}M`;
  return `${s}$${a.toFixed(0)}`;
};
const lvl = (x) => (isNum(x) ? x.toLocaleString("it-IT", { maximumFractionDigits: 0 }) : "—");

function heat(x, scale = 0.25) {
  // divergente rosso <-> verde con punto medio neutro; il testo resta nell'inchiostro principale
  if (!isNum(x)) return "transparent";
  const t = Math.max(-1, Math.min(1, x / scale));
  const a = 0.12 + Math.abs(t) * 0.5;
  return t >= 0 ? `rgba(34,177,76,${a})` : `rgba(230,103,103,${a})`;
}

function seg(el, items, current, onClick) {
  el.innerHTML = items.map(([k, l]) => `<button data-k="${esc(k)}" class="${k === current ? "on" : ""}">${esc(l)}</button>`).join("");
  el.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    [...el.children].forEach((c) => c.classList.toggle("on", c === b));
    onClick(b.dataset.k);
  };
}

function chart(id) {
  const el = document.getElementById(id);
  if (!el) return null;
  if (!charts[id]) charts[id] = echarts.init(el, null, { renderer: "canvas" });
  return charts[id];
}
const baseAxis = {
  axisLine: { lineStyle: { color: C.line2 } }, axisTick: { show: false },
  axisLabel: { color: C.muted, fontSize: 11 }, splitLine: { lineStyle: { color: C.line, type: "dashed" } },
};
const tooltipBase = {
  backgroundColor: "#0b1220", borderColor: C.line2, textStyle: { color: C.text, fontSize: 12 },
  extraCssText: "border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.4);",
};

function spark(vals, mode = "up", w = 110, h = 26) {
  const v = (vals || []).filter(isNum);
  if (v.length < 2) return "";
  const mn = Math.min(...v), mx = Math.max(...v), r = mx - mn || 1;
  const pts = v.map((y, i) => `${((i / (v.length - 1)) * w).toFixed(1)},${(h - 2 - ((y - mn) / r) * (h - 4)).toFixed(1)}`).join(" ");
  const up = v[v.length - 1] >= v[0];
  const col = mode === "neutral" ? C.s1 : (mode === "down" ? !up : up) ? C.pos : C.neg;
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline fill="none" stroke="${col}" stroke-width="1.6" points="${pts}"/></svg>`;
}

function sortable(tableEl, key, rows, cols, render) {
  const st = state.sort[key] || { col: null, dir: -1 };
  let data = rows.slice();
  if (st.col) {
    const c = cols.find((x) => x.k === st.col);
    data.sort((a, b) => {
      const va = c.get ? c.get(a) : a[c.k], vb = c.get ? c.get(b) : b[c.k];
      if (!isNum(va)) return 1; if (!isNum(vb)) return -1;
      return (va - vb) * st.dir;
    });
  }
  tableEl.innerHTML = `<thead><tr>${cols.map((c) => `<th class="${c.sort === false ? "" : "sortable"}" data-k="${c.k}">${esc(c.h)}${st.col === c.k ? (st.dir < 0 ? " ↓" : " ↑") : ""}</th>`).join("")}</tr></thead>
    <tbody>${data.map(render).join("")}</tbody>`;
  tableEl.querySelector("thead").onclick = (e) => {
    const th = e.target.closest("th.sortable");
    if (!th) return;
    const k = th.dataset.k;
    state.sort[key] = { col: k, dir: st.col === k ? -st.dir : -1 };
    sortable(tableEl, key, rows, cols, render);
  };
}

/* ------------------------------------------------------------------ load */
async function load() {
  const files = ["meta", "overview", "markets", "options", "live"];
  const get = (base) => Promise.allSettled(files.map((f) => fetch(`${base}${f}.json?t=${Date.now()}`, { cache: "no-store" }).then((r) => {
    if (!r.ok) throw new Error(r.status);
    return r.json();
  })));
  const remote = (window.DATA_URL || "").trim();
  let res = remote ? await get(remote.endsWith("/") ? remote : remote + "/") : null;
  if (!res || res[0].status !== "fulfilled") res = await get("data/"); // ripiego: dati locali / dimostrativi
  files.forEach((f, i) => { D[f] = res[i].status === "fulfilled" ? res[i].value : null; });
}

function renderMeta() {
  const m = D.meta;
  if (!m) { $("#stamp").textContent = "Nessun dato: esegui la pipeline"; return; }
  document.body.classList.toggle("demo", !!m.demo);
  const f = (s) => (s ? new Date(s).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }) : "—");
  $("#stamp").innerHTML = `Prezzi: <b>${f(m.live_updated_at)}</b> · Opzioni: <b>${f(m.options_updated_at)}</b><br>Analisi complete: <b>${f(m.full_updated_at || m.generated_at)}</b>`;
  const src = Object.entries(m.sources || {});
  const bad = src.filter(([, v]) => !v.ok).length;
  $("#sources-sum").innerHTML = bad ? `— <span class="neg">${bad} non raggiungibili su ${src.length}</span>` : `— tutte OK (${src.length})`;
  if (bad) $("#sources-card").open = true;
  $("#sources").innerHTML = src.map(([k, v]) => `<div>${v.ok ? "✓" : "✗"} ${esc(k)}${v.ok ? "" : ` – <span class="neg">${esc(String(v.error).slice(0, 140))}</span>`}</div>`).join("");
}

/* ================================================================== PANORAMICA */

function renderOverview() {
  const O = D.overview;
  if (!O) { $("#page-fondi").insertAdjacentHTML("beforeend", `<div class="empty">Dati non disponibili.</div>`); return; }
  if (!state.asset) state.asset = O.assets[0].ticker;
  assetPicker();
  seg($("#period-seg"), [["1M", "1M"], ["3M", "3M"], ["YTD", "YTD"], ["1A", "1A"], ["3A", "3A"], ["5A", "5A"], ["10A", "10A"], ["MAX", "Max"]], state.period,
    (k) => { state.period = k; renderMainChart(); renderKpi(); });
  $("#cmp-bench").onchange = (e) => { state.cmp = e.target.checked; renderMainChart(); };
  cmpPicker();
  seg($("#stats-win-seg"), [["1A", "1 anno"], ["3A", "3 anni"], ["5A", "5 anni"], ["10A", "10 anni"]], state.statsWin, (k) => { state.statsWin = k; renderStats(); });
  renderOverviewAsset();
  renderExtSeg();
  renderStats();
}

// con molti fondi i pulsanti diventano illeggibili: menu a tendina raggruppato per categoria
function assetPicker() {
  const O = D.overview;
  const el = $("#asset-seg");
  if (O.assets.length <= 8) {
    seg(el, O.assets.map((a) => [a.ticker, a.name]), state.asset, (k) => { state.asset = k; renderOverviewAsset(); });
    return;
  }
  const cats = [...new Set(O.assets.map((a) => a.categoria || "Altri"))];
  el.className = "";
  el.innerHTML = `<select id="asset-select" style="background:var(--bg-2,#141d33);color:var(--text,#eef2f8);border:1px solid var(--line,#2a3857);border-radius:8px;padding:8px 10px;font:inherit;max-width:100%">` +
    cats.map((c) => `<optgroup label="${esc(c)}">${O.assets.filter((a) => (a.categoria || "Altri") === c).map((a) =>
      `<option value="${esc(a.ticker)}" ${a.ticker === state.asset ? "selected" : ""}>${esc(a.name)}${a.isin ? ` · ${esc(a.isin)}` : ""}</option>`).join("")}</optgroup>`).join("") + `</select>`;
  $("#asset-select").onchange = (e) => { state.asset = e.target.value; renderOverviewAsset(); };
}

// secondo fondo da confrontare con quello scelto (grafico, scheda, crisi)
function cmpPicker() {
  const O = D.overview;
  const cats = [...new Set(O.assets.map((a) => a.categoria || "Altri"))];
  const el = $("#cmp-select");
  el.innerHTML = `<option value="">— nessuno —</option>` + cats.map((c) => `<optgroup label="${esc(c)}">${O.assets.filter((a) => (a.categoria || "Altri") === c).map((a) =>
    `<option value="${esc(a.ticker)}" ${a.ticker === state.cmpFund ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</optgroup>`).join("");
  el.onchange = (e) => { state.cmpFund = e.target.value; renderOverviewAsset(); };
}
const cmpOn = () => state.cmpFund && state.cmpFund !== state.asset && D.overview.series[state.cmpFund];

// benchmark del fondo selezionato (ognuno ha il suo ETF; se manca, quello generale)
function benchOf(t) {
  const O = D.overview;
  return (O.assets.find((a) => a.ticker === t) || {}).bench || O.benchmark;
}

// selettore "prima del lancio", visibile solo per i fondi giovani
function renderExtSeg() {
  const t = state.asset, m = extMode(t), box = $("#ext-box");
  if (!box) return;
  box.style.display = m ? "flex" : "none";
  if (!m) return;
  const opts = [...(simOf(t) ? [["sim", "Simulato"]] : []), ["bm", "Benchmark"], ["no", "Niente"]];
  seg($("#ext-seg"), opts, m, (k) => {
    state.ext = k;
    try { localStorage.setItem("fd.ext", k); } catch (e) { /* va bene lo stesso */ }
    renderMainChart(); renderStats();
  });
}

function renderOverviewAsset() {
  renderExtSeg();
  renderKpi();
  renderMainChart();
  renderProfilo();
  renderStress();
  renderStats();
}

/* Ruolo e gestione: scheda descrittiva da site/schede.js (costi FT, gestori, cambi di gestione), senza giudizi */
function renderProfilo() {
  const card = $("#profilo-card");
  if (!card) return;
  const A = (D.overview?.assets || []).find((a) => a.ticker === state.asset) || {};
  const P = window.SCHEDE?.fondi?.[A.isin];
  card.hidden = !P;
  if (!P) return;
  const v = (x) => (x && String(x).trim() ? esc(String(x).trim()) : "—");
  const sign = (x) => (/^\s*-/.test(x || "") ? "neg" : /^\s*\+/.test(x || "") ? "pos" : "");
  const tile = (t, val, sub, c = "") => `<div class="tile"><div class="t">${t}</div><div class="v ${c}">${val}</div><div class="s">${sub}</div></div>`;
  $("#profilo-sub").innerHTML = `· ${esc(P.ruolo)}`;
  // testo descrittivo (strategia, processo, stile da prospetto e schede): in evidenza, prima dei numeri
  const D2 = P.descrizione;
  const descr = D2 ? (Array.isArray(D2) ? D2 : [D2]).map((x) => typeof x === "string"
      ? `<p style="margin:0 0 10px;font-size:14px;line-height:1.65">${esc(x)}</p>`
      : `<div style="margin:0 0 12px"><div class="kicker" style="font-size:11px;margin-bottom:4px">${esc(x.titolo || "")}</div><div style="font-size:14px;line-height:1.65">${esc(x.testo || "")}</div></div>`).join("")
    : "";
  // composizione: numero di titoli e active share, ognuno con data e fonte (schede.js: P.titoli, P.active).
  // Se la casa non pubblica l'active share si dice "n.d." / "n.a." con il motivo: mai stimata
  const comp = (P.titoli || P.active) ? `<div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(230px,1fr));margin:0 0 14px">
      ${[["Numero titoli", P.titoli], ["Active share", P.active]].filter(([, x]) => x).map(([t, x]) =>
        tile(t, v(x.valore), [x.nota, [x.fonte, x.data && `al ${x.data}`].filter(Boolean).join(", ")].filter(Boolean).map(esc).join("<br>"))).join("")}
    </div>` : "";
  // approfondimento: meccanismo dello strumento (per tipo), rischi con sensibilità, uso, cosa seguire
  const sec = (t, body) => `<div style="margin:0 0 12px"><div class="kicker" style="font-size:11px;margin-bottom:4px">${t}</div>${body}</div>`;
  const par = (x) => (Array.isArray(x) ? x : [x]).filter(Boolean).map((p) => `<p style="margin:0 0 8px;font-size:14px;line-height:1.65">${esc(p)}</p>`).join("");
  const T = P.tipo ? window.SCHEDE?.tipi?.[P.tipo] : null;
  // ogni parte in una tendina; quelle aperte restano aperte cambiando fondo (state.profOpen)
  const tend = (id, titolo, body) => body ? `<details class="prof-sec" data-id="${id}" ${state.profOpen.has(id) ? "open" : ""}
      style="margin:0 0 10px;border:1px solid var(--line,#2a3857);border-radius:10px;padding:10px 12px">
      <summary style="cursor:pointer;font-size:14px;font-weight:600">${titolo}</summary><div style="margin-top:10px">${body}</div></details>` : "";
  const rischi = P.rischi?.length ? `<div class="tbl-wrap"><table class="t t-wrap"><thead><tr><th style="text-align:left">Fattore</th><th style="text-align:left">Cosa succede al fondo</th></tr></thead><tbody>${
      P.rischi.map((r) => `<tr><td style="font-weight:600;width:30%;text-align:left;vertical-align:top">${esc(r.fattore)}</td><td style="text-align:left">${esc(r.effetto)}</td></tr>`).join("")}</tbody></table></div>` : "";
  const uso = (P.uso ? sec("Uso in portafoglio", par(P.uso)) : "") + (P.seguire ? sec("Cosa seguire nel tempo", par(P.seguire)) : "");
  const C = P.cambio;
  const dn = (C?.down || "").split("→");
  const cambio = C ? `<div class="kicker" style="font-size:11px;margin-top:18px">Cambio di gestione: prima e dopo</div>
    <div class="sub" style="margin-bottom:8px"><b>${esc(C.data)}</b> · ${esc(C.cosa)}</div>
    <div class="tbl-wrap"><table class="t t-wrap"><thead><tr><th></th><th>Anni</th><th>Extra %/anno</th><th>Down capture %</th></tr></thead><tbody>
      <tr><td>Prima</td><td>${v(C.anni_prima)}</td><td class="${sign(C.extra_prima)}">${v(C.extra_prima)}</td><td>${v(dn[0])}</td></tr>
      <tr><td>Dopo</td><td>${v(C.anni_dopo)}</td><td class="${sign(C.extra_dopo)}">${v(C.extra_dopo)}</td><td>${v(dn[1])}</td></tr>
    </tbody></table></div>
    <div class="note" style="margin-top:8px">Dopo il cambio: tracking error ${v(C.te_dopo)}%, IR ${v(C.ir_dopo)}, t ${v(C.t_dopo)}${C.anni_t2 ? ` · anni di storia per arrivare a t = 2: ${esc(C.anni_t2)}` : ""}. Extra = rendimento annuo del fondo meno quello del benchmark; t = IR × radice degli anni.</div>`
    : `<div class="note">Nessun cambio del gestore principale rilevato.</div>`;
  const chiave = `<div class="tiles">
      ${tile("OCF", P.ocf ? `${esc(P.ocf)}%` : "—", "costi correnti annui")}
      ${tile("Entrata max", P.entrata ? `${esc(P.entrata)}%` : "—", "commissione di sottoscrizione")}
      ${tile("SRI stimato", v(P.sri), "da volatilità 5 anni, vedi KID")}
      ${tile("Extra 5A", v(P.extra5), "%/anno sul benchmark", sign(P.extra5))}
      ${tile("IR 5A", v(P.ir5), "extra / tracking error")}
      ${tile("Down capture 5A", P.down5 ? `${esc(P.down5)}%` : "—", "dei mesi negativi del benchmark")}
    </div>
    <div style="margin-top:14px;font-size:13.5px;line-height:1.6">${esc(P.nota || "")}</div>
    <div class="sub" style="margin-top:10px"><b>Gestori</b> (anno di inizio): ${v(P.gestori)}</div>
    ${cambio}
    <div class="note">Extra, IR e down capture su rendimenti mensili in euro degli ultimi 5 anni.</div>`;
  $("#profilo").innerHTML = `
    ${P.gruppo ? `<div class="sub" style="margin:0 0 10px">${esc(P.gruppo)} · <b>${esc(P.ruolo)}</b></div>` : ""}
    ${tend("descr", "Descrizione: strategia, processo e portafoglio", comp + descr)}
    ${T ? tend("tipo", `Come funziona lo strumento · ${esc(T.titolo)}`, (T.sezioni || []).map((x) => sec(esc(x.titolo), par(x.testo))).join("")) : ""}
    ${tend("rischi", "Rischi principali e sensibilità", rischi)}
    ${tend("uso", "Uso in portafoglio e cosa seguire", uso)}
    ${tend("racconto", "La storia del fondo: momenti rosei e crolli", raccontoFondo(state.asset, P))}
    ${tend("storia", "Numeri dalla storia del fondo", profiloStoria(state.asset))}
    ${tend("chiave", "Numeri chiave, costi e gestori", chiave)}
    <div class="note">${esc(window.SCHEDE.fonte || "")} · aggiornata il ${esc(window.SCHEDE.aggiornato || "")}.</div>`;
  $("#profilo").querySelectorAll("details.prof-sec").forEach((d) => d.addEventListener("toggle", () => {
    if (d.open) state.profOpen.add(d.dataset.id); else state.profOpen.delete(d.dataset.id);
    if (d.open && d.dataset.id === "racconto") disegnaStoria(state.asset);
  }));
  // il grafico della storia si disegna solo quando la sua tendina (e la scheda) sono aperte e visibili
  disegnaStoria(state.asset);
  if (!card.dataset.storiaHook) {
    card.dataset.storiaHook = "1";
    card.addEventListener("toggle", () => { if (card.open) disegnaStoria(state.asset); });
  }
}

/* Numeri dalla storia del fondo, calcolati qui sui prezzi settimanali veri (mai sul simulato):
   orizzonti di detenzione, cadute principali con tempi di recupero, fondi più e meno simili della lista */
const ORIZZ = [[26, "6 mesi"], [52, "1 anno"], [104, "2 anni"], [156, "3 anni"], [260, "5 anni"]];
const RF_DAL = "2019-10-04"; // €STR della BCE disponibile da qui: prima il monetario non è confrontabile
function wkReal(t) {
  const W = D.overview?.weekly;
  return W?.p?.[t] || null;
}
function orizzonti(t) {
  const W = D.overview.weekly, s = wkReal(t), dates = W.dates, N = dates.length;
  const bt = benchOf(t).ticker, b = isCash(bt) ? null : wkReal(bt);
  // monetario composto settimana per settimana (W.rf = tasso annuo in %)
  const cash = [1];
  for (let i = 1; i < N; i++) cash.push(cash[i - 1] * (1 + (isNum(W.rf?.[i - 1]) ? W.rf[i - 1] : 0) / 100 / 52));
  const out = [];
  for (const [h, lab] of ORIZZ) {
    const r = [], vsB = [], vsC = [];
    let worst = null, wEnd = "";
    for (let i = 0; i + h < N; i++) {
      const a = s[i], z = s[i + h];
      if (!isNum(a) || !isNum(z)) continue;
      const x = z / a - 1;
      r.push(x);
      if (worst === null || x < worst) { worst = x; wEnd = dates[i + h]; }
      if (b && isNum(b[i]) && isNum(b[i + h])) vsB.push(x - (b[i + h] / b[i] - 1));
      if (W.rf && dates[i] >= RF_DAL) vsC.push(x - (cash[i + h] / cash[i] - 1));
    }
    if (r.length < 8) { out.push({ lab, n: r.length }); continue; }
    const srt = [...r].sort((p, q) => p - q);
    const share = (v) => (v.length >= 8 ? v.filter((x) => x < 0).length / v.length : null);
    out.push({ lab, n: r.length, worst, wEnd, med: srt[Math.floor(srt.length / 2)], neg: share(r), negB: share(vsB),
      worstB: vsB.length >= 8 ? Math.min(...vsB) : null, negC: share(vsC), worstC: vsC.length >= 8 ? Math.min(...vsC) : null });
  }
  return { rows: out, bench: b ? benchOf(t).name : null };
}
function cadute(t, k = 3) {
  const W = D.overview.weekly, s = wkReal(t), dates = W.dates, ep = [];
  let pk = null, pkI = -1, cur = null;
  for (let i = 0; i < s.length; i++) {
    const v = s[i];
    if (!isNum(v)) continue;
    if (pk === null || v >= pk) {
      if (cur) { cur.rec = dates[i]; ep.push(cur); cur = null; }
      pk = v; pkI = i;
      continue;
    }
    const dd = v / pk - 1;
    if (!cur) cur = { peak: dates[pkI], dd, trough: dates[i], rec: null };
    else if (dd < cur.dd) { cur.dd = dd; cur.trough = dates[i]; }
  }
  if (cur) { cur.now = s.filter(isNum).at(-1) / pk - 1; ep.push(cur); }
  return ep.filter((e) => e.dd <= -0.003).sort((a, b) => a.dd - b.dd).slice(0, k);
}
function mesiTra(a, b) { const m = Math.max(0, Math.round((new Date(b) - new Date(a)) / (30.44 * 864e5))); return m === 1 ? "1 mese" : `${m} mesi`; }
const dIt = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");
function simili(t, wk = 260, step = 4) {
  // rendimenti a 4 settimane non sovrapposti (circa mensili), ultimi 5 anni: meno rumore dei settimanali
  const O = D.overview, W = O.weekly, N = W.dates.length, i0 = Math.max(step, N - 1 - wk);
  const ret = (s) => { const r = []; for (let i = N - 1; i >= i0; i -= step) r.push(isNum(s?.[i]) && isNum(s?.[i - step]) ? s[i] / s[i - step] - 1 : null); return r; };
  const a = ret(wkReal(t)), out = [];
  for (const x of O.assets) {
    if (x.ticker === t || !wkReal(x.ticker)) continue;
    const b = ret(wkReal(x.ticker)), p = [];
    a.forEach((v, i) => { if (isNum(v) && isNum(b[i])) p.push([v, b[i]]); });
    if (p.length < 18) continue;
    const ma = p.reduce((m, q) => m + q[0], 0) / p.length, mb = p.reduce((m, q) => m + q[1], 0) / p.length;
    let sab = 0, saa = 0, sbb = 0;
    p.forEach(([u, v]) => { sab += (u - ma) * (v - mb); saa += (u - ma) ** 2; sbb += (v - mb) ** 2; });
    if (saa > 0 && sbb > 0) out.push({ name: x.name, c: sab / Math.sqrt(saa * sbb) });
  }
  out.sort((p, q) => q.c - p.c);
  return { top: out.slice(0, 3), low: out.slice(-2).reverse(), n: out.length };
}
function profiloStoria(t) {
  if (!wkReal(t)) return "";
  const H = orizzonti(t), E = cadute(t), S = simili(t);
  const p0 = (x) => (isNum(x) ? `${Math.round(x * 100)}%` : "—");
  const lancio = D.overview.weekly.dates[wkReal(t).findIndex(isNum)];
  const rows = H.rows.filter((r) => r.n >= 8);
  const tabO = rows.length ? `<div class="tbl-wrap"><table class="t t-wrap"><thead><tr><th>Tenuto per</th><th>Peggiore</th><th>Mediano</th><th>In perdita</th>${
      H.bench ? `<th>Sotto il benchmark</th>` : ""}<th>Sotto il monetario</th></tr></thead><tbody>${
      rows.map((r) => `<tr><td>${r.lab}</td><td class="${cls(r.worst)}">${pct(r.worst)}<div style="font-size:11px;color:var(--muted)">fino al ${dIt(r.wEnd)}</div></td><td class="${cls(r.med)}">${pct(r.med)}</td><td>${p0(r.neg)}</td>${
        H.bench ? `<td>${p0(r.negB)} <span style="color:var(--muted)">(${pct(r.worstB)})</span></td>` : ""}<td>${p0(r.negC)} <span style="color:var(--muted)">(${pct(r.worstC)})</span></td></tr>`).join("")}</tbody></table></div>`
    : `<div class="note">Storia ancora troppo corta per questi orizzonti.</div>`;
  const tabE = E.length ? `<ul style="margin:0;padding-left:18px;font-size:13.5px;line-height:1.7">${E.map((e) => `<li><b class="neg">${pct(e.dd)}</b> dal ${dIt(e.peak)} al minimo del ${dIt(e.trough)}: ${
      e.rec ? `recuperato il ${dIt(e.rec)}, ${mesiTra(e.trough, e.rec)} dopo il minimo (${mesiTra(e.peak, e.rec)} dall'inizio della caduta)` : `non ancora recuperato, oggi ${pct(e.now)} dal massimo`}</li>`).join("")}</ul>`
    : `<div class="note">Nessuna caduta oltre lo 0,3%.</div>`;
  const nm = (x) => `${esc(x.name)} <span style="color:var(--muted)">${num(x.c)}</span>`;
  const tabS = S.n ? `<div style="font-size:13.5px;line-height:1.7"><div><b>Più simili:</b> ${S.top.map(nm).join(" · ")}</div><div><b>Più diversi:</b> ${S.low.map(nm).join(" · ")}</div></div>` : "";
  return `<div class="sub" style="margin:0 0 8px">Calcolati dalla dashboard sui prezzi settimanali veri dal ${dIt(lancio)} (mai sul dato simulato), si aggiornano da soli.</div>
    <div style="font-size:13px;font-weight:600;margin:6px 0 4px">Rendimento a seconda di quanto lo si tiene (finestre settimanali sovrapposte)</div>
    ${tabO}
    <div class="note" style="margin-top:6px">Esempio: "1 anno, peggiore -5%" = comprato in qualsiasi settimana e venduto un anno dopo, il caso peggiore è stato -5%. Le colonne "in perdita" e "sotto" dicono in quante finestre è successo; tra parentesi il peggiore scarto. Monetario = €STR composto, dal 10/2019. Rendimenti totali, non annui; prezzi settimanali, quindi le cadute possono differire di poco da quelle giornaliere.</div>
    <div style="font-size:13px;font-weight:600;margin:12px 0 4px">Cadute principali e tempi di recupero</div>
    ${tabE}
    ${tabS ? `<div style="font-size:13px;font-weight:600;margin:12px 0 4px">Fondi della lista più e meno simili (correlazione dei rendimenti a 4 settimane, ultimi 5 anni)</div>${tabS}` : ""}`;
}

/* La storia del fondo nel tempo: racconto automatico delle fasi rosee e delle cadute, calcolato qui sui prezzi
   settimanali veri (mai sul simulato), con il contesto di mercato degli episodi noti. Descrittivo, senza giudizi.
   Fasi = metodo "zig-zag": una fase finisce quando il fondo inverte di almeno una soglia legata alla sua volatilità. */
const EPISODI = [
  ["2007-10-01", "2009-03-09", "Crisi finanziaria globale", "giù", null, null, "mutui subprime, fallimento di Lehman Brothers (15/09/2008) e credito congelato: borse mondiali più che dimezzate, rifugio in titoli di Stato tedeschi e americani e, nel 2009, nell'oro."],
  ["2009-03-09", "2010-04-23", "Ripresa dopo il 2008", "su", null, null, "tassi a zero e primi acquisti di titoli delle banche centrali: rimbalzo violento di azioni, credito, emergenti e materie prime."],
  ["2010-04-23", "2010-07-02", "Prima crisi greca", "giù", null, null, "primo salvataggio della Grecia (maggio 2010) e flash crash di Wall Street del 06/05/2010."],
  ["2010-08-27", "2011-04-29", "Secondo QE della Fed", "su", null, null, "nuovi acquisti di titoli annunciati tra agosto e novembre 2010: risalgono azioni e materie prime."],
  ["2011-05-02", "2011-10-04", "Crisi del debito dell'area euro", "giù", null, null, "spread BTP-Bund in forte salita e declassamento del debito USA (05/08/2011): crollo delle borse in agosto, oro al massimo di allora a settembre."],
  ["2012-07-26", "2013-05-21", "Il \"whatever it takes\" di Draghi", "su", null, null, "la promessa della BCE (26/07/2012) fa rientrare gli spread: recuperano periferici, banche europee e credito; da novembre 2012 parte l'Abenomics in Giappone."],
  ["2013-04-11", "2013-08-30", "Taper tantrum e crollo dell'oro", "giù", null, null, "l'oro perde circa il 13% in due giorni ad aprile; il 22/05/2013 Bernanke accenna a ridurre gli acquisti di titoli: tassi su, emergenti e obbligazioni giù."],
  ["2011-09-06", "2015-12-17", "Lungo calo dell'oro", "giù", ["oro"], null, "dal massimo di settembre 2011 (circa 1.900 $ l'oncia) l'oro scende fino a circa 1.050 $ a fine 2015; le società minerarie amplificano il calo."],
  ["2014-06-20", "2016-01-20", "Crollo del petrolio e dollaro forte", "giù", ["materie", "emergenti"], null, "Brent da circa 115 $ a sotto 30 $; l'euro passa da 1,39 a circa 1,05 dollari, così in euro gli investimenti in dollari si rivalutano."],
  ["2014-05-08", "2015-03-13", "Euro debole", "su", null, ["coperto"], "l'euro scende da 1,39 a circa 1,05 dollari: per chi investe in euro, azioni e obbligazioni in dollari guadagnano anche sul cambio."],
  ["2015-01-22", "2015-04-15", "QE della BCE", "su", null, null, "la BCE annuncia gli acquisti di titoli (22/01/2015): euro debole, tassi tedeschi vicino a zero, borse europee in forte salita."],
  ["2015-08-10", "2016-02-11", "Svalutazione dello yuan e paura per la Cina", "giù", null, null, "la svalutazione dell'11/08/2015 e poi il petrolio ai minimi a inizio 2016 fanno temere un rallentamento globale."],
  ["2016-01-20", "2016-08-05", "Rimbalzo di oro e materie prime", "su", ["materie", "emergenti"], null, "dal minimo di inizio 2016 risalgono oro, minerari ed energia; il voto sulla Brexit (23/06/2016) colpisce le borse europee per pochi giorni."],
  ["2016-11-08", "2018-01-26", "Riflazione e mercato calmo del 2017", "su", null, null, "elezione di Trump, tagli fiscali e crescita sincronizzata nel mondo: volatilità ai minimi storici, emergenti in forte salita."],
  ["2018-01-26", "2018-02-09", "Shock della volatilità", "giù", null, null, "a inizio febbraio 2018 la volatilità raddoppia in pochi giorni e chiude i prodotti che scommettevano sulla calma."],
  ["2018-09-20", "2018-12-24", "Stretta della Fed e dazi USA-Cina", "giù", null, null, "rialzi dei tassi e guerra commerciale: il peggior dicembre per Wall Street dal 1931."],
  ["2018-12-24", "2020-02-19", "Svolta accomodante delle banche centrali", "su", null, null, "la Fed taglia i tassi tre volte nel 2019 e la BCE riprende gli acquisti: azioni e obbligazioni salgono insieme."],
  ["2020-02-19", "2020-03-23", "Crollo Covid", "giù", null, null, "la caduta più rapida della storia: chiusure in tutto il mondo, credito ed emergenti sotto pressione, petrolio a picco."],
  ["2020-03-23", "2021-11-08", "Ripresa post-Covid", "su", null, null, "stimoli monetari e fiscali senza precedenti e poi i vaccini (09/11/2020): prima corre la tecnologia, nel 2021 ciclici, value ed energia."],
  ["2021-11-08", "2022-10-12", "Inflazione e rialzo dei tassi", "giù", null, ["materie"], "inflazione ai massimi da 40 anni, invasione dell'Ucraina (24/02/2022), Fed e BCE alzano i tassi come non succedeva da decenni: azioni e obbligazioni giù insieme, energia e materie prime su; in autunno la crisi dei titoli di Stato inglesi."],
  ["2022-10-12", "2023-07-31", "Picco dell'inflazione e ripartenza", "su", null, null, "l'inflazione inizia a scendere e i mercati anticipano la fine dei rialzi; dal 2023 parte il tema dell'intelligenza artificiale."],
  ["2023-03-08", "2023-03-31", "Crisi delle banche USA e di Credit Suisse", "giù", null, null, "fallimento di Silicon Valley Bank (10/03/2023) e salvataggio di Credit Suisse da parte di UBS (19/03/2023) con l'azzeramento dei suoi bond AT1: forti vendite su banche e debito subordinato."],
  ["2023-07-31", "2023-10-27", "Tassi lunghi al massimo dal 2007", "giù", null, null, "il decennale americano arriva vicino al 5%: scendono insieme azioni e obbligazioni a lunga durata."],
  ["2023-10-27", "2024-07-10", "Fine dei rialzi e boom dell'IA", "su", null, null, "le banche centrali segnalano la fine della stretta: rally di fine 2023 su azioni e obbligazioni, poi la corsa dei titoli legati all'intelligenza artificiale."],
  ["2024-07-10", "2024-08-05", "Chiusura del carry trade sullo yen", "giù", null, null, "la Banca del Giappone alza i tassi (31/07/2024): lo yen si rafforza di colpo e il 05/08/2024 la borsa di Tokyo perde oltre il 12% in un giorno."],
  ["2025-02-19", "2025-04-08", "Dazi del Liberation Day", "giù", null, ["oro"], "gli USA annunciano dazi generalizzati (02/04/2025): crollo delle borse, dollaro debole, oro ai massimi."],
  ["2025-04-08", "2025-07-31", "Tregua sui dazi", "su", null, null, "la sospensione dei dazi (09/04/2025) fa ripartire le borse in poche settimane; l'euro si rafforza e riduce in euro i guadagni sugli attivi in dollari."],
  ["2025-01-01", "2025-10-20", "Corsa dell'oro", "su", ["oro"], null, "acquisti delle banche centrali, dollaro debole e incertezza sui dazi: l'oro supera per la prima volta i 4.000 $ l'oncia a ottobre 2025; le società minerarie amplificano il rialzo."],
  ["2025-07-31", "2026-10-28", "Tagli della Fed e corsa dell'IA", "su", null, null, "da settembre 2025 la Fed torna a tagliare i tassi mentre prosegue la corsa dei titoli legati all'intelligenza artificiale."],
  ["2026-10-28", "2026-11-21", "Vendite sui titoli dell'IA", "giù", null, null, "dubbi sul ritorno degli investimenti in intelligenza artificiale: a fine novembre 2026 S&P 500 e Dow entrano in correzione, oltre il 10% sotto il massimo."],
].map(([da, a, titolo, dir, temi, inv, testo]) => ({ da, a, titolo, dir, temi, inv, testo }));
// temi del fondo, per collegare solo gli episodi pertinenti (es. il calo dell'oro solo ai fondi sull'oro)
function temiFondo(t) {
  const A = O_ASSET(t) || {}, n = `${A.name || ""} ${A.categoria || ""}`, out = new Set();
  if (/gold|oro/i.test(n)) out.add("oro");
  if (/gold|natural resources|energy/i.test(n)) out.add("materie");
  if (/emerging|emea/i.test(n)) out.add("emergenti");
  if (/coperto EUR|hedged|covered|euro corp|european|inflation/i.test(n)) out.add("coperto");
  return out;
}

function fasiZigzag(dates, s, thr) {
  // punti di svolta: si conferma un massimo (minimo) quando dal punto il prezzo scende (sale) di almeno thr in log
  const L = Math.log(1 + thr), idx = [];
  for (let i = 0; i < s.length; i++) if (isNum(s[i]) && s[i] > 0) idx.push(i);
  if (idx.length < 10) return [];
  // prima svolta: si parte dal massimo (o minimo) toccato prima che il prezzo si muova della soglia
  let piv = [idx[0]], dir = 0, ext = idx[0], hi = idx[0], lo = idx[0];
  for (const i of idx) {
    if (dir === 0) {
      if (s[i] > s[hi]) hi = i;
      if (s[i] < s[lo]) lo = i;
      if (Math.log(s[i] / s[lo]) >= L) { dir = 1; piv = [lo]; ext = i; }
      else if (Math.log(s[i] / s[hi]) <= -L) { dir = -1; piv = [hi]; ext = i; }
      continue;
    }
    if (dir === 1 && s[i] >= s[ext]) ext = i;
    else if (dir === -1 && s[i] <= s[ext]) ext = i;
    else if (dir === 1 && Math.log(s[i] / s[ext]) <= -L) { piv.push(ext); dir = -1; ext = i; }
    else if (dir === -1 && Math.log(s[i] / s[ext]) >= L) { piv.push(ext); dir = 1; ext = i; }
  }
  // l'ultimo estremo e poi l'ultima settimana (fase in corso)
  if (dir !== 0 && ext !== piv.at(-1)) piv.push(ext);
  const last = idx.at(-1);
  if (piv.at(-1) !== last) piv.push(last);
  const legs = [];
  for (let k = 1; k < piv.length; k++) {
    const a = piv[k - 1], b = piv[k], r = s[b] / s[a] - 1;
    legs.push({ a, b, r, su: r >= 0, inCorso: b === last && k === piv.length - 1 });
  }
  return legs;
}
function episodiDi(da, a, su, temi) {
  const T = (d) => new Date(d).getTime(), x0 = T(da), x1 = T(a), lenL = Math.max(1, x1 - x0);
  return EPISODI.filter((e) => {
    if (e.temi && !e.temi.some((x) => temi.has(x))) return false;
    const inv = e.inv && e.inv.some((x) => temi.has(x));
    if (e.inv && e.dir === "su" && inv) return false;  // es. euro debole: non riguarda i fondi coperti in euro
    const dir = inv ? (e.dir === "su" ? "giù" : "su") : e.dir;
    return (dir === "su") === su;
  }).map((e) => {
    const e0 = T(e.da), e1 = T(e.a), ov = Math.min(x1, e1) - Math.max(x0, e0);
    return { e, ov, fe: ov / (e1 - e0), fl: ov / lenL };
  }).filter((z) => z.ov > 0 && (z.fe >= 0.6 || z.fl >= 0.5))
    .sort((p, q) => (q.fe + q.fl) - (p.fe + p.fl)).slice(0, 2).map((z) => z.e)
    .sort((p, q) => p.da.localeCompare(q.da));
}
function storiaFondo(t) {
  const O = D.overview, W = O.weekly, s = wkReal(t);
  if (!s) return null;
  const dates = W.dates, ok = s.map((v, i) => (isNum(v) ? i : -1)).filter((i) => i >= 0);
  if (ok.length < 52) return null;
  // volatilità annua sui rendimenti settimanali; soglia di svolta = 0,9 volte la volatilità (min 1,5%, max 25%)
  const lr = [];
  for (let k = 1; k < ok.length; k++) lr.push(Math.log(s[ok[k]] / s[ok[k - 1]]));
  const m = lr.reduce((x, y) => x + y, 0) / lr.length;
  const vol = Math.sqrt(lr.reduce((x, y) => x + (y - m) ** 2, 0) / (lr.length - 1) * 52);
  const thr = Math.min(0.25, Math.max(0.015, 0.9 * vol));
  const legs = fasiZigzag(dates, s, thr), temi = temiFondo(t);
  const BM = benchOf(t), bs = wkReal(BM.ticker), MK = O.mercato, ms = MK && MK.ticker !== BM.ticker ? wkReal(MK.ticker) : null;
  const mv = (x, a, b) => (x && isNum(x[a]) && isNum(x[b]) ? x[b] / x[a] - 1 : null);
  legs.forEach((l) => {
    l.da = dates[l.a]; l.al = dates[l.b];
    l.bm = mv(bs, l.a, l.b); l.mk = mv(ms, l.a, l.b);
    l.anni = (new Date(l.al) - new Date(l.da)) / (365.25 * 864e5);
    l.ep = episodiDi(l.da, l.al, l.su, temi);
    if (l.su) {  // flessione più ampia dentro la salita (sotto la soglia di svolta)
      let p = l.a, dd = 0, da = null, al = null;
      for (let i = l.a; i <= l.b; i++) {
        if (!isNum(s[i])) continue;
        if (s[i] >= s[p]) p = i;
        const x = s[i] / s[p] - 1;
        if (x < dd) { dd = x; da = p; al = i; }
      }
      if (dd <= -0.5 * thr) l.dip = { dd, da: dates[da], al: dates[al], ep: episodiDi(dates[da], dates[al], false, temi)[0] };
    }
    if (!l.su) {  // recupero del massimo da cui è partita la caduta
      const pk = s[l.a];
      for (let i = l.b + 1; i < s.length; i++) if (isNum(s[i]) && s[i] >= pk) { l.rec = dates[i]; break; }
    }
  });
  const i0 = ok[0], iN = ok.at(-1);
  const anni = (new Date(dates[iN]) - new Date(dates[i0])) / (365.25 * 864e5);
  const tot = s[iN] / s[i0] - 1;
  let pk = -Infinity;
  ok.forEach((i) => { pk = Math.max(pk, s[i]); });
  return { legs, thr, vol, anni, tot, cagr: (1 + tot) ** (1 / anni) - 1, bmTot: mv(bs, i0, iN), mkTot: mv(ms, i0, iN),
    dal: dates[i0], al: dates[iN], ddOggi: s[iN] / pk - 1, BM, MK: ms ? MK : null, cashBm: isCash(BM.ticker) };
}
function raccontoFondo(t, P) {
  const pct = (x, d = 1, sg = true) => PCT(x, d, sg).replace(".", ",");
  const R = storiaFondo(t);
  // racconto scritto (schede.js, P.storia): la narrazione, prima dei numeri calcolati
  const scritto = (P?.storia || []).map((x) => `<div style="margin:0 0 14px"><div style="font-size:14px;font-weight:600;margin-bottom:4px">${esc(x.titolo || "")}</div>
      <div style="font-size:14px;line-height:1.7">${esc(x.testo || "")}</div></div>`).join("");
  if (!R) return scritto ? `${scritto}<div class="note">Racconto scritto il ${esc(window.SCHEDE?.aggiornato || "")}. Il grafico e le fasi in dettaglio compaiono dopo un anno di prezzi veri.</div>` : "";
  const p1 = (x) => pct(x, Math.abs(x) < 0.1 ? 1 : 0);
  const conf = (l) => {
    const parti = [];
    if (isNum(l.bm)) parti.push(`${R.cashBm ? "monetario" : "benchmark"} <span class="${cls(l.bm)}">${p1(l.bm)}</span>`);
    if (isNum(l.mk)) parti.push(`azionario globale <span class="${cls(l.mk)}">${p1(l.mk)}</span>`);
    return parti.length ? ` Nello stesso periodo: ${parti.join(", ")}.` : "";
  };
  const durata = (l) => {
    if (l.anni >= 1.5) return `${num(l.anni, 1)} anni`;
    const w = Math.round(l.anni * 52.18);
    return w < 5 ? (w === 1 ? "1 settimana" : `${w} settimane`) : mesiTra(l.da, l.al);
  };
  const big = R.legs.filter((l) => !l.inCorso || Math.abs(l.r) >= R.thr);
  const cadute = big.filter((l) => !l.su), rialzi = big.filter((l) => l.su);
  const peggiore = cadute.length ? cadute.reduce((a, b) => (b.r < a.r ? b : a)) : null;
  const migliore = rialzi.length ? rialzi.reduce((a, b) => (b.r > a.r ? b : a)) : null;
  // eventi del fondo da inserire nella cronologia: cambio di gestione (dalla scheda)
  const ev = [];
  if (P?.cambio?.data) {
    const pz = P.cambio.data.split("/"), [g, mm, a] = pz.length === 2 ? ["01", ...pz] : pz;
    if (a) ev.push({ d: `${a}-${mm}-${g}`, txt: `Cambio di gestione: ${esc(P.cambio.cosa || "")}.` });
  }
  const capitoli = [];
  // l'ultimo tratto, se non ha ancora raggiunto la soglia, si racconta solo quando è già sensibile
  R.legs.filter((l) => !l.inCorso || Math.abs(l.r) >= 0.3 * R.thr).forEach((l) => {
    ev.filter((e) => e.d >= l.da && e.d <= l.al && !e.fatto).forEach((e) => { e.fatto = true; e.in = l; });
    const anno = l.da.slice(0, 4) === l.al.slice(0, 4) ? l.da.slice(0, 4) : `${l.da.slice(0, 4)}–${l.al.slice(0, 4)}`;
    const forte = Math.abs(Math.log(1 + l.r)) >= 2 * Math.log(1 + R.thr);
    let titolo, testo;
    if (l.su) {
      titolo = l.inCorso ? "Ultimo tratto, in salita" : l === migliore ? "La fase più rosea" : forte ? "Fase rosea" : "Rialzo";
      const ann = l.anni >= 1 ? ` (circa ${pct((1 + l.r) ** (1 / l.anni) - 1, 0)} l'anno)` : "";
      testo = `Dal ${dIt(l.da)} al ${dIt(l.al)}${l.inCorso ? " (ultimo dato)" : ""} il fondo sale del <b class="pos">${p1(l.r)}</b> in ${durata(l)}${ann}.${conf(l)}`;
    } else {
      titolo = l.inCorso ? "Ultimo tratto, in discesa" : l === peggiore ? "La caduta più profonda" : forte ? "Crollo" : "Caduta";
      const rec = l.inCorso ? "" : l.rec ? ` Il massimo di partenza è stato recuperato il ${dIt(l.rec)}, ${mesiTra(l.al, l.rec)} dopo il minimo.`
        : " Il massimo di partenza non è ancora stato recuperato.";
      testo = `Dal massimo del ${dIt(l.da)} al minimo del ${dIt(l.al)}${l.inCorso ? " (ultimo dato)" : ""} il fondo perde il <b class="neg">${p1(-l.r).replace("+", "")}</b> in ${durata(l)}.${conf(l)}${rec}`;
    }
    if (l.dip) testo += ` Lungo la salita la flessione più ampia è stata del ${p1(-l.dip.dd).replace("+", "")} (dal ${dIt(l.dip.da)} al ${dIt(l.dip.al)}${l.dip.ep ? `: ${esc(l.dip.ep.titolo)}` : ""}).`;
    const ctx = l.ep.map((e) => `<div style="margin-top:4px;color:var(--text2,#b4bfd3)"><b>${esc(e.titolo)}</b>: ${esc(e.testo)}</div>`).join("");
    const evTxt = ev.filter((e) => e.in === l).map((e) => `<div style="margin-top:4px">📌 ${dIt(e.d)} · ${e.txt}</div>`).join("");
    capitoli.push(`<div style="display:flex;gap:10px;margin:0 0 12px">
      <div style="flex:0 0 4px;border-radius:2px;background:${l.su ? C.pos : C.neg}"></div>
      <div style="font-size:13.5px;line-height:1.6"><div style="font-weight:600">${anno} · ${titolo}</div>${testo}${ctx}${evTxt}</div></div>`);
  });
  const fuori = ev.filter((e) => !e.fatto && e.d < R.dal).map((e) => `<div class="note">📌 ${dIt(e.d)}, prima dei dati disponibili: ${e.txt}</div>`).join("");
  const anniTxt = R.anni >= 1.5 ? `${num(R.anni, 0)} anni` : mesiTra(R.dal, R.al);
  const confTot = [isNum(R.bmTot) ? `${R.cashBm ? "monetario" : esc(R.BM.name)} <span class="${cls(R.bmTot)}">${pct(R.bmTot, 0)}</span>` : "",
    isNum(R.mkTot) ? `azionario globale <span class="${cls(R.mkTot)}">${pct(R.mkTot, 0)}</span>` : ""].filter(Boolean).join(", ");
  const sintesi = `Dal ${dIt(R.dal)} al ${dIt(R.al)} (${anniTxt}) il fondo ha fatto <b class="${cls(R.tot)}">${pct(R.tot, 0)}</b>${R.anni >= 1 ? `, circa <b>${pct(R.cagr, 1)}</b> l'anno` : ""}${confTot ? ` (${confTot})` : ""}. `
    + (cadute.length ? `Ha attraversato ${cadute.length === 1 ? "una caduta" : `${cadute.length} cadute`} di almeno il ${pct(R.thr, 0, false)}${peggiore ? `; la più profonda è stata del ${pct(-peggiore.r, 0, false)} (${dIt(peggiore.da)} → ${dIt(peggiore.al)})` : ""}. `
      : `Non ha mai avuto cadute di almeno il ${pct(R.thr, 1, false)}: la sua storia è una salita regolare. `)
    + (R.ddOggi > -0.005 ? "Oggi è sui massimi." : `Oggi è sotto il suo massimo del ${pct(-R.ddOggi, 1, false)}.`);
  const simNota = simOf(t) || (O_ASSET(t)?.lancio) ? `<div class="note">Il racconto parte dai prezzi veri del fondo: la parte simulata o allungata con il benchmark prima del lancio non è raccontata.</div>` : "";
  const sub = (t) => `<div class="kicker" style="font-size:11px;margin:16px 0 8px">${t}</div>`;
  return `${scritto ? `${scritto}<div class="note" style="margin:-4px 0 6px">Racconto scritto il ${esc(window.SCHEDE?.aggiornato || "")} sui prezzi FT e Yahoo; i numeri sotto si aggiornano da soli.</div>${sub("Il grafico e le fasi in dettaglio")}` : ""}
    <div style="font-size:14px;line-height:1.65;margin:0 0 12px">${sintesi}</div>
    <div id="storia-chart" style="height:220px;margin:0 0 12px"></div>
    ${fuori}${capitoli.join("")}
    ${simNota}
    <div class="note">Racconto calcolato dalla dashboard sui prezzi settimanali in euro e si aggiorna da solo. Una fase finisce quando il fondo inverte di almeno il ${pct(R.thr, 1, false)} (0,9 volte la sua volatilità annua, ${pct(R.vol, 1, false)}): così ogni fondo è raccontato sulla sua scala. Il contesto descrive gli episodi di mercato che cadono nello stesso periodo.</div>`;
}
function O_ASSET(t) { return (D.overview.assets || []).find((a) => a.ticker === t); }
function disegnaStoria(t) {
  const el = document.getElementById("storia-chart");
  if (!el || !el.offsetWidth) return;
  const R = storiaFondo(t), W = D.overview.weekly, s = wkReal(t);
  if (!R) return;
  if (charts["storia-chart"] && charts["storia-chart"].getDom() !== el) { charts["storia-chart"].dispose(); delete charts["storia-chart"]; }
  const c = chart("storia-chart");
  const data = [];
  W.dates.forEach((d, i) => { if (isNum(s[i]) && d >= R.dal) data.push([d, s[i]]); });
  // scala logaritmica solo se il valore si è più che triplicato: così le salite lunghe non schiacciano le cadute
  const vv = data.map((x) => x[1]), mn = Math.min(...vv), mx = Math.max(...vv), lg = mx / mn > 3;
  const lo = lg ? mn * 0.9 : mn - (mx - mn) * 0.05, hi = lg ? mx * 1.1 : mx + (mx - mn) * 0.05;
  const areas = R.legs.map((l) => [{ xAxis: l.da, itemStyle: { color: l.su ? "rgba(34,177,76,.10)" : "rgba(230,103,103,.16)" } }, { xAxis: l.al }]);
  c.setOption({
    animation: false, grid: { left: 44, right: 10, top: 8, bottom: 24 },
    tooltip: { ...tooltipBase, trigger: "axis", valueFormatter: (v) => num(v, 2) },
    xAxis: { type: "time", ...baseAxis, splitLine: { show: false } },
    yAxis: { type: lg ? "log" : "value", min: lo, max: hi, ...baseAxis,
      axisLabel: { color: C.muted, fontSize: 11, formatter: (v) => num(v, v >= 100 ? 0 : v >= 10 ? 1 : 2) } },
    series: [{ type: "line", data, showSymbol: false, lineStyle: { width: 1.6, color: C.s1 }, itemStyle: { color: C.s1 },
      name: assetName(t), markArea: { silent: true, data: areas } }],
  }, true);
  c.resize();
}

function assetName(t) {
  const O = D.overview;
  if (t === O.benchmark.ticker) return O.benchmark.name;
  if (O.bench_names?.[t] && !O.assets.some((a) => a.ticker === t)) return O.bench_names[t];
  return (O.assets.find((a) => a.ticker === t) || (O.regime_assets || []).find((a) => a.ticker === t) || { name: t }).name;
}

// fondi giovani: storico simulato prima del lancio (serie "SIM:<isin>", mai mescolata a quella vera)
function simOf(t) { return (D.overview.assets || []).find((a) => a.ticker === t)?.sim || null; }
// fondi giovani: come allungare prima del lancio, scelto da King ("sim" proxy su misura, "bm" benchmark, "no" niente)
state.ext = (() => { try { return localStorage.getItem("fd.ext") || "sim"; } catch (e) { return "sim"; } })();
function extMode(t) {
  const A = (D.overview.assets || []).find((a) => a.ticker === t);
  if (!A?.lancio && !A?.sim) return null;
  if (state.ext === "sim" && !A.sim) return "bm";
  return state.ext;
}
function extStats(w, t, mkt = false) {
  const m = extMode(t), O = D.overview;
  if (m === "sim") return (mkt ? O.stats_mkt_sim : O.stats_sim)?.[w]?.[t] || null;
  if (m === "bm") return (mkt ? O.stats_mkt_bm : O.stats_bm)?.[w]?.[t] || null;
  return null;
}
function extLabel(t) {
  return extMode(t) === "sim" ? simLabel(simOf(t)) : `il suo benchmark ${esc(benchOf(t).name)}`;
}
function extDal(t) { const A = (D.overview.assets || []).find((a) => a.ticker === t) || {}; return A.lancio || A.sim?.dal || ""; }
function simLabel(sim) {
  if (!sim) return "";
  return `${esc(sim.nome)}${isNum(sim.quota_azioni) ? ` (${Math.round(sim.quota_azioni * 100)}% azioni)` : ""}`;
}

function periodStart(dates, period) {
  const last = new Date(dates[dates.length - 1]);
  const d = new Date(last);
  const back = { "1M": [0, 1], "3M": [0, 3], "1A": [1, 0], "3A": [3, 0], "5A": [5, 0], "10A": [10, 0] }[period];
  if (period === "MAX") return dates[0];
  if (period === "YTD") return `${last.getFullYear() - 1}-12-31`;
  d.setFullYear(d.getFullYear() - back[0]);
  d.setMonth(d.getMonth() - back[1]);
  return d.toISOString().slice(0, 10);
}

function sliceSeries(t) {
  const O = D.overview;
  const start = periodStart(O.dates, state.period);
  const out = [];
  O.dates.forEach((d, i) => {
    const v = O.series[t][i];
    if (d >= start && isNum(v)) out.push([d, v]);
  });
  return out;
}


// ultimo giorno in cui TUTTE le serie indicate hanno un valore (null = ignorata)
function lastCommon(ts) {
  const O = D.overview;
  let fine = "9999-12-31";
  ts.filter(Boolean).forEach((t) => {
    const v = O.series[t] || [];
    for (let i = v.length - 1; i >= 0; i--) if (isNum(v[i])) { if (O.dates[i] < fine) fine = O.dates[i]; break; }
  });
  return fine;
}

function renderKpi() {
  const O = D.overview;
  const s = sliceSeries(state.asset);
  const st = O.stats["1A"][state.asset] || {};
  const st3 = O.stats["3A"][state.asset] || {};
  const last = s.length ? s[s.length - 1][1] : null;
  const ret = s.length > 1 ? last / s[0][1] - 1 : null;
  let peak = -Infinity, mdd = 0;
  s.forEach(([, v]) => { peak = Math.max(peak, v); mdd = Math.min(mdd, v / peak - 1); });
  const fine = s.length ? s[s.length - 1][0] : "9999-12-31";  // benchmark misurato fino allo stesso giorno del fondo
  // fondo nato dentro il periodo: anche il benchmark parte dal lancio, altrimenti si confrontano durate diverse
  const inizio = s.length ? s[0][0] : "", ps = periodStart(O.dates, state.period);
  const corto = !!inizio && new Date(inizio) - new Date(ps) > 20 * 864e5 && !!O_ASSET(state.asset)?.lancio;
  const b = sliceSeries(benchOf(state.asset).ticker).filter(([d]) => d <= fine && (!corto || d >= inizio));
  const bret = b.length > 1 ? b[b.length - 1][1] / b[0][1] - 1 : null;
  $("#ov-kpi").innerHTML = [
    ["Ultimo", num(last, last > 1000 ? 0 : 2), s.length ? s[s.length - 1][0] : ""],
    [`Rendimento ${state.period === "MAX" ? "max" : state.period}`, `<span class="${cls(ret)}">${pct(ret)}</span>`, `${corto ? `dal lancio (${dIt(inizio)}) · ` : ""}${benchOf(state.asset).name} ${pct(bret)}`],
    [`Drawdown max ${state.period === "MAX" ? "" : state.period}`, `<span class="neg">${pct(mdd)}</span>`, `attuale ${pct(st.current_dd)}`],
    ["Volatilità 1A", pct(st.vol, 1, false), `Sharpe ${num(st.sharpe)}`],
    ["Beta 1A", num(st.beta), `↓ ${num(st.beta_down)} · ↑ ${num(st.beta_up)}`],
    ["Beta 3A", num(st3.beta), `correlazione ${num(st3.corr)}`],
  ].map(([t, v, s2]) => `<div class="tile"><div class="t">${t}</div><div class="v">${v}</div><div class="s">${esc(s2)}</div></div>`).join("");
}


function renderMainChart() {
  const O = D.overview;
  // fondo, benchmark e fondo di confronto finiscono tutti nello stesso giorno (19/12/2026, richiesta di King):
  // l'ultimo in cui c'è il NAV del fondo (e del fondo di confronto). L'ETF quotato in Borsa ha il prezzo di oggi
  // già al pomeriggio, il NAV del fondo esce la sera: senza questo taglio le linee finivano in giorni diversi.
  const fine = lastCommon([state.asset, cmpOn() ? state.cmpFund : null]);
  const a = sliceSeries(state.asset).filter(([d]) => d <= fine);
  if (!a.length) return;
  const BM = benchOf(state.asset);
  const b = sliceSeries(BM.ticker).filter(([d]) => d <= fine);
  // parte SIMULATA prima del lancio: linea grigia tratteggiata, separata da quella vera
  const EM = extMode(state.asset), SIM = simOf(state.asset), dal = extDal(state.asset);
  let sim = [];
  if (EM === "sim" && SIM && D.overview.series[SIM.ticker]) sim = sliceSeries(SIM.ticker).filter(([d]) => d <= SIM.dal);
  if (EM === "bm" && a.length) {  // benchmark riscalato al primo valore del fondo
    const bb = b.filter(([d]) => d <= a[0][0]);
    if (bb.length > 1) { const k = a[0][1] / bb[bb.length - 1][1]; sim = [...bb.slice(0, -1).map(([d, v]) => [d, v * k]), a[0]]; }
  }
  const simName = EM === "bm" ? "Benchmark, prima del lancio" : "Simulato, prima del lancio";
  const start = sim.length ? sim[0][0] : a[0][0], end = a[a.length - 1][0];
  const rebase = (s, b0 = s[0][1]) => s.map(([d, v]) => [d, (v / b0) * 100]);
  const two = cmpOn();
  const rb = state.cmp || two;
  const base0 = sim.length ? sim[0][1] : a[0][1];
  const main = rb ? rebase(a, base0) : a;
  const series = [{
    name: assetName(state.asset), type: "line", data: main, showSymbol: false, lineStyle: { width: 2, color: C.s1 }, itemStyle: { color: C.s1 },
    z: 3,
  }];
  if (sim.length) {
    series.push({ name: simName, type: "line", data: rb ? rebase(sim, base0) : sim, showSymbol: false, z: 3,
      lineStyle: { width: 2, type: "dashed", color: C.muted }, itemStyle: { color: C.muted },
      markLine: { silent: true, symbol: "none", lineStyle: { color: C.muted, type: "dotted" },
        label: { color: C.muted, fontSize: 11, formatter: "lancio del fondo", position: "end", distance: 4 }, data: [{ xAxis: dal }] } });
  }
  if (state.cmp) {
    const bb = rebase(b.filter(([d]) => d >= start));
    series.push({ name: BM.name, type: "line", data: bb, showSymbol: false, lineStyle: { width: 2, color: C.s2 }, itemStyle: { color: C.s2 }, z: 2 });
  }
  let c2 = [];
  if (two) {
    c2 = sliceSeries(state.cmpFund).filter(([d]) => d >= start && d <= fine);
    series.push({ name: assetName(state.cmpFund), type: "line", data: c2.length ? rebase(c2) : [], showSymbol: false, lineStyle: { width: 2, color: C.s3 }, itemStyle: { color: C.s3 }, z: 2 });
  }
  const ddOf = (s) => { let pk = -Infinity; return s.map(([d, v]) => { pk = Math.max(pk, v); return [d, (v / pk - 1) * 100]; }); };
  const many = two || state.cmp;
  // drawdown calcolato sulla serie unita (simulata + vera), disegnato in due tratti distinti
  const ddAll = ddOf(sim.length ? [...sim.slice(0, -1), ...a] : a);
  const ddSim = sim.length ? ddAll.slice(0, sim.length) : [], ddReal = sim.length ? ddAll.slice(sim.length - 1) : ddAll;
  series.push({ name: many ? `Drawdown ${assetName(state.asset)}` : "Drawdown", type: "line", xAxisIndex: 1, yAxisIndex: 1, data: ddReal, showSymbol: false,
    lineStyle: { width: 1.2, color: many ? C.s1 : C.neg }, areaStyle: { color: many ? "rgba(57,135,229,.15)" : "rgba(230,103,103,.18)" }, itemStyle: { color: many ? C.s1 : C.neg } });
  if (ddSim.length) series.push({ name: "Drawdown simulato", type: "line", xAxisIndex: 1, yAxisIndex: 1, data: ddSim, showSymbol: false,
    lineStyle: { width: 1.2, type: "dashed", color: C.muted }, areaStyle: { color: "rgba(127,139,163,.12)" }, itemStyle: { color: C.muted } });
  if (state.cmp) {
    const bd = b.filter(([d]) => d >= start);
    if (bd.length) series.push({ name: `Drawdown ${BM.name}`, type: "line", xAxisIndex: 1, yAxisIndex: 1, data: ddOf(bd), showSymbol: false,
      lineStyle: { width: 1.6, color: C.s2 }, itemStyle: { color: C.s2 }, z: 2 });
  }
  if (two && c2.length) series.push({ name: `Drawdown ${assetName(state.cmpFund)}`, type: "line", xAxisIndex: 1, yAxisIndex: 1, data: ddOf(c2), showSymbol: false,
    lineStyle: { width: 1.2, color: C.s3 }, itemStyle: { color: C.s3 } });

  $("#ov-chart-sub").textContent = two
    ? `${assetName(state.asset)} contro ${assetName(state.cmpFund)}${state.cmp ? ` e ${BM.name}` : ""}, ribasati a 100 all'inizio del periodo. Sotto: drawdown dal massimo del periodo di entrambi.`
    : state.cmp
    ? `${assetName(state.asset)} e ${BM.name}, ribasati a 100 all'inizio del periodo. Sotto: drawdown dal massimo del periodo di entrambi.`
    : `Prezzo di ${assetName(state.asset)} (dividendi reinvestiti dove disponibili). Sotto: drawdown dal massimo del periodo.`;
  if (sim.length) $("#ov-chart-sub").textContent += EM === "bm"
    ? ` Il tratto grigio tratteggiato prima del ${dal} NON è il fondo (non esisteva): è il suo benchmark ${BM.name}.`
    : ` Il tratto grigio tratteggiato prima del ${dal} è SIMULATO (il fondo non esisteva): ricostruito con ${SIM.nome}${isNum(SIM.quota_azioni) ? ` (${Math.round(SIM.quota_azioni * 100)}% azioni)` : ""}.`;

  // legenda in HTML sopra il grafico (come nelle crisi): con i nomi lunghi va a capo da sola invece di coprire le linee.
  // Un clic su una voce nasconde o rimostra la linea, come faceva la legenda del grafico.
  // [nome, colore, tratteggio, drawdown che si nasconde insieme alla linea]
  const leg = rb || sim.length ? [[assetName(state.asset), C.s1, false, many ? `Drawdown ${assetName(state.asset)}` : "Drawdown"],
    ...(sim.length ? [[simName, C.muted, true, "Drawdown simulato"]] : []),
    ...(state.cmp ? [[BM.name, C.s2, false, `Drawdown ${BM.name}`]] : []), ...(two ? [[assetName(state.cmpFund), C.s3, false, `Drawdown ${assetName(state.cmpFund)}`]] : [])] : [];
  const legEl = $("#ov-legend");
  legEl.innerHTML = leg.map(([n, c, dash, dd]) => `<span class="leg-btn" data-n="${esc(n)}" data-dd="${esc(dd)}" title="Clic per nascondere o mostrare"><i class="leg-line${dash ? " dash" : ""}" style="--c:${c}"></i>${esc(n)}</span>`).join("");
  legEl.hidden = !leg.length;
  legEl.onclick = (e) => {
    const it = e.target.closest(".leg-btn");
    if (!it) return;
    it.classList.toggle("off");
    const ch = chart("ov-chart");
    ch.dispatchAction({ type: "legendToggleSelect", name: it.dataset.n });
    if (series.some((x) => x.name === it.dataset.dd)) ch.dispatchAction({ type: "legendToggleSelect", name: it.dataset.dd });
  };

  chart("ov-chart").setOption({
    animation: false,
    grid: [{ left: 60, right: 18, top: 22, height: "60%" }, { left: 60, right: 18, top: "76%", bottom: 30 }],
    legend: { show: false, data: series.map((x) => x.name) },
    tooltip: { ...tooltipBase, trigger: "axis", axisPointer: { type: "cross", label: { backgroundColor: "#1f2b45" } },
      formatter: (ps) => {
        const d = ps[0].axisValue;
        return `<b>${d}</b><br>` + ps.map((p) =>
          `${p.marker}${p.seriesName}: <b>${p.seriesName.startsWith("Drawdown") ? p.value[1].toFixed(1) + "%" : num(p.value[1], 2)}</b>${/prima del lancio|simulato/.test(p.seriesName) ? " <i>(non è il fondo)</i>" : ""}`).join("<br>");
      } },
    axisPointer: { link: [{ xAxisIndex: "all" }] },
    xAxis: [{ ...baseAxis, type: "time", gridIndex: 0, axisLabel: { show: false }, splitLine: { show: false } },
      { ...baseAxis, type: "time", gridIndex: 1, splitLine: { show: false } }],
    yAxis: [{ ...baseAxis, type: "value", scale: true, gridIndex: 0 },
      { ...baseAxis, type: "value", gridIndex: 1, max: 0, axisLabel: { color: C.muted, fontSize: 11, formatter: "{value}%" }, splitNumber: 2 }],
    dataZoom: [{ type: "inside", xAxisIndex: [0, 1] }],
    series,
  }, true);
}

/* ------------------------------------------------------------------ quadranti USA (pagina Mercati) */
function regItems() {
  const R = D.markets?.regimi || {};
  return (R.assets || []).filter((a) => a.group === state.regGroup);
}

function renderRegimeAnalysis() {
  const R = D.markets?.regimi;
  if (!R || !R.assets?.length) { $("#reg-analysis").innerHTML = `<div class="empty">Analisi delle coperture non disponibile.</div>`; return; }
  const groups = (R.groups || []).filter((g) => R.assets.some((a) => a.group === g.id));
  if (!groups.some((g) => g.id === state.regGroup)) state.regGroup = groups[0].id;
  seg($("#reg-group-seg"), groups.map((g) => [g.id, g.label]), state.regGroup, (k) => { state.regGroup = k; renderRegimeAnalysis(); });
  const items = regItems();
  const L = R.labels || {};
  const lab = (k) => L[k] || Q[k].label;
  const P = R.polarization, thr = R.threshold || 0.9;
  const dist = R.distribution || {}, tot = R.months || 1;
  $("#reg-intro").innerHTML = `Fasi storiche assegnate a posteriori dal ${esc(R.since)}: ${QORDER.map((k) => `<b style="color:${Q[k].color}">${lab(k)}</b> ${Math.round(((dist[k] || 0) / tot) * 100)}%`).join(" · ")} dei mesi.`;
  const fmtC = (c) => (isNum(c) ? `${c > 0 ? "+" : ""}${Math.round(c * 100)}%` : "—");
  const tk = (a) => `<span class="nm">${esc(a.name)}</span><span class="tk">${esc(a.ticker)}</span>`;

  // coperture
  const H = R.hedge || {};
  const verdict = (h) => {
    const out = [];
    const rc = h.recessione, inf = h.inflazione;
    if (rc && isNum(rc.ret_ann) && rc.ret_ann > 0 && (rc.corr == null || rc.corr < 0.3)) out.push(`<span class="pos">recessione</span>`);
    if (inf && isNum(inf.real_ann) && inf.real_ann > 0 && (inf.corr == null || inf.corr < 0.5)) out.push(`<span class="pos">inflazione</span>`);
    return out.length ? out.join(" + ") : `<span style="color:var(--muted)">nessuna</span>`;
  };
  const cell = (v, s = 0.3) => `<td class="n"><span class="cell-heat" style="background:${heat(v, s)}">${pct(v)}</span></td>`;
  const cc = (v) => `<td class="n">${isNum(v) ? num(v) : "—"}</td>`;
  $("#reg-hedge-table").innerHTML = `<thead><tr><th>Strumento</th><th colspan="3" style="color:${Q.deflazione.color}">In recessione</th><th colspan="3" style="color:${Q.stagflazione.color}">Con inflazione alta</th><th>Copertura</th></tr>
    <tr><th></th><th>Annuo</th><th>Reale</th><th>Corr. S&P</th><th>Annuo</th><th>Reale</th><th>Corr. S&P</th><th></th></tr></thead><tbody>` +
    items.map((a) => { const h = H[a.ticker] || {}; const rc = h.recessione || {}, inf = h.inflazione || {};
      return `<tr><td>${tk(a)}</td>${cell(rc.ret_ann)}${cell(rc.real_ann)}${cc(rc.corr)}${cell(inf.ret_ann)}${cell(inf.real_ann)}${cc(inf.corr)}<td>${a.ticker === "^GSPC" ? `<span style="color:var(--muted)">riferimento</span>` : verdict(h)}</td></tr>`; }).join("") + "</tbody>";

  // stress
  const ST = R.stress || {}, EP = R.episodes || [];
  $("#reg-stress-table").innerHTML = `<thead><tr><th>Strumento</th>${EP.map((e) => `<th>${esc(e)}</th>`).join("")}</tr></thead><tbody>` +
    items.map((a) => `<tr><td>${tk(a)}</td>${EP.map((e) => { const v = ST[a.ticker]?.[e];
      return isNum(v) ? cell(v, 0.4) : `<td class="n" style="color:var(--muted)">—</td>`; }).join("")}</tr>`).join("") + "</tbody>";

  // rendimento per fase
  const qp = R.quadrant_perf || {};
  $("#reg-perf-table").innerHTML = `<thead><tr><th>Strumento</th>${QORDER.map((k) => `<th style="color:${Q[k].color}">${lab(k)}</th>`).join("")}<th>Migliore</th><th>Peggiore</th></tr></thead><tbody>` +
    items.map((a) => {
      const p = qp[a.ticker] || {};
      const valid = QORDER.filter((k) => isNum(p[k]?.ret_ann)).sort((x, y) => p[y].ret_ann - p[x].ret_ann);
      const best = valid[0], worst = valid[valid.length - 1];
      return `<tr><td>${tk(a)}</td>${QORDER.map((k) => `<td class="n" title="${p[k]?.n ?? 0} mesi"><span class="cell-heat" style="background:${heat(p[k]?.ret_ann, 0.3)}">${pct(p[k]?.ret_ann)}</span></td>`).join("")}
        <td style="color:${best ? Q[best].color : ""}">${best ? lab(best) : "—"}</td>
        <td style="color:${worst ? Q[worst].color : ""}">${worst ? lab(worst) : "—"}</td></tr>`;
    }).join("") + "</tbody>";

  // polarizzazione
  const pts = items.filter((a) => P[a.ticker]?.G && P[a.ticker]?.I).map((a) => ({
    value: [P[a.ticker].G.coef, P[a.ticker].I.coef], name: a.name, t: a.ticker,
    itemStyle: { color: C.s1, borderColor: "#0e1628", borderWidth: 2 }, symbolSize: 11,
    label: { position: P[a.ticker].G.coef > 0.4 ? "left" : "right" },
  }));
  const zone = (x0, x1, y0, y1, k) => [{ coord: [x0, y0], itemStyle: { color: Q[k].color, opacity: 0.14 },
    label: { show: true, position: "insideTop", color: Q[k].color, fontSize: 10, fontWeight: 700, formatter: lab(k) } }, { coord: [x1, y1] }];
  chart("reg-polar-chart").setOption({
    animation: false,
    grid: { left: 50, right: 24, top: 16, bottom: 44 },
    tooltip: { ...tooltipBase, formatter: (x) => {
      const d = P[x.data.t];
      const row = (k, l, a1, a2) => `${l}: <b>${fmtC(d[k].coef)}</b> (p=${num(d[k].p, 3)}) · ${a1} ${pct(d[k].mean_up)} / ${a2} ${pct(d[k].mean_dn)} annuo`;
      return `<b>${esc(x.name)}</b> · ${d.months} mesi<br>${row("G", "Crescita", "espansione", "recessione")}<br>${row("I", "Inflazione", "alta", "bassa")}`;
    } },
    xAxis: { ...baseAxis, min: -1, max: 1, interval: 0.5, name: "recessione ← → espansione", nameLocation: "middle", nameGap: 26, nameTextStyle: { color: C.muted, fontSize: 11 },
      axisLabel: { color: C.muted, fontSize: 10, formatter: (v) => `${Math.round(v * 100)}%` } },
    yAxis: { ...baseAxis, min: -1, max: 1, interval: 0.5, name: "inflazione bassa ← → alta", nameLocation: "middle", nameGap: 36, nameTextStyle: { color: C.muted, fontSize: 11 },
      axisLabel: { color: C.muted, fontSize: 10, formatter: (v) => `${Math.round(v * 100)}%` } },
    series: [{
      type: "scatter", data: pts,
      label: { show: true, formatter: (x) => x.name, position: "right", color: C.text2, fontSize: 11 },
      labelLayout: { hideOverlap: true },
      markArea: { silent: true, data: [
        zone(thr, 1, thr, 1, "reflazione"), zone(thr, 1, -1, -thr, "espansione"),
        zone(-1, -thr, thr, 1, "stagflazione"), zone(-1, -thr, -1, -thr, "deflazione"),
        [{ coord: [-thr, -1], itemStyle: { color: "rgba(127,139,163,.08)" } }, { coord: [thr, 1] }],
        [{ coord: [-1, -thr], itemStyle: { color: "rgba(127,139,163,.08)" } }, { coord: [1, thr] }],
      ] },
    }],
  }, true);
  const sigCell = (d, up, dn) => {
    if (!d) return `<td class="n" style="color:var(--muted)">n/d</td><td></td>`;
    const c = d.signal === "RISING" ? "pos" : d.signal === "FALLING" ? "neg" : "";
    const t = d.signal === "RISING" ? up : d.signal === "FALLING" ? dn : "neutro";
    return `<td class="n"><span class="cell-heat" style="background:${heat(d.coef, 1.4)}">${fmtC(d.coef)}</span></td><td class="${c}" style="font-weight:700;font-size:12px">${t}</td>`;
  };
  $("#reg-polar-table").innerHTML = `<thead><tr><th>Strumento</th><th>Crescita</th><th></th><th>Inflazione</th><th></th><th>Fase preferita</th></tr></thead><tbody>` +
    items.map((a) => { const d = P[a.ticker] || {}; const q = d.quadrant;
      return `<tr><td>${tk(a)}</td>${sigCell(d.G, "espansione", "recessione")}${sigCell(d.I, "inflaz. alta", "inflaz. bassa")}<td style="color:${q ? Q[q].color : "var(--text-2)"}">${q ? lab(q) : `<span style="color:var(--muted)">nessuna netta</span>`}</td></tr>`; }).join("") + "</tbody>";

  const ex = (R.excluded || []).filter((x) => x.group === state.regGroup);
  $("#reg-excluded").textContent = ex.length ? `Esclusi perché con meno di ${R.min_anni} anni di storia: ${ex.map((x) => `${x.name} (${x.why})`).join(", ")}.` : "";
  const m = R.method || {};
  $("#reg-method").textContent = `Metodo: fasi storiche assegnate a posteriori, come in letteratura. Recessione = mesi di recessione USA ufficiali (NBER, ultima ${m.ultima_recessione || ""}); inflazione alta = CPI USA annuo sopra il ${num(m.inflazione_soglia ?? 3, 0)}%. Servono a capire come si comportano gli strumenti nelle fasi vere del ciclo, per costruire portafogli strategici con coperture, non a prevedere la fase futura. Le recessioni sono poche (circa 8 dal 1970): i numeri di quelle fasi sono indicativi. Copertura "recessione" = rendimento positivo in recessione e correlazione con l'S&P sotto 0,3; copertura "inflazione" = rendimento reale positivo con inflazione alta e correlazione sotto 0,5. Polarizzazione = segno della differenza tra i rendimenti medi × (1 − p-value Newey-West), significativa oltre ±${Math.round(thr * 100)}%. Solo strumenti con almeno ${R.min_anni} anni di storia; ETF e fondi con dividendi reinvestiti, indici (simbolo con ^) solo prezzo.`;
}

// scheda del singolo fondo: rendimenti per periodo, rischio, comportamento rispetto al benchmark, efficienza
function renderStats() {
  const O = D.overview;
  const t = state.asset;
  const A = O.assets.find((a) => a.ticker === t) || {};
  const BM = benchOf(t);
  const W = state.statsWin, wl = W.replace("A", " anni").replace("1 anni", "1 anno");
  // finestre che il dato vero non copre: statistiche "in parte simulate", sempre dichiarate come tali
  const EM = extMode(t), dal = extDal(t);
  const Sreal = O.stats[W]?.[t], Ssim = Sreal ? null : extStats(W, t);
  const S = Sreal || Ssim;
  const miss = (O.missing || []).map((m) => `${m.name} (${m.isin})`).join(", ");
  $("#stats-sub").innerHTML = `${esc(A.name || t)}${A.isin ? ` · ${esc(A.isin)}` : ""}${A.categoria ? ` · ${esc(A.categoria)}` : ""}${A.classe ? ` · <b>${esc(classeTxt(A))}</b>` : ""} · benchmark <b>${esc(BM.name)}</b>${A.fonte ? ` · dati ${esc(A.fonte)}` : ""}${A.classe?.nota ? `<br><span style="color:var(--warn)">⚠ ${esc(A.classe.nota)}</span>` : ""}${miss ? `<br><span style="color:var(--muted)">Senza dati: ${esc(miss)}.</span>` : ""}`;

  // 1) rendimento annuo per periodo, fondo contro benchmark
  const rows = ["1A", "3A", "5A", "10A"].map((w) => {
    const xs = O.stats[w]?.[t] ? null : extStats(w, t);
    const x = O.stats[w]?.[t] || xs;
    // sul dato simulato l'extra rendimento misurerebbe il proxy, non il gestore: non lo mostro
    const ex = !xs && x && isNum(x.cagr) && isNum(x.cagr_bench) ? x.cagr - x.cagr_bench : null;
    return `<tr class="${w === W ? "sel" : ""}${xs ? " sim" : ""}"><td>${w.replace("A", " anni").replace("1 anni", "1 anno")}${xs ? ` <span class="sim-tag" title="${num(xs.anni_sim, 1)} anni su ${w.replace("A", "")} prima del lancio, ricostruiti con ${EM === "bm" ? "il benchmark" : "il proxy simulato"}">${EM === "bm" ? "benchmark" : "simulato"} ${num(xs.anni_sim, 1)} a</span>` : ""}</td>
      <td class="n ${cls(x?.cagr)}">${x ? pct(x.cagr) : "—"}</td><td class="n ${cls(x?.cagr_bench)}">${x ? pct(x.cagr_bench) : "—"}</td>
      <td class="n">${isNum(ex) ? `<span class="cell-heat" style="background:${heat(ex, 0.06)}">${pct(ex)}</span>` : "—"}</td></tr>`;
  }).join("");
  const retTable = `<table class="t" style="min-width:0"><thead><tr><th>Periodo</th><th>Fondo</th><th>Benchmark</th><th>Extra</th></tr></thead><tbody>${rows}</tbody></table>` +
    (EM ? `<div class="note">Il fondo esiste dal ${esc(dal)}. ${EM === "no" ? "Le finestre più lunghe della sua storia restano vuote (scelta \"Niente\" in Andamento)." : `Le righe <span class="sim-tag">${EM === "bm" ? "benchmark" : "simulato"}</span> usano prima di quella data ${extLabel(t)}: non sono rendimenti reali del fondo.`}</div>` : "");
  const simBox = Ssim ? `<div class="sim-note"><b>Dato in parte SIMULATO.</b> Di questi ${wl}, i primi <b>${num(Ssim.anni_sim, 1)} anni</b> sono prima del lancio del fondo (${esc(dal)}) e sono ricostruiti con ${extLabel(t)}. Gli ultimi ${num(+W.replace("A", "") - Ssim.anni_sim, 1)} anni sono il fondo vero. Usalo come stima del comportamento, non come risultato del fondo. Puoi cambiare il metodo in Andamento, "Prima del lancio".</div>` : "";

  if (!S) {
    $("#fund-card").innerHTML = `<div class="grid g2"><div>${retTable}</div><div class="empty">Storico insufficiente per la finestra di ${wl}: scegli un periodo più corto.</div></div>`;
    return;
  }
  const good = (ok) => (ok == null ? "" : ok ? "pos" : "neg");
  const tile = (title, val, sub, c = "") => `<div class="tile"><div class="t">${title}</div><div class="v ${c}">${val}</div><div class="s">${sub}</div></div>`;
  const group = (title, tiles) => `<div style="margin-top:16px"><div class="kicker" style="font-size:11px">${title}</div><div class="tiles" style="margin-top:8px">${tiles}</div></div>`;
  const ex = isNum(S.cagr) && isNum(S.cagr_bench) ? S.cagr - S.cagr_bench : null;
  // benchmark monetario (ritorno assoluto, macro): cattura e beta contro il monetario non hanno senso,
  // si misurano contro l'azionario globale
  const MK = O.mercato || {};
  const M = Ssim ? extStats(W, t, true) : O.stats_mkt?.[W]?.[t];
  const cash = isCash(BM.ticker);
  const mktGroup = M && MK.ticker !== BM.ticker ? group(`Rispetto all'azionario globale (${esc(MK.name)})${cash ? "" : " · decorrelazione"}`,
      tile("Correlazione", num(M.corr), "con l'azionario globale, settimanale; più vicina a 0 = meno legato") +
      tile("Beta", num(M.beta), "quanto segue l'azionario globale") +
      tile("Cattura dei ribassi", num(M.down_capture), "quota del calo dell'azionario subita nei mesi negativi") +
      tile("Cattura dei rialzi", num(M.up_capture), "quota del rialzo dell'azionario presa nei mesi positivi") +
      tile("Beta nei ribassi", num(M.beta_down), "sensibilità quando l'azionario scende")) : "";

  $("#fund-card").innerHTML = (cmpOn() ? compareBlock(W, wl) : "") + simBox + `
    <div class="grid g2" style="align-items:start">
      <div><div class="kicker" style="font-size:11px">Rendimento annuo</div><div class="tbl-wrap" style="margin-top:8px">${retTable}</div></div>
      <div><div class="kicker" style="font-size:11px">In sintesi (${wl}${Ssim ? ", in parte simulato" : ""})</div>
        <div class="sub" style="margin-top:8px;line-height:1.6">${fundSummary(Ssim ? { ...S, info_ratio: null } : S, Ssim ? null : ex, BM.name, cash ? M : null, MK.name)}</div></div>
    </div>
    ${group(`Rischio · ${wl}${Ssim ? " · in parte simulato" : ""}`,
      tile("Volatilità", pct(S.vol, 1, false), "oscillazione annua dei rendimenti") +
      tile("Perdita massima", `<span class="neg">${pct(S.max_dd)}</span>`, `${esc(S.max_dd_peak || "")} → ${esc(S.max_dd_trough || "")}`) +
      tile("Recupero", S.recovery_days == null ? "in corso" : `${S.recovery_days} gg`, "giorni di borsa dal minimo al nuovo massimo") +
      tile("Perdita attuale", pct(S.current_dd), "distanza dal massimo", cls(S.current_dd)))}
    ${cash ? mktGroup : ""}
    ${cash ? "" : group(`Nei crolli e nei rialzi, rispetto a ${esc(BM.name)}`,
      tile("Cattura dei ribassi", num(S.down_capture), "sotto 1 = perde meno del benchmark nei mesi negativi", good(isNum(S.down_capture) ? S.down_capture < 1 : null)) +
      tile("Cattura dei rialzi", num(S.up_capture), "sopra 1 = guadagna più del benchmark nei mesi positivi", good(isNum(S.up_capture) ? S.up_capture >= 1 : null)) +
      tile("Beta nei ribassi", num(S.beta_down), "sensibilità quando il benchmark scende", good(isNum(S.beta_down) ? S.beta_down < 1 : null)) +
      tile("Beta nei rialzi", num(S.beta_up), "sensibilità quando il benchmark sale") +
      tile("Beta", num(S.beta), `correlazione ${num(S.corr)}`))}
    ${cash ? "" : mktGroup}
    ${Ssim ? `<div class="note" style="margin-top:16px">Efficienza (extra rendimento, alpha, information ratio, Sharpe) non calcolata su ${wl}: con una parte simulata misurerebbe il proxy, non la gestione del fondo. È disponibile sulle finestre coperte dal dato vero.</div>` : group(`Efficienza · ${wl}`,
      tile("Extra rendimento", pct(ex), "annuo, rispetto al benchmark", cls(ex)) +
      tile("Information ratio", num(S.info_ratio), "extra rendimento / scostamento dal benchmark", cls(S.info_ratio)) +
      tile("Tracking error", pct(S.tracking_error, 1, false), "quanto si discosta dal benchmark") +
      tile("Alpha", pct(S.alpha), "rendimento oltre quanto spiegato dal beta", cls(S.alpha)) +
      tile("Sharpe", num(S.sharpe), "rendimento sopra il monetario per unità di rischio") +
      tile("Sortino", num(S.sortino), "come Sharpe, contando solo le oscillazioni al ribasso"))}
    ${quantSections(t, W, wl, S, BM, cash)}
    <div class="note">Rendimenti con dividendi reinvestiti dove la fonte li include (per le classi a distribuzione il valore da FT non conta le cedole). Cattura su rendimenti mensili, beta e correlazione su settimanali. Tasso privo di rischio: €STR.</div>`;
  quantBind(t, W);
}

/* --- indicatori quant della scheda fondo (sezioni apribili) */
state.qOpen = state.qOpen || {};
const QBOX = [
  ["q-cost", "COSTANZA DELL'EXTRA RENDIMENTO"],
  ["q-crash", "NEI CROLLI VERI DELL'AZIONARIO GLOBALE"],
  ["q-usa", "PROTEZIONE DALLA SFIDUCIA VERSO GLI USA"],
  ["q-style", "STILE EFFETTIVO (COSA C'È DAVVERO DENTRO)"],
  ["q-fine", "RISCHIO FINE: SOTT'ACQUA E CODE"],
];


// Dichiara in chiaro come è fatta l'analisi di stile (non sono le partecipazioni dichiarate dal fondo).
function styleMethod(ST, Q, wl) {
  const d = x => x ? x.split("-").reverse().join("/") : "";
  const names = Object.entries(Q.style_names || {}).map(([k, n]) => `${esc(n)} (${esc(k.replace(/\.MI$/, ""))})`);
  const r2 = ST && isNum(ST.r2) ? Math.max(0, ST.r2) : null;
  return `<div class="method"><b>Come è fatta questa analisi.</b> ` +
    `Non sono le partecipazioni dichiarate dal fondo né il portafoglio pubblicato nei documenti. ` +
    `È un'<b>analisi di stile di Sharpe</b>: si prendono i rendimenti settimanali del fondo (prezzi NAV da Financial Times, completati con gli ultimi giorni da Yahoo Finance) ` +
    `e si cerca il mix di indici che li riproduce meglio. I pesi sono tutti positivi e sommano a 100%.` +
    `<ul>` +
    (names.length ? `<li><b>Indici usati</b> (ETF; quelli in dollari convertiti in euro): ${names.join(", ")}.</li>` : "") +
    `<li><b>Periodo</b>: ultimi ${wl}` + (ST && ST.dal ? `, dal ${d(ST.dal)} al ${d(ST.al)} (${ST.n} settimane)` : "") + `. Si cambia con la finestra scelta sopra.</li>` +
    (r2 != null ? `<li><b>Qualità dell'adattamento (R²)</b>: il mix spiega il ${pct(r2, 0, false)} delle oscillazioni settimanali del fondo; più è alto, più i pesi qui sopra descrivono fedelmente il fondo.</li>` : "") +
    `<li><b>Parte non spiegata</b>: è la gestione propria del fondo, cioè la selezione dei titoli al di là dello stile. Il suo rendimento è l'<b>alpha al netto dello stile</b>` +
    (ST && isNum(ST.alpha_style) ? ` (${pct(ST.alpha_style)} annuo in questo periodo)` : "") + `.</li>` +
    `<li><b>Aggiornamento</b>: ricalcolata a ogni aggiornamento completo dei dati, circa ogni 12 ore.</li>` +
    `</ul></div>`;
}

function quantSections(t, W, wl, S, BM, cash) {
  const O = D.overview, Q = O.quant;
  if (!Q) return `<div class="note">Indicatori quant non ancora calcolati: riavvia la dashboard.</div>`;
  const tile = (title, val, sub, c = "") => `<div class="tile"><div class="t">${title}</div><div class="v ${c}">${val}</div><div class="s">${sub}</div></div>`;
  const tiles = (x) => `<div class="tiles" style="margin-top:10px">${x}</div>`;
  const verdict = (txt) => `<div class="sub" style="margin-top:4px;line-height:1.6">${txt}</div>`;
  const MK = O.mercato || { name: "azionario globale" };
  const body = {};

  // 1-2) costanza su finestre mobili e alpha
  const R = Q.rolling?.[t];
  if (cash) {
    body["q-cost"] = verdict(`Il benchmark è il monetario: qui conta battere il monetario con costanza, che si legge nel grafico delle finestre mobili.`);
  }
  if (R && R.n) {
    body["q-cost"] = (body["q-cost"] || "") + verdict(`Su <b>${R.n}</b> finestre di ${R.years} anni (una per mese) il fondo ha battuto ${esc(BM.name)} nel <b>${pct(R.beat, 0, false)}</b> dei casi. ` +
      (isNum(S.alpha_w) ? `Nell'ultimo periodo di ${wl} l'alpha annuo è <b>${pct(S.alpha_w)}</b>.` : "")) +
      tiles(
        tile("Finestre battute", pct(R.beat, 0, false), `su ${R.n} periodi di ${R.years} anni`) +
        tile("Con IR sopra 0,3", pct(R.ir_pos, 0, false), "finestre con information ratio oltre 0,3") +
        tile("Extra mediano", pct(R.median), "annuo, finestra tipica", cls(R.median)) +
        tile("Finestra peggiore", pct(R.worst, 0), "extra annuo", cls(R.worst)) +
        tile("Finestra migliore", pct(R.best, 0), "extra annuo", cls(R.best)) +
        tile("Ultima finestra", pct(R.last), `ultimi ${R.years} anni`, cls(R.last)) +
        tile(`Alpha · ${wl}`, pct(S.alpha_w), "annuo, rispetto al benchmark", cls(S.alpha_w))) +
      stabBlock(Q.stab?.[t], Q.style?.[W]?.[t], wl, tile, tiles, S) +
      `<div id="q-roll-chart" class="chart short" style="margin-top:12px"></div>` +
      `<div class="note">Ogni punto è l'extra rendimento annuo del fondo sul benchmark nei ${R.years} anni che finiscono in quel mese.</div>`;
  } else if (!body["q-cost"]) body["q-cost"] = `<div class="empty">Storico troppo corto per le finestre di 3 anni.</div>`;

  // 6) settimane di crollo
  const K = Q.crash?.[t];
  body["q-crash"] = K ? verdict(`Nelle <b>${K.n}</b> settimane peggiori di ${esc(MK.name)} dal ${K.since} (il 10% più negativo), il mercato ha fatto in media <b class="neg">${pct(K.mkt, 2)}</b> a settimana e il fondo <b class="${cls(K.fund)}">${pct(K.fund, 2)}</b>: ` +
      (isNum(K.capture) ? `prende il <b>${pct(K.capture, 0, false)}</b> del colpo.` : "") +
      (isNum(K.corr_crash) && isNum(K.corr_calm) && K.corr_crash > K.corr_calm + 0.15 ? ` Attenzione: la correlazione sale da ${num(K.corr_calm)} a ${num(K.corr_crash)} proprio nei crolli.` : "")) +
    tiles(
      tile("Fondo nei crolli", pct(K.fund, 2), "media settimanale", cls(K.fund)) +
      tile("Mercato nei crolli", pct(K.mkt, 2), "media settimanale", "neg") +
      tile("Quota del colpo", isNum(K.capture) ? pct(K.capture, 0, false) : "—", "fondo nei crolli / mercato nei crolli") +
      tile("Settimane positive", pct(K.hit, 0, false), "quota di crolli chiusi in guadagno") +
      tile("Correlazione nei crolli", num(K.corr_crash), `nelle altre settimane ${num(K.corr_calm)}`, isNum(K.corr_crash) && isNum(K.corr_calm) ? (K.corr_crash > K.corr_calm + 0.15 ? "neg" : "pos") : "")) +
    `<div class="note">Usa tutto lo storico comune con ${esc(MK.name)}, non la finestra scelta sopra: i crolli sono pochi e servono tutti.</div>`
    : `<div class="empty">Storico troppo corto per isolare le settimane di crollo.</div>`;

  // 4) sensibilità alla sfiducia verso gli USA
  const U = Q.usa?.[W]?.[t];
  if (U) {
    const prot = U.beta_spread < 0;
    const rel = isNum(U.bad_fund) && isNum(U.bad_mkt) ? U.bad_fund - U.bad_mkt : null;
    body["q-usa"] = verdict(`Lo scenario temuto: gli USA vanno peggio del resto del mondo (S&P 500 contro MSCI EAFE, in euro). ` +
        (prot ? `A parità di mercato il fondo tende a guadagnare quando gli USA perdono terreno (beta spread ${num(U.beta_spread)}).` : `A parità di mercato il fondo tende a perdere quando gli USA perdono terreno (beta spread ${num(U.beta_spread)}).`) +
        (isNum(rel) ? ` Nei ${U.n_bad} mesi peggiori per gli USA ha fatto in media ${pct(U.bad_fund, 2)} al mese contro ${pct(U.bad_mkt, 2)} del mercato globale.` : "")) +
      tiles(
        tile("Beta spread USA", num(U.beta_spread), "negativo = guadagna quando gli USA vanno peggio") +
        tile("Mesi peggiori USA", pct(U.bad_fund, 2), `fondo, media mensile (${U.n_bad} mesi)`, cls(rel)) +
        tile("Mercato in quei mesi", pct(U.bad_mkt, 2), `spread USA medio ${pct(U.bad_spread, 1)}`) +
        tile("Beta mercato", num(U.beta_mkt), `R² ${num(U.r2)}`)) +
      `<div class="note">Regressione dei rendimenti settimanali del fondo su ${esc(MK.name)} e sullo spread S&P 500 meno azioni sviluppate ex-USA, ${wl}. I mesi peggiori per gli USA sono il quarto con lo spread più negativo.</div>`;
  } else body["q-usa"] = `<div class="empty">Storico insufficiente per la finestra di ${wl}.</div>`;

  // 5) style analysis
  const ST = Q.style?.[W]?.[t];
  if (ST && ST.w && Object.keys(ST.w).length) {
    const usa = ["IWD", "IWF", "IWM"].reduce((s, k) => s + (ST.w[k] || 0), 0);
    const eq = ["IWD", "IWF", "IWM", "EFV", "EFG", "EEM"].reduce((s, k) => s + (ST.w[k] || 0), 0);
    const val = (ST.w.IWD || 0) + (ST.w.EFV || 0), gro = (ST.w.IWF || 0) + (ST.w.EFG || 0);
    body["q-style"] = verdict(`Ricostruendo il fondo come mix di indici che spiega meglio i suoi rendimenti settimanali (${wl}): azioni <b>${pct(eq, 0, false)}</b>, di cui USA <b>${pct(usa, 0, false)}</b>` +
        (val + gro > 0.1 ? `; tra le large cap, value ${pct(val, 0, false)} e growth ${pct(gro, 0, false)}` : "") +
        `. Il mix spiega il <b>${pct(Math.max(0, ST.r2), 0, false)}</b> delle oscillazioni` + "; il resto è gestione diversa dagli indici.") +
      `<div id="q-style-chart" class="chart short" style="margin-top:8px"></div>` +
      tiles(
        tile("Quota USA", pct(usa, 0, false), "esposizione effettiva, non dichiarata") +
        tile("Quota azionaria", pct(eq, 0, false), "somma delle componenti azionarie") +
        tile("R² dello stile", pct(Math.max(0, ST.r2), 0, false), "quanto il mix spiega il fondo") +
        tile("Scostamento dallo stile", pct(ST.te_style, 1, false), "annuo: la parte di vera selezione")) +
      styleMethod(ST, Q, wl);
  } else body["q-style"] = `<div class="empty">Analisi di stile non disponibile per la finestra di ${wl}.</div>` + styleMethod(null, Q, wl);

  // 7-8) rischio fine
  body["q-fine"] = isNum(S.ulcer) ? verdict(`Nel periodo di ${wl} il fondo è stato sotto il suo massimo precedente per il <b>${pct(S.underwater, 0, false)}</b> del tempo, con il tratto più lungo di <b>${S.longest_uw_days}</b> giorni di borsa. ` +
      (isNum(S.var_w_hist) && isNum(S.var_w_norm) && S.var_w_hist < S.var_w_norm - 0.002 ? `Le code sono più pesanti della normale: il VaR storico (${pct(S.var_w_hist, 1)}) è peggiore di quello normale (${pct(S.var_w_norm, 1)}).` : `Le code non sono più pesanti di una distribuzione normale.`)) +
    tiles(
      tile("Ulcer index", pct(S.ulcer, 1, false), "profondità e durata delle perdite insieme") +
      tile("Pain index", pct(S.pain, 1, false), "perdita media dal massimo") +
      tile("Tempo sott'acqua", pct(S.underwater, 0, false), "quota di giorni sotto il massimo") +
      tile("Tratto più lungo", `${S.longest_uw_days} gg`, "giorni di borsa sotto il massimo") +
      tile("Asimmetria", num(S.skew), "negativa = crolli più ampi dei rialzi", cls(S.skew)) +
      tile("Curtosi in eccesso", num(S.kurt), "sopra 0 = eventi estremi più frequenti della normale") +
      tile("VaR 95% storico", pct(S.var_w_hist, 1), "settimanale", "neg") +
      tile("VaR 95% normale", pct(S.var_w_norm, 1), "settimanale, ipotesi gaussiana")) +
    `<div class="note">Rendimenti settimanali. Ulcer index = radice della media dei quadrati delle perdite dal massimo.</div>`
    : `<div class="empty">Non disponibile.</div>`;

  return `<div style="margin-top:18px"><div class="kicker" style="font-size:11px">Analisi quantitativa</div>` +
    QBOX.map(([id, title]) => {
      const op = !!state.qOpen[id];
      return `<button class="ss-toggle ${op ? "open" : ""}" data-q="${id}">${op ? "▼" : "▶"}&nbsp;&nbsp;${title}</button><div class="ss-box ${op ? "open" : ""}" id="${id}">${body[id] || ""}</div>`;
    }).join("") + `</div>`;
}

function freshChart(id) {
  const el = document.getElementById(id);
  if (charts[id] && charts[id].getDom() !== el) { charts[id].dispose(); delete charts[id]; }
  return chart(id);
}

// alpha al netto dello stile e stabilità nel tempo: la bravura del gestore separata dal tilt e dagli anni eccezionali
function stabBlock(B, ST, wl, tile, tiles, S) {
  if (!B && !(ST && isNum(ST.alpha_style))) return "";
  const al = (x) => (x ? pct(x.alpha) : "—");
  const msgs = [];
  if (ST && isNum(ST.alpha_style) && isNum(S.alpha_w)) msgs.push(`nei ${wl} l'alpha è ${pct(S.alpha_w)} sul benchmark e ${pct(ST.alpha_style)} al netto dello stile: la differenza è la parte dovuta al tilt di stile`);
  if (B?.h1 && B?.h2) {
    if (B.h1.alpha < 0 && B.h2.alpha > 0) msgs.push(`l'alpha è <b>tutto nella seconda metà</b> dello storico (${pct(B.h1.alpha)} prima, ${pct(B.h2.alpha)} poi)`);
    else if (B.h1.alpha > 0 && B.h2.alpha < 0) msgs.push(`l'alpha si è <b>esaurito</b> nella seconda metà (${pct(B.h1.alpha)} prima, ${pct(B.h2.alpha)} poi)`);
  }
  if (B?.full && B?.no_skip && B.skip_year) {
    const drop = B.full.alpha - B.no_skip.alpha;
    if (Math.abs(drop) > 0.005) msgs.push(`il ${B.skip_year} vale ${pct(drop)} di alpha annuo: senza quell'anno l'alpha è ${pct(B.no_skip.alpha)}`);
  }
  return `<div class="kicker" style="font-size:11px;margin-top:16px">Bravura o vento a favore?</div>` +
    (msgs.length ? `<div class="sub" style="margin-top:4px;line-height:1.6">${msgs.map((m) => m[0].toUpperCase() + m.slice(1)).join(". ")}.</div>` : "") +
    tiles(
      (ST && isNum(ST.alpha_style) ? tile(`Alpha al netto dello stile · ${wl}`, pct(ST.alpha_style), "annuo, rispetto al mix di indici", cls(ST.alpha_style)) : "") +
      (B?.full ? tile("Alpha su tutto lo storico", al(B.full), `${B.full.from} → ${B.full.to}`, cls(B.full.alpha)) : "") +
      (B?.h1 ? tile("Prima metà", al(B.h1), `${B.h1.from} → ${B.h1.to}`, cls(B.h1.alpha)) : "") +
      (B?.h2 ? tile("Seconda metà", al(B.h2), `${B.h2.from} → ${B.h2.to}`, cls(B.h2.alpha)) : "") +
      (B?.no_skip ? tile(`Senza il ${B.skip_year}`, al(B.no_skip), "tutto lo storico tranne quell'anno", cls(B.no_skip.alpha)) : ""));
}

function quantCharts(t, W) {
  const Q = D.overview.quant;
  if (!Q) return;
  const R = Q.rolling?.[t];
  const el1 = document.getElementById("q-roll-chart");
  if (R && el1 && state.qOpen["q-cost"]) {
    freshChart("q-roll-chart").setOption({
      animation: false, grid: { left: 48, right: 12, top: 12, bottom: 26 },
      tooltip: { ...tooltipBase, trigger: "axis", valueFormatter: (v) => pct(v) },
      xAxis: { type: "category", data: R.dates, ...baseAxis, axisLabel: { color: C.muted, fontSize: 10 } },
      yAxis: { type: "value", ...baseAxis, axisLabel: { color: C.muted, fontSize: 10, formatter: (v) => `${(v * 100).toFixed(0)}%` }, splitLine: { lineStyle: { color: C.line } } },
      series: [{ type: "bar", name: "Extra annuo su 3 anni", data: R.ex.map((v) => ({ value: v, itemStyle: { color: v >= 0 ? C.pos : C.neg } })), barCategoryGap: "10%" }],
    }, true);
    charts["q-roll-chart"].resize();
  }
  const ST = Q.style?.[W]?.[t];
  const el2 = document.getElementById("q-style-chart");
  if (ST && el2 && state.qOpen["q-style"]) {
    const items = Object.entries(ST.w).sort((a, b) => b[1] - a[1]);
    el2.style.height = `${Math.max(120, items.length * 26 + 30)}px`;
    freshChart("q-style-chart").setOption({
      animation: false, grid: { left: 190, right: 50, top: 6, bottom: 6 },
      tooltip: { ...tooltipBase, valueFormatter: (v) => pct(v, 1, false) },
      xAxis: { type: "value", show: false, max: 1 },
      yAxis: { type: "category", inverse: true, data: items.map(([k]) => Q.style_names?.[k] || k), axisLabel: { color: C.text2, fontSize: 11 }, axisLine: { show: false }, axisTick: { show: false } },
      series: [{ type: "bar", data: items.map(([, v]) => v), itemStyle: { color: "#d42b2b", borderRadius: [0, 4, 4, 0] }, barWidth: 14,
        label: { show: true, position: "right", color: C.text, fontSize: 11, formatter: (p) => pct(p.value, 0, false) } }],
    }, true);
    charts["q-style-chart"].resize();
  }
}

function quantBind(t, W) {
  document.querySelectorAll("#fund-card .ss-toggle[data-q]").forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.q, el = document.getElementById(id);
      const op = !el.classList.contains("open");
      state.qOpen[id] = op;
      el.classList.toggle("open", op);
      b.classList.toggle("open", op);
      b.innerHTML = (op ? "▼" : "▶") + b.innerHTML.slice(1);
      if (op) quantCharts(t, W);
    };
  });
  quantCharts(t, W);
}

// tabella affiancata: fondo scelto contro il fondo di confronto, stessa finestra
function compareBlock(W, wl) {
  const O = D.overview, a = state.asset, b = state.cmpFund;
  const S = (t) => O.stats[W]?.[t] || {}, M = (t) => O.stats_mkt?.[W]?.[t] || {};
  const ex = (t) => (isNum(S(t).cagr) && isNum(S(t).cagr_bench) ? S(t).cagr - S(t).cagr_bench : null);
  const MK = O.mercato?.name || "azionario globale";
  // [etichetta, valore, formato, più alto è meglio?]
  const rows = [
    ["Extra sul proprio benchmark", ex, (x) => pct(x), true],
    ["Information ratio", (t) => S(t).info_ratio, (x) => num(x), true],
    ["Volatilità", (t) => S(t).vol, (x) => pct(x, 1, false), false],
    ["Perdita massima", (t) => S(t).max_dd, (x) => pct(x), true],
    ["Recupero (giorni di borsa)", (t) => S(t).recovery_days, (x) => (isNum(x) ? String(x) : "in corso"), false],
    ["Sharpe", (t) => S(t).sharpe, (x) => num(x), true],
    ["Sortino", (t) => S(t).sortino, (x) => num(x), true],
    [`Cattura dei ribassi vs ${MK}`, (t) => M(t).down_capture, (x) => num(x), false],
    [`Cattura dei rialzi vs ${MK}`, (t) => M(t).up_capture, (x) => num(x), true],
    [`Beta vs ${MK}`, (t) => M(t).beta, (x) => num(x), null],
    [`Correlazione con ${MK}`, (t) => M(t).corr, (x) => num(x), null],
  ];
  const body = rows.map(([lab, get, fmt, hi]) => {
    const va = get(a), vb = get(b);
    let ca = "", cb = "";
    if (hi !== null && isNum(va) && isNum(vb) && va !== vb) {
      const aBetter = hi ? va > vb : va < vb;
      ca = aBetter ? "pos" : ""; cb = aBetter ? "" : "pos";
    }
    return `<tr><td>${esc(lab)}</td><td class="n ${ca}">${isNum(va) || lab.startsWith("Recupero") && S(a).cagr != null ? fmt(va) : "—"}</td><td class="n ${cb}">${isNum(vb) || lab.startsWith("Recupero") && S(b).cagr != null ? fmt(vb) : "—"}</td></tr>`;
  }).join("");
  const yrs = ["1A", "3A", "5A", "10A"].map((w) => {
    const x = O.stats[w]?.[a]?.cagr, y = O.stats[w]?.[b]?.cagr;
    return `<tr><td>Rendimento annuo ${w.replace("A", " anni").replace("1 anni", "1 anno")}</td><td class="n ${isNum(x) && isNum(y) && x > y ? "pos" : ""}">${pct(x)}</td><td class="n ${isNum(x) && isNum(y) && y > x ? "pos" : ""}">${pct(y)}</td></tr>`;
  }).join("");
  const ia = O.assets.findIndex((x) => x.ticker === a), ib = O.assets.findIndex((x) => x.ticker === b);
  const cr = (k) => O.corr?.[k]?.m?.[ia]?.[ib];
  return `<div style="margin-bottom:18px"><div class="kicker" style="font-size:11px">Confronto · ${wl}</div>
    <div class="sub" style="margin-top:6px">In verde il migliore dei due su ogni riga.</div>
    ${corrBlock(cr)}
    <div class="tbl-wrap" style="margin-top:8px"><table class="t t-wrap" style="min-width:0"><thead><tr><th>Metrica</th><th>${esc(assetName(a))}</th><th>${esc(assetName(b))}</th></tr></thead>
    <tbody>${yrs}${body}</tbody></table></div></div>`;
}

// benchmark monetari: €STR e T-bill
function isCash(t) { return /^(XEON|IB01|CSH2|ERNE|XEOD)/.test(String(t || "")); }

function fundSummary(S, ex, bname, M = null, mname = "") {
  const parts = [];
  if (isNum(ex)) parts.push(ex >= 0 ? `Ha battuto <b>${esc(bname)}</b> di <b class="pos">${pct(ex)}</b> l'anno.` : `È rimasto sotto <b>${esc(bname)}</b> di <b class="neg">${pct(-ex)}</b> l'anno.`);
  if (M) {
    if (isNum(M.down_capture)) parts.push(M.down_capture < 0
      ? `Nei mesi negativi dell'azionario globale in media ha <b class="pos">guadagnato</b> (cattura dei ribassi ${num(M.down_capture)}).`
      : `Nei mesi negativi dell'azionario globale ha subito il <b>${Math.round(M.down_capture * 100)}%</b> del suo calo.`);
    if (isNum(M.corr)) parts.push(`Correlazione con ${esc(mname)} ${num(M.corr)}.`);
  } else if (isNum(S.down_capture)) parts.push(S.down_capture < 1
    ? `Nei mesi negativi ha perso il <b>${Math.round(S.down_capture * 100)}%</b> di quanto ha perso il benchmark.`
    : `Nei mesi negativi ha perso più del benchmark (<b>${Math.round(S.down_capture * 100)}%</b> del suo calo).`);
  if (isNum(S.max_dd)) parts.push(`Perdita massima <b class="neg">${pct(S.max_dd)}</b>${S.recovery_days == null ? ", non ancora recuperata" : `, recuperata in ${S.recovery_days} giorni di borsa`}.`);
  if (isNum(S.info_ratio)) parts.push(`Information ratio ${num(S.info_ratio)}.`);
  return parts.join(" ");
}

// correlazione tra i due fondi del confronto (3 mesi, 1 anno, 3 anni, anno precedente)
function corrBlock(cr) {
  const rows = [["3 mesi", "3M"], ["1 anno", "1A"], ["3 anni", "3A"], ["Anno precedente", "1A_prev"]]
    .map(([lab, k]) => `<tr><td>${lab}</td><td class="n">${num(cr(k))}</td></tr>`).join("");
  const a = cr("1A"), p = cr("1A_prev");
  const d = isNum(a) && isNum(p) ? `<tr><td>Variazione 1 anno sull'anno prima</td><td class="n">${a - p > 0 ? "+" : ""}${num(a - p)}</td></tr>` : "";
  return `<div class="tbl-wrap" style="margin-top:10px"><table class="t t-wrap" style="min-width:0"><thead><tr><th>Correlazione tra i due fondi</th><th></th></tr></thead><tbody>${rows}${d}</tbody></table></div>
    <div class="note" style="margin-top:4px">3 mesi su rendimenti giornalieri, il resto su settimanali.</div>`;
}

function renderCorr() {
  const O = D.overview;
  const names = O.assets.map((a) => a.name);
  let m, label, isDelta = state.corrWin === "DELTA";
  if (isDelta) {
    const a = O.corr["1A"].m, b = O.corr["1A_prev"].m;
    m = a.map((r, i) => r.map((v, j) => (isNum(v) && isNum(b[i][j]) ? +(v - b[i][j]).toFixed(3) : null)));
    label = "Variazione della correlazione a 1 anno rispetto all'anno precedente (rendimenti settimanali).";
  } else {
    m = O.corr[state.corrWin].m;
    label = `Correlazione su ${O.corr[state.corrWin].label}. I mercati europei e USA chiudono in orari diversi: sui dati giornalieri la correlazione tra loro è sottostimata.`;
  }
  $("#corr-sub").textContent = label;
  const data = [];
  m.forEach((r, i) => r.forEach((v, j) => data.push([j, i, i === j && !isDelta ? 1 : v])));
  chart("corr-chart").setOption({
    animation: false,
    grid: { left: document.getElementById("corr-chart").clientWidth > 560 ? 130 : 96, right: 10, top: 10, bottom: 90 },
    tooltip: { ...tooltipBase, formatter: (p) => `${esc(names[p.value[1]])} × ${esc(names[p.value[0]])}<br><b>${isNum(p.value[2]) ? (isDelta && p.value[2] > 0 ? "+" : "") + p.value[2].toFixed(2) : "—"}</b>` },
    xAxis: { type: "category", data: names, axisLabel: { color: C.text2, rotate: 40, fontSize: 11 }, axisLine: { show: false }, axisTick: { show: false }, splitArea: { show: false } },
    yAxis: { type: "category", data: names, inverse: true, axisLabel: { color: C.text2, fontSize: 11 }, axisLine: { show: false }, axisTick: { show: false } },
    visualMap: { show: false, min: isDelta ? -0.6 : -1, max: isDelta ? 0.6 : 1, inRange: { color: ["#1f5fae", "#3987e5", "#2a3348", "#e66767", "#b33a3a"] } },
    series: [{ type: "heatmap", data, itemStyle: { borderColor: "#0e1628", borderWidth: 2, borderRadius: 4 },
      label: { show: document.getElementById("corr-chart").clientWidth > 560, color: "#eef2f8", fontSize: 11, formatter: (p) => (isNum(p.value[2]) ? (isDelta && p.value[2] > 0 ? "+" : "") + p.value[2].toFixed(2) : "") } }],
  }, true);
}

function renderStress() {
  const O = D.overview;
  const ev = O.stress_events;
  const BM = benchOf(state.asset);
  const bt = BM.ticker;
  $("#stress-asset-name").textContent = assetName(state.asset);
  const av = ev.map((e) => O.stress[e.id]?.[state.asset]?.ret ?? null);
  const bv = ev.map((e) => O.stress[e.id]?.[bt]?.ret ?? null);
  // legenda in HTML sopra il grafico: va a capo da sola con i nomi lunghi e non copre più le barre
  const ser = [[assetName(state.asset), C.s1], [BM.name, C.s2], ...(cmpOn() ? [[assetName(state.cmpFund), C.s3]] : [])];
  $("#stress-legend").innerHTML = ser.map(([n, c]) => `<span><i style="background:${c}"></i>${esc(n)}</span>`).join("");
  const narrow = document.getElementById("stress-chart").clientWidth < 560;
  chart("stress-chart").setOption({
    animation: false,
    grid: { left: 4, right: 46, top: 8, bottom: 4, containLabel: true },
    legend: { show: false },
    tooltip: { ...tooltipBase, trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v) => (isNum(v) ? pct(v / 100) : "n/d") },
    xAxis: { ...baseAxis, type: "value", splitNumber: narrow ? 3 : 5, axisLabel: { color: C.muted, formatter: "{value}%", hideOverlap: true } },
    yAxis: { type: "category", inverse: true, data: ev.map((e) => e.name), axisLabel: { color: C.text2, fontSize: 11, width: narrow ? 96 : 170, overflow: "break", lineHeight: 13 }, axisLine: { show: false }, axisTick: { show: false } },
    series: [
      { name: assetName(state.asset), type: "bar", data: av.map((v) => (isNum(v) ? +(v * 100).toFixed(1) : null)), itemStyle: { color: C.s1, borderRadius: 4 }, barGap: "20%", barMaxWidth: 12,
        label: { show: true, position: "right", color: C.text2, fontSize: 10, formatter: (p) => (isNum(p.value) ? `${p.value > 0 ? "+" : ""}${p.value}%` : "n/d") } },
      { name: BM.name, type: "bar", data: bv.map((v) => (isNum(v) ? +(v * 100).toFixed(1) : null)), itemStyle: { color: C.s2, borderRadius: 4 }, barMaxWidth: 12 },
      ...(cmpOn() ? [{ name: assetName(state.cmpFund), type: "bar", data: ev.map((e) => O.stress[e.id]?.[state.cmpFund]?.ret).map((v) => (isNum(v) ? +(v * 100).toFixed(1) : null)), itemStyle: { color: C.s3, borderRadius: 4 }, barMaxWidth: 12 }] : []),
    ],
  }, true);

  const tick = cmpOn() ? [state.asset, bt, state.cmpFund] : [state.asset, bt];
  $("#stress-table").innerHTML = `<thead><tr><th>Asset</th>${ev.map((e) => `<th title="${e.start} → ${e.end}">${esc(e.name)}</th>`).join("")}</tr></thead><tbody>` +
    tick.map((t) => `<tr class="${t === state.asset ? "sel" : ""}"><td><span class="nm">${esc(assetName(t))}</span>${t === bt ? '<span class="tk">benchmark</span>' : t === state.cmpFund && t !== state.asset ? '<span class="tk">confronto</span>' : ""}</td>` +
      ev.map((e) => {
        const s = O.stress[e.id]?.[t];
        if (!s) return `<td class="n" style="color:var(--muted)">n/d</td>`;
        return `<td class="n"><span class="cell-heat" style="background:${heat(s.ret, 0.3)}">${pct(s.ret)}</span>
          <div style="font-size:11px;color:var(--muted);margin-top:3px">(${pct(s.max_dd)}) · ${s.recovery_days == null ? "—" : s.recovery_days + " gg"}</div></td>`;
      }).join("") + "</tr>").join("") + "</tbody>";
}

/* ================================================================== OGGI */
function marketOpen(tz, open, close) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  const m = +p.hour * 60 + +p.minute;
  return !["Sat", "Sun"].includes(p.weekday) && m >= open && m < close;
}

function lineSvg(vals, prev, mode = "up") {
  const v = (vals || []).filter(isNum);
  if (v.length < 2) return "";
  const all = isNum(prev) ? v.concat([prev]) : v;
  const mn = Math.min(...all), mx = Math.max(...all), r = mx - mn || 1;
  const W = 200, H = 38, y = (x) => (H - 3 - ((x - mn) / r) * (H - 6)).toFixed(1);
  const pts = v.map((x, i) => `${((i / (v.length - 1)) * W).toFixed(1)},${y(x)}`).join(" ");
  const up = isNum(prev) ? v[v.length - 1] >= prev : v[v.length - 1] >= v[0];
  const col = mode === "neutral" ? C.s1 : (mode === "down" ? !up : up) ? C.pos : C.neg;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    ${isNum(prev) ? `<line x1="0" x2="${W}" y1="${y(prev)}" y2="${y(prev)}" stroke="${C.line2}" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>` : ""}
    <polyline fill="none" stroke="${col}" stroke-width="1.8" points="${pts}" vector-effect="non-scaling-stroke"/></svg>`;
}

function fmtPrice(x) {
  if (!isNum(x)) return "—";
  const a = Math.abs(x);
  return num(x, a >= 1000 ? 0 : a >= 10 ? 2 : 4);
}

function quoteCard(it) {
  const t = new Date(it.time);
  const hh = isNaN(t) ? "" : t.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  const isRate = it.kind === "rate", isLevel = it.kind === "level";
  const chgTxt = isRate ? `${sgn(it.chg_bp, 1)} bp` : isLevel ? pct(it.chg_pct, 1) : pct(it.chg_pct, 2);
  const chgVal = isRate ? it.chg_bp : it.chg_pct;
  const colorCls = isLevel ? cls(-chgVal) : isRate ? "" : cls(chgVal);   // volatilità in salita = rosso
  return `<div class="qcard">
    <div class="qh"><span class="qn">${esc(it.name)}</span><span class="qt">${esc(it.ticker)}</span></div>
    <div class="qh"><span class="qv">${isRate ? num(it.last, 3) + "%" : fmtPrice(it.last)}</span><span class="qc ${colorCls}">${chgTxt}</span></div>
    ${lineSvg(it.spark, it.prev, isLevel ? "down" : isRate ? "neutral" : "up")}
    <div class="qf">chiusura prec. ${isRate ? num(it.prev, 3) + "%" : fmtPrice(it.prev)}${isLevel ? ` (${sgn(it.chg, 2)} pt)` : ""} · ${hh}</div>
  </div>`;
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));

function sentimentScore() {
  // indice composito della dashboard: 0 = paura estrema, 100 = avidità estrema
  const M = D.markets, L = D.live;
  const comps = [];
  const vixLive = L?.groups.find((g) => g.id === "volatilita")?.items.find((x) => x.ticker === "^VIX");
  const vixRow = M?.groups?.volatilita?.find((x) => x.ticker === "^VIX");
  if (vixRow) {
    const v = vixLive?.last ?? vixRow.last;
    const hist = (vixRow.spark || []).filter(isNum);
    const p = hist.length ? hist.filter((h) => h < v).length / hist.length : vixRow.pct_1y;
    comps.push({ name: "Livello VIX", detail: `${num(v, 1)} · ${Math.round(p * 100)}° percentile 1A`, fear: p });
  }
  const vr = L?.derived?.vix_ratio;
  if (isNum(vr)) comps.push({ name: "Struttura VIX", detail: `VIX/VIX3M ${num(vr, 2)}`, fear: clamp01((vr - 0.8) / 0.3) });
  const hy = M?.rates?.table?.find((r) => r.name.startsWith("Spread high yield"));
  if (hy) {
    const h = (hy.spark || []).filter(isNum);
    const p = h.length ? h.filter((x) => x < hy.last).length / h.length : null;
    if (isNum(p)) comps.push({ name: "Spread high yield", detail: `${num(hy.last, 2)}% · ${Math.round(p * 100)}° percentile 1A`, fear: p });
  }
  const spx = M?.groups?.paesi?.find((x) => x.ticker === "^GSPC");
  if (spx && isNum(spx.vs_sma200)) comps.push({ name: "Trend S&P 500", detail: `${pct(spx.vs_sma200, 1)} vs media 200g`, fear: clamp01(0.5 - spx.vs_sma200 / 0.2) });
  const xs = D.markets?.groups?.settori || [];
  if (xs.length) {
    const up = xs.filter((x) => isNum(x.vs_sma200) && x.vs_sma200 > 0).length;
    comps.push({ name: "Ampiezza settori", detail: `${up}/${xs.length} sopra la media 200g`, fear: 1 - up / xs.length });
  }
  if (!comps.length) return null;
  const score = Math.round(100 * (1 - comps.reduce((a, c) => a + c.fear, 0) / comps.length));
  const label = score < 25 ? ["Paura estrema", "neg"] : score < 45 ? ["Paura", "neg"] : score <= 55 ? ["Neutro", ""] : score <= 75 ? ["Avidità", "pos"] : ["Avidità estrema", "pos"];
  return { score, label, comps };
}

function renderMood() {
  const el = $("#mkt-mood");
  const S = sentimentScore();
  if (!S) { el.style.display = "none"; return; }
  el.style.display = "";
  const col = S.score < 45 ? C.neg : S.score > 55 ? C.pos : C.text;
  el.innerHTML = `<div><div class="mk">Umore del mercato</div><div class="mw" style="color:${col}">${S.label[0]} <small>${S.score}/100</small></div></div>
    <div class="mb"><div class="bar" style="background:linear-gradient(90deg,#b91c1c,#6b7280 50%,#16a34a)"><i style="left:${S.score}%;background:${col}"></i></div>
      <div class="bar-l"><span>Paura</span><span>Avidità</span></div></div>
    <div class="mc">${S.comps.map((c) => `${esc(c.name)}: <b>${esc(c.detail)}</b>`).join(" · ")}</div>`;
}

/* ================================================================== MERCATI (per singolo mercato) */
const MKTS = {
  usa: { label: "USA", live: ["^GSPC", "^NDX", "^RUT"], table: ["^GSPC", "^NDX", "^RUT"] },
  europa: { label: "Europa", live: ["^STOXX", "^STOXX50E", "^GDAXI", "^FCHI", "FTSEMIB.MI", "^IBEX", "^AEX", "^FTSE", "^SSMI", "EURUSD=X", "EURCHF=X"],
    table: ["^STOXX", "^STOXX50E", "^GDAXI", "^FCHI", "FTSEMIB.MI", "^IBEX", "^AEX", "^FTSE", "^SSMI"] },
  asia: { label: "Giappone e Asia", live: ["^N225", "^HSI", "000001.SS", "^KS11", "^TWII", "^BSESN", "^AXJO", "JPY=X", "CNY=X", "EEM"],
    table: ["^N225", "^HSI", "000001.SS", "^KS11", "^TWII", "^BSESN", "^AXJO", "^STI", "EEM"] },
  tassi: { label: "Tassi", live: ["^IRX", "^FVX", "^TNX", "^TYX"] },
  vol: { label: "Volatilità", live: ["^VIX", "^VIX3M", "^VXN", "^MOVE"] },
  materie: { label: "Materie prime e valute", live: ["GC=F", "CL=F", "BZ=F", "HG=F", "TTF=F", "DX-Y.NYB", "BTC-USD"] },
};

function liveMap() {
  const m = {};
  (D.live?.groups || []).forEach((g) => g.items.forEach((it) => { m[it.ticker] = it; }));
  return m;
}
function marketRows(tickers) {
  const all = Object.values(D.markets?.groups || {}).flat();
  return tickers.map((t) => all.find((r) => r.ticker === t)).filter(Boolean);
}
function block(title, sub, inner) {
  return `<div class="mkt-block"><div class="section-title" style="margin-top:0">${title}${sub ? ` <small>${sub}</small>` : ""}</div>${inner}</div>`;
}

function renderMarkets() {
  renderMood();
  const eu = marketOpen("Europe/Rome", 9 * 60, 17 * 60 + 30);
  const us = marketOpen("America/New_York", 9 * 60 + 30, 16 * 60);
  const jp = marketOpen("Asia/Tokyo", 9 * 60, 15 * 60 + 30);
  const upd = D.meta?.live_updated_at ? new Date(D.meta.live_updated_at).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }) : "—";
  $("#mkt-status").innerHTML = [["Europa", eu], ["USA", us], ["Tokyo", jp]].map(([n, o]) =>
    `<span class="chip ${o ? "open" : "closed"}"><span class="l">${n}</span><b>${o ? "aperta" : "chiusa"}</b></span>`).join("") +
    `<span class="chip"><span class="l">Prezzi</span>${esc(upd)} · ritardo ~15 min</span>`;
  seg($("#mkt-seg"), Object.entries(MKTS).map(([k, m]) => [k, m.label]), state.mkt, (k) => { state.mkt = k; renderMarketBody(); });
  renderMarketBody();
}

function renderMarketBody() {
  const M = D.markets || {};
  const mk = MKTS[state.mkt];
  const L = liveMap();
  const cards = mk.live.map((t) => L[t]).filter(Boolean);
  let html = block("Oggi", "variazione rispetto alla chiusura precedente",
    cards.length ? `<div class="qgrid">${cards.map(quoteCard).join("")}</div>` : `<div class="empty">Prezzi del giorno non disponibili.</div>`);
  const post = [];

  if (mk.table) html += block("Andamento", "clic sulle intestazioni per ordinare", `<div class="card"><div class="tbl-wrap"><table class="t" id="mk-table"></table></div></div>`);

  if (state.mkt === "usa") {
    const sect = (D.live?.groups || []).find((g) => g.id === "settori");
    if (sect?.items.length) {
      const items = sect.items.slice().sort((a, b) => (b.chg_pct ?? -9) - (a.chg_pct ?? -9));
      html += block("Settori oggi", "ordinati per variazione", `<div class="heatgrid">${items.map((it) => `<div class="heat" style="background:${heat(it.chg_pct, 0.02)}">
        <div class="hn">${esc(it.name)} <span class="qt">${esc(it.ticker)}</span></div><div class="hv">${pct(it.chg_pct, 2)}</div></div>`).join("")}</div>`);
    }
    html += block("Settori e fattori", "", `<div class="card"><div class="card-head"><div class="seg small" id="eq-seg"></div></div><div class="tbl-wrap"><table class="t" id="eq-table"></table></div></div>`);
    html += block("Economia USA", "ultimo dato e precedente", `<div class="tiles" id="macro-tiles"></div>`);
    html += block("Valutazioni", "", `<div class="grid g3" id="val-cards"></div>`);
    const O = window.SHOW_OPTIONS === false ? null : D.options;
    if (O) html += optionsBlock(O);
    post.push(() => {
      seg($("#eq-seg"), [["settori", "Settori"], ["fattori", "Fattori"]], state.eqGroup === "paesi" ? (state.eqGroup = "settori") : state.eqGroup,
        (k) => { state.eqGroup = k; renderPriceTable($("#eq-table"), "eq-" + k, M.groups?.[k] || []); });
      renderPriceTable($("#eq-table"), "eq-" + state.eqGroup, M.groups?.[state.eqGroup] || []);
      renderMacroTiles($("#macro-tiles"), M.macro_kpis || []);
      renderValuation(M.valuation || []);
    });
  }
  if (state.mkt === "europa") {
    const sectEu = M.groups?.settori_europa || [];
    if (sectEu.length) {
      const items = sectEu.slice().sort((a, b) => (b.d1 ?? -9) - (a.d1 ?? -9));
      html += block("Settori europei", `STOXX Europe 600 tramite ETF iShares · variazione dell'ultima seduta (${esc(sectEu[0].date)})`,
        `<div class="heatgrid">${items.map((it) => `<div class="heat" style="background:${heat(it.d1, 0.02)}">
        <div class="hn">${esc(it.name)} <span class="qt">${esc(it.ticker)}</span></div><div class="hv">${pct(it.d1, 2)}</div></div>`).join("")}</div>
        <div class="card" style="margin-top:14px"><div class="tbl-wrap"><table class="t" id="eu-sect-table"></table></div></div>`);
    }
    html += block("Economia dell'Eurozona", "ultimo dato e precedente", `<div class="tiles" id="macro-tiles"></div>`);
    if (M.regime?.EA) html += block("Regime macro Eurozona", `crescita (${esc((M.regime?.EA?.growth_indicator || "PIL reale").replace(" (a/a)", ""))}) × inflazione (HICP)`, `<div id="regime-cards"></div>`);
    post.push(() => {
      if (sectEu.length) renderPriceTable($("#eu-sect-table"), "eu-sect", sectEu);
      renderMacroTiles($("#macro-tiles"), M.macro_regions?.EA || []);
      if (M.regime?.EA) renderRegimeCards({ EA: M.regime.EA });
    });
    html += block("Tassi europei", "", `<div class="grid g2"><div id="curve-cards"></div><div class="card"><div class="tbl-wrap"><table class="t" id="rates-table"></table></div>
      <div class="note">La curva euro AAA è stimata dalla BCE sui titoli AAA (soprattutto Bund). Lo spread BTP-Bund è mensile.</div></div></div>`);
    post.push(() => renderRates((n) => n.startsWith("Euro"), (r) => /Euro|BTP|Frammentazione/.test(r.name)));
  }
  if (state.mkt === "asia") {
    html += block("Economia di Giappone e Cina", "ultimo dato e precedente · fonti OCSE e FRED", `<div class="tiles" id="macro-tiles"></div>`);
    if (M.regime?.JP) html += block("Regime macro Giappone", "crescita (PIL reale) × inflazione (CPI)", `<div id="regime-cards"></div>`);
    html += block("Valute asiatiche", "", `<div class="card"><div class="tbl-wrap"><table class="t" id="fx-table"></table></div></div>`);
    post.push(() => {
      renderMacroTiles($("#macro-tiles"), M.macro_regions?.ASIA || []);
      if (M.regime?.JP) renderRegimeCards({ JP: M.regime.JP });
      renderPriceTable($("#fx-table"), "fx-asia", M.groups?.valute_asia || []);
    });
  }
  if (state.mkt === "tassi") {
    html += block("Curva e spread USA", "", `<div class="grid g2"><div id="curve-cards"></div><div class="card"><div class="tbl-wrap"><table class="t" id="rates-table"></table></div>
      <div class="note">Variazioni in punti base. Gli spread di credito (ICE BofA via FRED) hanno solo gli ultimi 3 anni di storico.</div></div></div>`);
    post.push(() => renderRates((n) => n.startsWith("Treasury"), (r) => !/Euro|BTP|Frammentazione/.test(r.name)));
  }
  if (state.mkt === "vol") {
    const vr = D.live?.derived?.vix_ratio;
    html += block("Struttura del VIX", isNum(vr) ? `oggi VIX / VIX 3 mesi = ${num(vr, 2)} ${vr > 1 ? "(curva invertita: stress)" : "(curva normale)"}` : "", `<div class="grid g2">
      <div class="card"><div class="kicker">Struttura a termine</div><div class="sub">Curva crescente = mercato tranquillo; invertita = stress nel breve.</div><div id="vix-term" class="chart short"></div></div>
      <div class="card"><div class="kicker">VIX / VIX 3 mesi, ultimo anno</div><div class="sub">Sopra 1 la volatilità a breve supera quella a 3 mesi.</div><div id="vix-ratio" class="chart short"></div></div></div>`);
    html += block("Indici di volatilità", "", `<div class="card"><div class="tbl-wrap"><table class="t" id="vol-table"></table></div></div>`);
    post.push(() => renderVol());
  }
  if (state.mkt === "materie") {
    html += block("Andamento", "", `<div class="card"><div class="tbl-wrap"><table class="t" id="mk-table"></table></div></div>`);
    post.push(() => renderPriceTable($("#mk-table"), "mk-materie", M.groups?.materie_prime || []));
  }

  // smonto i grafici della sotto-pagina precedente
  Object.keys(charts).forEach((id) => { if (!["ov-chart", "corr-chart", "stress-chart", "polar-chart"].includes(id)) { charts[id].dispose(); delete charts[id]; } });
  $("#mkt-body").innerHTML = html;
  if (mk.table) renderPriceTable($("#mk-table"), "mk-" + state.mkt, marketRows(mk.table));
  post.forEach((f) => f());
  if (state.optScroll && $("#opt-card")) { state.optScroll = false; setTimeout(() => $("#opt-card").scrollIntoView({ behavior: "smooth", block: "start" }), 50); }
}

function renderMacroTiles(el, K) {
  if (!K.length) { el.innerHTML = `<div class="empty">Dati macro non disponibili.</div>`; return; }
  const f = (k, x) => (isNum(x) ? (k.unit === "mila" || Math.abs(x) >= 1000 ? num(x, 0) : num(x, 2)) + (k.unit && k.unit !== "mila" ? (k.unit.startsWith("%") ? "%" : " " + k.unit) : "") : "—");
  el.innerHTML = K.map((k) => {
    const d = isNum(k.value) && isNum(k.prev) ? k.value - k.prev : null;
    const good = k.better === "up" ? d > 0 : k.better === "down" ? d < 0 : null;
    const c = d === null || d === 0 || good === null ? "" : good ? "pos" : "neg";
    return `<div class="tile"><div class="t">${esc(k.name)}</div><div class="v">${f(k, k.value)}</div>
      <div class="s"><span class="${c}">prima ${f(k, k.prev)}</span> · ${esc(k.date)}${k.note ? `<br>${esc(k.note)}` : ""}</div></div>`;
  }).join("");
}

function renderRegimeCards(R) {
  const el = $("#regime-cards");
  const regs = Object.keys(R);
  if (!regs.length) { el.innerHTML = `<div class="empty">Dati macro non disponibili.</div>`; return; }
  el.innerHTML = regs.map((r) => {
    const p = R[r];
    const q = Q[p.current];
    return `<div class="card">
      <div class="card-head"><div class="kicker">${esc(p.region)} · regime in vigore a ${esc(p.as_of)}${p.pending ? ` · <span style="color:${Q[p.pending].color}">${Q[p.pending].label} in attesa di conferma</span>` : ""}</div>
        <span class="badge"><i style="background:${q.color}"></i>${q.label}</span></div>
      <div class="grid" style="grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:14px">
        <div id="reg-${r}" class="chart short" style="height:280px"></div>
        <div>
          <div class="tiles" style="grid-template-columns:1fr 1fr">
            <div class="tile"><div class="t">Crescita</div><div class="v">${sgn(p.growth_yoy, p.growth_unit === "" ? 2 : 1, p.growth_unit ?? "%")}</div><div class="s">${esc(p.growth_indicator)}<br>media dei 4 mesi prima ${sgn(p.growth_exp, 2, p.growth_unit ?? "%")} → ${p.growth_acc > 0 ? "in accelerazione" : "in rallentamento"}</div></div>
            <div class="tile"><div class="t">Inflazione</div><div class="v">${sgn(p.infl_yoy, 1, "%")}</div><div class="s">${esc(p.infl_indicator)}<br>media dei ${p.method?.infl_window ?? 4} mesi prima ${sgn(p.infl_exp, 2, "%")} → ${p.infl_acc > 0 ? "in salita" : "in calo"}</div></div>
          </div>
          ${p.recession ? `<div class="tile" style="margin-top:10px;border-left:3px solid ${p.recession.active ? C.neg : C.pos}"><div class="t">Segnale di recessione</div><div class="v" style="color:${p.recession.active ? C.neg : C.pos}">${p.recession.active ? "Attivo" : "Non attivo"}</div><div class="s">${esc(p.recession.rule)}: oggi ${sgn(p.recession.value, 2, "")}. Dal ${esc(p.history[0]?.m)} attivo nel ${Math.round(p.recession.share * 100)}% dei mesi${p.recession.last ? `, l'ultima volta a ${esc(p.recession.last)}` : ""}.</div></div>` : ""}
          <div class="sub" style="margin-top:12px">I quadranti misurano la <b>direzione</b> (accelerazione o rallentamento rispetto ai mesi precedenti), non il livello: un rallentamento non è una recessione. ${q.axes}. In questo regime da <b>${p.months_in_regime}</b> ${p.months_in_regime === 1 ? "mese" : "mesi"}.
          Dal ${esc(p.history[0]?.m)}${p.method ? ` (${p.method.switches} cambi, durata tipica ${num(p.method.median_months, 0)} mesi)` : ""}: ${QORDER.map((k) => `${Q[k].label} ${Math.round((p.distribution[k] / p.history.length) * 100)}%`).join(" · ")}.</div>
        </div>
      </div></div>`;
  }).join("");
  regs.forEach((r) => {
    const p = R[r];
    const pts = p.trail.map((t) => [t.g, t.i]);
    const lim = Math.max(0.5, ...pts.flat().filter(isNum).map(Math.abs)) * 1.25;
    const qa = (x0, x1, y0, y1, k) => [{ coord: [x0, y0], itemStyle: { color: Q[k].color, opacity: 0.13 }, label: { show: true, position: "insideTop", color: Q[k].color, fontSize: 10, fontWeight: 700, formatter: Q[k].label.split(" /")[0] } }, { coord: [x1, y1] }];
    chart(`reg-${r}`).setOption({
      animation: false,
      grid: { left: 44, right: 12, top: 10, bottom: 34 },
      tooltip: { ...tooltipBase, formatter: (x) => { const t = p.trail[x.dataIndex]; return t ? `${t.m}<br>Crescita ${sgn(t.g, 2, " pt")}<br>Inflazione ${sgn(t.i, 2, " pt")}` : ""; } },
      xAxis: { ...baseAxis, min: -lim, max: lim, name: "crescita vs attesa (pt) →", nameLocation: "middle", nameGap: 22, nameTextStyle: { color: C.muted, fontSize: 10 }, axisLabel: { color: C.muted, fontSize: 10, formatter: (v) => v.toFixed(1) } },
      yAxis: { ...baseAxis, min: -lim, max: lim, name: "inflazione vs attesa →", nameLocation: "middle", nameGap: 30, nameTextStyle: { color: C.muted, fontSize: 10 }, axisLabel: { color: C.muted, fontSize: 10, formatter: (v) => v.toFixed(1) } },
      series: [{
        type: "line", data: pts, symbol: "circle",
        symbolSize: (v, x) => (x.dataIndex === pts.length - 1 ? 14 : 7),
        lineStyle: { color: C.text2, width: 1.5, type: "dashed" },
        itemStyle: { color: (x) => (x.dataIndex === pts.length - 1 ? Q[p.current].color : C.text2), borderColor: "#0e1628", borderWidth: 2 },
        label: { show: true, formatter: (x) => (x.dataIndex === pts.length - 1 ? p.trail[x.dataIndex].m : ""), color: C.text, fontSize: 11, position: "right" },
        markArea: { silent: true, data: [qa(0, lim, 0, lim, "reflazione"), qa(0, lim, -lim, 0, "espansione"), qa(-lim, 0, 0, lim, "stagflazione"), qa(-lim, 0, -lim, 0, "deflazione")] },
      }],
    }, true);
  });
}

function renderValuation(V) {
  const el = $("#val-cards");
  if (!V.length) { el.innerHTML = `<div class="empty">Dati di valutazione non disponibili.</div>`; return; }
  const fmt = (b, x) => (isNum(x) ? (b.unit === "x" ? num(x, 1) + "x" : num(x, b.unit === "%" && Math.abs(x) < 20 ? 2 : 0) + "%") : "—");
  el.innerHTML = V.map((b, i) => {
    const p = b.pct;
    const exp = b.higher_is_expensive ? p : 1 - p;          // quota di storia più "economica" di oggi
    const tag = exp >= 0.9 ? ["Molto caro", "neg"] : exp >= 0.7 ? ["Caro", "warn"] : exp >= 0.3 ? ["Nella media", ""] : ["Conveniente", "pos"];
    return `<div class="card">
      <div class="card-head"><div class="kicker">${esc(b.name)}</div><span class="badge ${tag[1]}">${tag[0]}</span></div>
      <div style="display:flex;align-items:baseline;gap:12px;flex-wrap:wrap">
        <div class="big-word" style="font-size:40px;margin:0">${fmt(b, b.last)}</div>
        <div class="sub" style="margin:0">${esc(b.date)} · ${isNum(b.chg_1y) ? `${b.chg_1y > 0 ? "+" : ""}${num(b.chg_1y, 1)} in 1 anno` : ""}</div>
      </div>
      <div class="sub">${b.higher_is_expensive ? "Più alto" : "Più basso"} del <b>${Math.round(exp * 100)}%</b> delle osservazioni ${esc(b.since)}.</div>
      <div class="tiles" style="grid-template-columns:repeat(4,1fr);gap:8px">
        <div class="tile"><div class="t">Media</div><div class="v" style="font-size:16px">${fmt(b, b.mean)}</div></div>
        <div class="tile"><div class="t">Mediana</div><div class="v" style="font-size:16px">${fmt(b, b.median)}</div></div>
        <div class="tile"><div class="t">Media 10A</div><div class="v" style="font-size:16px">${fmt(b, b.mean_10y)}</div></div>
        <div class="tile"><div class="t">Massimo</div><div class="v" style="font-size:16px">${fmt(b, b.max)}</div><div class="s">${esc(b.max_date)}</div></div>
      </div>
      <div id="val-${i}" class="chart short" style="height:220px;margin-top:10px"></div>
      <div class="note" style="margin-top:6px">${esc(b.note)} Fonte: ${esc(b.source)}.</div>
    </div>`;
  }).join("");
  V.forEach((b, i) => {
    chart(`val-${i}`).setOption({
      animation: false, grid: { left: 44, right: 12, top: 12, bottom: 24 },
      tooltip: { ...tooltipBase, trigger: "axis", valueFormatter: (v) => fmt(b, v) },
      xAxis: { ...baseAxis, type: "category", data: b.dates, boundaryGap: false, splitLine: { show: false },
        axisLabel: { color: C.muted, fontSize: 10, formatter: (d) => d.slice(0, 4) } },
      yAxis: { ...baseAxis, type: "value", scale: true },
      dataZoom: [{ type: "inside" }],
      series: [{ name: b.name, type: "line", data: b.values, showSymbol: false, lineStyle: { width: 1.6, color: C.s1 }, itemStyle: { color: C.s1 },
        markLine: { silent: true, symbol: "none", data: [
          { yAxis: b.mean, lineStyle: { color: C.muted, type: "dashed" }, label: { formatter: "media", color: C.muted, fontSize: 10, position: "insideEndTop" } },
          { yAxis: b.mean_10y, lineStyle: { color: C.s2, type: "dotted" }, label: { formatter: "media 10A", color: C.s2, fontSize: 10, position: "insideStartTop" } },
        ] } }],
    }, true);
  });
}

function renderPriceTable(el, key, rows) {
  if (!rows.length) { el.innerHTML = `<tbody><tr><td class="empty">Nessun dato</td></tr></tbody>`; return; }
  const cols = [
    { k: "name", h: "Strumento", sort: false }, { k: "last", h: "Ultimo" }, { k: "d1", h: "1G" }, { k: "w1", h: "1S" },
    { k: "m1", h: "1M" }, { k: "m3", h: "3M" }, { k: "ytd", h: "YTD" }, { k: "y1", h: "1A" },
    { k: "vs_sma200", h: "vs media 200g" }, { k: "vol_1m", h: "Vol 1M" }, { k: "spark", h: "1 anno", sort: false },
  ];
  const c = (v, s) => `<td class="n"><span class="cell-heat" style="background:${heat(v, s)}">${pct(v)}</span></td>`;
  sortable(el, key, rows, cols, (r) => `<tr><td><span class="nm">${esc(r.name)}</span><span class="tk">${esc(r.ticker)}</span></td>
    <td class="n">${num(r.last, r.last > 1000 ? 0 : 2)}</td>${c(r.d1, 0.02)}${c(r.w1, 0.04)}${c(r.m1, 0.08)}${c(r.m3, 0.15)}${c(r.ytd, 0.25)}${c(r.y1, 0.3)}
    <td class="n ${cls(r.vs_sma200)}">${pct(r.vs_sma200)}</td><td class="n">${pct(r.vol_1m, 1, false)}</td><td>${spark(r.spark)}</td></tr>`);
}

function renderVol() {
  const M = D.markets;
  const rows = M.groups.volatilita || [];
  const cols = [{ k: "name", h: "Indice", sort: false }, { k: "last", h: "Livello" }, { k: "d1", h: "Δ 1G" }, { k: "w1", h: "Δ 1S" }, { k: "m1", h: "Δ 1M" },
    { k: "pct_1y", h: "Percentile 1A" }, { k: "avg_1y", h: "Media 1A" }, { k: "min_1y", h: "Min 1A" }, { k: "max_1y", h: "Max 1A" }, { k: "spark", h: "1 anno", sort: false }];
  sortable($("#vol-table"), "vol", rows, cols, (r) => `<tr><td><span class="nm">${esc(r.name)}</span><span class="tk">${esc(r.ticker)}</span></td>
    <td class="n">${num(r.last)}</td><td class="n ${cls(-r.d1)}">${sgn(r.d1, 2)}</td><td class="n ${cls(-r.w1)}">${sgn(r.w1, 2)}</td><td class="n ${cls(-r.m1)}">${sgn(r.m1, 2)}</td>
    <td class="n">${isNum(r.pct_1y) ? Math.round(r.pct_1y * 100) + "°" : "—"}<span class="bar-pct"><i style="width:${(r.pct_1y || 0) * 100}%;background:${r.pct_1y > 0.8 ? C.neg : r.pct_1y < 0.2 ? C.pos : C.s1}"></i></span></td>
    <td class="n">${num(r.avg_1y)}</td><td class="n">${num(r.min_1y)}</td><td class="n">${num(r.max_1y)}</td><td>${spark(r.spark, "down")}</td></tr>`);

  if (M.vix_term) {
    const t = M.vix_term;
    const ser = [["oggi", C.s1, 2.5], ["1 settimana fa", C.s2, 1.5], ["1 mese fa", C.s3, 1.5]];
    chart("vix-term").setOption({
      animation: false, grid: { left: 40, right: 20, top: 34, bottom: 26 },
      legend: { top: 0, textStyle: { color: C.text2 }, itemWidth: 14 },
      tooltip: { ...tooltipBase, trigger: "axis" },
      xAxis: { ...baseAxis, type: "category", data: t.tenors, boundaryGap: false },
      yAxis: { ...baseAxis, type: "value", scale: true },
      series: ser.map(([k, col, w]) => ({ name: k, type: "line", data: t[k], symbolSize: 8, lineStyle: { color: col, width: w }, itemStyle: { color: col } })),
    }, true);
  }
  if (M.vix_ratio) {
    chart("vix-ratio").setOption({
      animation: false, grid: { left: 44, right: 34, top: 14, bottom: 26 },
      tooltip: { ...tooltipBase, trigger: "axis", valueFormatter: (v) => num(v, 3) },
      xAxis: { ...baseAxis, type: "time", splitLine: { show: false } },
      yAxis: { ...baseAxis, type: "value", scale: true },
      series: [{ name: "VIX / VIX3M", type: "line", showSymbol: false, data: M.vix_ratio.dates.map((d, i) => [d, M.vix_ratio.v[i]]), lineStyle: { width: 1.6, color: C.s1 }, itemStyle: { color: C.s1 },
        markArea: { silent: true, data: [[{ yAxis: 1, itemStyle: { color: "rgba(230,103,103,.12)" } }, { yAxis: Math.max(1.05, ...M.vix_ratio.v.filter(isNum)) }]] },
        markLine: { silent: true, symbol: "none", data: [{ yAxis: 1 }], lineStyle: { color: C.muted, type: "dashed" }, label: { color: C.muted, formatter: "1,0" } } }],
    }, true);
  }
}

function renderRates(curveFilter = () => true, rowFilter = () => true) {
  const R = D.markets.rates || {};
  const curves = Object.entries(R.curves || {}).filter(([n]) => curveFilter(n));
  $("#curve-cards").innerHTML = curves.map(([n], i) => `<div class="card"><div class="kicker">Curva ${esc(n)}</div><div class="sub" id="cv-sub-${i}"></div><div id="cv-${i}" class="chart short"></div></div>`).join("");
  curves.forEach(([n, c], i) => {
    $(`#cv-sub-${i}`).textContent = `Rendimenti in %, aggiornati al ${c.date}. Confronto con 1 mese e 1 anno fa.`;
    const ser = [["oggi", C.s1, 2.5], ["1 mese fa", C.s2, 1.5], ["1 anno fa", C.s3, 1.5]];
    chart(`cv-${i}`).setOption({
      animation: false, grid: { left: 40, right: 20, top: 34, bottom: 26 },
      legend: { top: 0, textStyle: { color: C.text2 }, itemWidth: 14 },
      tooltip: { ...tooltipBase, trigger: "axis", valueFormatter: (v) => (isNum(v) ? v.toFixed(2) + "%" : "—") },
      xAxis: { ...baseAxis, type: "category", data: c.tenors, boundaryGap: false },
      yAxis: { ...baseAxis, type: "value", scale: true, axisLabel: { color: C.muted, formatter: "{value}%" } },
      series: ser.map(([k, col, w]) => ({ name: k, type: "line", data: c[k], symbolSize: 7, lineStyle: { color: col, width: w }, itemStyle: { color: col } })),
    }, true);
  });
  const rows = (R.table || []).filter(rowFilter);
  const cols = [{ k: "name", h: "Tasso / spread", sort: false }, { k: "last", h: "Livello" }, { k: "d1", h: "Δ 1G (bp)" }, { k: "w1", h: "Δ 1S" }, { k: "m1", h: "Δ 1M" }, { k: "y1", h: "Δ 1A" }, { k: "date", h: "Data", sort: false }, { k: "spark", h: "1 anno", sort: false }];
  sortable($("#rates-table"), "rates", rows, cols, (r) => `<tr><td><span class="nm">${esc(r.name)}</span>${r.note ? `<span class="tk">${esc(r.note)}</span>` : ""}</td>
    <td class="n">${isNum(r.last) ? r.last.toFixed(2) + "%" : "—"}</td><td class="n">${sgn(r.d1, 1)}</td><td class="n">${sgn(r.w1, 1)}</td><td class="n">${sgn(r.m1, 1)}</td><td class="n">${sgn(r.y1, 1)}</td>
    <td class="n" style="color:var(--muted)">${esc(r.date)}</td><td>${spark(r.spark, "neutral")}</td></tr>`);
}

/* ================================================================== OPZIONI */
// King usa le opzioni SPX solo per una domanda: le coperture dei market maker attutiscono o amplificano
// i movimenti? Quindi qui restano il semaforo del regime, il gamma zero e supporti/resistenze, con la distanza dal prezzo.
function optLevels(v, spot) {
  // supporti = strike sotto il prezzo con più gamma put, resistenze = sopra il prezzo con più gamma call.
  // Il primo è sempre quello principale della pipeline; gli altri solo se hanno almeno un quarto della sua gamma
  // e stanno ad almeno lo 0,5% da quelli già scelti (altrimenti sarebbero lo stesso livello).
  const P = v.profile || { strike: [], call: [], put: [] };
  const pick = (main, side) => {
    const out = isNum(main) ? [main] : [];
    const cand = P.strike.map((k, i) => [k, side === "c" ? P.call[i] || 0 : -(P.put[i] || 0)])
      .filter(([k, g]) => g > 0 && (side === "c" ? k > spot : k < spot)).sort((a, b) => b[1] - a[1]);
    const top = cand.length ? cand[0][1] : 0;
    for (const [k, g] of cand) {
      if (out.length >= 3 || g < top * 0.25) break;
      if (out.every((x) => Math.abs(x / k - 1) >= 0.005)) out.push(k);
    }
    return out;
  };
  return { res: pick(v.call_wall, "c"), sup: v.put_wall_src === "volumi" ? [v.put_wall] : pick(v.put_wall, "p") };
}

function optionsBlock(O) {
  const v = O.views.tutte || Object.values(O.views).find(Boolean);
  if (!v) return "";
  const spot = O.spot, z = v.zero_gamma, light = v.narrative.light;
  const word = { verde: "Attutiscono i movimenti", giallo: "Vicino al cambio di regime", rosso: "Amplificano i movimenti" }[light];
  const why = {
    verde: "Il prezzo è sopra il gamma zero e la gamma netta è positiva: i market maker, per coprirsi, comprano sui cali e vendono sui rialzi. Il mercato tende a muoversi meno.",
    rosso: "Il prezzo è sotto il gamma zero e la gamma netta è negativa: i market maker, per coprirsi, vendono sui cali e comprano sui rialzi. I movimenti tendono ad allargarsi.",
    giallo: "Prezzo e gamma netta danno segnali opposti: il regime può girare in fretta da calmo a nervoso.",
  }[light];
  const d = isNum(z) ? z / spot - 1 : null;
  const dist = (x) => pct(x / spot - 1, 2);
  let zeroTxt;
  if (!isNum(z)) zeroTxt = "Nessun gamma zero entro ±10% dal prezzo: il regime non cambia nemmeno con un movimento ampio.";
  else if (d < 0) zeroTxt = `L'S&P 500 deve <b>scendere del ${pct(-d, 2, false)}</b> (sotto ${lvl(z)}) perché le coperture passino ad amplificare i movimenti.`;
  else zeroTxt = `L'S&P 500 deve <b>salire del ${pct(d, 2, false)}</b> (sopra ${lvl(z)}) perché le coperture tornino ad attutire i movimenti.`;

  const L = optLevels(v, spot);
  const rows = [
    ...L.res.map((k, i) => [i ? "Resistenza secondaria" : "Resistenza principale", k, "pos"]),
    ["Prezzo attuale", spot, "price"],
    ...(isNum(z) ? [["Gamma zero", z, "zero"]] : []),
    ...L.sup.map((k, i) => [i ? "Supporto secondario" : "Supporto principale" + (v.put_wall_src === "volumi" ? " (stima da volumi)" : ""), k, "neg"]),
  ].sort((a, b) => b[1] - a[1]);
  const col = { pos: "var(--pos)", neg: "var(--neg)", zero: "#f59e0b", price: "#9cc3f5" };
  const table = `<table class="t opt-lv"><thead><tr><th>Livello</th><th>S&amp;P 500</th><th>Distanza</th></tr></thead><tbody>` +
    rows.map(([n, k, c]) => `<tr${c === "price" ? ' class="sel"' : ""}><td><span style="color:${col[c]}">●</span> ${c === "price" || c === "zero" ? `<b>${esc(n)}</b>` : esc(n)}</td>
      <td class="n">${c === "price" ? num(k, 0) : lvl(k)}</td><td class="n">${c === "price" ? "" : dist(k)}</td></tr>`).join("") + `</tbody></table>`;
  const asof = new Date(O.asof).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" });
  return block("Opzioni SPX", `dati del ${esc(asof)}, livelli indicativi`, `<div class="card" id="opt-card">
    <div class="opt-top">
      <div class="light ${light}"><span class="lt">Le coperture dei market maker</span><span class="lv"><span class="dot"></span>${esc(word)}</span></div>
      <div class="tile opt-zero"><div class="t">Distanza dal gamma zero</div><div class="v ${d === null ? "" : d < 0 ? "pos" : "neg"}">${d === null ? "—" : pct(d, 2)}</div><div class="s">gamma zero ${isNum(z) ? lvl(z) : "—"} · prezzo ${num(spot, 0)}</div></div>
    </div>
    <div class="sub" style="font-size:14px;color:var(--text-2);margin:12px 0 4px">${why}</div>
    <div class="sub" style="font-size:14px;margin:0 0 14px">${zeroTxt}</div>
    <div class="kicker">Supporti e resistenze</div>
    <div class="tbl-wrap">${table}</div>
    <div class="note">Resistenze = strike sopra il prezzo con più gamma call, dove le coperture tendono a frenare i rialzi. Supporti = strike sotto il prezzo con più gamma put, dove tendono a frenare i ribassi; se un supporto cede, la discesa può accelerare. Tutte le scadenze insieme, open interest del giorno prima.</div>
  </div>`);
}

/* ================================================================== PORTAFOGLIO */
// Tutto calcolato nel browser sui prezzi settimanali (overview.weekly). Pesi salvati nel browser (localStorage).
const PF_KEY = "fd.pf.current", PF_SAVED = "fd.pf.saved";
const pfStore = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* niente memoria del browser: va bene lo stesso */ } },
};
state.pf = Object.assign({ w: null, catw: {}, reb: "A", soglia: 5, period: "MAX", proxy: "sim", name: "" }, pfStore.get(PF_KEY, {}));
// prima del lancio: "sim" = simulato su misura dove c'è, poi benchmark; "bm" = solo benchmark; "no" = niente
// (i portafogli salvati prima avevano true/false)
const pfMode = (v) => (v === true || v === undefined ? "sim" : v === false ? "no" : v);
state.pf.proxy = pfMode(state.pf.proxy);

function pfAssets() { return D.overview.assets; }

// simbolo del fondo tolto -> ISIN del fondo che ne prende il posto
// (09/12/2026: Amundi EM Corporate High Yield -> Nordea 1 European Financial Debt; poi tre fondi che passano
// dal simbolo Yahoo, senza quotazioni utili, ai soli dati FT: stesso fondo, nuovo codice;
// 25/12/2026: Nordea Cross Credit, Fidelity Global Income coperto e BSF ESG Fixed Income -> Fidelity Global Short Duration coperto; 24/12/2026: Nordea Active Rates e Low Duration
// Covered Bond -> monetario Pictet Sovereign, Nordea Climate and Environment -> BSF Systematic World,
// BGF Systematic Global SmallCap -> GS Global Small Cap CORE: il fondo a cui si sovrapponevano o che li sostituisce)
const PF_SOSTITUITI = { "0P0000X3C5.F": "LU0772944731",
  "IPGZ.F": "LU0261951957", "FPIF.F": "LU0115773425", "ZJP5.F": "LU0107768136",
  "0P0000VHB0.F": "LU1731833569", "0P0000YEDM.F": "LU1731833569", "0P0000LZO6.F": "LU1731833569", "0P0001FLOL.F": "LU0366536984", "0P0001C2Z9.F": "LU0366536984", "FT:LU0348927251": "LU1278928491",
  "FT:LU0331285766": "LU0245181838" };

function pfExample() {
  const share = { "Azionario core": 0.40, "Azionario satellite": 0.20, "Obbligazionario": 0.30, "Ritorno assoluto": 0.10 };
  const A = pfAssets(), w = {};
  Object.entries(share).forEach(([c, x]) => {
    const g = A.filter((a) => a.categoria === c);
    g.forEach((a) => { w[a.ticker] = +(100 * x / g.length).toFixed(1); });
  });
  return w;
}

function pfSaveCurrent() { pfStore.set(PF_KEY, state.pf); }

/* --- pesi per categoria: state.pf.catw = { categoria: quota % }.
   Una categoria con fondi ha come quota la somma dei pesi dei suoi fondi; una senza fondi tiene la quota
   scritta, che verrà data ai fondi di quella categoria appena li aggiungi. */
function pfCatOf(k) { return (D.overview.assets.find((a) => a.ticker === k) || {}).categoria || "Altri"; }
function pfCatList() { return [...new Set(D.overview.assets.map((a) => a.categoria || "Altri"))]; }
// porta i fondi della categoria c alla quota target, tenendo le proporzioni tra loro (parti uguali se sono tutti a zero)
function pfFitCat(c, target) {
  const ks = Object.keys(state.pf.w).filter((k) => pfCatOf(k) === c);
  if (!ks.length) return;
  const s = ks.reduce((a, k) => a + (+state.pf.w[k] || 0), 0);
  ks.forEach((k) => { state.pf.w[k] = +(s > 0 ? (+state.pf.w[k] || 0) * target / s : target / ks.length).toFixed(1); });
  // l'arrotondamento al decimale va sul fondo più grande, così la categoria fa esattamente la quota
  const diff = target - ks.reduce((a, k) => a + state.pf.w[k], 0);
  const big = ks.reduce((m, k) => (state.pf.w[k] > state.pf.w[m] ? k : m), ks[0]);
  state.pf.w[big] = Math.max(0, +(state.pf.w[big] + diff).toFixed(1));
}
function pfSyncCat() {
  if (!state.pf.catw) state.pf.catw = {};
  const by = {};
  Object.keys(state.pf.w).forEach((k) => { const c = pfCatOf(k); by[c] = (by[c] || 0) + (+state.pf.w[k] || 0); });
  Object.entries(by).forEach(([c, v]) => { state.pf.catw[c] = +v.toFixed(1); });
}
// i pulsanti che riscrivono tutti i pesi tolgono le quote rimaste alle categorie senza fondi
function pfDropEmptyCat() {
  const used = new Set(Object.keys(state.pf.w).map(pfCatOf));
  Object.keys(state.pf.catw || {}).forEach((c) => { if (!used.has(c)) delete state.pf.catw[c]; });
}
function pfCatw() {
  const box = $("#pf-catw");
  if (!box) return;
  const cw = state.pf.catw || {};
  const cats = pfCatList();
  const tot = cats.reduce((a, c) => a + (isNum(cw[c]) ? cw[c] : 0), 0);
  const ok = Math.abs(tot - 100) < 0.05;
  $("#pf-catw-tot").innerHTML = `<span class="${ok ? "" : "warn"}">Somma delle categorie <b>${num(tot, 1)}%</b>${ok ? "" : tot < 100 ? ` · mancano <b>${num(100 - tot, 1)}%</b>` : ` · oltre il 100% di <b>${num(tot - 100, 1)}%</b>`}</span>`;
  // mentre scrivi in una casella non ridisegno le righe, altrimenti perdi il cursore
  if (box.contains(document.activeElement)) return;
  box.innerHTML = cats.map((c) => {
    const n = Object.keys(state.pf.w).filter((k) => pfCatOf(k) === c).length;
    const v = cw[c];
    return `<label class="ss-catw-row ${n ? "" : "off"}"><span><span style="color:${PF_CAT_COLOR[c] || "#64748b"}">●</span> ${esc(c)}</span>
      <small>${n ? `${n} ${n === 1 ? "fondo" : "fondi"}` : "nessun fondo"}</small>
      <input class="ss-in" type="number" min="0" max="100" step="1" data-c="${esc(c)}" value="${isNum(v) ? v : ""}" placeholder="%"></label>`;
  }).join("");
  box.oninput = (e) => {
    const c = e.target.dataset.c;
    if (!c) return;
    const raw = String(e.target.value).trim().replace(",", ".");
    const v = parseFloat(raw);
    if (raw === "" || !isFinite(v) || v < 0) { delete state.pf.catw[c]; pfCatw(); return; }
    state.pf.catw[c] = v;
    pfFitCat(c, v);
    pfList(); pfStale();
  };
  box.onchange = () => pfCatw(); // uscendo dalla casella aggiorno il conteggio
}

const PF_COLORS = ["#d42b2b", "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#06b6d4", "#ec4899", "#84cc16", "#f97316", "#14b8a6", "#a855f7", "#eab308", "#64748b", "#ef4444", "#22d3ee"];
const PF_CAT_COLOR = { "Azionario core": "#3b82f6", "Azionario satellite": "#8b5cf6", "Azionario settoriale": "#f59e0b", "Obbligazionario": "#10b981", "Ritorno assoluto": "#06b6d4" };

function renderPortfolio() {
  const O = D.overview;
  if (!O?.weekly) { $("#page-portafoglio").innerHTML = `<div class="empty">Mancano i prezzi settimanali: riavvia la dashboard per ricalcolare i dati.</div>`; return; }
  if (!state.pf.w) state.pf.w = {};
  if (!state.pf.catw) state.pf.catw = {};
  // fondi sostituiti da King: il peso del fondo tolto passa al fondo che lo sostituisce (anche nei portafogli salvati)
  Object.entries(PF_SOSTITUITI).forEach(([vecchio, isin]) => {
    if (!(vecchio in state.pf.w) || O.assets.some((a) => a.ticker === vecchio)) return;
    const nuovo = O.assets.find((a) => a.isin === isin)?.ticker;
    if (nuovo) state.pf.w[nuovo] = +(((+state.pf.w[nuovo] || 0) + (+state.pf.w[vecchio] || 0)).toFixed(2));
  });
  // tengo solo i fondi che esistono ancora nella lista
  Object.keys(state.pf.w).forEach((k) => { if (!O.assets.some((a) => a.ticker === k)) delete state.pf.w[k]; });
  // ribilanciamento: a calendario oppure a soglia (B = quando un fondo si stacca dal peso iniziale oltre la soglia)
  // soglia in punti percentuali ("abs": 20% -> sotto 15% o sopra 25% con soglia 5) oppure in percentuale del
  // peso stesso ("rel": 20% -> sotto 16% o sopra 24% con soglia 20)
  const pfSogliaBox = () => {
    $("#pf-soglia-box").style.display = state.pf.reb === "B" ? "" : "none";
    const rel = state.pf.sogliaTipo === "rel", x = state.pf.soglia || 5;
    seg($("#pf-soglia-tipo"), [["abs", "punti %"], ["rel", "% del peso"]], rel ? "rel" : "abs", (k) => { state.pf.sogliaTipo = k; pfSogliaBox(); pfStale(); });
    $("#pf-soglia-note").textContent = `Si ribilancia tutto quando un fondo si stacca dal suo peso iniziale oltre la soglia. Esempio: un fondo al 20% fa ribilanciare sotto il ${num(rel ? 20 * (1 - x / 100) : 20 - x, 1)}% o sopra il ${num(rel ? 20 * (1 + x / 100) : 20 + x, 1)}%. Controllo settimanale.`;
  };
  seg($("#pf-reb-seg"), [["M", "Mensile"], ["T", "Trimestrale"], ["S", "Semestrale"], ["A", "Annuale"], ["B", "A soglia"], ["N", "Mai"]], state.pf.reb, (k) => { state.pf.reb = k; pfSogliaBox(); pfStale(); });
  pfSogliaBox();
  $("#pf-soglia").value = num(state.pf.soglia ?? 5, 1);
  $("#pf-soglia").onchange = (e) => {
    const v = parseFloat(String(e.target.value).replace(",", "."));
    state.pf.soglia = isFinite(v) && v > 0 ? Math.min(v, 50) : 5;
    e.target.value = num(state.pf.soglia, 1);
    pfSogliaBox(); pfStale();
  };
  seg($("#pf-period-seg"), [["MAX", "Tutto"], ["10A", "10 anni"], ["5A", "5 anni"], ["3A", "3 anni"], ["1A", "1 anno"]], state.pf.period, (k) => { state.pf.period = k; pfUpdate(); });
  const pfProxySeg = () => {
    seg($("#pf-proxy-seg"), [["sim", "Simulato"], ["bm", "Benchmark"], ["no", "Niente"]], state.pf.proxy, (k) => { state.pf.proxy = k; pfProxySeg(); pfStale(); });
    $("#pf-proxy-note").textContent = { sim: "Dove c'è, lo storico simulato del fondo (marcato come tale); più indietro, il suo ETF benchmark.",
      bm: "Il suo ETF benchmark: permette di vedere anche le crisi più vecchie.", no: "Nessun allungamento: il periodo parte dal fondo più giovane." }[state.pf.proxy] || "";
  };
  pfProxySeg();
  $("#pf-cap").value = state.pf.cap > 0 ? pfEur(state.pf.cap) : "";
  $("#pf-cap").onchange = (e) => {
    const v = pfParseEur(e.target.value);
    state.pf.cap = isFinite(v) && v > 0 ? v : 0;
    e.target.value = state.pf.cap ? pfEur(state.pf.cap) : "";
    pfSaveCurrent(); pfList();
  };
  $("#pf-name").value = state.pf.name || "";
  const keys = () => Object.keys(state.pf.w);
  $("#pf-norm").onclick = () => {
    const tot = keys().reduce((a, k) => a + (+state.pf.w[k] || 0), 0);
    if (tot > 0) keys().forEach((k) => { state.pf.w[k] = +((state.pf.w[k] || 0) * 100 / tot).toFixed(1); });
    pfDropEmptyCat(); pfList(); pfStale();
  };
  // tiene le quote delle categorie come sono (quelle scritte nel riquadro Pesi per categoria)
  // e dentro ogni categoria divide la quota in parti uguali tra i fondi
  $("#pf-eqcat").onclick = () => {
    pfSyncCat();
    const cats = [...new Set(keys().map(pfCatOf))];
    cats.forEach((c) => {
      const tc = state.pf.catw[c];
      keys().filter((k) => pfCatOf(k) === c).forEach((k) => { state.pf.w[k] = 0; });
      pfFitCat(c, isNum(tc) ? tc : 0);
    });
    pfList(); pfStale();
  };
  $("#pf-eq").onclick = () => {
    const n = keys().length;
    if (!n) return;
    keys().forEach((k) => { state.pf.w[k] = +(100 / n).toFixed(1); });
    pfDropEmptyCat(); pfList(); pfStale();
  };
  $("#pf-ex").onclick = () => { state.pf.w = pfExample(); state.pf.catw = {}; pfList(); pfStale(); };
  $("#pf-zero").onclick = () => { state.pf.w = {}; pfList(); pfStale(); };
  $("#pf-save").onclick = () => {
    const n = $("#pf-name").value.trim();
    if (!n) { $("#pf-name").focus(); return; }
    const all = pfStore.get(PF_SAVED, {});
    all[n] = { w: state.pf.w, catw: state.pf.catw, reb: state.pf.reb, soglia: state.pf.soglia, sogliaTipo: state.pf.sogliaTipo || "abs", proxy: state.pf.proxy, cap: state.pf.cap || 0 };
    pfStore.set(PF_SAVED, all);
    state.pf.name = n;
    pfSavedList(); pfSaveCurrent();
  };
  $("#pf-del").onclick = () => {
    const n = $("#pf-saved").value;
    if (!n) return;
    const all = pfStore.get(PF_SAVED, {});
    delete all[n];
    pfStore.set(PF_SAVED, all);
    pfSavedList();
  };
  $("#pf-saved").onchange = (e) => {
    const p = pfStore.get(PF_SAVED, {})[e.target.value];
    if (!p) return;
    Object.assign(state.pf, { w: { ...p.w }, catw: { ...(p.catw || {}) }, reb: p.reb || "A", soglia: p.soglia || 5, sogliaTipo: p.sogliaTipo || "abs", proxy: pfMode(p.proxy), cap: p.cap || 0, name: e.target.value });
    renderPortfolio();
  };
  // ricerca fondi
  const inp = $("#pf-search"), box = $("#pf-results");
  const showRes = () => {
    const q = inp.value.trim().toLowerCase();
    const A = O.assets.filter((a) => !q || `${a.name} ${a.isin || ""} ${a.categoria || ""} ${a.bench?.name || ""}`.toLowerCase().includes(q));
    const cats = [...new Set(A.map((a) => a.categoria || "Altri"))];
    box.innerHTML = A.length ? cats.map((c) => `<div class="ss-res-cat">${esc(c)}</div>` + A.filter((a) => (a.categoria || "Altri") === c).map((a) => {
      const inPf = a.ticker in state.pf.w;
      return `<div class="ss-res ${inPf ? "in" : ""}" data-t="${esc(a.ticker)}"><span>${inPf ? "✓ " : ""}${esc(a.name)}</span><small>${esc(a.isin || "")}</small></div>`;
    }).join("")).join("") : `<div class="ss-res-cat">Nessun fondo trovato</div>`;
    box.classList.add("open");
  };
  inp.onfocus = showRes;
  inp.onclick = showRes; // telefono: dopo una scelta il campo resta attivo e il focus non scatta più
  inp.oninput = showRes;
  inp.onkeydown = (e) => { if (e.key === "Escape") { box.classList.remove("open"); inp.blur(); } };
  box.onmousedown = (e) => {
    const r = e.target.closest(".ss-res");
    if (!r || r.classList.contains("in")) return;
    e.preventDefault();
    const k = r.dataset.t, c = pfCatOf(k), tc = (state.pf.catw || {})[c];
    if (tc > 0) {
      // la categoria ha una quota: il nuovo fondo entra dentro la quota, alla pari con gli altri fondi della categoria
      const same = Object.keys(state.pf.w).filter((x) => pfCatOf(x) === c);
      const s = same.reduce((a, x) => a + (+state.pf.w[x] || 0), 0);
      state.pf.w[k] = same.length && s > 0 ? s / same.length : 1;
      pfFitCat(c, tc);
    } else {
      // categoria senza quota: il nuovo fondo prende una quota uguale; gli altri restano come sono
      const n = Object.keys(state.pf.w).length + 1;
      state.pf.w[k] = +(100 / n).toFixed(1);
    }
    pfList(); pfStale(); showRes();
  };
  document.addEventListener("mousedown", (e) => { if (!e.target.closest(".ss-search")) box.classList.remove("open"); });
  // sezioni apribili
  document.querySelectorAll("#page-portafoglio .ss-toggle").forEach((b) => {
    b.onclick = () => {
      const el = document.getElementById(b.dataset.box);
      const open = !el.classList.contains("open");
      el.classList.toggle("open", open);
      b.classList.toggle("open", open);
      b.innerHTML = (open ? "▼" : "▶") + b.innerHTML.slice(1);
      if (open) Object.values(charts).forEach((c) => c.resize());
    };
  });
  $("#pf-run").onclick = () => {
    pfSaveCurrent();
    pfUpdate();
    $("#pf-stale").textContent = "";
    state.pf.ran = true;
    setTimeout(() => $("#pf-body").scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };
  pfSavedList();
  pfList();
}

function pfStale() {
  pfSaveCurrent();
  if ($("#pf-body").style.display !== "none") $("#pf-stale").textContent = "Hai cambiato il portafoglio: premi Genera analisi per aggiornare i risultati.";
}

function pfSavedList() {
  const all = pfStore.get(PF_SAVED, {});
  const names = Object.keys(all).sort();
  $("#pf-saved").innerHTML = `<option value="">${names.length ? "Portafogli salvati…" : "Nessun portafoglio salvato"}</option>` +
    names.map((n) => `<option ${n === state.pf.name ? "selected" : ""}>${esc(n)}</option>`).join("");
}

function pfFirst(t) {
  const W = D.overview.weekly, s = W.p[t];
  if (!s) return null;
  const i = s.findIndex(isNum);
  return i < 0 ? null : W.dates[i];
}

// accumulazione o distribuzione (con la frequenza della cedola), da fondi.classi in config.yaml
function classeTxt(a) {
  const c = a.classe || {};
  if (c.tipo === "Acc") return "Accumulazione";
  if (c.tipo === "Dis") return "Distribuzione" + (c.cedola ? ` (cedola ${c.cedola})` : "");
  return c.tipo || "";
}

// schede dei fondi scelti, come in SmartSimulation
function pfList() {
  const O = D.overview;
  const ks = Object.keys(state.pf.w);
  const el = $("#pf-list");
  if (!ks.length) {
    el.innerHTML = `<div class="ss-empty">Nessun fondo nel portafoglio. Cerca un fondo qui sopra e cliccalo per aggiungerlo, oppure premi <b>Esempio</b>.</div>`;
  } else {
    el.innerHTML = ks.map((k, i) => {
      const a = O.assets.find((x) => x.ticker === k) || { name: k };
      const col = PF_COLORS[i % PF_COLORS.length], cc = PF_CAT_COLOR[a.categoria] || "#64748b";
      const f = pfFirst(k);
      return `<div class="ss-card">
        <div class="ss-idx" style="color:${col}">${i + 1}</div>
        <div style="min-width:0"><div class="ss-name"><b title="${esc(a.name)}">${esc(a.name)}</b><span class="ss-badge" style="color:${cc};border-color:${cc}">${esc(a.categoria || "")}</span></div>
          <div class="ss-meta">${esc(a.isin || "")}${a.classe ? ` · <b>${esc(classeTxt(a))}</b>` : ""}${f ? ` · dati dal ${f.slice(0, 4)}` : ""} · bench ${esc(a.bench?.name || "")}</div>
          ${a.classe?.nota ? `<div class="ss-meta" style="color:var(--warn)" title="${esc(a.classe.nota)}">⚠ Valore quota senza cedole: rendimenti sottostimati</div>` : ""}</div>
        <div class="ss-wgrp"><label class="ss-w">Peso % <input class="ss-in" type="number" min="0" max="100" step="0.5" data-t="${esc(k)}" value="${state.pf.w[k] || 0}"></label>
          ${state.pf.cap > 0 ? `<label class="ss-w">Importo € <input class="ss-in ss-eur" type="text" inputmode="numeric" data-e="${esc(k)}" value="${pfEur((state.pf.w[k] || 0) / 100 * state.pf.cap)}"></label>` : ""}</div>
        <button class="ss-x" data-x="${esc(k)}" title="Togli dal portafoglio">✕</button>
      </div>`;
    }).join("");
  }
  el.oninput = (e) => {
    const t = e.target.dataset.t, te = e.target.dataset.e;
    const card = e.target.closest(".ss-card");
    if (te) {
      // importo in euro → peso in percentuale sul patrimonio da collocare
      const eur = pfParseEur(e.target.value);
      state.pf.w[te] = isFinite(eur) && eur > 0 ? +(eur / state.pf.cap * 100).toFixed(2) : 0;
      const pin = card?.querySelector("input[data-t]");
      if (pin) pin.value = state.pf.w[te];
    } else if (t) {
      const v = parseFloat(String(e.target.value).replace(",", "."));
      state.pf.w[t] = isFinite(v) && v > 0 ? v : 0;
      const ein = card?.querySelector("input[data-e]");
      if (ein) ein.value = pfEur(state.pf.w[t] / 100 * state.pf.cap);
    } else return;
    pfSyncCat(); pfCatw(); pfBar(); pfStale();
  };
  // a fine digitazione riscrivo l'importo con i separatori delle migliaia
  el.onchange = (e) => { if (e.target.dataset.e) e.target.value = pfEur(pfParseEur(e.target.value)); };
  el.onclick = (e) => {
    const x = e.target.closest(".ss-x");
    if (!x) return;
    const c = pfCatOf(x.dataset.x), tc = (state.pf.catw || {})[c];
    delete state.pf.w[x.dataset.x];
    // se la categoria ha altri fondi, si ridividono la sua quota
    if (tc > 0) pfFitCat(c, tc);
    pfList(); pfStale();
  };
  pfSyncCat(); pfCatw();
  pfBar();
}

// importi in euro: "100.000" ↔ 100000
function pfParseEur(x) {
  const s = String(x || "").replace(/[€\s]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const v = parseFloat(s);
  return isFinite(v) ? v : NaN;
}
function pfEur(x) { return isNum(x) ? Math.round(x).toLocaleString("it-IT") : ""; }

function pfBar() {
  const O = D.overview;
  const ks = Object.keys(state.pf.w);
  const tot = ks.reduce((s, k) => s + (state.pf.w[k] || 0), 0);
  $("#pf-bar").innerHTML = ks.map((k, i) => {
    const w = tot ? (state.pf.w[k] || 0) / Math.max(tot, 100) * 100 : 0;
    const a = O.assets.find((x) => x.ticker === k) || { name: k };
    return `<div style="width:${w}%;background:${PF_COLORS[i % PF_COLORS.length]}" title="${esc(a.name)}: ${num(state.pf.w[k] || 0, 1)}%"></div>`;
  }).join("");
  const by = {};
  ks.forEach((k) => { const a = O.assets.find((x) => x.ticker === k) || {}; by[a.categoria || "Altri"] = (by[a.categoria || "Altri"] || 0) + (state.pf.w[k] || 0); });
  const ok = Math.abs(tot - 100) < 0.05;
  const cap = state.pf.cap > 0 ? state.pf.cap : 0;
  const left = cap ? cap * (1 - tot / 100) : 0;
  $("#pf-cats").innerHTML = ks.length ? `<span class="${ok ? "" : "warn"}">Totale <b>${num(tot, 1)}%</b>${cap ? ` · <b>${pfEur(cap * tot / 100)} €</b> su ${pfEur(cap)} €` : ""}${ok ? "" : cap && left > 0 ? ` · da collocare ancora <b>${pfEur(left)} €</b>` : cap && left < 0 ? ` · oltre il patrimonio di <b>${pfEur(-left)} €</b>` : " · nei calcoli i pesi vengono riportati a 100%"}</span>` +
    Object.entries(by).filter(([, v]) => v > 0).map(([c, v]) => `<span><span style="color:${PF_CAT_COLOR[c] || "#64748b"}">●</span> ${esc(c)} <b>${num(tot ? v * 100 / tot : 0, 1)}%</b>${cap ? ` · ${pfEur(cap * v / 100)} €` : ""}</span>`).join("") : "";
  $("#pf-run").disabled = !(tot > 0);
}

/* --- calcoli */
// serie di prezzo di un fondo; con proxy=true, prima del lancio si allunga con lo storico simulato del fondo
// (se c'è, vedi simOf) e poi con i rendimenti del benchmark
function pfSeries(t, proxy) {
  const W = D.overview.weekly;
  const s = (W.p[t] || []).slice();
  let f = s.findIndex(isNum);
  const real = f;
  let simFrom = null;
  if (proxy && proxy !== "no" && f > 0) {
    const ext = (b) => {
      for (let k = f - 1; k >= 0; k--) {
        if (isNum(b[k]) && isNum(b[k + 1]) && b[k + 1] > 0) { s[k] = s[k + 1] * b[k] / b[k + 1]; f = k; } else break;
      }
    };
    const SIM = simOf(t), sp = SIM && W.p[SIM.ticker];
    if (sp && proxy !== "bm") { ext(sp); if (f < real) simFrom = f; }
    const bt = benchOf(t).ticker, b = W.p[bt];
    if (b && bt !== t) ext(b);
  }
  // riempio i buchi interni con l'ultimo prezzo noto
  for (let k = f + 1; k < s.length; k++) if (!isNum(s[k]) && isNum(s[k - 1])) s[k] = s[k - 1];
  return { s, start: f, real, simFrom };
}

function pfRebal(d0, d1, reb) {
  if (reb === "N" || reb === "B") return false;
  const m0 = +d0.slice(5, 7), m1 = +d1.slice(5, 7);
  if (m0 === m1) return false;
  if (reb === "M") return true;
  if (reb === "T") return Math.floor((m0 - 1) / 3) !== Math.floor((m1 - 1) / 3);
  if (reb === "S") return Math.floor((m0 - 1) / 6) !== Math.floor((m1 - 1) / 6);
  return d0.slice(0, 4) !== d1.slice(0, 4);
}

// valore del portafoglio (base 100) con ribilanciamento ai pesi obiettivo
function pfSimulate(series, w, start, reb) {
  const dates = D.overview.weekly.dates, N = dates.length;
  const nav = new Array(N).fill(null);
  if (start == null || start >= N) return nav;
  let units = series.map((s, i) => (w[i] * 100) / s[start]);
  nav[start] = 100;
  for (let t = start + 1; t < N; t++) {
    let v = 0;
    for (let i = 0; i < series.length; i++) v += units[i] * series[i][t];
    nav[t] = v;
    let go = pfRebal(dates[t], dates[t + 1] || dates[t], reb);
    // a soglia: controllo settimanale dello scostamento di ogni fondo dal suo peso obiettivo (in punti %)
    if (reb === "B" && v > 0) {
      const th = (state.pf.soglia || 5) / 100, rel = state.pf.sogliaTipo === "rel";
      go = series.some((s, i) => Math.abs((units[i] * s[t]) / v - w[i]) > (rel ? th * w[i] : th));
    }
    if (go) { units = series.map((s, i) => (w[i] * v) / s[t]); (nav.rebAt = nav.rebAt || []).push(t); }
  }
  return nav;
}

function pfBuild() {
  const O = D.overview, W = O.weekly;
  const A = pfAssets().filter((a) => (state.pf.w[a.ticker] || 0) > 0 && W.p[a.ticker]);
  if (!A.length) return null;
  const tot = A.reduce((s, a) => s + state.pf.w[a.ticker], 0);
  const w = A.map((a) => state.pf.w[a.ticker] / tot);
  const fs = A.map((a) => pfSeries(a.ticker, state.pf.proxy));
  const start = Math.max(...fs.map((x) => x.start));
  const nav = pfSimulate(fs.map((x) => x.s), w, start, state.pf.reb);
  // stesso portafoglio fatto con gli ETF benchmark
  const bs = A.map((a) => pfSeries(benchOf(a.ticker).ticker, false));
  const bstart = Math.max(...bs.map((x) => x.start));
  const bnav = bs.every((x) => x.start >= 0) ? pfSimulate(bs.map((x) => x.s), w, bstart, state.pf.reb) : new Array(W.dates.length).fill(null);
  const mk = pfSeries(O.mercato?.ticker, false);
  const mnav = mk.start >= 0 ? mk.s.map((v, i) => (i >= mk.start ? v : null)) : new Array(W.dates.length).fill(null);
  return { A, w, fs, start, nav, bnav, mnav, realAll: Math.max(...fs.map((x) => x.real)) };
}

const pfRets = (v, i0, i1) => {
  const r = [];
  for (let i = i0 + 1; i <= i1; i++) r.push(isNum(v[i]) && isNum(v[i - 1]) ? v[i] / v[i - 1] - 1 : null);
  return r;
};
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const cov = (a, b) => { const ma = mean(a), mb = mean(b); return a.reduce((s, x, i) => s + (x - ma) * (b[i] - mb), 0) / (a.length - 1); };
const sd = (a) => Math.sqrt(cov(a, a));

function pfMonthly(v, i0, i1) {
  const dates = D.overview.weekly.dates, out = [];
  let last = null;
  for (let i = i0; i <= i1; i++) {
    const endOfMonth = i === i1 || dates[i + 1].slice(0, 7) !== dates[i].slice(0, 7);
    if (endOfMonth && isNum(v[i])) { if (last != null) out.push({ m: dates[i].slice(0, 7), r: v[i] / last - 1 }); last = v[i]; }
  }
  return out;
}

// perdite, recupero e tempo sott'acqua su settimane (per il confronto con l'azionario globale)
function pfUnderwater(v, i0, i1) {
  let pk = -Infinity, n = 0, under = 0, run = 0, longest = 0, sq = 0;
  for (let i = i0; i <= i1; i++) {
    if (!isNum(v[i])) continue;
    pk = Math.max(pk, v[i]);
    const dd = v[i] / pk - 1;
    n++; sq += dd * dd;
    if (dd < -1e-9) { under++; run++; longest = Math.max(longest, run); } else run = 0;
  }
  // recupero più lungo: dal minimo di ogni discesa al ritorno sul massimo precedente
  let p2 = -Infinity, tr = null, trv = Infinity, recMax = 0, recOpen = null;
  for (let i = i0; i <= i1; i++) {
    if (!isNum(v[i])) continue;
    if (v[i] >= p2) { if (tr != null) recMax = Math.max(recMax, i - tr); p2 = v[i]; tr = null; trv = Infinity; }
    else if (v[i] < trv) { trv = v[i]; tr = i; }
  }
  if (tr != null) recOpen = i1 - tr;
  const d = pfDrawdown(v, i0, i1);
  return { ...d, uw: n ? under / n : null, longest, cur_run: run, longest_open: run > 0 && run >= longest, rec_max: recMax, rec_open: recOpen, ulcer: n ? Math.sqrt(sq / n) : null };
}

function pfUwTable(P, i0, i1) {
  const m = P.mnav, dates = D.overview.weekly.dates;
  let j0 = i0;
  while (j0 <= i1 && !isNum(m[j0])) j0++;
  if (j0 > i1 - 52) return "";
  const a = pfUnderwater(P.nav, j0, i1), b = pfUnderwater(m, j0, i1);
  const wk = (n) => (n == null ? "non ancora" : n < 9 ? `${n} sett.` : n < 104 ? `${Math.round(n / 4.35)} mesi` : `${num(n / 52, 1)} anni`);
  const better = (x, y, low = true) => (isNum(x) && isNum(y) ? ((low ? x < y : x > y) ? "pos" : x === y ? "" : "neg") : "");
  // recupero più lungo: se la discesa ancora aperta dura già di più, conta quella
  const recL = (x) => (x.rec_open != null && x.rec_open > x.rec_max ? x.rec_open : x.rec_max);
  const recT = (x) => (x.rec_open != null && x.rec_open > x.rec_max ? `${wk(x.rec_open)}, non ancora recuperato` : wk(x.rec_max));
  const uwT = (x) => wk(x.longest) + (x.longest_open ? ", ancora sotto" : "");
  const rows = [
    ["Perdita massima", pct(a.mdd), pct(b.mdd), better(-a.mdd, -b.mdd)],
    ["Recupero più lungo", recT(a), recT(b), better(recL(a), recL(b))],
    ["Tratto più lungo sott'acqua", uwT(a), uwT(b), better(a.longest, b.longest)],
    ["Quota di tempo sott'acqua", pct(a.uw, 0, false), pct(b.uw, 0, false), better(a.uw, b.uw)],
    ["Ulcer index", pct(a.ulcer, 1, false), pct(b.ulcer, 1, false), better(a.ulcer, b.ulcer)],
  ];
  const MK = D.overview.mercato?.name || "Azionario globale";
  const la = a.longest, lb = b.longest;
  const msg = (la < lb ? `Nel periodo peggiore il portafoglio è rimasto sotto il massimo precedente per ${wk(la)}, contro ${wk(lb)} dell'azionario globale. ` : la > lb ? `Il portafoglio è rimasto sotto il massimo precedente più a lungo dell'azionario globale (${wk(la)} contro ${wk(lb)}). ` : "") +
    (recL(a) !== recL(b) ? `Dal punto più basso, il recupero più lungo è stato di ${recT(a)}, contro ${recT(b)} dell'azionario.` : "");
  return `<div style="margin-top:14px"><div class="kicker" style="font-size:11px">Perdite e recupero rispetto a ${esc(MK)}${j0 > i0 ? ` (dal ${dates[j0]})` : ""}</div>
    <div class="sub" style="margin-top:6px;line-height:1.6">${msg}</div>
    <div class="tbl-wrap" style="margin-top:8px"><table class="t t-wrap" style="min-width:0"><thead><tr><th>Misura</th><th>Portafoglio</th><th>${esc(MK)}</th></tr></thead><tbody>` +
    rows.map(([t, x, y, c]) => `<tr><td>${t}</td><td class="n ${c}">${x}</td><td class="n">${y}</td></tr>`).join("") +
    `</tbody></table></div><div class="note">Stesso periodo per entrambi, su prezzi settimanali. Verde = il portafoglio fa meglio dell'azionario globale. Sott'acqua = sotto il massimo raggiunto in precedenza, dal massimo fino al ritorno sopra. Recupero = dal punto più basso al ritorno sul massimo precedente; si prende la discesa che ha richiesto più tempo.</div></div>`;
}

function pfDrawdown(v, i0, i1) {
  const dates = D.overview.weekly.dates;
  let pk = -Infinity, pki = i0, mdd = 0, pkm = i0, trm = i0;
  for (let i = i0; i <= i1; i++) {
    if (!isNum(v[i])) continue;
    if (v[i] > pk) { pk = v[i]; pki = i; }
    const dd = v[i] / pk - 1;
    if (dd < mdd) { mdd = dd; pkm = pki; trm = i; }
  }
  let rec = null;
  for (let i = trm; i <= i1; i++) if (v[i] >= v[pkm]) { rec = i - trm; break; }
  return { mdd, peak: dates[pkm], trough: dates[trm], rec };
}

// metriche del periodo [i0, i1] della serie v; m = mercato, b = portafoglio benchmark
function pfMetrics(v, i0, i1, m, b) {
  const W = D.overview.weekly, dates = W.dates;
  const yrs = (new Date(dates[i1]) - new Date(dates[i0])) / (365.25 * 864e5);
  if (yrs < 0.4) return null;
  const r = pfRets(v, i0, i1).filter(isNum);
  const rf = W.rf ? W.rf.slice(i0, i1 + 1).filter(isNum) : [];
  const rfa = rf.length ? mean(rf) / 100 : 0;
  const rfw = Math.pow(1 + rfa, 1 / 52) - 1;
  const cagr = Math.pow(v[i1] / v[i0], 1 / yrs) - 1;
  const vol = sd(r) * Math.sqrt(52);
  const down = Math.sqrt(mean(r.map((x) => Math.min(x - rfw, 0) ** 2))) * Math.sqrt(52);
  const dd = pfDrawdown(v, i0, i1);
  const mo = pfMonthly(v, i0, i1);
  const mr = mo.map((x) => x.r).sort((a, b) => a - b);
  const q = mr.length ? mr[Math.floor(0.05 * (mr.length - 1))] : null;
  const tail = mr.filter((x) => x <= q);
  let worst12 = null;
  for (let k = 11; k < mo.length; k++) {
    const x = mo.slice(k - 11, k + 1).reduce((s, y) => s * (1 + y.r), 1) - 1;
    if (worst12 == null || x < worst12.r) worst12 = { r: x, to: mo[k].m };
  }
  const out = {
    yrs, cagr, vol, sharpe: vol > 0 ? (cagr - rfa) / vol : null, sortino: down > 0 ? (cagr - rfa) / down : null,
    calmar: dd.mdd < 0 ? cagr / -dd.mdd : null, ...dd, rfa,
    var95: q, cvar95: tail.length ? mean(tail) : null, worstM: mr[0], bestM: mr[mr.length - 1],
    posM: mr.length ? mr.filter((x) => x > 0).length / mr.length : null, worst12,
    cur: v[i1] / Math.max(...v.slice(i0, i1 + 1).filter(isNum)) - 1,
  };
  const vs = (ref) => {
    const j0 = Math.max(i0, ref.findIndex(isNum));
    if (j0 < 0 || j0 >= i1 - 20) return null;
    const ra = pfRets(v, j0, i1), rb = pfRets(ref, j0, i1);
    const idx = ra.map((x, i) => (isNum(x) && isNum(rb[i]) ? i : -1)).filter((i) => i >= 0);
    const a = idx.map((i) => ra[i]), bb = idx.map((i) => rb[i]);
    const ma = pfMonthly(v, j0, i1), mb = pfMonthly(ref, j0, i1);
    const mm = ma.map((x, i) => [x.r, mb[i]?.r]).filter(([x, y]) => isNum(x) && isNum(y));
    const up = mm.filter(([, y]) => y > 0), dn = mm.filter(([, y]) => y < 0);
    const yb = (new Date(dates[i1]) - new Date(dates[j0])) / (365.25 * 864e5);
    const te = sd(a.map((x, i) => x - bb[i])) * Math.sqrt(52);
    const ca = Math.pow(v[i1] / v[j0], 1 / yb) - 1, cb = Math.pow(ref[i1] / ref[j0], 1 / yb) - 1;
    return {
      from: dates[j0], beta: cov(a, bb) / cov(bb, bb), corr: cov(a, bb) / (sd(a) * sd(bb)), te, ca, cb, ex: ca - cb,
      ir: te > 0 ? (ca - cb) / te : null,
      upc: up.length ? mean(up.map((x) => x[0])) / mean(up.map((x) => x[1])) : null,
      dnc: dn.length ? mean(dn.map((x) => x[0])) / mean(dn.map((x) => x[1])) : null,
    };
  };
  out.mkt = m ? vs(m) : null;
  out.bench = b ? vs(b) : null;
  return out;
}

// inversa di una matrice (Gauss-Jordan); null se singolare
function matInv(M) {
  const n = M.length, a = M.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-10) return null;
    [a[c], a[p]] = [a[p], a[c]];
    const d = a[c][c];
    for (let j = 0; j < 2 * n; j++) a[c][j] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = a[r][c]; for (let j = 0; j < 2 * n; j++) a[r][j] -= f * a[c][j]; }
  }
  return a.map((r) => r.slice(n));
}

function pfPeriodStart(P) {
  const dates = D.overview.weekly.dates;
  if (state.pf.period === "MAX") return P.start;
  const ps = periodStart(dates, state.pf.period);
  const i = dates.findIndex((d) => d >= ps);
  return Math.max(P.start, i);
}

/* --- disegno */
function pfUpdate() {
  pfSaveCurrent();
  const O = D.overview, W = O.weekly, dates = W.dates;
  const P = pfBuild();
  const body = $("#pf-body");
  if (!P || P.start < 0) {
    body.style.display = "none";
    $("#pf-sub").textContent = "Inserisci almeno un peso per vedere i risultati.";
    return;
  }
  body.style.display = "";
  const i1 = dates.length - 1;
  const i0 = pfPeriodStart(P);
  const late = P.A.filter((a, k) => P.fs[k].real > P.start && P.fs[k].simFrom == null);
  const lateSim = P.A.filter((a, k) => P.fs[k].real > P.start && P.fs[k].simFrom != null);
  $("#pf-sub").innerHTML = `${P.A.length} fondi · dati comuni dal <b>${dates[P.start]}</b>` +
    (late.length ? ` · prima del lancio, al posto di ${late.map((a) => esc(a.name)).join(", ")} c'è il suo benchmark (fino al ${dates[P.realAll]})` : "") +
    (lateSim.length ? ` · <span class="warn">dato simulato</span> prima del lancio di ${lateSim.map((a) => `${esc(a.name)} (fino al ${esc(simOf(a.ticker).dal)}, con ${simLabel(simOf(a.ticker))})`).join(", ")}` : "") +
    (state.pf.proxy !== "no" ? "" : " · senza allungamento: il periodo parte dal fondo più giovane");
  const nReb = (P.nav.rebAt || []).filter((k) => k >= i0 && k <= i1).length;
  const yrsP = (new Date(dates[i1]) - new Date(dates[i0])) / 3.15576e10;
  $("#pf-period-sub").textContent = (i0 > P.start || state.pf.period === "MAX" ? `${dates[i0]} → ${dates[i1]}` : `storico più corto del periodo: dal ${dates[i0]}`) +
    (state.pf.reb !== "N" ? ` · ${nReb} ribilanciamenti${yrsP > 0.5 ? ` (${num(nReb / yrsP, 1)} l'anno)` : ""}${state.pf.reb === "B" ? `, soglia ${num(state.pf.soglia || 5, 1)} ${state.pf.sogliaTipo === "rel" ? "% del peso" : "punti"}` : ""}` : "");

  const S = pfMetrics(P.nav, i0, i1, P.mnav, P.bnav);
  if (!S) { $("#pf-kpi").innerHTML = `<div class="empty">Periodo troppo corto.</div>`; return; }
  const MK = O.mercato || { name: "azionario globale" };
  const wk = (n) => (n == null ? "non ancora" : n < 9 ? `${n} sett.` : `${Math.round(n / 4.35)} mesi`);
  $("#pf-kpi").innerHTML = [
    ["Rendimento annuo", `<span class="${cls(S.cagr)}">${pct(S.cagr)}</span>`, S.bench ? `benchmark ${pct(S.bench.cb)} · extra ${pct(S.bench.ex)}` : ""],
    ["Volatilità", pct(S.vol, 1, false), `Sharpe ${num(S.sharpe)}`],
    ["Perdita massima", `<span class="neg">${pct(S.mdd)}</span>`, `${S.peak} → ${S.trough}`],
    ["Recupero", wk(S.rec), "dal minimo al massimo precedente"],
    ["Cattura dei ribassi", num(S.mkt?.dnc), `rispetto a ${MK.name}`],
    ["Correlazione", num(S.mkt?.corr), `con ${MK.name} · beta ${num(S.mkt?.beta)}`],
  ].map(([t, v, s2]) => `<div class="tile"><div class="t">${t}</div><div class="v">${v}</div><div class="s">${esc(s2)}</div></div>`).join("");

  pfChart(P, i0, i1);
  pfStress(P);
  pfCorrVif(P, i0, i1);
  pfRisk(S, P, i0, i1);
  pfYears(P, i0, i1);
  pfOptForm(P);
  $("#pf-opt-out").innerHTML = "";
}

function pfChart(P, i0, i1) {
  const O = D.overview, dates = O.weekly.dates;
  // di base solo il portafoglio; ETF benchmark e azionario globale si aggiungono con le caselle sopra il grafico
  const mName = O.mercato?.name || "Azionario globale";
  $("#pf-show-m-name").textContent = mName;
  $("#pf-show-b").checked = !!state.pf.showB;
  $("#pf-show-m").checked = !!state.pf.showM;
  $("#pf-show-b").onchange = (e) => { state.pf.showB = e.target.checked; pfSaveCurrent(); pfChart(P, i0, i1); };
  $("#pf-show-m").onchange = (e) => { state.pf.showM = e.target.checked; pfSaveCurrent(); pfChart(P, i0, i1); };
  const colB = C.s2, colM = C.gray;
  const base = P.nav[i0];
  const line = (v, ref) => {
    const j0 = Math.max(i0, v.findIndex(isNum));
    if (j0 < 0) return [];
    const k = (ref[j0] / base) * 100 / v[j0];
    const out = [];
    for (let i = j0; i <= i1; i++) if (isNum(v[i])) out.push([dates[i], +(v[i] * k).toFixed(2)]);
    return out;
  };
  const pnav = line(P.nav, P.nav);
  const series = [
    { name: "Portafoglio", type: "line", data: pnav, showSymbol: false, lineStyle: { width: 2.2, color: C.s1 }, itemStyle: { color: C.s1 } },
    ...(state.pf.showB ? [{ name: "Stessi pesi sugli ETF benchmark", type: "line", data: line(P.bnav, P.nav), showSymbol: false, lineStyle: { width: 1.5, color: colB }, itemStyle: { color: colB } }] : []),
    ...(state.pf.showM ? [{ name: mName, type: "line", data: line(P.mnav, P.nav), showSymbol: false, lineStyle: { width: 1.2, color: colM, type: "dashed" }, itemStyle: { color: colM } }] : []),
  ];
  if (state.pf.proxy !== "no" && P.realAll > i0) {
    series[0].markArea = { silent: true, itemStyle: { color: "rgba(250,178,25,.07)" }, label: { color: C.muted, fontSize: 11, position: "insideTop" },
      data: [[{ name: "in parte stimato (benchmark o dato simulato)", xAxis: dates[i0] }, { xAxis: dates[P.realAll] }]] };
  }
  $("#pf-chart-sub").textContent = "Base 100 all'inizio del periodo." + (state.pf.showB || state.pf.showM ? " Le linee di confronto partono dal livello del portafoglio quando i loro dati iniziano." : "");
  chart("pf-chart").setOption({
    animation: false, grid: { left: 50, right: 20, top: 40, bottom: 30 },
    legend: { top: 0, textStyle: { color: C.text2 }, itemWidth: 14, itemHeight: 8 },
    tooltip: { ...tooltipBase, trigger: "axis", valueFormatter: (v) => num(v, 1) },
    xAxis: { ...baseAxis, type: "time" }, yAxis: { ...baseAxis, type: "value", scale: true }, series,
  }, true);
  const dd = (v) => {
    let pk = -Infinity; const out = [];
    for (let i = i0; i <= i1; i++) if (isNum(v[i])) { pk = Math.max(pk, v[i]); out.push([dates[i], +((v[i] / pk - 1) * 100).toFixed(2)]); }
    return out;
  };
  chart("pf-dd").setOption({
    animation: false, grid: { left: 50, right: 20, top: 48, bottom: 30 },
    title: { text: "Perdita dal massimo", textStyle: { color: C.text2, fontSize: 12, fontWeight: 600 }, left: 0, top: 0 },
    legend: { top: 20, left: 0, itemWidth: 14, itemHeight: 3, textStyle: { color: C.text2, fontSize: 11 } },
    tooltip: { ...tooltipBase, trigger: "axis", valueFormatter: (v) => (isNum(v) ? `${v.toFixed(1)}%` : "—") },
    xAxis: { ...baseAxis, type: "time" }, yAxis: { ...baseAxis, type: "value", max: 0, axisLabel: { color: C.muted, formatter: "{value}%" } },
    series: [
      { name: "Portafoglio", type: "line", data: dd(P.nav), showSymbol: false, lineStyle: { width: 1.5, color: C.s1 }, areaStyle: { color: "rgba(57,135,229,.18)" }, itemStyle: { color: C.s1 } },
      ...(state.pf.showB ? [{ name: "Stessi pesi sugli ETF benchmark", type: "line", data: dd(P.bnav), showSymbol: false, lineStyle: { width: 1.5, color: colB }, itemStyle: { color: colB }, z: 3 }] : []),
      ...(state.pf.showM ? [{ name: mName, type: "line", data: dd(P.mnav), showSymbol: false, lineStyle: { width: 1.2, color: colM, type: "dashed" }, itemStyle: { color: colM }, z: 3 }] : []),
    ],
  }, true);
}

// crisi storiche sulla serie settimanale: dal valore all'inizio della crisi alla fine
function pfStressOne(v, e) {
  const dates = D.overview.weekly.dates;
  let b = -1;
  for (let i = 0; i < dates.length && dates[i] <= e.start; i++) b = i;
  if (b < 0 || !isNum(v[b])) return null;
  const base = v[b];
  let e1 = b, tr = b, mn = base, pk = base, mdd = 0;
  for (let i = b + 1; i < dates.length && dates[i] <= e.end; i++) {
    if (!isNum(v[i])) continue;
    e1 = i;
    if (v[i] < mn) { mn = v[i]; tr = i; }
    pk = Math.max(pk, v[i]); mdd = Math.min(mdd, v[i] / pk - 1);
  }
  if (e1 === b) e1 = Math.min(b + 1, dates.length - 1);
  let rec = null;
  if (mn >= base) rec = 0; else for (let i = tr; i < dates.length; i++) if (v[i] >= base) { rec = i - tr; break; }
  return { ret: v[e1] / base - 1, mdd, rec };
}

function pfStress(P) {
  const O = D.overview, ev = O.stress_events;
  const rows = [["Portafoglio", P.nav, true], ["Stessi pesi sugli ETF benchmark", P.bnav], [O.mercato?.name || "Azionario globale", P.mnav]];
  const cell = (s) => (!s ? `<td class="n" style="color:var(--muted)">n/d</td>` :
    `<td class="n"><span class="cell-heat" style="background:${heat(s.ret, 0.3)}">${pct(s.ret)}</span>
      <div style="font-size:11px;color:var(--muted);margin-top:3px">(${pct(s.mdd)}) · ${s.rec == null ? "—" : s.rec + " sett."}</div></td>`);
  $("#pf-stress").innerHTML = `<thead><tr><th></th>${ev.map((e) => `<th title="${e.start} → ${e.end}">${esc(e.name)}</th>`).join("")}</tr></thead><tbody>` +
    rows.map(([n, v, sel]) => `<tr class="${sel ? "sel" : ""}"><td><span class="nm">${esc(n)}</span></td>${ev.map((e) => cell(pfStressOne(v, e))).join("")}</tr>`).join("") + "</tbody>";
  const dates = O.weekly.dates;
  const notes = ev.map((e) => {
    const est = P.A.filter((a, k) => P.fs[k].real >= 0 && dates[P.fs[k].real] > e.start).map((a) => a.name);
    return est.length && pfStressOne(P.nav, e) ? `<b>${esc(e.name)}</b>: stimato con il benchmark per ${est.map(esc).join(", ")}` : "";
  }).filter(Boolean);
  $("#pf-stress-note").innerHTML = (notes.length ? notes.join(" · ") + ". " : "") + "n/d = il portafoglio (o il confronto) non ha dati all'inizio della crisi. Le date sono settimanali: crolli molto rapidi (COVID, febbraio 2018) risultano un po' attenuati.";
}

function pfCorrVif(P, i0, i1) {
  const n = P.A.length, names = P.A.map((a) => a.name);
  const R = P.fs.map((x) => pfRets(x.s, i0, i1));
  const ok = R[0].map((_, t) => R.every((r) => isNum(r[t])));
  const X = R.map((r) => r.filter((_, t) => ok[t]));
  const Sg = X.map((a) => X.map((b) => cov(a, b)));
  const Cr = Sg.map((r, i) => r.map((v, j) => v / Math.sqrt(Sg[i][i] * Sg[j][j])));
  const data = [];
  Cr.forEach((r, i) => r.forEach((v, j) => data.push([j, i, +v.toFixed(2)])));
  const el = document.getElementById("pf-corr");
  const big = el.clientWidth > 560 && n <= 14;
  chart("pf-corr").setOption({
    animation: false, grid: { left: big ? 150 : 100, right: 10, top: 10, bottom: big ? 110 : 90 },
    tooltip: { ...tooltipBase, formatter: (p) => `${esc(names[p.value[1]])} × ${esc(names[p.value[0]])}<br><b>${p.value[2].toFixed(2)}</b>` },
    xAxis: { type: "category", data: names, axisLabel: { color: C.text2, rotate: 40, fontSize: 10, width: 140, overflow: "truncate" }, axisLine: { show: false }, axisTick: { show: false } },
    yAxis: { type: "category", data: names, inverse: true, axisLabel: { color: C.text2, fontSize: 10, width: big ? 140 : 95, overflow: "truncate" }, axisLine: { show: false }, axisTick: { show: false } },
    visualMap: { show: false, min: -1, max: 1, inRange: { color: ["#1f5fae", "#3987e5", "#2a3348", "#e66767", "#b33a3a"] } },
    series: [{ type: "heatmap", data, itemStyle: { borderColor: "#0e1628", borderWidth: 2, borderRadius: 4 },
      label: { show: big, color: "#eef2f8", fontSize: 10, formatter: (p) => p.value[2].toFixed(2) } }],
  }, true);

  // VIF = diagonale dell'inversa della matrice di correlazione; contributo al rischio = w·(Σw) / w'Σw
  const inv = n > 1 ? matInv(Cr) : null;
  const Sw = Sg.map((r) => r.reduce((s, v, j) => s + v * P.w[j], 0));
  const varP = P.w.reduce((s, x, i) => s + x * Sw[i], 0);
  const volI = Sg.map((r, i) => Math.sqrt(r[i] * 52));
  const dr = P.w.reduce((s, x, i) => s + x * volI[i], 0) / Math.sqrt(varP * 52);
  const rows = P.A.map((a, i) => ({ a, w: P.w[i], vif: n > 1 ? (inv ? inv[i][i] : Infinity) : 1, rc: P.w[i] * Sw[i] / varP, vol: volI[i] }));
  const vtag = (v) => (!isFinite(v) ? `<span class="neg">ridondante</span>` : v > 10 ? `<span class="neg">${num(v, 1)}</span>` : v > 5 ? `<span style="color:var(--warn)">${num(v, 1)}</span>` : num(v, 1));
  $("#pf-vif").innerHTML = `<thead><tr><th>Fondo</th><th>Peso</th><th>Quota rischio</th><th>Vol.</th><th>VIF</th></tr></thead><tbody>` +
    rows.map((r) => `<tr><td><span class="nm" style="font-size:12.5px">${esc(r.a.name)}</span></td><td class="n">${pct(r.w, 1, false)}</td>
      <td class="n"><span class="cell-heat" style="background:${heat(r.w - r.rc, 0.15)}">${pct(r.rc, 1, false)}</span></td>
      <td class="n">${pct(r.vol, 1, false)}</td><td class="n">${vtag(r.vif)}</td></tr>`).join("") +
    `</tbody>`;
  const nb = n > 1 ? enb(Sg, P.w) : 1;
  $("#pf-vif-note").innerHTML = `Rapporto di diversificazione <b style="color:var(--text)">${num(dr)}</b>: media pesata delle volatilità dei fondi divisa per la volatilità del portafoglio (1 = nessuna diversificazione; più è alto, meglio i fondi si compensano). ` +
    `Scommesse effettive (ENB, Meucci) <b style="color:var(--text)">${num(nb, 1)}</b> su ${n} fondi: quante fonti di rischio davvero indipendenti ci sono (1 = tutto il rischio viene da un solo fattore). Verde = il fondo pesa sul rischio meno della sua quota, rosso = di più.`;
}

function pfRisk(S, P, i0, i1) {
  const MK = D.overview.mercato || { name: "azionario globale" };
  $("#pf-risk-sub").textContent = `Periodo ${D.overview.weekly.dates[i0]} → ${D.overview.weekly.dates[i1]} (${num(S.yrs, 1)} anni). Tasso privo di rischio medio ${pct(S.rfa, 2, false)} (€STR).`;
  const tile = (t, v, s, c = "") => `<div class="tile"><div class="t">${t}</div><div class="v ${c}">${v}</div><div class="s">${s}</div></div>`;
  const group = (t, x) => `<div style="margin-top:14px"><div class="kicker" style="font-size:11px">${t}</div><div class="tiles" style="margin-top:8px">${x}</div></div>`;
  const wk = (n) => (n == null ? "non ancora" : n < 9 ? `${n} sett.` : `${Math.round(n / 4.35)} mesi`);
  const M = S.mkt || {}, B = S.bench || {};
  const Qp = pfQuant(P, i0, i1);
  $("#pf-risk").innerHTML =
    group("Perdite",
      tile("Perdita massima", pct(S.mdd), `${S.peak} → ${S.trough}`, "neg") +
      tile("Tempo di recupero", wk(S.rec), "dal minimo al massimo precedente") +
      tile("Perdita attuale", pct(S.cur), "distanza dal massimo", cls(S.cur)) +
      tile("Peggiori 12 mesi", pct(S.worst12?.r), S.worst12 ? `fino a ${S.worst12.to}` : "", "neg") +
      tile("Mese peggiore", pct(S.worstM), `migliore ${pct(S.bestM)}`, "neg") +
      tile("Mesi positivi", pct(S.posM, 0, false), "quota dei mesi chiusi in guadagno")) +
    pfUwTable(P, i0, i1) +
    group("Rischio di coda (mensile, storico)",
      tile("VaR 95%", pct(S.var95), "1 mese su 20 va peggio di così", "neg") +
      tile("CVaR 95%", pct(S.cvar95), "perdita media in quel 5% di mesi peggiori", "neg") +
      tile("Volatilità", pct(S.vol, 1, false), "annua, su rendimenti settimanali")) +
    group("Rendimento per rischio",
      tile("Sharpe", num(S.sharpe), "rendimento sopra il monetario / volatilità") +
      tile("Sortino", num(S.sortino), "come Sharpe, solo oscillazioni al ribasso") +
      tile("Calmar", num(S.calmar), "rendimento annuo / perdita massima")) +
    group(`Rispetto a ${esc(MK.name)}${M.from && M.from > D.overview.weekly.dates[i0] ? ` (dal ${M.from})` : ""}`,
      tile("Beta", num(M.beta), "quanto segue l'azionario globale") +
      tile("Correlazione", num(M.corr), "settimanale") +
      tile("Cattura dei ribassi", num(M.dnc), "quota del calo subita nei mesi negativi") +
      tile("Cattura dei rialzi", num(M.upc), "quota del rialzo presa nei mesi positivi")) +
    // confronto con il portafoglio di ETF benchmark: nascosto su richiesta di King (window.SHOW_PF_BENCH = true per riattivarlo)
    (window.SHOW_PF_BENCH !== true ? "" : group(`Rispetto agli stessi pesi sugli ETF benchmark${B.from && B.from > D.overview.weekly.dates[i0] ? ` (dal ${B.from})` : ""}`,
      tile("Extra rendimento", pct(B.ex), "annuo: quanto aggiunge la gestione attiva", cls(B.ex)) +
      tile("Tracking error", pct(B.te, 1, false), "scostamento annuo") +
      tile("Information ratio", num(B.ir), "extra rendimento / scostamento") +
      tile("Cattura dei ribassi", num(B.dnc), "sotto 1 = perde meno dei benchmark", isNum(B.dnc) ? (B.dnc < 1 ? "pos" : "neg") : ""))) +
    (Qp?.crash ? group(`Nelle settimane di crollo di ${esc(MK.name)} (il 10% peggiore del periodo)`,
      tile("Portafoglio", pct(Qp.crash.fund, 2), "media settimanale", cls(Qp.crash.fund)) +
      tile("Mercato", pct(Qp.crash.mkt, 2), `${Qp.crash.n} settimane`, "neg") +
      tile("Quota del colpo", isNum(Qp.crash.capture) ? pct(Qp.crash.capture, 0, false) : "—", "portafoglio nei crolli / mercato nei crolli") +
      tile("Settimane positive", pct(Qp.crash.hit, 0, false), "crolli chiusi in guadagno")) : "") +
    (Qp?.usa ? group("Sfiducia verso gli USA (S&P 500 meno sviluppati ex-USA)",
      tile("Beta spread USA", num(Qp.usa.beta_spread), "negativo = il portafoglio guadagna quando gli USA vanno peggio", Math.abs(Qp.usa.beta_spread) < 0.05 ? "" : Qp.usa.beta_spread < 0 ? "pos" : "neg") +
      tile("Beta mercato", num(Qp.usa.beta_mkt), "nella stessa regressione")) : "");
}

function pfYears(P, i0, i1) {
  const O = D.overview, dates = O.weekly.dates;
  const yr = (v) => {
    const out = {};
    let prev = null, py = null;
    for (let i = i0; i <= i1; i++) {
      if (!isNum(v[i])) continue;
      const y = dates[i].slice(0, 4);
      const last = i === i1 || dates[i + 1].slice(0, 4) !== y;
      if (prev == null) { prev = v[i]; py = y; continue; }
      if (last) { out[y] = { r: v[i] / prev - 1, part: py === y }; prev = v[i]; py = null; }
    }
    return out;
  };
  const a = yr(P.nav), b = yr(P.bnav), m = yr(P.mnav);
  const years = Object.keys(a).sort().reverse();
  const c = (x) => (x ? `<span class="cell-heat" style="background:${heat(x.r, 0.25)}">${pct(x.r)}</span>${x.part ? "<sup>*</sup>" : ""}` : "—");
  $("#pf-years").innerHTML = `<thead><tr><th>Anno</th><th>Portafoglio</th><th>ETF benchmark</th><th>${esc(O.mercato?.name || "Azionario globale")}</th><th>Differenza</th></tr></thead><tbody>` +
    years.map((y) => `<tr><td>${y}${y === dates[i1].slice(0, 4) ? " (da inizio anno)" : ""}</td><td class="n">${c(a[y])}</td><td class="n">${c(b[y])}</td><td class="n">${c(m[y])}</td>
      <td class="n ${cls(a[y] && b[y] ? a[y].r - b[y].r : null)}">${a[y] && b[y] ? pct(a[y].r - b[y].r) : "—"}</td></tr>`).join("") +
    `</tbody>`;
}


/* --- numero effettivo di scommesse (Meucci 2009): autovalori della covarianza (Jacobi) */
function eigSym(A0) {
  const n = A0.length, A = A0.map((r) => r.slice()), V = A.map((_, i) => A.map((__, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i][j] * A[i][j];
    if (off < 1e-22) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(A[p][q]) < 1e-18) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) {
        const akp = A[k][p], akq = A[k][q];
        A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq;
      }
      for (let k = 0; k < n; k++) {
        const apk = A[p][k], aqk = A[q][k];
        A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk;
      }
      for (let k = 0; k < n; k++) {
        const vkp = V[k][p], vkq = V[k][q];
        V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq;
      }
    }
  }
  return { val: A.map((r, i) => r[i]), vec: V };
}

function enb(Sg, w) {
  const { val, vec } = eigSym(Sg);
  const n = w.length;
  const c = val.map((l, k) => { let v = 0; for (let i = 0; i < n; i++) v += vec[i][k] * w[i]; return Math.max(l, 0) * v * v; });
  const tot = c.reduce((s, x) => s + x, 0);
  if (!(tot > 0)) return null;
  return Math.exp(-c.reduce((s, x) => (x > 0 ? s + (x / tot) * Math.log(x / tot) : s), 0));
}

// rendimenti settimanali comuni (tutti i fondi con un dato) nel periodo
function pfMatrix(P, i0, i1) {
  const R = P.fs.map((x) => pfRets(x.s, i0, i1));
  const ok = R[0].map((_, t) => R.every((r) => isNum(r[t])));
  const X = R.map((r) => r.filter((_, t) => ok[t]));
  const Sg = X.map((a) => X.map((b) => cov(a, b)));
  return { X, Sg, T: X[0].length };
}

/* --- ottimizzatore con vincoli core-satellite */
const OPT_DEF = { obj: "cvar", maxw: 25, cats: { "Azionario core": [30, 100], "Azionario satellite": [0, 30], "Azionario settoriale": [0, 15], "Obbligazionario": [0, 100], "Ritorno assoluto": [0, 25] } };

function pfOptForm(P) {
  state.pf.opt = Object.assign(JSON.parse(JSON.stringify(OPT_DEF)), state.pf.opt || {});
  const o = state.pf.opt;
  const cats = [...new Set(P.A.map((a) => a.categoria || "Altri"))];
  cats.forEach((c) => { if (!o.cats[c]) o.cats[c] = [0, 100]; });
  seg($("#pf-opt-obj"), [["cvar", "Minimo CVaR"], ["div", "Massima diversificazione"], ["vol", "Minima volatilità"]], o.obj, (k) => { o.obj = k; pfSaveCurrent(); });
  const rule = () => `max ${num(o.maxw, 0)}% per fondo · ` + cats.map((c) => {
    const [a, b] = o.cats[c];
    return `${c.replace("Azionario ", "")} ${a > 0 && b < 100 ? `${num(a, 0)}–${num(b, 0)}%` : a > 0 ? `almeno ${num(a, 0)}%` : b < 100 ? `max ${num(b, 0)}%` : "libero"}`;
  }).join(" · ");
  $("#pf-opt-cons").innerHTML = `<details class="pf-opt-adv"><summary><b>Regole core-satellite</b> (già impostate): <span id="pf-opt-rule">${esc(rule())}</span> · <u>modifica</u></summary>
    <div class="note" style="margin:8px 0">Sono la tua filosofia tradotta in limiti, così l'ottimizzatore non propone portafogli che non useresti: il core resta la base (almeno 30%), satelliti e settoriali restano satelliti, il ritorno assoluto non diventa il portafoglio. Di solito non serve toccarle.</div>
    <label class="ss-w">Peso massimo per fondo % <input class="ss-in" type="number" min="5" max="100" step="1" id="pf-opt-maxw" value="${o.maxw}"></label>` +
    cats.map((c) => `<div class="pf-opt-cat"><span><span style="color:${PF_CAT_COLOR[c] || "#64748b"}">●</span> ${esc(c)}</span>
      <label>min % <input class="ss-in" type="number" min="0" max="100" step="1" data-c="${esc(c)}" data-k="0" value="${o.cats[c][0]}"></label>
      <label>max % <input class="ss-in" type="number" min="0" max="100" step="1" data-c="${esc(c)}" data-k="1" value="${o.cats[c][1]}"></label></div>`).join("") + `</details>`;
  $("#pf-opt-cons").oninput = (e) => {
    const v = parseFloat(String(e.target.value).replace(",", "."));
    if (!isFinite(v)) return;
    if (e.target.id === "pf-opt-maxw") o.maxw = v;
    else if (e.target.dataset.c) o.cats[e.target.dataset.c][+e.target.dataset.k] = v;
    $("#pf-opt-rule").textContent = rule();
    pfSaveCurrent();
  };
  $("#pf-opt-run").onclick = () => {
    $("#pf-opt-out").innerHTML = `<div class="sub">Calcolo in corso…</div>`;
    setTimeout(() => pfOptimize(P), 30);
  };
}

function pfOptimize(P) {
  const o = state.pf.opt, dates = D.overview.weekly.dates;
  const i1 = dates.length - 1, i0 = pfPeriodStart(P);
  const { X, Sg, T } = pfMatrix(P, i0, i1);
  const n = P.A.length;
  if (n < 2 || T < 52) { $("#pf-opt-out").innerHTML = `<div class="empty">Servono almeno 2 fondi e un anno di dati comuni.</div>`; return; }
  const cat = P.A.map((a) => a.categoria || "Altri");
  const cats = [...new Set(cat)];
  const maxw = Math.max(o.maxw / 100, 1 / n + 1e-9);
  const lo = cats.map((c) => (o.cats[c]?.[0] || 0) / 100), hi = cats.map((c) => (o.cats[c]?.[1] ?? 100) / 100);
  const ci = cat.map((c) => cats.indexOf(c));
  const nc = cats.map((_, k) => ci.filter((x) => x === k).length);
  // tetto per fondo: se una categoria ha un minimo che i suoi fondi non raggiungono con il peso massimo,
  // alzo il tetto di quei fondi quanto basta (es. core minimo 30% con un solo fondo core → quel fondo può arrivare al 30%)
  const cap = ci.map((k) => Math.min(1, Math.max(maxw, lo[k] / nc[k] + 1e-9)));
  const raised = cats.filter((c, k) => lo[k] / nc[k] > maxw + 1e-9).map((c, k2) => c);
  // controllo che i limiti si possano rispettare insieme
  const issues = [];
  const reach = cats.map((_, k) => Math.min(hi[k], cap.filter((__, i) => ci[i] === k).reduce((a, x) => a + x, 0)));
  cats.forEach((c, k) => { if (lo[k] > hi[k]) issues.push(`${c}: il minimo (${num(lo[k] * 100, 0)}%) è sopra il massimo (${num(hi[k] * 100, 0)}%)`); });
  const sumLo = lo.reduce((a, x) => a + x, 0), sumHi = reach.reduce((a, x) => a + x, 0);
  if (sumLo > 1 + 1e-9) issues.push(`la somma dei minimi delle categorie è ${num(sumLo * 100, 0)}%, più del 100%`);
  if (sumHi < 1 - 1e-9) issues.push(`con questi massimi i fondi scelti arrivano al massimo al ${num(sumHi * 100, 0)}% del portafoglio: ` +
    cats.map((c, k) => `${c} ${num(reach[k] * 100, 0)}%`).join(", ") + `. Alza il massimo di una categoria o aggiungi fondi`);
  const sig = Sg.map((r, i) => Math.sqrt(r[i]));
  const buf = new Float64Array(T), nt = Math.max(3, Math.floor(T * 0.05));
  const rp = new Float64Array(T);
  const cvar = () => { buf.set(rp); buf.sort(); let s = 0; for (let k = 0; k < nt; k++) s += buf[k]; return -s / nt; };
  const qv = (w) => { let v = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) v += w[i] * w[j] * Sg[i][j]; return v; };
  const viol = (w) => {
    const s = cats.map(() => 0);
    w.forEach((x, i) => { s[ci[i]] += x; });
    return s.reduce((a, x, k) => a + Math.max(0, lo[k] - x) + Math.max(0, x - hi[k]), 0);
  };
  const f = (w) => {
    let v;
    if (o.obj === "cvar") v = cvar();
    else if (o.obj === "vol") v = Math.sqrt(qv(w));
    else v = -w.reduce((s, x, i) => s + x * sig[i], 0) / Math.sqrt(qv(w));
    return v + 10 * viol(w);
  };
  const setRp = (w) => { rp.fill(0); for (let i = 0; i < n; i++) { const x = X[i]; for (let t = 0; t < T; t++) rp[t] += w[i] * x[t]; } };
  // punto di partenza casuale (Dirichlet) rispettando il peso massimo
  let seed = 12345;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const start = (k) => {
    let w = k === 0 ? new Array(n).fill(1 / n) : Array.from({ length: n }, () => -Math.log(rnd() + 1e-12));
    for (let it = 0; it < 50; it++) {
      const s = w.reduce((a, x) => a + x, 0);
      w = w.map((x) => x / s);
      if (w.every((x, i) => x <= cap[i] + 1e-12)) break;
      w = w.map((x, i) => Math.min(x, cap[i]));
    }
    return w;
  };
  let best = null, bestF = Infinity;
  const starts = o.obj === "cvar" ? 6 : 12;
  for (let k = 0; k < starts; k++) {
    const w = start(k);
    setRp(w);
    let cur = f(w);
    for (const d of [0.05, 0.02, 0.01, 0.005, 0.0025]) {
      let improved = true, guard = 0;
      while (improved && guard++ < 200) {
        improved = false;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
          if (i === j || w[j] < d - 1e-12 || w[i] + d > cap[i] + 1e-12) continue;
          w[i] += d; w[j] -= d;
          if (o.obj === "cvar") { const xi = X[i], xj = X[j]; for (let t = 0; t < T; t++) rp[t] += d * (xi[t] - xj[t]); }
          const nf = f(w);
          if (nf < cur - 1e-10) { cur = nf; improved = true; }
          else {
            w[i] -= d; w[j] += d;
            if (o.obj === "cvar") { const xi = X[i], xj = X[j]; for (let t = 0; t < T; t++) rp[t] -= d * (xi[t] - xj[t]); }
          }
        }
      }
    }
    if (cur < bestF) { bestF = cur; best = w.slice(); }
  }
  const wb = best.map((x) => Math.round(x * 1000) / 10);
  const stats = (w) => {
    setRp(w);
    const v = qv(w);
    const mu = rp.reduce((s, x) => s + x, 0) / T;
    return { vol: Math.sqrt(v * 52), cvar: cvar(), dr: w.reduce((s, x, i) => s + x * sig[i], 0) / Math.sqrt(v), enb: enb(Sg, w), ret: Math.pow(1 + mu, 52) - 1 };
  };
  const A0 = stats(P.w), A1 = stats(best);
  const bad = viol(best) > 0.001;
  const row = (t, a, b, f2, better) => `<tr><td>${t}</td><td class="n">${f2(a)}</td><td class="n ${better(a, b) ? "pos" : ""}">${f2(b)}</td></tr>`;
  const lessBetter = (a, b) => b < a - 1e-6, moreBetter = (a, b) => b > a + 1e-6;
  const tot = cats.map((_, k) => best.reduce((x, w, i) => x + (ci[i] === k ? w : 0), 0));
  const miss = cats.map((c, k) => (tot[k] < lo[k] - 0.001 ? `${c} ${num(tot[k] * 100, 1)}% invece di almeno ${num(lo[k] * 100, 0)}%` : tot[k] > hi[k] + 0.001 ? `${c} ${num(tot[k] * 100, 1)}% invece di al massimo ${num(hi[k] * 100, 0)}%` : null)).filter(Boolean);
  $("#pf-opt-out").innerHTML = (bad || issues.length ? `<div class="note" style="color:var(--warn);line-height:1.6"><b>Limiti per categoria impossibili da rispettare tutti insieme con i fondi scelti</b>` +
      (issues.length ? `: ${issues.join("; ")}.` : ".") +
      (miss.length ? ` Il risultato è il più vicino possibile: ${miss.join(", ")}.` : "") + `</div>` : "") +
    (raised.length ? `<div class="note">Per rispettare il minimo di ${raised.join(", ")} ho alzato il peso massimo dei fondi di quella categoria oltre il ${num(maxw * 100, 0)}%.</div>` : "") +
    `<div class="grid g2" style="margin:10px 0 0">
      <div><div class="tbl-wrap"><table class="t"><thead><tr><th>Fondo</th><th>Peso attuale</th><th>Peso suggerito</th></tr></thead><tbody>` +
      P.A.map((a, i) => `<tr><td><span class="nm" style="font-size:12.5px">${esc(a.name)}</span></td><td class="n">${pct(P.w[i], 1, false)}</td>
        <td class="n"><b>${num(wb[i], 1)}%</b>${state.pf.cap > 0 ? ` <span style="color:var(--muted)">${pfEur(wb[i] / 100 * state.pf.cap)} €</span>` : ""} <span class="${cls(best[i] - P.w[i])}" style="font-size:11px">${sgn((best[i] - P.w[i]) * 100, 1)}</span></td></tr>`).join("") +
      `</tbody></table></div></div>
      <div><div class="tbl-wrap"><table class="t"><thead><tr><th>Nel periodo scelto</th><th>Attuale</th><th>Suggerito</th></tr></thead><tbody>` +
      row("CVaR 95% settimanale", A0.cvar, A1.cvar, (x) => pct(-x, 2), lessBetter) +
      row("Volatilità annua", A0.vol, A1.vol, (x) => pct(x, 1, false), lessBetter) +
      row("Rapporto di diversificazione", A0.dr, A1.dr, (x) => num(x), moreBetter) +
      row("Scommesse effettive (ENB)", A0.enb, A1.enb, (x) => num(x, 1), moreBetter) +
      row("Rendimento annuo (storico)", A0.ret, A1.ret, (x) => pct(x), () => false) +
      `</tbody></table></div>
      <button class="ss-btn" id="pf-opt-apply" style="margin-top:12px">Applica i pesi suggeriti</button>
      <div class="note">L'ottimizzatore non guarda il rendimento passato, solo rischio e diversificazione: così non insegue i fondi che sono andati meglio. Rendimento mostrato solo per confronto.</div></div>
    </div>`;
  $("#pf-opt-apply").onclick = () => {
    const w = {};
    P.A.forEach((a, i) => { w[a.ticker] = wb[i]; });
    Object.keys(state.pf.w).forEach((k) => { if (!(k in w)) w[k] = 0; });
    state.pf.w = w;
    pfList(); pfUpdate();
    $("#pf-stale").textContent = "Pesi suggeriti applicati.";
  };
}

/* --- rischio USA e crolli veri a livello di portafoglio */
function pfQuant(P, i0, i1) {
  const W = D.overview.weekly;
  const a = pfRets(P.nav, i0, i1), m = pfRets(P.mnav, i0, i1), s = (W.spread || []).slice(i0 + 1, i1 + 1);
  const idx = a.map((_, t) => t).filter((t) => isNum(a[t]) && isNum(m[t]));
  if (idx.length < 52) return null;
  const A = idx.map((t) => a[t]), M = idx.map((t) => m[t]);
  const out = {};
  const ms = [...M].sort((x, y) => x - y), thr = ms[Math.floor(ms.length * 0.1)];
  const cr = idx.filter((_, k) => M[k] <= thr).map((t) => [a[t], m[t]]);
  const fm = mean(cr.map((x) => x[0])), mm = mean(cr.map((x) => x[1]));
  out.crash = { n: cr.length, fund: fm, mkt: mm, capture: mm ? fm / mm : null, hit: cr.filter((x) => x[0] > 0).length / cr.length };
  const j = idx.filter((t) => isNum(s[t]));
  if (j.length >= 52) {
    // OLS a due fattori: fondo = a + b1·mercato + b2·spread USA
    const y = j.map((t) => a[t]), x1 = j.map((t) => m[t]), x2 = j.map((t) => s[t]);
    const c11 = cov(x1, x1), c22 = cov(x2, x2), c12 = cov(x1, x2), cy1 = cov(y, x1), cy2 = cov(y, x2);
    const det = c11 * c22 - c12 * c12;
    if (det > 0) out.usa = { beta_mkt: (cy1 * c22 - cy2 * c12) / det, beta_spread: (cy2 * c11 - cy1 * c12) / det };
  }
  return out;
}

/* ================================================================== routing */
const rendered = {};
function show(tab) {
  if (tab === "panoramica") tab = "fondi";
  if (tab === "oggi" || tab === "quadro") tab = "mercati";
  if (tab === "opzioni") {  // la pagina Opzioni ora è dentro Mercati → USA
    tab = "mercati";
    if (window.SHOW_OPTIONS !== false) { state.mkt = "usa"; state.optScroll = true; delete rendered.mercati; }
  }
  if (!["mercati", "fondi", "portafoglio"].includes(tab)) tab = "mercati";
  state.tab = tab;
  document.querySelectorAll("section.page").forEach((s) => s.classList.toggle("active", s.id === `page-${tab}`));
  document.querySelectorAll("nav.tabs a").forEach((a) => a.classList.toggle("active", a.dataset.tab === tab));
  if (!rendered[tab]) {
    try {
      ({ fondi: renderOverview, mercati: renderMarkets, portafoglio: renderPortfolio })[tab]();
    } catch (e) {
      console.error(e);
      $(`#page-${tab}`).insertAdjacentHTML("afterbegin", `<div class="empty">Errore nel disegnare la pagina: ${esc(e.message)}</div>`);
    }
    rendered[tab] = true;
  }
  Object.values(charts).forEach((c) => c.resize());
}

window.addEventListener("hashchange", () => show(location.hash.slice(1)));
if (window.SHOW_OPTIONS === false) document.querySelectorAll('nav.tabs a[data-tab="opzioni"]').forEach((a) => { a.hidden = true; });
window.addEventListener("resize", () => Object.values(charts).forEach((c) => c.resize()));

(async function init() {
  await load();
  renderMeta();
  show(location.hash.slice(1));
  // ogni 5 minuti ricarico i dati; la pagina Oggi si ridisegna da sola, le altre alla prossima apertura
  setInterval(async () => {
    try {
      await load();
      renderMeta();
      Object.keys(rendered).forEach((k) => { if (k !== state.tab) delete rendered[k]; });
      if (state.tab === "mercati") renderMarkets();
    } catch (e) { console.error(e); }
  }, 5 * 60 * 1000);
})();

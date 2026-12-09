"""Costruisce i file JSON letti dalla pagina (site/data/*.json)."""
from __future__ import annotations

import json
import logging
import os
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from . import analytics as A
from . import options as OPT
from . import sources as S

log = logging.getLogger("fd")

STRESS_EVENTS = [
    {"id": "gfc", "name": "Crisi finanziaria 2008", "start": "2007-10-09", "end": "2009-03-09"},
    {"id": "euro11", "name": "Crisi debito euro 2011", "start": "2011-07-07", "end": "2011-10-03"},
    {"id": "volmag", "name": "Shock volatilità feb 2018", "start": "2018-01-26", "end": "2018-02-08"},
    {"id": "q4_18", "name": "Stretta Fed Q4 2018", "start": "2018-09-20", "end": "2018-12-24"},
    {"id": "covid", "name": "COVID 2020", "start": "2020-02-19", "end": "2020-03-23"},
    {"id": "rates22", "name": "Rialzo tassi 2022", "start": "2022-01-03", "end": "2022-10-12"},
    {"id": "dazi25", "name": "Dazi aprile 2025", "start": "2025-02-19", "end": "2025-04-08"},
]
POLAR_THR = 0.9
WINDOWS = {"1A": 1, "3A": 3, "5A": 5, "10A": 10}
# da aumentare quando cambia il contenuto dei file: forza un ricalcolo completo al riavvio
SCHEMA = 24


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def write_json(path: Path, obj) -> None:
    """Scrittura atomica: la pagina non legge mai un file a metà."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    os.replace(tmp, path)


def update_meta(data_dir: Path, **stamps) -> None:
    p = data_dir / "meta.json"
    try:
        meta = json.loads(p.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        meta = {}
    meta.update({k: v for k, v in stamps.items() if v})
    if stamps.get("full_updated_at"):
        meta["schema"] = SCHEMA
    meta["generated_at"] = now_iso()
    meta["demo"] = False
    src = meta.get("sources", {})
    if stamps.get("options_updated_at"):
        # le fonti opzioni dipendono dal giro: tolgo quelle vecchie (es. un errore SPY di un giro precedente
        # che resterebbe in elenco anche quando SPY non viene più interpellato)
        src = {k: v for k, v in src.items() if not k.startswith(("CBOE catena opzioni", "Yahoo opzioni", "OCC open interest"))}
    src.update(S.STATUS)
    meta["sources"] = src
    write_json(p, meta)


# ============================================================================ macro (condiviso)
def macro_inputs() -> dict:
    ids = ["GDPC1", "CFNAIMA3", "CPIAUCSL", "CPILFESL", "PCEPILFE", "UNRATE", "PAYEMS", "ICSA", "DFF", "DGS3MO",
           "GDP", "NCBCEL", "DFII10", "T10Y2Y", "T10Y3M", "BAMLH0A0HYM2", "BAMLC0A0CM",
           "DGS1MO", "DGS6MO", "DGS1", "DGS2", "DGS3", "DGS5", "DGS7", "DGS10", "DGS20", "DGS30"]
    ids += [x for reg in INTL.values() for x in reg["fred"]]
    long = ("GDPC1", "CPIAUCSL", "GDP", "NCBCEL", "CFNAIMA3")
    out = {i: S.fred(i, start="1947-01-01" if i in long else "1990-01-01") for i in ids}
    # BCE: inflazione armonizzata area euro (già in % annua)
    # inflazione e disoccupazione area euro: Eurostat (aggiornato ogni mese), con la BCE come riserva
    out["ECB_HICP"] = S.freshest(
        S.eurostat("prc_hicp_manr", ["M.RCH_A.CP00.EA", "M.RCH_A.CP00.EA21", "M.RCH_A.CP00.EA20"], "Eurostat inflazione HICP"),
        S.ecb("ICP", "M.U2.N.000000.4.ANR", "BCE inflazione HICP", start="1997-01-01"),
        # da gennaio 2026 Eurostat pubblica l'HICP solo nel nuovo dataset ECOICOP 2 (prc_hicp_minr)
        S.eurostat_json("prc_hicp_minr", {"freq": "M", "unit": "RCH_A", "coicop18": "TOTAL"},
                        ["EA", "EA21", "EA20"], "Eurostat inflazione HICP (ECOICOP 2)"))
    out["ECB_HICP_CORE"] = S.freshest(
        S.eurostat("prc_hicp_manr", ["M.RCH_A.TOT_X_NRG_FOOD.EA", "M.RCH_A.TOT_X_NRG_FOOD.EA21", "M.RCH_A.TOT_X_NRG_FOOD.EA20"], "Eurostat HICP core"),
        S.ecb("ICP", "M.U2.N.XEF000.4.ANR", "BCE inflazione HICP core", start="1997-01-01"),
        S.eurostat_json("prc_hicp_minr", {"freq": "M", "unit": "RCH_A", "coicop18": "TOT_X_NRG_FOOD"},
                        ["EA", "EA21", "EA20"], "Eurostat HICP core (ECOICOP 2)"))
    out["EA_UNEMP"] = S.freshest(
        S.eurostat_json("une_rt_m", {"freq": "M", "s_adj": "SA", "age": "TOTAL", "unit": "PC_ACT", "sex": "T"},
                        ["EA21", "EA20", "EA"], "Eurostat disoccupazione"),
        out.get("LRHUTTTTEZM156S"))
    # produzione industriale area euro (mensile, indice destagionalizzato) per l'asse della crescita
    out["EA_IP"] = S.eurostat("sts_inpr_m", ["M.PRD.B-D.SCA.I21.EA21", "M.PRD.B-D.SCA.I21.EA20", "M.PRD.B-D.SCA.I21.EA",
                                             "M.PRD.B-D.SCA.I15.EA19"], "Eurostat produzione industriale", start="1995-01")

    # inflazione Giappone e Cina: OCSE diretto (le copie su FRED si sono fermate), FRED come riserva
    def _yoy(sid):
        x = out.get(sid)
        return (x.pct_change(12, fill_method=None) * 100).dropna() if x is not None else None
    out["JP_CPI_YOY"] = S.freshest(S.oecd_cpi("JPN", "OCSE inflazione Giappone"), _yoy("JPNCPIALLMINMEI"))
    out["CN_CPI_YOY"] = S.freshest(S.oecd_cpi("CHN", "OCSE inflazione Cina"), _yoy("CHNCPIALLMINMEI"))
    return out


# Europa e Asia: serie FRED (OCSE/Eurostat) usate per indicatori e regime macro
INTL = {
    "EA": {"fred": ["CLVMNACSCAB1GQEA19", "LRHUTTTTEZM156S", "ECBDFR", "IRLTLT01DEM156N", "IRLTLT01ITM156N"]},
    "JP": {"fred": ["JPNRGDPEXP", "JPNCPIALLMINMEI", "LRUN64TTJPM156S", "IRLTLT01JPM156N"]},
    "CN": {"fred": ["CHNCPIALLMINMEI"]},
}


def regimes(fred: dict) -> dict:
    """Regimi macro. Crescita con indicatori mensili tempestivi (USA: CFNAI; Eurozona: produzione
    industriale), con il PIL trimestrale come riserva. Le versioni col PIL restano in "US_PIL"/"EA_PIL"
    per il confronto (non vengono mostrate come regime)."""
    out = {}

    def safe(key, *a, **k):
        try:
            out[key] = A.regime(*a, **k)
        except Exception:  # noqa: BLE001
            log.exception("Regime %s non calcolato", key)

    us_cpi = fred.get("CPIAUCSL")
    if us_cpi is not None and fred.get("GDPC1") is not None:
        safe("US_PIL", fred["GDPC1"], us_cpi, gdp_lag=4, cpi_lag=2)
    if us_cpi is not None and fred.get("CFNAIMA3") is not None:
        # CFNAI di un mese esce verso la fine del mese successivo: disponibile dal secondo mese dopo
        safe("US", fred["CFNAIMA3"], us_cpi, growth_label="CFNAI, media 3 mesi (0 = crescita di trend)",
             growth_mode="m_level", growth_unit="", gdp_lag=2, cpi_lag=2, infl_window=6,
             recession_thr=-0.7, recession_rule="CFNAI a 3 mesi sotto -0,7 (soglia della Fed di Chicago)")
    if "US" not in out and "US_PIL" in out:
        out["US"] = out["US_PIL"]

    # Eurozona e Giappone esclusi per scelta: i quadranti usano solo i dati USA, più lunghi e solidi
    return out


def inflation_diagnostics(fred: dict, regs: dict, rpx: dict) -> dict:
    """Test diagnostico: quanto conta l'inflazione USA per i mercati con misure diverse.
    Tutte le misure sono spostate di 2 mesi (data di pubblicazione) per evitare il look-ahead."""
    cpi, core = fred.get("CPIAUCSL"), fred.get("CPILFESL")
    if cpi is None or "US" not in regs:
        return {}
    lag = 2

    def lagged(x):
        x = x.copy()
        x.index = x.index + pd.DateOffset(months=lag)
        return x

    h = lagged(A.yoy_monthly(cpi))
    c = lagged(A.yoy_monthly(core)) if core is not None else None
    var = {
        "attuale": ("Regime attuale (quadrante confermato)", regs["US"]["frame"]["i_up"]),
        "cpi_4m": ("CPI headline vs media dei 4 mesi prima, senza conferma", h > h.shift(1).rolling(4).mean()),
        "core_4m": ("CPI core vs media dei 4 mesi prima", c > c.shift(1).rolling(4).mean() if c is not None else None),
        "cpi_12m": ("CPI headline più alto di 12 mesi prima", h > h.shift(12)),
        "core_12m": ("CPI core più alto di 12 mesi prima", c > c.shift(12) if c is not None else None),
        "cpi_6m": ("CPI headline vs media dei 6 mesi prima", h > h.shift(1).rolling(6).mean()),
        "livello_3": ("Inflazione sopra il 3%", h > 3),
    }
    out = {"note": "coef = segno × (1 − p-value Newey-West); negativo = rende meno quando l'inflazione sale",
           "misure": {k: v[0] for k, v in var.items()}, "risultati": {}}
    for t, px in rpx.items():
        mr = A.monthly_returns(px)
        row = {}
        for k, (_, sig) in var.items():
            if sig is None:
                continue
            for per, start in (("tutto", None), ("dal_2000", "2000-01-01")):
                j = pd.concat([mr, sig.astype(float)], axis=1, keys=["r", "a"]).dropna()
                if start:
                    j = j.loc[start:]
                a = j["a"].astype(bool)
                if a.sum() < 12 or (~a).sum() < 12:
                    continue
                tt, pv = A._hac_diff(j["r"].values, a.values)
                d = j["r"][a].mean() - j["r"][~a].mean()
                row[f"{k}|{per}"] = {"coef": A.r(float(np.sign(d) * (1 - pv)), 3), "diff_ann": A.r(d * 12),
                                     "mesi": int(len(j)), "da": j.index[0].strftime("%Y-%m")}
        out["risultati"][t] = row
    return out


# ============================================================================ overview.json (pagina Fondi)
def build_overview(cfg: dict, fred: dict, regs: dict) -> dict:
    """Pagina Fondi: ogni fondo è confrontato con il proprio ETF benchmark (chiave "benchmark" del fondo in
    config.yaml; se manca, quello generale). Serie in dollari (valuta: "USD") convertite in euro."""
    fc = cfg["fondi"]
    bench = fc["benchmark"]
    assets, missing = [], []
    cand = lambda t: [t] if isinstance(t, str) else list(t or [])  # noqa: E731  ticker o lista di alternative
    usd = set()
    # storico lungo dei fondi da FT (dal lancio), unito poi agli ultimi giorni di Yahoo
    ft = {}
    for a in fc["assets"]:
        if a.get("isin"):
            try:
                # isin_storico: altra quotazione della stessa classe (es. C2 in dollari) quando FT non ha quella in euro
                r = S.ft_history(a.get("isin_storico") or a["isin"], start=fc.get("storico_dal", "2005-01-01"))
            except Exception:  # noqa: BLE001
                log.exception("FT %s", a["isin"])
                r = None
            if r:
                ft[a["isin"]] = r
    S.STATUS["FT storico fondi"] = {"ok": bool(ft), **({} if ft else {"error": "nessun fondo letto"}),
                                     "note": f"{len(ft)} fondi su {len(fc['assets'])}"}
    for a in fc["assets"]:
        t = a.get("ticker") or (S.yahoo_isin(a["isin"]) if a.get("isin") else None)
        if not t and a.get("isin") in ft:
            t = "FT:" + a["isin"]  # solo FT
        if not t:
            missing.append({"isin": a.get("isin"), "name": a.get("name"), "why": "non presente né su Yahoo né su FT"})
            continue
        b = a.get("benchmark") or bench
        assets.append({"ticker": t, "name": a["name"], "isin": a.get("isin"), "categoria": a.get("categoria"),
                       "bench": {"ticker": cand(b["ticker"]), "name": b["name"]}, "note": a.get("nota"),
                       # accumulazione / distribuzione (fondi.classi in config.yaml, per ISIN)
                       "classe": (fc.get("classi") or {}).get(a.get("isin"))})
        if a.get("valuta") == "USD":
            usd.add(t)
        if b.get("valuta") == "USD":
            usd |= set(cand(b["ticker"]))
    allb = [x for a in assets for x in a["bench"]["ticker"]]
    # mercato azionario di riferimento: per misurare crolli e decorrelazione di tutti i fondi (anche
    # obbligazionari e a ritorno assoluto, il cui benchmark è il monetario)
    mkt = fc.get("mercato") or {"ticker": "SWDA.MI", "name": "MSCI World (SWDA)"}
    tick = list(dict.fromkeys([a["ticker"] for a in assets] + allb + cand(bench["ticker"]) + cand(mkt["ticker"])))
    ft_usd = any(r[1] == "USD" for r in ft.values())
    px = S.yahoo_daily([t for t in tick if not t.startswith("FT:")] + (["EURUSD=X"] if usd or ft_usd else []),
                       start=fc.get("storico_dal", "2005-01-01"), label="Yahoo watchlist")
    fx = px.pop("EURUSD=X", None)
    for a in assets:
        r = ft.get(a["isin"])
        if r:
            s = r[0]
            if r[1] == "USD":  # quota in dollari: la porto in euro col cambio del giorno
                if fx is None:
                    continue
                s = (s / fx.reindex(s.index).ffill()).dropna()
            px[a["ticker"]] = S.splice(s, px.get(a["ticker"]))
            a["fonte"] = "FT + Yahoo" if not a["ticker"].startswith("FT:") else "FT"
            src = next((x for x in fc["assets"] if x.get("isin") == a["isin"]), {})
            if src.get("isin_storico"):
                a["fonte"] = f"FT, quotazione {src['isin_storico']} della stessa classe in {r[1]}" + (" convertita in euro" if r[1] != "EUR" else "")
    for t in usd:
        if t in px:
            if fx is None:
                px.pop(t)
                continue
            px[t] = (px[t] / fx.reindex(px[t].index).ffill()).dropna()
    # per ogni benchmark tengo la prima alternativa che ha dati
    for a in assets:
        ok = [x for x in a["bench"]["ticker"] if x in px]
        a["bench"]["ticker"] = ok[0] if ok else a["bench"]["ticker"][0]
    bench = {"ticker": next((x for x in cand(bench["ticker"]) if x in px), cand(bench["ticker"])[0]), "name": bench["name"]}
    mkt = {"ticker": next((x for x in cand(mkt["ticker"]) if x in px), cand(mkt["ticker"])[0]), "name": mkt["name"]}
    for a in assets:
        if a["ticker"] not in px:
            missing.append({"isin": a["isin"], "name": a["name"], "why": "Yahoo non ha restituito i prezzi"})
    assets = [a for a in assets if a["ticker"] in px]
    if not assets:
        raise RuntimeError("Nessun fondo con dati: impossibile calcolare la pagina Fondi")
    if bench["ticker"] not in px:
        bench = assets[0]["bench"]
    tick = [t for t in tick if t in px]
    # tasso privo di rischio in euro (€STR) per Sharpe/Sortino/alpha dei fondi in euro; riserva: T-bill USA
    try:
        rf = S.ecb("EST", "B.EU000A2X2A25.WT", "BCE €STR", start="2019-10-01")
    except Exception:  # noqa: BLE001
        rf = None
    if rf is None or not len(rf):
        rf = fred.get("DGS3MO")

    # fondi giovani: storico SIMULATO prima del lancio (chiave "proxy" in config.yaml). Le serie vere restano
    # intatte: la parte simulata vive in una serie a parte "SIM:<isin>" e in statistiche a parte (stats_sim)
    sims = _proxies(fc, px, assets, fx)

    # serie per il grafico: settimanale nel passato remoto, giornaliera negli ultimi 5 anni
    allp = pd.concat(px, axis=1).sort_index()
    cut = allp.index.max() - pd.DateOffset(years=5)
    weekly = allp.loc[:cut].resample("W-FRI").last()
    daily = allp.loc[cut + pd.Timedelta(days=1):]
    chart = pd.concat([weekly, daily]).ffill(limit=3)
    for t in chart.columns:  # niente valori prima della nascita dello strumento
        first = px[t].index.min()
        chart.loc[chart.index < first, t] = np.nan
        if str(t).startswith("SIM:"):  # la parte simulata si ferma al lancio
            chart.loc[chart.index > px[t].index.max(), t] = np.nan
    chart = chart.dropna(how="all")

    stats = {}
    for w, yrs in WINDOWS.items():
        stats[w] = {}
        for a in assets:
            t = a["ticker"]
            bt = a["bench"]["ticker"]
            stats[w][t] = A.window_stats(px[t], px[bt], rf, yrs) if t in px and bt in px else None

    stats_mkt = {}
    mt = mkt["ticker"]
    for w, yrs in WINDOWS.items():
        stats_mkt[w] = {a["ticker"]: (A.window_stats(px[a["ticker"]], px[mt], rf, yrs) if mt in px else None) for a in assets}

    # statistiche allungate prima del lancio, solo per le finestre che il dato vero non copre (al massimo 5 anni:
    # oltre, il dato sarebbe quasi tutto ricostruito). Due versioni, scelte da King nella pagina:
    # "sim" = proxy su misura (config.yaml, chiave proxy), "bm" = rendimenti del suo ETF benchmark
    def _ext_bench(t, bt):
        real = px[t].dropna()
        b = px[bt].dropna()
        pre = b[b.index <= real.index.min()]
        if len(pre) < 60:
            return None
        pre = pre / pre.iloc[-1] * real.iloc[0]
        return pd.concat([pre[pre.index < real.index.min()], real]).sort_index()

    stats_sim, stats_mkt_sim, stats_bm, stats_mkt_bm = {}, {}, {}, {}
    for w, yrs in WINDOWS.items():
        stats_sim[w], stats_mkt_sim[w], stats_bm[w], stats_mkt_bm[w] = {}, {}, {}, {}
        for a in assets:
            t, bt = a["ticker"], a["bench"]["ticker"]
            if yrs > 5 or stats[w].get(t) is not None or t not in px or bt not in px or bt == t:
                continue
            launch = px[t].index.min()
            for full, st, sm in ((sims.get(t), stats_sim, stats_mkt_sim), (_ext_bench(t, bt), stats_bm, stats_mkt_bm)):
                if full is None:
                    continue
                x = A.window_stats(full, px[bt], rf, yrs)
                if x is None:
                    continue
                start = min(full.index.max(), px[bt].index.max()) - pd.DateOffset(years=yrs)
                x["anni_sim"] = round((launch - start).days / 365.25, 1)
                st[w][t] = x
                if mt in px:
                    sm[w][t] = A.window_stats(full, px[mt], rf, yrs)
    for a in assets:  # data di lancio dei fondi giovani, per il selettore della pagina
        if any(a["ticker"] in stats_bm[w] or a["ticker"] in stats_sim[w] for w in WINDOWS):
            a["lancio"] = px[a["ticker"]].index.min().strftime("%Y-%m-%d")

    # prezzi settimanali di fondi, benchmark e mercato per la pagina Portafoglio (calcoli nel browser)
    wk = allp.resample("W-FRI").last().ffill(limit=2)
    for t in wk.columns:
        wk.loc[wk.index < px[t].index.min(), t] = np.nan
        if str(t).startswith("SIM:"):
            wk.loc[wk.index > px[t].index.max() + pd.Timedelta(days=6), t] = np.nan
    wk = wk.dropna(how="all")
    rfw = None
    if rf is not None and len(rf):
        rfw = rf.resample("W-FRI").last().reindex(wk.index).ffill().bfill()
    weekly = {"dates": [d.strftime("%Y-%m-%d") for d in wk.index],
              "p": {t: [A.r(v, 4) for v in wk[t].tolist()] for t in wk.columns},
              "rf": [A.r(v, 3) for v in rfw.tolist()] if rfw is not None else None}

    quant = _quant_block(fc, px, assets, mkt, weekly, rf)

    end = allp.index.max()
    at = [a["ticker"] for a in assets]
    corr = {
        "3M": {"label": "3 mesi, rendimenti giornalieri", "m": A.corr_matrix(px, at, end - pd.DateOffset(months=3), end, None)},
        "1A": {"label": "1 anno, rendimenti settimanali", "m": A.corr_matrix(px, at, end - pd.DateOffset(years=1), end, "W-FRI")},
        "3A": {"label": "3 anni, rendimenti settimanali", "m": A.corr_matrix(px, at, end - pd.DateOffset(years=3), end, "W-FRI")},
        "1A_prev": {"label": "anno precedente", "m": A.corr_matrix(px, at, end - pd.DateOffset(years=2), end - pd.DateOffset(years=1), "W-FRI")},
    }

    stress = {e["id"]: {t: (A.stress(px[t], e["start"], e["end"]) if t in px else None) for t in tick} for e in STRESS_EVENTS}

    return {
        "assets": assets, "benchmark": bench, "missing": missing,
        "bench_names": {a["bench"]["ticker"]: a["bench"]["name"] for a in assets},
        "dates": [d.strftime("%Y-%m-%d") for d in chart.index],
        "series": {t: [A.r(v, 4) for v in chart[t].tolist()] if t in chart else [] for t in tick + [a["sim"]["ticker"] for a in assets if a.get("sim")]},
        "stats": stats, "stats_mkt": stats_mkt, "stats_sim": stats_sim, "stats_mkt_sim": stats_mkt_sim,
        "stats_bm": stats_bm, "stats_mkt_bm": stats_mkt_bm, "mercato": mkt, "weekly": weekly, "quant": quant, "corr": corr,
        "stress_events": STRESS_EVENTS, "stress": stress,
    }


def _proxies(fc: dict, px: dict, assets: list, fx) -> dict:
    """Storico simulato prima del lancio per i fondi giovani. Due tipi di proxy (config.yaml, chiave "proxy"):
    - isin: un fondo della stessa categoria con storico lungo (da FT);
    - mix: azionario + monetario, con la quota azionaria stimata sul fondo stesso (beta delle ultime 26
      settimane contro l'azionario), per i fondi a entrata graduale.
    Aggiunge a px la sola parte prima del lancio (serie "SIM:<isin>", che finisce il giorno del lancio) e
    restituisce, per ticker del fondo, la serie completa simulata + vera usata solo per le statistiche simulate."""
    out = {}
    for a in assets:
        src = next((x for x in fc["assets"] if x.get("isin") == a["isin"]), {})
        pr = src.get("proxy")
        t = a["ticker"]
        if not pr or t not in px:
            continue
        real = px[t].dropna()
        launch = real.index.min()
        try:
            info = {"nome": pr.get("name", "")}
            if pr.get("isin"):
                r = S.ft_history(pr["isin"], start=fc.get("storico_dal", "2005-01-01"))
                if not r:
                    continue
                p = r[0]
                if r[1] == "USD":
                    if fx is None:
                        continue
                    p = (p / fx.reindex(p.index).ffill()).dropna()
                info["isin"] = pr["isin"]
            else:
                mx = pr["mix"]
                need = [x for x in (mx["azioni"], mx["monetario"]) if x not in px]
                ext = S.yahoo_daily(need, start=fc.get("storico_dal", "2005-01-01"), label="Yahoo proxy") if need else {}
                eq, mo = (px.get(x, ext.get(x)) for x in (mx["azioni"], mx["monetario"]))
                if eq is None or mo is None:
                    continue
                wk = pd.concat([real, eq], axis=1, keys=["f", "e"]).ffill(limit=3).resample("W-FRI").last() \
                    .pct_change(fill_method=None).dropna().iloc[-26:]
                if len(wk) < 20 or wk["e"].var() <= 0:
                    continue
                w = float(np.clip(round(wk["f"].cov(wk["e"]) / wk["e"].var() / 0.05) * 0.05, 0, 1))
                d = pd.concat([eq, mo], axis=1, keys=["e", "m"]).sort_index().ffill(limit=5).dropna()
                rr = d.pct_change().fillna(0)
                p = (1 + w * rr["e"] + (1 - w) * rr["m"]).cumprod()
                info["quota_azioni"] = round(w, 2)
            pre = p[p.index <= launch].dropna()
            if len(pre) < 60 or launch not in pre.index and pre.index.max() < launch - pd.Timedelta(days=7):
                continue
            pre = pre / pre.iloc[-1] * real.iloc[0]  # riscalata: il giorno del lancio vale come il fondo
            pre = pre[pre.index < launch]
            key = "SIM:" + a["isin"]
            px[key] = pd.concat([pre, real.iloc[:1]])
            out[t] = pd.concat([pre, real]).sort_index()
            a["sim"] = {"ticker": key, "dal": launch.strftime("%Y-%m-%d"), "inizio": pre.index.min().strftime("%Y-%m-%d"), **info}
        except Exception:  # noqa: BLE001
            log.exception("proxy %s", a["isin"])
    return out


def _quant_block(fc: dict, px: dict, assets: list, mkt: dict, weekly: dict, rf=None) -> dict:
    """Indicatori quant: costanza su finestre mobili, comportamento nelle settimane di crollo, sensibilità alla
    sfiducia verso gli USA e analisi di stile. I fattori sono ETF USA in dollari convertiti in euro."""
    fz = fc.get("fattori") or {}
    sp = fz.get("spread") or {"usa": "SPY", "resto": "EFA"}
    st_usd = [tuple(x) for x in fz.get("stile", [])]
    st_eur = [tuple(x) for x in fz.get("stile_eur", [])]
    out: dict = {"rolling": {}, "stab": {}, "crash": {}, "usa": {}, "style": {}, "style_names": {}}
    try:
        fx_t = [sp["usa"], sp["resto"]] + [t for t, _ in st_usd]
        fpx = S.yahoo_daily(list(dict.fromkeys(fx_t + [t for t, _ in st_eur] + ["EURUSD=X"])),
                            start=fc.get("storico_dal", "2005-01-01"), label="Yahoo fattori quant")
    except Exception:  # noqa: BLE001
        log.exception("fattori quant")
        fpx = {}
    fx = fpx.get("EURUSD=X")
    if fx is not None:
        for t in fx_t:
            if t in fpx:
                fpx[t] = (fpx[t] / fx.reindex(fpx[t].index).ffill()).dropna()
    mt = mkt["ticker"]
    m = px.get(mt)
    spread = None
    if sp["usa"] in fpx and sp["resto"] in fpx:
        w2 = pd.concat([fpx[sp["usa"]], fpx[sp["resto"]]], axis=1, keys=["u", "x"]).ffill(limit=3).resample("W-FRI").last().pct_change(fill_method=None).dropna()
        spread = w2["u"] - w2["x"]
        # serie settimanali per i calcoli di portafoglio nel browser
        weekly["spread"] = [A.r(v, 5) for v in spread.reindex(pd.to_datetime(weekly["dates"])).tolist()]
    factors = {}
    for t, n in st_usd + st_eur:
        if t in fpx:
            factors[t] = fpx[t]
            out["style_names"][t] = n
    for a in assets:
        t, bt = a["ticker"], a["bench"]["ticker"]
        if t not in px:
            continue
        try:
            if bt in px:
                out["rolling"][t] = A.rolling_consistency(px[t], px[bt], 3)
                out["stab"][t] = A.alpha_stability(px[t], px[bt], rf)
            if m is not None:
                out["crash"][t] = A.crash_stats(px[t], m)
        except Exception:  # noqa: BLE001
            log.exception("quant %s", t)
    for w, yrs in WINDOWS.items():
        out["usa"][w], out["style"][w] = {}, {}
        for a in assets:
            t = a["ticker"]
            try:
                if m is not None and spread is not None:
                    out["usa"][w][t] = A.usa_sensitivity(px[t], m, spread, yrs)
                if factors:
                    out["style"][w][t] = A.style_analysis(px[t], factors, yrs)
            except Exception:  # noqa: BLE001
                log.exception("quant %s %s", t, w)
    S.STATUS["Indicatori quant (fattori)"] = {"ok": bool(factors) and spread is not None,
                                              **({} if factors and spread is not None else {"error": "fattori non scaricati"})}
    return out


def build_regimes(cfg: dict, fred: dict, regs: dict) -> dict:
    """Coperture per portafogli strategici su indici, settori e fattori con storico lungo (sezione "regimi"
    di config.yaml). I quadranti qui sono quelli storici a posteriori (recessioni NBER x inflazione sopra
    soglia): misurano come si comportano gli asset nelle fasi vere del ciclo, non servono al timing.
    Chi ha meno di min_anni di dati viene escluso."""
    cpi = fred.get("CPIAUCSL")
    if cpi is None:
        return {}
    rc = cfg.get("regimi", {})
    min_m = int(12 * float(rc.get("min_anni", 20)))
    thr_i = float(rc.get("soglia_inflazione", 3.0))
    frame = A.historical_frame(cpi, thr_i)
    groups = [("indici", "Indici"), ("settori", "Settori"), ("fattori", "Fattori")]
    items = [{"ticker": t, "name": n, "group": g} for g, _ in groups for t, n in rc.get(g, [])]
    rpx = S.yahoo_daily(list(dict.fromkeys(x["ticker"] for x in items)), start=rc.get("storico_dal", "1970-01-01"),
                        label="Yahoo indici regimi")
    bench = rpx.get("^GSPC")
    polar, qperf, hedge, stress, assets, excluded = {}, {}, {}, {}, [], []
    for x in items:
        t = x["ticker"]
        if t not in rpx:
            excluded.append({**x, "why": "nessun dato"})
            continue
        pol = A.polarization(rpx[t], frame, POLAR_THR, min_months=min_m)
        if pol is None:
            first = rpx[t].dropna().index.min()
            excluded.append({**x, "why": f"storico dal {first:%Y}"})
            continue
        polar[t] = pol
        qperf[t] = A.quadrant_perf(rpx[t], frame)
        hedge[t] = A.hedge_stats(rpx[t], bench, frame)
        stress[t] = A.stress_returns(rpx[t])
        assets.append(x)
    dist = {k: int((frame["q"] == k).sum()) for k in A.QUAD_LABEL}
    return {"groups": [{"id": g, "label": lab} for g, lab in groups], "assets": assets, "excluded": excluded,
            "min_anni": min_m // 12, "polarization": polar, "quadrant_perf": qperf, "threshold": POLAR_THR,
            "hedge": hedge, "stress": stress, "episodes": [e[0] for e in A.STRESS_EPISODES],
            "labels": A.HIST_LABEL, "distribution": dist, "months": int(len(frame)),
            "since": frame.index[0].strftime("%Y-%m"),
            "method": {"tipo": "storico", "inflazione_soglia": thr_i,
                       "ultima_recessione": A.NBER_RECESSIONS[-1][0] + " / " + A.NBER_RECESSIONS[-1][1]}}


# ============================================================================ markets.json (Quadro, Mercati)
def _curve(series: dict[str, pd.Series | None], tenors: list[str]) -> dict | None:
    df = pd.concat({k: v for k, v in series.items() if v is not None}, axis=1).ffill().dropna(how="all")
    if df.empty:
        return None
    d = df.index[-1]

    def at(days):
        sub = df.loc[: d - pd.Timedelta(days=days)]
        return [A.r(sub[t].iloc[-1], 3) if t in sub and len(sub) else None for t in tenors]

    return {"tenors": tenors, "oggi": at(0), "1 mese fa": at(30), "1 anno fa": at(365), "date": d.strftime("%Y-%m-%d")}


def build_markets(cfg: dict, fred: dict, regs: dict) -> dict:
    mc = cfg["mercati"]
    allt = [t for g in mc.values() for t, _ in g]
    px = S.yahoo_daily(allt, start=(pd.Timestamp.today() - pd.DateOffset(years=2)).strftime("%Y-%m-%d"), label="Yahoo mercati")

    groups = {}
    for gid, items in mc.items():
        rowf = A.level_row if gid == "volatilita" else A.price_row
        groups[gid] = [x for x in (rowf(t, n, px[t]) for t, n in items if t in px) if x]

    out: dict = {"groups": groups}

    # struttura a termine del VIX
    vt = ["^VIX9D", "^VIX", "^VIX3M", "^VIX6M"]
    if all(t in px for t in vt):
        vdf = pd.concat({t: px[t] for t in vt}, axis=1).ffill().dropna()
        out["vix_term"] = {"tenors": ["9G", "30G", "3M", "6M"],
                           "oggi": [A.r(x, 2) for x in vdf.iloc[-1]],
                           "1 settimana fa": [A.r(x, 2) for x in vdf.iloc[-6]],
                           "1 mese fa": [A.r(x, 2) for x in vdf.iloc[-22]]}
    if "^VIX" in px and "^VIX3M" in px:
        ratio = (px["^VIX"] / px["^VIX3M"]).dropna().tail(252)
        out["vix_ratio"] = {"dates": [d.strftime("%Y-%m-%d") for d in ratio.index], "v": [A.r(x, 3) for x in ratio]}

    # tassi
    us_ids = ["DGS1MO", "DGS3MO", "DGS6MO", "DGS1", "DGS2", "DGS3", "DGS5", "DGS7", "DGS10", "DGS20", "DGS30"]
    us_ten = ["1M", "3M", "6M", "1A", "2A", "3A", "5A", "7A", "10A", "20A", "30A"]
    eu_codes = ["SR_3M", "SR_1Y", "SR_2Y", "SR_5Y", "SR_10Y", "SR_20Y", "SR_30Y"]
    eu_ten = ["3M", "1A", "2A", "5A", "10A", "20A", "30A"]
    eu = {c: S.ecb_yield(c) for c in eu_codes}
    eu_all10 = S.ecb_yield("SR_10Y", all_issuers=True)
    # decennali BTP e Bund: BCE, con la stessa serie OCSE su FRED come riserva se la BCE non risponde
    btp = S.freshest(S.ecb_long_rate("IT"), fred.get("IRLTLT01ITM156N"))
    bund = S.freshest(S.ecb_long_rate("DE"), fred.get("IRLTLT01DEM156N"))
    curves = {}
    c = _curve({t: fred.get(i) for t, i in zip(us_ten, us_ids)}, us_ten)
    if c:
        curves["Treasury USA"] = c
    c = _curve({t: eu.get(k) for t, k in zip(eu_ten, eu_codes)}, eu_ten)
    if c:
        curves["Euro AAA (≈ Bund)"] = c

    def diff(a, b):
        if a is None or b is None:
            return None
        return (a - b).dropna()

    table = [
        A.rate_row("Treasury 2A", "", fred.get("DGS2")),
        A.rate_row("Treasury 10A", "", fred.get("DGS10")),
        A.rate_row("Treasury 30A", "", fred.get("DGS30")),
        A.rate_row("Reale 10A (TIPS)", "", fred.get("DFII10")),
        A.rate_row("Spread 10A-2A USA", "pendenza", fred.get("T10Y2Y")),
        A.rate_row("Spread 10A-3M USA", "pendenza", fred.get("T10Y3M")),
        A.rate_row("Fed funds effettivo", "", fred.get("DFF")),
        A.rate_row("Euro AAA 2A", "≈ Schatz", eu.get("SR_2Y")),
        A.rate_row("Euro AAA 10A", "≈ Bund", eu.get("SR_10Y")),
        A.rate_row("Euro AAA 30A", "≈ Buxl", eu.get("SR_30Y")),
        A.rate_row("Spread 10A-2A Euro AAA", "pendenza", diff(eu.get("SR_10Y"), eu.get("SR_2Y"))),
        A.rate_row("Frammentazione euro 10A", "tutti emittenti − AAA", diff(eu_all10, eu.get("SR_10Y"))),
        A.rate_row("Spread BTP-Bund 10A", "mensile, BCE", diff(btp, bund)),
        A.rate_row("Spread high yield USA", "OAS", fred.get("BAMLH0A0HYM2")),
        A.rate_row("Spread investment grade USA", "OAS", fred.get("BAMLC0A0CM")),
    ]
    out["rates"] = {"curves": curves, "table": [x for x in table if x]}

    # valutazioni
    val = []
    sh = S.shiller()
    if sh is not None:
        b = A.valuation_block("CAPE di Shiller (S&P 500)", "x", "Robert Shiller, Yale",
                              "Prezzo reale ÷ media degli utili reali degli ultimi 10 anni. Mensile.", "dal 1881",
                              sh["cape"], True)
        if b:
            val.append(b)
        if "ecy" in sh:
            b = A.valuation_block("Excess CAPE Yield", "%", "Robert Shiller, Yale",
                                  "Rendimento degli utili (1/CAPE) meno il rendimento reale del Treasury 10A: il premio per il "
                                  "rischio azionario stimato da Shiller. Più è basso, più l'azionario è caro rispetto ai bond.",
                                  "dal 1881", sh["ecy"], False)
            if b:
                val.append(b)
    if fred.get("NCBCEL") is not None and fred.get("GDP") is not None:
        mcap = fred["NCBCEL"] / 1000  # milioni -> miliardi
        bi = (mcap / fred["GDP"].reindex(mcap.index, method="ffill") * 100).dropna()
        b = A.valuation_block("Buffett indicator (USA)", "%", "Fed (Z.1) e BEA via FRED",
                              "Valore di mercato delle azioni delle società non finanziarie ÷ PIL nominale. Trimestrale, "
                              "con circa 2-3 mesi di ritardo.", "dal 1947", bi, True)
        if b:
            val.append(b)
    out["valuation"] = val

    # indicatori macro USA
    k = []

    def kpi(name, s, unit, better, note="", date_fmt="%Y-%m", quarterly=False):
        if s is None or len(s.dropna()) < 2:
            return
        s = s.dropna()
        d = s.index[-1]
        ds = f"{d.year} T{(d.month - 1) // 3 + 1}" if quarterly else d.strftime(date_fmt)
        k.append({"name": name, "value": A.r(s.iloc[-1], 3), "prev": A.r(s.iloc[-2], 3), "date": ds,
                  "unit": unit, "better": better, "note": note})

    g = fred.get("GDPC1")
    kpi("PIL reale", (g.pct_change(4, fill_method=None) * 100) if g is not None else None, "% a/a", "up", quarterly=True)
    for name, sid, note in [("Inflazione CPI", "CPIAUCSL", ""), ("CPI core", "CPILFESL", "senza energia e alimentari"),
                            ("PCE core", "PCEPILFE", "l'indicatore guardato dalla Fed")]:
        s = fred.get(sid)
        kpi(name, (s.pct_change(12, fill_method=None) * 100) if s is not None else None, "% a/a", "down", note)
    kpi("Disoccupazione", fred.get("UNRATE"), "%", "down")
    p = fred.get("PAYEMS")
    kpi("Nuovi occupati", p.diff() if p is not None else None, "mila", "up", "buste paga non agricole, variazione mensile")
    ic = fred.get("ICSA")
    kpi("Richieste sussidi", ic.rolling(4).mean() if ic is not None else None, "", "down", "media 4 settimane", "%Y-%m-%d")
    kpi("Fed funds", fred.get("DFF"), "%", None, "tasso effettivo", "%Y-%m-%d")
    out["macro_kpis"] = k

    # quadranti macro e polarizzazione tolti su richiesta di King (26/11/2026): il codice resta in
    # regimes()/build_regimes() ma non viene più calcolato né mostrato
    out["regime"] = {}
    out["macro_regions"] = intl_kpis(fred)
    return out


def _kpi(s, name, unit, better, note="", date_fmt="%Y-%m", quarterly=False):
    if s is None or len(s.dropna()) < 2:
        return None
    s = s.dropna()
    d = s.index[-1]
    ds = f"{d.year} T{(d.month - 1) // 3 + 1}" if quarterly else d.strftime(date_fmt)
    return {"name": name, "value": A.r(s.iloc[-1], 3), "prev": A.r(s.iloc[-2], 3), "date": ds,
            "unit": unit, "better": better, "note": note}


def intl_kpis(fred: dict) -> dict:
    """Indicatori macro per le sotto-pagine Europa e Asia."""
    def yoy(sid, n):
        s = fred.get(sid)
        return s.pct_change(n, fill_method=None) * 100 if s is not None else None

    def diff(a, b):
        x, y = fred.get(a), fred.get(b)
        return (x - y).dropna() if x is not None and y is not None else None

    ea = [
        _kpi(yoy("CLVMNACSCAB1GQEA19", 4), "PIL reale", "% a/a", "up", quarterly=True),
        _kpi(fred.get("ECB_HICP"), "Inflazione HICP", "% a/a", "down"),
        _kpi(fred.get("ECB_HICP_CORE"), "HICP core", "% a/a", "down", "senza energia e alimentari"),
        _kpi(fred.get("EA_UNEMP"), "Disoccupazione", "%", "down"),
        _kpi(fred.get("ECBDFR"), "Tasso BCE (depositi)", "%", None, "", "%Y-%m-%d"),
        _kpi(diff("IRLTLT01ITM156N", "IRLTLT01DEM156N"), "Spread BTP-Bund", "pt", "down", "punti percentuali, decennali, mensile OCSE"),
    ]
    jp = [
        _kpi(yoy("JPNRGDPEXP", 4), "PIL reale Giappone", "% a/a", "up", quarterly=True),
        _kpi(fred.get("JP_CPI_YOY"), "Inflazione Giappone", "% a/a", "down"),
        _kpi(fred.get("LRUN64TTJPM156S"), "Disoccupazione Giappone", "%", "down"),
        _kpi(fred.get("IRLTLT01JPM156N"), "JGB 10 anni", "%", None, "mensile OCSE"),
        _kpi(fred.get("CN_CPI_YOY"), "Inflazione Cina", "% a/a", None),
    ]
    return {"EA": [k for k in ea if k and _recent(k)], "ASIA": [k for k in jp if k and _recent(k)]}


def _recent(k: dict, months: int = 12) -> bool:
    """Nasconde gli indicatori la cui fonte si è fermata da oltre un anno (alcune serie OCSE)."""
    d = k["date"]
    try:
        ts = pd.Timestamp(f"{d[:4]}-{(int(d[-1]) - 1) * 3 + 1:02d}-01") if " T" in d else pd.Timestamp(d)
    except Exception:  # noqa: BLE001
        return True
    if ts < pd.Timestamp.today() - pd.DateOffset(months=months):
        log.warning("Indicatore %s nascosto: ultimo dato %s", k["name"], d)
        return False
    return True


# ============================================================================ live.json
def build_live(cfg: dict) -> dict:
    groups = cfg["live"]
    tick = list(dict.fromkeys(t for g in groups for t, _ in g["items"]))
    intr = S.yahoo_intraday(tick)
    daily = S.yahoo_daily(tick, start=(pd.Timestamp.today() - pd.Timedelta(days=15)).strftime("%Y-%m-%d"), label="Yahoo chiusure")
    out_groups = []
    for g in groups:
        items = []
        for t, name in g["items"]:
            s = intr.get(t)
            if s is None or s.empty:
                continue
            last_day = s.index[-1].date()
            today = s[s.index.date == last_day]
            prev = None
            dly = daily.get(t)
            if dly is not None:
                before = dly[dly.index.date < last_day]
                if len(before):
                    prev = float(before.iloc[-1])
            if prev is None:
                earlier = s[s.index.date < last_day]
                prev = float(earlier.iloc[-1]) if len(earlier) else float(today.iloc[0])
            last = float(today.iloc[-1])
            step = max(1, len(today) // 60)
            it = {"ticker": t, "name": name, "kind": g["kind"], "last": A.r(last), "prev": A.r(prev),
                  "time": today.index[-1].strftime("%Y-%m-%dT%H:%M:%S+00:00"),
                  "spark": [A.r(x) for x in today.iloc[::step].tolist()]}
            if g["kind"] == "rate":
                it["chg_bp"] = A.r((last - prev) * 100, 1)
            else:
                it["chg"] = A.r(last - prev)
                it["chg_pct"] = A.r(last / prev - 1, 5) if prev else None
            items.append(it)
        out_groups.append({"id": g["id"], "title": g["title"], "items": items})
    allit = {it["ticker"]: it for g in out_groups for it in g["items"]}
    derived = {}
    if "^VIX" in allit and "^VIX3M" in allit and allit["^VIX3M"]["last"]:
        derived["vix_ratio"] = A.r(allit["^VIX"]["last"] / allit["^VIX3M"]["last"], 3)
    return {"groups": out_groups, "derived": derived}


# ============================================================================ options.json
def build_options() -> dict | None:
    """Prima CBOE; se non risponde (spesso blocca i download automatici) uso Yahoo. Su Yahoo l'open
    interest delle opzioni SPX è spesso quasi vuoto: in quel caso uso le opzioni SPY (ETF sull'S&P 500,
    dati completi) convertite in punti SPX, e da SPX tengo solo movimento atteso, IV e skew."""
    j = S.cboe_chain("_SPX")
    if j is not None:
        return OPT.build(j, "SPX")
    # CBOE blocca spesso i download automatici: lo segno come sostituito, non come errore
    S.STATUS["CBOE catena opzioni"] = {"ok": True, "note": "non disponibile, sostituita da Yahoo"}
    js = S.yahoo_spx_chain()
    yahoo_txt = ("volatilità implicite Yahoo Finance (dati ritardati ~15 minuti), gamma calcolata con Black-Scholes")
    # open interest ufficiale OCC (gratuito, aggiornato a fine giornata) + volatilità implicite Yahoo
    occ = S.occ_open_interest("SPX") if js else None
    if occ is not None:
        try:
            o = OPT.build(OPT.chain_from_occ(occ, js), "SPX")
            if o["summary"].get("pcr_oi") is not None:
                o["method"] = ("GEX stimata con l'open interest ufficiale OCC (cassa di compensazione USA, aggiornato "
                               "una volta al giorno a fine seduta) e le volatilità implicite Yahoo Finance (ritardo "
                               "~15 minuti); gamma calcolata con Black-Scholes. Ipotesi standard: market maker lunghi "
                               "call e corti put. Scadenze fino a 90 giorni, strike entro ±20% dal prezzo. Valori in $ "
                               "per 1% di movimento dell'indice. È una stima: non conosciamo le posizioni reali.")
                o["source"] = "OCC + Yahoo"
                t = o["views"].get("tutte", {})
                log.info("Opzioni da OCC + Yahoo: OI call %s, put %s, supporto %s, resistenza %s",
                         t.get("call_oi"), t.get("put_oi"), t.get("put_wall"), t.get("call_wall"))
                return o
        except Exception as e:  # noqa: BLE001
            S.STATUS["OCC open interest"] = {"ok": False, "error": f"calcolo con dati OCC fallito: {e}"}
            log.exception("GEX con dati OCC non calcolata, uso solo Yahoo")
    spx = OPT.build(js, "SPX") if js else None
    if spx:
        spx["method"] = spx["method"].replace("gamma CBOE (dati ritardati ~15 minuti)", yahoo_txt)
    pcr = (spx or {}).get("summary", {}).get("pcr_oi")
    if spx and pcr is not None and pcr >= 0.6:
        return spx
    jy = S.yahoo_spx_chain(underlying="SPY")
    spy = OPT.build(jy, "SPX") if jy else None
    pcr_spy = (spy or {}).get("summary", {}).get("pcr_oi")
    if spy and pcr_spy is not None and pcr_spy >= 0.6:
        spy["method"] = ("Open interest e gamma dalle opzioni SPY (ETF sull'S&P 500, circa 1/10 dell'indice), "
                         "convertite in punti SPX: Yahoo non fornisce l'open interest completo delle opzioni SPX. "
                         "Le opzioni SPX quotate a Chicago sono molte di più, quindi i valori in dollari sono "
                         "una parte del totale; i livelli (supporti, resistenze, gamma zero) sono indicativi. "
                         + spy["method"].replace("gamma CBOE (dati ritardati ~15 minuti)", yahoo_txt))
        spy["source_underlying"] = "SPY"
        if spx:  # movimento atteso, IV e skew restano quelli dell'indice
            for k in ("expected_move", "expected_move_pct", "atm_iv_30d", "iv_expiry", "skew_25d", "front_expiry"):
                spy["summary"][k] = spx["summary"].get(k)
            spy["spot"] = spx["spot"]
        return spy
    if spx is None:
        return None
    # nessuna fonte con open interest completo: avviso e nascondo i valori che ne dipendono
    warn = (f"ATTENZIONE: l'open interest di Yahoo sembra incompleto (put/call OI {pcr:.2f}, di norma su SPX "
            "è sopra 1): GEX, supporti/resistenze e max pain vanno presi con cautela. Movimento atteso, "
            "volatilità implicita e skew restano validi perché usano solo i prezzi. ")
    spx["method"] = warn + spx["method"]
    spx["summary"]["oi_affidabile"] = False
    spx["summary"]["max_pain_front"] = None
    for v in spx["views"].values():
        v["narrative"]["tone"] = "Dati di open interest incompleti: lettura gamma solo indicativa. " + v["narrative"]["tone"]
    return spx


# ============================================================================ entry point
def run(mode: str, cfg: dict, data_dir: Path) -> None:
    data_dir.mkdir(parents=True, exist_ok=True)
    S.STATUS.clear()
    stamps = {}
    if mode in ("full", "all"):
        log.info("Scarico dati macro (FRED)…")
        fred = macro_inputs()
        regs = {}  # quadranti macro disattivati
        log.info("Calcolo pagina Mercati…")
        write_json(data_dir / "markets.json", build_markets(cfg, fred, regs))
        log.info("Calcolo pagina Fondi…")
        write_json(data_dir / "overview.json", build_overview(cfg, fred, regs))
        stamps["full_updated_at"] = now_iso()
    if mode in ("live", "full", "all"):
        log.info("Aggiorno i prezzi del giorno…")
        write_json(data_dir / "live.json", build_live(cfg))
        stamps["live_updated_at"] = now_iso()
    if mode in ("options", "full", "all"):
        log.info("Calcolo GEX opzioni SPX…")
        try:
            o = build_options()
            if o:
                write_json(data_dir / "options.json", o)
                stamps["options_updated_at"] = now_iso()
        except Exception as e:  # noqa: BLE001
            S.STATUS["CBOE catena opzioni"] = {"ok": False, "error": f"calcolo fallito: {e}"}
            log.exception("Opzioni non calcolate")
    update_meta(data_dir, **stamps)

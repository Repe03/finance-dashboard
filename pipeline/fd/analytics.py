"""Calcoli: metriche di rischio/performance, regimi macro, polarizzazione, stress test."""
from __future__ import annotations

import math

import numpy as np
import pandas as pd

TD = 252  # giorni di borsa in un anno
# alias di fine mese: "ME" da pandas 2.2, "M" nelle versioni precedenti
ME = "ME" if tuple(int(x) for x in pd.__version__.split(".")[:2]) >= (2, 2) else "M"

QUAD = {(True, False): "espansione", (True, True): "reflazione", (False, True): "stagflazione", (False, False): "deflazione"}
# i quadranti misurano la direzione (accelerazione/rallentamento), non il livello: i nomi lo dicono
QUAD_LABEL = {"espansione": "Goldilocks", "reflazione": "Reflazione", "stagflazione": "Rallentamento inflattivo",
              "deflazione": "Rallentamento disinflattivo"}


def r(x, d=4):
    """Arrotonda e converte NaN/inf in None (JSON valido)."""
    if x is None:
        return None
    try:
        x = float(x)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(x):
        return None
    return round(x, d)


# ============================================================================ serie
def max_drawdown(p: pd.Series):
    """(drawdown massimo, data picco, data minimo, giorni di borsa per recuperare o None)."""
    p = p.dropna()
    if len(p) < 2:
        return None, None, None, None
    peak = p.cummax()
    dd = p / peak - 1
    trough = dd.idxmin()
    mdd = dd.min()
    peak_date = p.loc[:trough].idxmax()
    after = p.loc[trough:]
    rec = after[after >= p.loc[peak_date]]
    rec_days = None
    if len(rec):
        rec_days = int(len(p.loc[trough:rec.index[0]]) - 1)
    return mdd, peak_date, trough, rec_days


def window_stats(a: pd.Series, b: pd.Series, rf: pd.Series | None, years: int) -> dict | None:
    """Statistiche di a rispetto al benchmark b sugli ultimi `years` anni (prezzi giornalieri)."""
    end = min(a.index.max(), b.index.max())
    start = end - pd.DateOffset(years=years)
    a = a.loc[start:end].dropna()
    if len(a) < 60 or a.index.min() > start + pd.Timedelta(days=20):
        return None  # storico insufficiente per la finestra
    df = pd.concat([a, b.loc[start:end]], axis=1, keys=["a", "b"]).ffill(limit=3).dropna()
    if len(df) < 40:
        return None
    ra, rb = df["a"].pct_change().dropna(), df["b"].pct_change().dropna()
    yrs = (df.index[-1] - df.index[0]).days / 365.25
    cagr = (df["a"].iloc[-1] / df["a"].iloc[0]) ** (1 / yrs) - 1
    cagr_b = (df["b"].iloc[-1] / df["b"].iloc[0]) ** (1 / yrs) - 1
    vol = ra.std() * math.sqrt(TD)
    rf_d = 0.0
    rf_ann = 0.0
    if rf is not None and len(rf):
        rf_ann = float(rf.reindex(ra.index, method="ffill").fillna(rf.iloc[-1]).mean()) / 100
        rf_d = (1 + rf_ann) ** (1 / TD) - 1
    # beta, correlazione e tracking error su rendimenti settimanali: i giornalieri sottostimano il legame
    # tra mercati con orari di chiusura diversi (es. Milano/Tokyo contro New York)
    wk = df.resample("W-FRI").last().pct_change(fill_method=None).dropna()
    wa, wb = wk["a"], wk["b"]
    var_b = wb.var()
    beta = wa.cov(wb) / var_b if var_b > 0 else np.nan

    def beta_mask(m):
        x, y = wa[m], wb[m]
        return x.cov(y) / y.var() if len(y) > 5 and y.var() > 0 else np.nan

    # capture su rendimenti mensili
    ma = df["a"].resample(ME).last().pct_change(fill_method=None).dropna()
    mb = df["b"].resample(ME).last().pct_change(fill_method=None).dropna()
    mm = pd.concat([ma, mb], axis=1, keys=["a", "b"]).dropna()
    up, dn = mm[mm.b > 0], mm[mm.b < 0]
    up_cap = up.a.mean() / up.b.mean() if len(up) else np.nan
    dn_cap = dn.a.mean() / dn.b.mean() if len(dn) else np.nan
    te = (wa - wb).std() * math.sqrt(52)
    alpha = (cagr - rf_ann) - beta * (cagr_b - rf_ann)
    ex = ra - rf_d
    downside = np.sqrt((np.minimum(ex, 0) ** 2).mean()) * math.sqrt(TD)
    mdd, pk, tr, rec = max_drawdown(df["a"])
    return {
        "cagr": r(cagr), "cagr_bench": r(cagr_b), "vol": r(vol),
        "beta": r(beta, 3), "beta_down": r(beta_mask(wb < 0), 3), "beta_up": r(beta_mask(wb > 0), 3),
        "up_capture": r(up_cap, 3), "down_capture": r(dn_cap, 3),
        "alpha": r(alpha), "tracking_error": r(te), "info_ratio": r((cagr - cagr_b) / te if te > 0 else np.nan, 3),
        "sharpe": r((cagr - rf_ann) / vol if vol > 0 else np.nan, 3),
        "sortino": r((cagr - rf_ann) / downside if downside > 0 else np.nan, 3),
        "corr": r(wa.corr(wb), 3),
        "max_dd": r(mdd), "max_dd_peak": pk.strftime("%Y-%m-%d") if pk is not None else None,
        "max_dd_trough": tr.strftime("%Y-%m-%d") if tr is not None else None,
        "recovery_days": rec, "current_dd": r(df["a"].iloc[-1] / df["a"].cummax().iloc[-1] - 1),
        **alpha_significance(wa, wb, rf_ann), **fine_risk(df["a"], wa),
    }


def corr_matrix(prices: dict[str, pd.Series], tickers: list[str], start, end, freq: str | None) -> list[list]:
    df = pd.concat({t: prices[t] for t in tickers if t in prices}, axis=1).loc[start:end]
    if freq:
        df = df.resample(freq).last()
    df = df.ffill(limit=3)
    rets = df.pct_change(fill_method=None)
    c = rets.corr(min_periods=20)
    return [[r(c.loc[a, b], 3) if a in c.index and b in c.columns else None for b in tickers] for a in tickers]


def stress(prices: pd.Series, start: str, end: str) -> dict | None:
    p = prices.dropna()
    s, e = pd.Timestamp(start), pd.Timestamp(end)
    if p.empty or p.index.min() > s + pd.Timedelta(days=5):
        return None
    base_ser = p.loc[:s]
    if base_ser.empty:
        return None
    base = base_ser.iloc[-1]
    w = p.loc[s:e]
    if w.empty:
        return None
    trough = w.idxmin()
    path = pd.concat([pd.Series([base], index=[s - pd.Timedelta(days=1)]), w])
    mdd = (path / path.cummax() - 1).min()
    after = p.loc[trough:]
    if w.min() >= base:
        rec = 0
    else:
        hit = after[after >= base]
        rec = int(len(p.loc[trough:hit.index[0]]) - 1) if len(hit) else None
    return {"ret": r(w.iloc[-1] / base - 1), "max_dd": r(mdd), "trough": trough.strftime("%Y-%m-%d"),
            "recovery_days": rec, "days_to_trough": int(len(p.loc[s:trough]) - 1)}


# ============================================================================ regime macro
def yoy_monthly(s: pd.Series, quarterly: bool = False) -> pd.Series:
    """Variazione % annua su base mensile (i dati trimestrali sono estesi ai mesi del trimestre)."""
    s = s.copy()
    s.index = s.index.to_period("M").to_timestamp()
    if quarterly:
        y = s.pct_change(4, fill_method=None) * 100
        y = y.resample("MS").ffill()
        last = y.index.max()
        y = y.reindex(pd.date_range(y.index.min(), last + pd.DateOffset(months=2), freq="MS")).ffill()
        return y.dropna()
    s = s.resample("MS").last()
    return (s.pct_change(12, fill_method=None) * 100).dropna()


def _confirm(raw: list[str], k: int) -> list[str]:
    """Regime confermato: cambia solo dopo k mesi consecutivi nello stesso nuovo quadrante."""
    out, cur = [], raw[0] if raw else None
    for n, q in enumerate(raw):
        if q != cur and n + 1 >= k and all(x == q for x in raw[n + 1 - k:n + 1]):
            cur = q
        out.append(cur)
    return out


def regime(gdp: pd.Series, cpi: pd.Series, region="USA", infl_is_yoy=False,
           growth_label="PIL reale (a/a)", infl_label="CPI (a/a)",
           gdp_lag: int = 4, cpi_lag: int = 2, confirm: int = 2, growth_mode: str = "q_yoy",
           growth_unit: str = "%", infl_window: int = 4, recession_thr: float | None = None,
           recession_rule: str = "") -> dict:
    """Quadrante macro senza look-ahead.

    Ogni dato è spostato al mese in cui era davvero disponibile: il PIL di un trimestre (indicizzato al
    primo mese del trimestre) esce ~1 mese dopo la fine del trimestre, quindi vale da 4 mesi dopo l'inizio
    (gdp_lag); il CPI di un mese esce a metà del mese successivo, quindi vale dal secondo mese dopo (cpi_lag).
    Il mese m del risultato è quindi il regime noto all'inizio di m, da confrontare con i rendimenti di m.
    Crescita e inflazione sono confrontate con la media dei 4 mesi precedenti; il regime cambia solo
    dopo `confirm` mesi consecutivi nel nuovo quadrante.
    growth_mode: "q_yoy" = serie trimestrale (PIL) in variazione annua; "m_yoy" = serie mensile
    (es. produzione industriale) in variazione annua; "m_level" = indicatore mensile già espresso come
    scostamento dal trend (es. CFNAI), usato così com'è.
    Limite residuo: si usano i dati rivisti di oggi, non le prime stime pubblicate allora."""
    if growth_mode == "q_yoy":
        g = yoy_monthly(gdp, quarterly=True)
    elif growth_mode == "m_yoy":
        g = yoy_monthly(gdp)
    else:
        g = gdp.copy()
        g.index = g.index.to_period("M").to_timestamp()
        g = g.resample("MS").last().dropna()
    if infl_is_yoy:
        i = cpi.copy()
        i.index = i.index.to_period("M").to_timestamp()
        i = i.resample("MS").last().dropna()
    else:
        i = yoy_monthly(cpi)
    g.index = g.index + pd.DateOffset(months=gdp_lag)
    i.index = i.index + pd.DateOffset(months=cpi_lag)
    df = pd.concat([g, i], axis=1, keys=["g", "i"]).dropna()
    df = df[df.index <= pd.Timestamp.today().to_period("M").to_timestamp()]
    df["ge"] = df.g.shift(1).rolling(4).mean()
    df["ie"] = df.i.shift(1).rolling(infl_window).mean()
    df = df.dropna()
    df["ga"] = df["g"] - df["ge"]
    df["ia"] = df["i"] - df["ie"]
    df["q_raw"] = [QUAD[(a > 0, b > 0)] for a, b in zip(df["ga"], df["ia"])]
    df["q"] = _confirm(df["q_raw"].tolist(), confirm)
    df["g_up"] = df["q"].isin(["espansione", "reflazione"])
    df["i_up"] = df["q"].isin(["reflazione", "stagflazione"])
    last = df.iloc[-1]
    n = 0
    for q in reversed(df["q"].tolist()):
        if q != last["q"]:
            break
        n += 1
    hist = [{"m": d.strftime("%Y-%m"), "q": q} for d, q in df["q"].items()]
    rec = None
    if recession_thr is not None:  # segnale a livello (es. CFNAI-MA3 < -0,7), separato dai quadranti
        df["rec"] = df["g"] < recession_thr
        on = df.index[df["rec"]]
        for h, v in zip(hist, df["rec"]):
            if v:
                h["r"] = 1
        rec = {"thr": recession_thr, "rule": recession_rule, "active": bool(last["g"] < recession_thr),
               "value": r(last["g"], 2), "share": r(float(df["rec"].mean()), 3),
               "last": on[-1].strftime("%Y-%m") if len(on) else None}
    runs = (df["q"] != df["q"].shift()).cumsum()
    return {
        "frame": df,
        "json": {
            "region": region, "growth_indicator": growth_label, "infl_indicator": infl_label, "growth_unit": growth_unit,
            "current": last["q"], "current_label": QUAD_LABEL[last["q"]], "as_of": df.index[-1].strftime("%Y-%m"),
            "pending": last["q_raw"] if last["q_raw"] != last["q"] else None,
            "growth_yoy": r(last["g"], 2), "infl_yoy": r(last["i"], 2), "growth_acc": r(last["ga"], 2),
            "infl_acc": r(last["ia"], 2), "growth_exp": r(last["ge"], 2), "infl_exp": r(last["ie"], 2), "months_in_regime": n,
            "trail": [{"m": d.strftime("%Y-%m"), "g": r(x["ga"], 2), "i": r(x["ia"], 2), "q": x["q_raw"]}
                      for d, x in df.tail(7).iterrows()],
            "history": hist,
            "distribution": {k: int((df["q"] == k).sum()) for k in QUAD_LABEL},
            "recession": rec,
            "method": {"growth": growth_label, "infl_window": infl_window, "gdp_lag": gdp_lag, "cpi_lag": cpi_lag, "confirm": confirm,
                       "switches": int(runs.max() - 1), "median_months": r(float(runs.value_counts().median()), 1)},
        },
    }


# recessioni USA ufficiali (NBER, dal picco al minimo del ciclo). Vanno aggiornate a mano quando l'NBER
# ne dichiara una nuova: l'annuncio arriva 6-18 mesi dopo l'inizio.
NBER_RECESSIONS = [("1948-11", "1949-10"), ("1953-07", "1954-05"), ("1957-08", "1958-04"), ("1960-04", "1961-02"), ("1969-12", "1970-11"), ("1973-11", "1975-03"), ("1980-01", "1980-07"),
                   ("1981-07", "1982-11"), ("1990-07", "1991-03"), ("2001-03", "2001-11"), ("2007-12", "2009-06"),
                   ("2020-02", "2020-04")]
HIST_LABEL = {"espansione": "Espansione", "reflazione": "Surriscaldamento", "stagflazione": "Stagflazione",
              "deflazione": "Recessione"}

# episodi di stress per i test sui portafogli (dal massimo al minimo dell'S&P 500)
STRESS_EPISODES = [("Shock petrolifero 1973-74", "1973-01-11", "1974-10-03"),
                   ("Volcker 1980-82", "1980-11-28", "1982-08-12"),
                   ("Crollo 1987", "1987-08-25", "1987-12-04"),
                   ("Bolla internet 2000-02", "2000-03-24", "2002-10-09"),
                   ("Crisi finanziaria 2007-09", "2007-10-09", "2009-03-09"),
                   ("Covid 2020", "2020-02-19", "2020-03-23"),
                   ("Inflazione e tassi 2022", "2022-01-03", "2022-10-12")]


def historical_frame(cpi: pd.Series, infl_thr: float = 3.0) -> pd.DataFrame:
    """Regimi storici "da letteratura", assegnati a posteriori (non usabili per il timing):
    crescita giù = mesi di recessione NBER; inflazione su = CPI annuo sopra infl_thr.
    Servono a misurare come si comportano gli asset nelle fasi vere del ciclo."""
    i = yoy_monthly(cpi)
    df = pd.DataFrame({"i": i}).dropna()
    rec = pd.Series(False, index=df.index)
    for a, b in NBER_RECESSIONS:
        rec[(df.index >= pd.Timestamp(a)) & (df.index <= pd.Timestamp(b))] = True
    df["g_up"] = ~rec
    df["i_up"] = df["i"] > infl_thr
    df["q"] = [QUAD[(g, i)] for g, i in zip(df["g_up"], df["i_up"])]
    return df


def hedge_stats(p: pd.Series, bench: pd.Series | None, frame: pd.DataFrame) -> dict:
    """Comportamento in recessione (mesi NBER) e con inflazione alta: rendimento annuo, rendimento reale,
    correlazione con l'S&P 500 in quelle fasi."""
    mr = monthly_returns(p)
    br = monthly_returns(bench) if bench is not None else None
    infl_m = (1 + frame["i"] / 100) ** (1 / 12) - 1
    out = {}
    for key, mask in (("recessione", ~frame["g_up"]), ("inflazione", frame["i_up"]), ("normale", frame["g_up"] & ~frame["i_up"])):
        idx = mask[mask].index.intersection(mr.index)
        x = mr.loc[idx]
        if len(x) < 6:
            out[key] = {"n": int(len(x)), "ret_ann": None, "real_ann": None, "corr": None}
            continue
        real = x - infl_m.reindex(idx).fillna(0)
        c = None
        if br is not None and p is not bench:
            j = pd.concat([x, br], axis=1, join="inner").dropna()
            c = r(j.iloc[:, 0].corr(j.iloc[:, 1]), 2) if len(j) >= 6 else None
        out[key] = {"n": int(len(x)), "ret_ann": r((1 + x.mean()) ** 12 - 1), "real_ann": r((1 + real.mean()) ** 12 - 1),
                    "corr": c}
    return out


def stress_returns(p: pd.Series) -> dict:
    p = p.dropna()
    out = {}
    for name, a, b in STRESS_EPISODES:
        a, b = pd.Timestamp(a), pd.Timestamp(b)
        if p.empty or p.index[0] > a + pd.Timedelta(days=7):
            out[name] = None
            continue
        pa, pb = p.loc[:a], p.loc[:b]
        out[name] = r(pb.iloc[-1] / pa.iloc[-1] - 1) if len(pa) and len(pb) else None
    return out


def monthly_returns(p: pd.Series) -> pd.Series:
    m = p.dropna().resample("MS").last()
    return m.pct_change(fill_method=None).dropna()


def quadrant_perf(p: pd.Series, frame: pd.DataFrame) -> dict:
    mr = monthly_returns(p)
    j = pd.concat([mr, frame["q"]], axis=1, keys=["r", "q"]).dropna()
    out = {}
    for q in QUAD_LABEL:
        x = j["r"][j["q"] == q]
        if len(x) < 3:
            out[q] = {"n": int(len(x)), "ret_ann": None, "vol_ann": None, "hit": None}
            continue
        out[q] = {"n": int(len(x)), "ret_ann": r((1 + x.mean()) ** 12 - 1), "vol_ann": r(x.std() * math.sqrt(12)),
                  "hit": r((x > 0).mean())}
    return out


def _hac_diff(r: np.ndarray, d: np.ndarray) -> tuple[float, float]:
    """Differenza tra le medie (d=1 contro d=0) con errore standard Newey-West, robusto
    all'autocorrelazione: i regimi durano più mesi, quindi i mesi non sono indipendenti."""
    from scipy import stats as st

    n = len(r)
    X = np.column_stack([np.ones(n), d.astype(float)])
    XtX_inv = np.linalg.inv(X.T @ X)
    beta = XtX_inv @ X.T @ r
    u = r - X @ beta
    L = int(np.floor(4 * (n / 100) ** (2 / 9)))
    Xu = X * u[:, None]
    S = Xu.T @ Xu
    for l in range(1, L + 1):
        w = 1 - l / (L + 1)
        G = Xu[l:].T @ Xu[:-l]
        S += w * (G + G.T)
    V = XtX_inv @ S @ XtX_inv
    se = float(np.sqrt(V[1, 1]))
    t = float(beta[1] / se) if se > 0 else 0.0
    p = float(2 * (1 - st.t.cdf(abs(t), n - 2)))
    return t, p


def polarization(p: pd.Series, frame: pd.DataFrame, thr: float, min_months: int = 0) -> dict | None:
    mr = monthly_returns(p)
    out = {}
    for key, col in (("G", "g_up"), ("I", "i_up")):
        j = pd.concat([mr, frame[col]], axis=1, keys=["r", "a"]).dropna()
        if len(j) < max(min_months, 24):
            return None
        a = j["a"].astype(bool)
        up, dn = j["r"][a], j["r"][~a]
        if len(up) < 12 or len(dn) < 12:
            out[key] = None
            continue
        t, pv = _hac_diff(j["r"].values, a.values)
        coef = float(np.sign(up.mean() - dn.mean()) * (1 - pv))
        out[key] = {"coef": r(coef, 3), "p": r(pv), "t": r(t, 3), "mean_up": r(up.mean() * 12), "mean_dn": r(dn.mean() * 12),
                    "n_up": int(len(up)), "n_dn": int(len(dn)),
                    "signal": "RISING" if coef > thr else "FALLING" if coef < -thr else "NEUTRO"}
    q = None
    G, I = out.get("G"), out.get("I")
    if G and I and G["signal"] != "NEUTRO" and I["signal"] != "NEUTRO":
        q = QUAD[(G["signal"] == "RISING", I["signal"] == "RISING")]
    out["quadrant"] = q
    out["months"] = int(len(j))
    return out


# ============================================================================ righe tabelle mercati
def price_row(t: str, name: str, p: pd.Series) -> dict | None:
    p = p.dropna()
    if len(p) < 30:
        return None
    last = p.iloc[-1]

    def back(n):
        return r(last / p.iloc[-1 - n] - 1) if len(p) > n else None

    y0 = p.loc[: pd.Timestamp(year=p.index[-1].year, month=1, day=1) - pd.Timedelta(days=1)]
    sma = p.tail(200).mean() if len(p) >= 200 else np.nan
    return {"ticker": t, "name": name, "last": r(last), "date": p.index[-1].strftime("%Y-%m-%d"),
            "spark": [r(x, 3) for x in p.tail(252).iloc[::3].tolist()],
            "d1": back(1), "w1": back(5), "m1": back(21), "m3": back(63),
            "ytd": r(last / y0.iloc[-1] - 1) if len(y0) else None, "y1": back(252),
            "vs_sma200": r(last / sma - 1), "vol_1m": r(p.pct_change().tail(21).std() * math.sqrt(TD))}


def level_row(t: str, name: str, p: pd.Series) -> dict | None:
    p = p.dropna()
    if len(p) < 30:
        return None
    last = p.iloc[-1]
    y = p.tail(252)

    def back(n):
        return r(last - p.iloc[-1 - n], 2) if len(p) > n else None

    return {"ticker": t, "name": name, "last": r(last), "date": p.index[-1].strftime("%Y-%m-%d"),
            "spark": [r(x, 3) for x in y.iloc[::3].tolist()],
            "d1": back(1), "w1": back(5), "m1": back(21), "pct_1y": r((y < last).mean(), 3),
            "min_1y": r(y.min(), 2), "max_1y": r(y.max(), 2), "avg_1y": r(y.mean(), 2)}


def rate_row(name: str, note: str, s: pd.Series | None) -> dict | None:
    """Riga della tabella tassi: livello in %, variazioni in punti base."""
    if s is None or s.dropna().empty:
        return None
    s = s.dropna()
    last, d = s.iloc[-1], s.index[-1]

    def chg(days):
        prev = s.loc[: d - pd.Timedelta(days=days)]
        return r((last - prev.iloc[-1]) * 100, 1) if len(prev) else None

    one_y = s.loc[d - pd.Timedelta(days=365):]
    step = max(1, len(one_y) // 84)
    return {"name": name, "note": note, "last": r(last, 3), "date": d.strftime("%Y-%m-%d"),
            "d1": r((last - s.iloc[-2]) * 100, 1) if len(s) > 1 else None, "w1": chg(7), "m1": chg(30), "y1": chg(365),
            "spark": [r(x, 3) for x in one_y.iloc[::step].tolist()]}


def valuation_block(name, unit, source, note, since, s: pd.Series, higher_is_expensive: bool, fmt="%Y-%m") -> dict | None:
    s = s.dropna()
    if s.empty:
        return None
    last = s.iloc[-1]
    d = s.index[-1]
    prev = s.loc[: d - pd.DateOffset(years=1)]
    return {"name": name, "unit": unit, "source": source, "note": note, "since": since,
            "last": r(last, 2), "date": d.strftime(fmt), "mean": r(s.mean(), 2), "median": r(s.median(), 2),
            "mean_10y": r(s.loc[d - pd.DateOffset(years=10):].mean(), 2), "min": r(s.min(), 2), "max": r(s.max(), 2),
            "max_date": s.idxmax().strftime(fmt), "pct": r((s < last).mean(), 3), "higher_is_expensive": higher_is_expensive,
            "chg_1y": r(last - prev.iloc[-1], 2) if len(prev) else None,
            "dates": [x.strftime(fmt) for x in s.index], "values": [r(x, 2) for x in s.values]}


# ============================================================================ indicatori quant dei fondi
def _nw_ols(y: np.ndarray, X: np.ndarray):
    """Regressione OLS con errori standard Newey-West (robusti ad autocorrelazione ed eteroschedasticità).
    X senza costante: la aggiungo io. Ritorna (coefficienti, t-stat, R²)."""
    n = len(y)
    X = np.column_stack([np.ones(n), X])
    XtX_inv = np.linalg.pinv(X.T @ X)
    beta = XtX_inv @ X.T @ y
    u = y - X @ beta
    L = int(np.floor(4 * (n / 100) ** (2 / 9)))
    Xu = X * u[:, None]
    S = Xu.T @ Xu
    for l in range(1, L + 1):
        w = 1 - l / (L + 1)
        G = Xu[l:].T @ Xu[:-l]
        S += w * (G + G.T)
    V = XtX_inv @ S @ XtX_inv
    se = np.sqrt(np.maximum(np.diag(V), 1e-30))
    ss_tot = ((y - y.mean()) ** 2).sum()
    r2 = 1 - (u ** 2).sum() / ss_tot if ss_tot > 0 else np.nan
    return beta, beta / se, r2


def alpha_significance(wa: pd.Series, wb: pd.Series, rf_ann: float) -> dict:
    """Alpha di Jensen su rendimenti settimanali, con t-stat Newey-West e probabilità che sia fortuna."""
    from scipy import stats as st

    rfw = (1 + rf_ann) ** (1 / 52) - 1
    j = pd.concat([wa, wb], axis=1, keys=["a", "b"]).dropna()
    if len(j) < 40:
        return {}
    beta, t, _ = _nw_ols((j["a"] - rfw).values, (j["b"] - rfw).values[:, None])
    p = 2 * (1 - st.t.cdf(abs(t[0]), df=len(j) - 2))
    return {"alpha_w": r((1 + beta[0]) ** 52 - 1), "alpha_t": r(t[0], 2), "alpha_p": r(p, 3)}


def fine_risk(p: pd.Series, wr: pd.Series) -> dict:
    """Ulcer index, pain index, tempo sott'acqua, asimmetria, curtosi e VaR settimanale storico e Cornish-Fisher."""
    from scipy import stats as st

    p = p.dropna()
    dd = p / p.cummax() - 1
    under = dd < -0.001
    longest, cur, start = 0, 0, None
    for d, u in under.items():
        if u:
            start = start or d
            cur = (d - start).days
            longest = max(longest, cur)
        else:
            start = None
    x = wr.dropna()
    out = {"ulcer": r(math.sqrt((dd ** 2).mean())), "pain": r(-dd.mean()), "underwater": r(under.mean(), 3),
           "longest_uw_days": int(longest)}
    if len(x) >= 40:
        s, k = st.skew(x), st.kurtosis(x)  # curtosi in eccesso (0 = normale)
        z = st.norm.ppf(0.05)
        zcf = z + (z ** 2 - 1) * s / 6 + (z ** 3 - 3 * z) * k / 24 - (2 * z ** 3 - 5 * z) * s ** 2 / 36
        out.update({"skew": r(s, 2), "kurt": r(k, 2), "var_w_hist": r(np.quantile(x, 0.05)),
                    "var_w_norm": r(x.mean() + z * x.std()), "var_w_cf": r(x.mean() + zcf * x.std())})
    return out


def rolling_consistency(a: pd.Series, b: pd.Series, years: int = 3) -> dict | None:
    """Extra rendimento annuo e information ratio su tutte le finestre mobili di `years` anni (passo mensile)."""
    m = pd.concat([a, b], axis=1, keys=["a", "b"]).ffill(limit=5).dropna().resample(ME).last().dropna()
    n = 12 * years
    if len(m) < n + 6:
        return None
    ret = m.pct_change().dropna()
    rows = []
    for i in range(n, len(m)):
        w = m.iloc[i - n:i + 1]
        ca = (w["a"].iloc[-1] / w["a"].iloc[0]) ** (1 / years) - 1
        cb = (w["b"].iloc[-1] / w["b"].iloc[0]) ** (1 / years) - 1
        d = (ret["a"] - ret["b"]).iloc[i - n:i]
        te = d.std() * math.sqrt(12)
        rows.append((m.index[i], ca - cb, (ca - cb) / te if te > 0 else np.nan))
    df = pd.DataFrame(rows, columns=["d", "ex", "ir"]).set_index("d")
    return {"years": years, "dates": [d.strftime("%Y-%m") for d in df.index], "ex": [r(x) for x in df["ex"]],
            "n": int(len(df)), "beat": r((df["ex"] > 0).mean(), 3), "ir_pos": r((df["ir"] > 0.3).mean(), 3),
            "median": r(df["ex"].median()), "worst": r(df["ex"].min()), "best": r(df["ex"].max()),
            "last": r(df["ex"].iloc[-1])}


def usa_sensitivity(a: pd.Series, mkt: pd.Series, spread: pd.Series, years: int) -> dict | None:
    """Sensibilità del fondo alla 'sfiducia verso gli USA': regressione dei rendimenti settimanali del fondo
    sull'azionario globale e sullo spread USA − resto del mondo (S&P 500 meno MSCI EAFE).
    beta_spread < 0 = il fondo guadagna (a parità di mercato) quando gli USA vanno peggio del resto del mondo."""
    end = min(a.index.max(), mkt.index.max(), spread.index.max())
    start = end - pd.DateOffset(years=years)
    if a.dropna().index.min() > start + pd.Timedelta(days=20):
        return None
    wk = pd.concat([a.loc[start:end], mkt.loc[start:end]], axis=1, keys=["a", "m"]).ffill(limit=3).resample("W-FRI").last()
    wr = wk.pct_change(fill_method=None)
    wr["s"] = spread.reindex(wr.index)
    wr = wr.dropna()
    if len(wr) < 40:
        return None
    beta, t, r2 = _nw_ols(wr["a"].values, wr[["m", "s"]].values)
    # mesi peggiori per gli USA rispetto al resto del mondo: quanto ha fatto il fondo rispetto al mercato
    mo = pd.concat([a.loc[start:end], mkt.loc[start:end]], axis=1, keys=["a", "m"]).ffill(limit=5).resample(ME).last().pct_change(fill_method=None)
    ms = (1 + spread).resample(ME).prod() - 1
    mo["s"] = ms.reindex(mo.index)
    mo = mo.dropna()
    q = mo["s"].quantile(0.25)
    bad = mo[mo["s"] <= q]
    return {"beta_mkt": r(beta[1], 3), "beta_spread": r(beta[2], 3), "t_spread": r(t[2], 2), "r2": r(r2, 3),
            "n_bad": int(len(bad)), "bad_fund": r(bad["a"].mean()), "bad_mkt": r(bad["m"].mean()),
            "bad_spread": r(bad["s"].mean())}


def crash_stats(a: pd.Series, mkt: pd.Series, q: float = 0.10) -> dict | None:
    """Comportamento nelle settimane peggiori dell'azionario globale (il 10% più negativo) su tutto lo storico comune."""
    wk = pd.concat([a, mkt], axis=1, keys=["a", "m"]).ffill(limit=3).resample("W-FRI").last().pct_change(fill_method=None).dropna()
    if len(wk) < 100:
        return None
    thr = wk["m"].quantile(q)
    cr = wk[wk["m"] <= thr]
    calm = wk[wk["m"] > thr]
    return {"since": wk.index[0].strftime("%Y-%m"), "n": int(len(cr)), "fund": r(cr["a"].mean()), "mkt": r(cr["m"].mean()),
            "capture": r(cr["a"].mean() / cr["m"].mean(), 3) if cr["m"].mean() else None,
            "corr_crash": r(cr["a"].corr(cr["m"]), 3), "corr_calm": r(calm["a"].corr(calm["m"]), 3),
            "corr_all": r(wk["a"].corr(wk["m"]), 3), "hit": r((cr["a"] > 0).mean(), 3)}


def style_analysis(a: pd.Series, factors: dict[str, pd.Series], years: int) -> dict | None:
    """Analisi di stile sui rendimenti (Sharpe 1992): pesi ≥ 0 che sommano a 1 sugli indici di stile che meglio
    replicano i rendimenti settimanali del fondo. Dice cosa il fondo 'è' davvero, senza leggere la composizione."""
    from scipy.optimize import minimize

    end = a.index.max()
    start = end - pd.DateOffset(years=years)
    if a.dropna().index.min() > start + pd.Timedelta(days=20):
        return None
    cols = {k: v.loc[start:end] for k, v in factors.items() if v is not None and v.dropna().index.min() <= start + pd.Timedelta(days=20)}
    if len(cols) < 3:
        return None
    df = pd.concat({"__a": a.loc[start:end], **cols}, axis=1).ffill(limit=3).resample("W-FRI").last().pct_change(fill_method=None).dropna()
    if len(df) < 60:
        return None
    y, X = df["__a"].values, df.drop(columns="__a").values
    k = X.shape[1]
    obj = lambda w: ((y - X @ w) ** 2).sum()  # noqa: E731
    res = minimize(obj, np.full(k, 1 / k), method="SLSQP", bounds=[(0, 1)] * k,
                   constraints=[{"type": "eq", "fun": lambda w: w.sum() - 1}], options={"maxiter": 500, "ftol": 1e-12})
    w = np.clip(res.x, 0, None)
    w = w / w.sum()
    u = y - X @ w
    r2 = 1 - (u ** 2).sum() / ((y - y.mean()) ** 2).sum()
    names = list(df.columns[1:])
    # alpha al netto dello stile: rendimento del fondo oltre il suo mix di indici, con t-stat Newey-West
    from scipy import stats as st
    b, t, _ = _nw_ols(u, np.empty((len(u), 0)))
    p = 2 * (1 - st.t.cdf(abs(t[0]), df=len(u) - 1))
    return {"w": {n: r(x, 3) for n, x in zip(names, w) if x >= 0.005}, "r2": r(r2, 3),
            "te_style": r(u.std() * math.sqrt(52)),
            "alpha_style": r((1 + b[0]) ** 52 - 1), "t_style": r(t[0], 2), "p_style": r(p, 3),
            # periodo effettivamente usato, per dichiararlo nella pagina
            "dal": df.index.min().strftime("%Y-%m-%d"), "al": df.index.max().strftime("%Y-%m-%d"), "n": int(len(df))}


def alpha_stability(a: pd.Series, b: pd.Series, rf: pd.Series | None, skip_year: int = 2022) -> dict | None:
    """Stabilità dell'alpha di Jensen sullo storico comune: prima e seconda metà, e tutto lo storico senza un anno
    eccezionale (default 2022). Se togliendo un solo anno il t-stat crolla, l'alpha era un evento, non una capacità."""
    wk = pd.concat([a, b], axis=1, keys=["a", "b"]).ffill(limit=3).resample("W-FRI").last().pct_change(fill_method=None).dropna()
    if len(wk) < 156:
        return None
    if rf is not None and len(rf):
        rfw = rf.resample("W-FRI").last().reindex(wk.index).ffill().bfill() / 100
        rfw = (1 + rfw) ** (1 / 52) - 1
    else:
        rfw = pd.Series(0.0, index=wk.index)
    ya, yb = wk["a"] - rfw, wk["b"] - rfw

    def one(m):
        if m.sum() < 52:
            return None
        bb, t, _ = _nw_ols(ya[m].values, yb[m].values[:, None])
        return {"alpha": r((1 + bb[0]) ** 52 - 1), "t": r(t[0], 2), "from": ya[m].index[0].strftime("%Y-%m"), "to": ya[m].index[-1].strftime("%Y-%m")}

    n = len(wk)
    idx = np.arange(n)
    full = one(np.ones(n, bool))
    h1, h2 = one(idx < n // 2), one(idx >= n // 2)
    has = (wk.index.year == skip_year).any()
    nos = one(wk.index.year != skip_year) if has else None
    return {"full": full, "h1": h1, "h2": h2, "skip_year": skip_year if has else None, "no_skip": nos}

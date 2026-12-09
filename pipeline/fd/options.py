"""Gamma exposure (GEX) delle opzioni SPX (open interest OCC, volatilità implicite Yahoo)."""
from __future__ import annotations

import re
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from .analytics import r

SYM = re.compile(r"^([A-Z]+)(\d{6})([CP])(\d{8})$")


def parse_chain(j: dict) -> tuple[float, pd.DataFrame, datetime]:
    d = j.get("data", j)
    spot = float(d.get("current_price") or d.get("close"))
    rows = []
    for o in d.get("options", []):
        m = SYM.match(o.get("option", ""))
        if not m:
            continue
        rows.append({
            "expiry": pd.Timestamp(datetime.strptime(m.group(2), "%y%m%d")),
            "type": m.group(3), "strike": int(m.group(4)) / 1000,
            "iv": float(o.get("iv") or 0), "gamma": float(o.get("gamma") or 0), "delta": float(o.get("delta") or 0),
            "oi": float(o.get("open_interest") or 0), "volume": float(o.get("volume") or 0),
            "bid": float(o.get("bid") or 0), "ask": float(o.get("ask") or 0),
        })
    df = pd.DataFrame(rows)
    ts = j.get("timestamp")
    try:
        asof = pd.Timestamp(ts).to_pydatetime() if ts else datetime.now(timezone.utc)
    except Exception:  # noqa: BLE001
        asof = datetime.now(timezone.utc)
    if asof.tzinfo is not None:
        asof = asof.astimezone(timezone.utc).replace(tzinfo=None)
    return spot, df, asof


def _years_to(expiry: pd.Timestamp, now: datetime) -> np.ndarray:
    # scadenza alle 16:00 di New York (~21:00 UTC)
    t = (expiry + pd.Timedelta(hours=21) - pd.Timestamp(now)).total_seconds() / (365 * 24 * 3600)
    return max(t, 1 / (365 * 24))


def bs_gamma(S, K, T, iv):
    iv = np.where(iv > 0, iv, np.nan)
    d1 = (np.log(S / K) + 0.5 * iv ** 2 * T) / (iv * np.sqrt(T))
    return np.exp(-0.5 * d1 ** 2) / (np.sqrt(2 * np.pi) * S * iv * np.sqrt(T))


def _gex(df: pd.DataFrame, spot: float) -> pd.Series:
    sign = np.where(df["type"] == "C", 1.0, -1.0)
    return df["gamma"] * df["oi"] * 100 * spot ** 2 * 0.01 * sign


def _zero_cross(xs, ys, spot):
    best = None
    for k in range(len(xs) - 1):
        if ys[k] == 0 or (ys[k] < 0) != (ys[k + 1] < 0):
            x = xs[k] if ys[k] == 0 else xs[k] - ys[k] * (xs[k + 1] - xs[k]) / (ys[k + 1] - ys[k])
            if best is None or abs(x - spot) < abs(best - spot):
                best = x
    return best


def view(df: pd.DataFrame, spot: float, now: datetime, label: str) -> dict | None:
    if df.empty:
        return None
    df = df.copy()
    df["gex"] = _gex(df, spot)
    near = df[(df.strike / spot - 1).abs() <= 0.08]
    calls, puts = df[df.type == "C"], df[df.type == "P"]
    by_k = df.pivot_table(index="strike", columns="type", values="gex", aggfunc="sum").fillna(0)
    oi_k = df.pivot_table(index="strike", columns="type", values="oi", aggfunc="sum").fillna(0)
    ks = sorted(near.strike.unique())
    prof_c = by_k.get("C", pd.Series(dtype=float)).reindex(ks).fillna(0)
    prof_p = by_k.get("P", pd.Series(dtype=float)).reindex(ks).fillna(0)
    # resistenza = strike con più gamma call SOPRA il prezzo, supporto = più gamma put SOTTO il prezzo:
    # gli strike tondi (es. 7.000) hanno spesso il massimo sia di call sia di put e altrimenti
    # resistenza e supporto cadrebbero sullo stesso livello, magari dalla parte sbagliata del prezzo
    pc_up, pp_dn = prof_c[prof_c.index >= spot], prof_p[prof_p.index <= spot]
    call_wall = float(pc_up.idxmax()) if len(pc_up) and pc_up.max() > 0 else None
    put_wall = float(pp_dn.idxmin()) if len(pp_dn) and pp_dn.min() < 0 else None
    # ripiego: se l'open interest delle put manca (Yahoo), supporto stimato dai volumi del giorno
    # (stessa formula della GEX con il volume al posto dell'open interest)
    put_wall_src = "oi" if put_wall else None
    if put_wall is None and "volume" in near:
        pv = near[(near.type == "P") & (near.strike < spot * 0.995)]  # un supporto sta sotto il prezzo
        gv = pv["volume"].groupby(pv.strike).sum()
        if len(gv) and gv.max() > 0:
            put_wall, put_wall_src = float(gv.idxmax()), "volumi"

    # gamma netta al variare del prezzo (stessa IV e open interest)
    grid = np.linspace(spot * 0.9, spot * 1.1, 81)
    T = np.array([_years_to(e, now) for e in df.expiry])
    K, iv, oi = df.strike.values, df.iv.values, df.oi.values
    sign = np.where(df.type.values == "C", 1.0, -1.0)
    curve = []
    for S in grid:
        g = np.nan_to_num(bs_gamma(S, K, T, iv))
        curve.append(float((g * oi * 100 * S ** 2 * 0.01 * sign).sum()))
    zero = _zero_cross(list(grid), curve, spot)

    net = float(df.gex.sum())
    cg, pg = float(calls.gex.sum()), float(puts.gex.sum())
    above = zero is None or spot > zero
    if net > 0 and above:
        regime, light = "Gamma positiva", "verde"
        tone = ("Sopra la soglia gamma zero e con gamma netta positiva, le coperture dei market maker tendono a "
                "smorzare i movimenti: volatilità attesa contenuta.")
    elif net < 0 and not above:
        regime, light = "Gamma negativa", "rosso"
        tone = ("Sotto la soglia gamma zero e con gamma netta negativa, le coperture dei market maker tendono ad "
                "amplificare i movimenti: rischio di volatilità più alta.")
    else:
        regime, light = "Gamma di transizione", "giallo"
        tone = "Prezzo vicino alla soglia gamma zero: il mercato può passare rapidamente da calmo a nervoso."
    fmt = lambda x: f"{x:,.0f}"  # noqa: E731
    lt = []
    if call_wall:
        lt.append(f"Resistenza call a {fmt(call_wall)} ({(call_wall / spot - 1) * 100:+.2f}% dallo spot).")
    if put_wall:
        lt.append(f"Supporto put a {fmt(put_wall)} ({(put_wall / spot - 1) * 100:+.2f}%)"
                  + (", stimato dai volumi del giorno perché l'open interest delle put manca." if put_wall_src == "volumi" else "."))
    if zero:
        lt.append(f"Soglia gamma zero a {fmt(zero)} ({(zero / spot - 1) * 100:+.2f}%): "
                  f"{'sopra' if spot > zero else 'sotto'} questo livello il regime è "
                  f"{'stabilizzante' if spot > zero else 'destabilizzante'}.")
    return {
        "label": label, "expiries": sorted({e.strftime("%Y-%m-%d") for e in df.expiry}),
        "net_gex": r(net, 0), "call_gex": r(cg, 0), "put_gex": r(pg, 0), "total_gex": r(abs(cg) + abs(pg), 0),
        "ratio": r(cg / abs(pg), 3) if pg else None,
        "call_oi": r(calls.oi.sum(), 0), "put_oi": r(puts.oi.sum(), 0),
        "call_wall": call_wall, "put_wall": put_wall, "put_wall_src": put_wall_src, "zero_gamma": r(zero, 2),
        "profile": {"strike": ks, "call": [r(x, 0) for x in prof_c], "put": [r(x, 0) for x in prof_p],
                    "oi_call": [r(x, 0) for x in oi_k.get("C", pd.Series(dtype=float)).reindex(ks).fillna(0)],
                    "oi_put": [r(x, 0) for x in oi_k.get("P", pd.Series(dtype=float)).reindex(ks).fillna(0)]},
        "gamma_curve": {"spot": [r(x, 1) for x in grid], "gex": [r(x, 0) for x in curve]},
        "narrative": {"regime": regime, "light": light, "tone": tone, "levels_text": lt},
    }


def build(j: dict, symbol: str = "SPX") -> dict:
    spot, df, now = parse_chain(j)
    today = pd.Timestamp(now.date())
    df = df[(df.expiry >= today) & (df.expiry <= today + pd.Timedelta(days=90))]
    exps = sorted(df.expiry.unique())
    if not exps:
        raise ValueError("catena opzioni vuota")
    front = exps[0]
    views = {}
    for key, label, sub in [
        ("tutte", "Tutte le scadenze", df),
        ("0dte", f"Prima scadenza ({pd.Timestamp(front):%d/%m})", df[df.expiry == front]),
        ("7g", "Entro 7 giorni", df[df.expiry <= today + pd.Timedelta(days=7)]),
        ("30g", "Entro 30 giorni", df[df.expiry <= today + pd.Timedelta(days=30)]),
    ]:
        v = view(sub, spot, now, label)
        if v:
            views[key] = v

    # sintesi
    mid = (df.bid + df.ask) / 2
    fr = df[df.expiry == front]
    k_atm = fr.strike.iloc[(fr.strike - spot).abs().argsort().iloc[0]]
    straddle = float(mid[(df.expiry == front) & (df.strike == k_atm)].sum())
    target = today + pd.Timedelta(days=30)
    e30 = min(exps, key=lambda e: abs(pd.Timestamp(e) - target))
    d30 = df[df.expiry == e30]
    atm30 = d30.iloc[(d30.strike - spot).abs().argsort().iloc[:2]]
    put25 = d30[d30.type == "P"].iloc[(d30[d30.type == "P"].delta + 0.25).abs().argsort().iloc[:1]]
    call25 = d30[d30.type == "C"].iloc[(d30[d30.type == "C"].delta - 0.25).abs().argsort().iloc[:1]]
    # max pain sulla prima scadenza
    strikes = sorted(fr.strike.unique())
    pain = []
    for K in strikes:
        c = fr[fr.type == "C"]
        p = fr[fr.type == "P"]
        pain.append(float((np.maximum(K - c.strike, 0) * c.oi).sum() + (np.maximum(p.strike - K, 0) * p.oi).sum()))
    calls, puts = df[df.type == "C"], df[df.type == "P"]
    summary = {
        "front_expiry": pd.Timestamp(front).strftime("%Y-%m-%d"), "expected_move": r(straddle, 2),
        "expected_move_pct": r(straddle / spot), "atm_iv_30d": r(atm30.iv.mean()), "iv_expiry": pd.Timestamp(e30).strftime("%Y-%m-%d"),
        "skew_25d": r(float(put25.iv.mean()) - float(call25.iv.mean())) if len(put25) and len(call25) else None,
        "pcr_volume": r(puts.volume.sum() / calls.volume.sum(), 3) if calls.volume.sum() else None,
        "pcr_oi": r(puts.oi.sum() / calls.oi.sum(), 3) if calls.oi.sum() else None,
        "max_pain_front": float(strikes[int(np.argmin(pain))]) if pain else None,
    }
    by_exp = []
    for e in exps[:8]:
        sub = df[df.expiry == e].copy()
        sub["gex"] = _gex(sub, spot)
        c = sub[(sub.type == "C") & (sub.strike >= spot)].groupby("strike").gex.sum()
        p = sub[(sub.type == "P") & (sub.strike <= spot)].groupby("strike").gex.sum()
        by_exp.append({"expiry": pd.Timestamp(e).strftime("%Y-%m-%d"), "dte": int((pd.Timestamp(e) - today).days),
                       "net_gex": r(sub.gex.sum(), 0), "call_wall": float(c.idxmax()) if len(c) else None,
                       "put_wall": float(p.idxmin()) if len(p) else None, "oi": r(sub.oi.sum(), 0)})
    return {
        "symbol": symbol, "spot": r(spot, 2), "asof": now.strftime("%Y-%m-%dT%H:%M:%SZ"),  # UTC: il sito lo mostra in ora italiana
        "views": views, "summary": summary, "by_expiry": by_exp,
        "method": ("GEX stimata da open interest e volatilità implicite Yahoo Finance (dati ritardati ~15 minuti, gamma calcolata con Black-Scholes), con l'ipotesi standard che "
                   "i market maker siano lunghi call e corti put. Scadenze fino a 90 giorni. Valori in $ per 1% di "
                   "movimento dell'indice. È una stima: non conosciamo le posizioni reali."),
    }


def chain_from_occ(occ: pd.DataFrame, yahoo: dict, max_days: int = 90, band: float = 0.2) -> dict:
    """Catena (formato standard) costruita con l'open interest ufficiale OCC e le volatilità implicite Yahoo.

    Per ogni scadenza la curva di volatilità implicita (media call/put per strike, solo valori sensati)
    è interpolata sugli strike dell'OCC; gamma e delta sono calcolate con Black-Scholes (tasso 4%).
    Se una scadenza manca su Yahoo uso la curva della scadenza Yahoo più vicina. Prezzi e volumi vengono
    da Yahoo dove il contratto c'è (servono per movimento atteso e rapporto put/call sui volumi)."""
    import math

    spot, ydf, now = parse_chain(yahoo)
    if ydf.empty:
        raise ValueError("Yahoo senza volatilità implicite")
    today = pd.Timestamp(now.date())
    ok = ydf[(ydf.iv > 0.01) & (ydf.iv < 5) & ((ydf.strike / spot - 1).abs() <= band + 0.05)]
    curves = {}
    for e, g in ok.groupby("expiry"):
        s = g.groupby("strike").iv.mean().sort_index()
        if len(s) >= 3:
            curves[pd.Timestamp(e)] = (s.index.values.astype(float), s.values.astype(float))
    if not curves:
        raise ValueError("Yahoo senza volatilità implicite valide")
    yexp = sorted(curves)
    quote = {(pd.Timestamp(r.expiry), r.type, float(r.strike)): r for r in ydf.itertuples(index=False)}
    occ = occ[(occ.expiry >= today) & (occ.expiry <= today + pd.Timedelta(days=max_days))
              & ((occ.strike / spot - 1).abs() <= band)]
    rate, opts = 0.04, []
    for row in occ.itertuples(index=False):
        e = pd.Timestamp(row.expiry)
        ce = e if e in curves else min(yexp, key=lambda x: abs(x - e))
        ks, ivs = curves[ce]
        K = float(row.strike)
        iv = float(np.interp(K, ks, ivs))
        T = max((e + pd.Timedelta(hours=21) - pd.Timestamp(now)).total_seconds() / (365 * 24 * 3600), 1 / (365 * 24))
        d1 = (math.log(spot / K) + (rate + 0.5 * iv * iv) * T) / (iv * math.sqrt(T))
        gamma = math.exp(-0.5 * d1 * d1) / (math.sqrt(2 * math.pi) * spot * iv * math.sqrt(T))
        nd1 = 0.5 * (1 + math.erf(d1 / math.sqrt(2)))
        for typ, oi in (("C", row.call_oi), ("P", row.put_oi)):
            q = quote.get((e, typ, K))
            opts.append({"option": f"SPX{e:%y%m%d}{typ}{int(round(K * 1000)):08d}", "iv": iv, "gamma": gamma,
                         "delta": nd1 if typ == "C" else nd1 - 1, "open_interest": float(oi),
                         "volume": float(q.volume) if q is not None else 0.0,
                         "bid": float(q.bid) if q is not None else 0.0, "ask": float(q.ask) if q is not None else 0.0})
    if not opts:
        raise ValueError("nessun contratto OCC nel range")
    return {"timestamp": now.strftime("%Y-%m-%d %H:%M:%S"), "data": {"current_price": spot, "options": opts},
            "source": "occ+yahoo"}

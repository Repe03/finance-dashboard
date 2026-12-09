"""Download dei dati dalle fonti esterne.

Ogni funzione registra in STATUS se la fonte ha risposto, così la pagina mostra
"Stato delle fonti dati". Nessuna fonte richiede chiavi o account.
"""
from __future__ import annotations

import io
import logging
import time

import pandas as pd
import requests

log = logging.getLogger("fd")

STATUS: dict[str, dict] = {}
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) finance-dashboard"}
_session = requests.Session()
_session.headers.update(UA)


def _ok(name: str):
    STATUS[name] = {"ok": True}


def _fail(name: str, err: Exception | str):
    STATUS[name] = {"ok": False, "error": str(err)[:300]}
    log.warning("Fonte non raggiungibile: %s (%s)", name, err)


def _get(url: str, tries: int = 3, timeout: int = 30, wait: float = 1.5) -> requests.Response:
    last = None
    for i in range(tries):
        try:
            # FRED dai server cloud va in timeout con lo User-Agent da browser: con quello standard risponde subito
            hdr = {"User-Agent": "python-requests"} if "stlouisfed.org" in url else None
            r = _session.get(url, timeout=timeout, headers=hdr)
            r.raise_for_status()
            return r
        except Exception as e:  # noqa: BLE001
            last = e
            if i < tries - 1:
                time.sleep(wait * (i + 1))
    raise last  # type: ignore[misc]


# ----------------------------------------------------------------------------- Yahoo
def yahoo_isin(isin: str) -> str | None:
    """Simbolo Yahoo di un fondo partendo dall'ISIN (ricerca di Yahoo Finance); None se non c'è."""
    try:
        r = _session.get("https://query2.finance.yahoo.com/v1/finance/search",
                         params={"q": isin, "quotesCount": 3, "newsCount": 0}, timeout=20)
        quotes = r.json().get("quotes") or []
        return quotes[0]["symbol"] if quotes else None
    except Exception as e:  # noqa: BLE001
        log.warning("Ricerca ISIN %s su Yahoo non riuscita: %s", isin, e)
        return None


# ---------------------------------------------------------------------------- Financial Times (storico fondi)
_FT = "https://markets.ft.com"
_FT_CACHE = __import__("pathlib").Path(__file__).resolve().parent.parent / "cache" / "ft"


def _ft_xid(isin: str, currencies=("EUR", "USD", "GBP", "CHF")) -> tuple[str, str] | None:
    import re
    for c in currencies:
        try:
            h = _session.get(f"{_FT}/data/funds/tearsheet/summary", params={"s": f"{isin}:{c}"}, timeout=30).text
        except Exception:  # noqa: BLE001
            continue
        m = re.search(r'&quot;xid&quot;:&quot;(\d+)&quot;', h) or re.search(r'"xid":"(\d+)"', h)
        if m:
            return m.group(1), c
    return None


def _ft_year(xid: str, a: pd.Timestamp, b: pd.Timestamp) -> pd.Series:
    import re
    j = _session.get(f"{_FT}/data/equities/ajax/get-historical-prices",
                     params={"startDate": a.strftime("%Y/%m/%d"), "endDate": b.strftime("%Y/%m/%d"), "symbol": xid},
                     timeout=30).json()
    out = {}
    for row in re.findall(r"<tr>(.*?)</tr>", j.get("html", ""), re.S):
        cells = re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)
        if len(cells) < 5:
            continue
        d = re.search(r'mod-ui-hide-small-below">([^<]+)<', cells[0])
        try:
            out[pd.to_datetime(d.group(1), format="%A, %B %d, %Y")] = float(re.sub(r"[^\d.\-]", "", cells[4]))
        except Exception:  # noqa: BLE001
            continue
    return pd.Series(out, dtype=float).sort_index()


def ft_history(isin: str, start: str = "2005-01-01") -> tuple[pd.Series, str] | None:
    """Storico giornaliero del valore della quota da FT (markets.ft.com), dal lancio del fondo.
    Salvato in pipeline/cache/ft: ai giri successivi scarica solo i giorni nuovi.
    Restituisce (serie, valuta) oppure None. Nota: è il valore della quota, senza cedole reinvestite."""
    label = "FT storico fondi"
    _FT_CACHE.mkdir(parents=True, exist_ok=True)
    f = _FT_CACHE / f"{isin}.csv"
    old, cur, xid = None, None, None
    if f.exists():
        try:
            df = pd.read_csv(f, index_col=0, parse_dates=True)
            old = df["v"].dropna()
            cur, xid = str(df["cur"].iloc[0]), str(df["xid"].iloc[0])
        except Exception:  # noqa: BLE001
            old = None
    if xid is None:
        r = _ft_xid(isin)
        if r is None:
            return None
        xid, cur = r
    today = pd.Timestamp.today().normalize()
    a = (old.index.max() - pd.Timedelta(days=7)) if old is not None and len(old) else pd.Timestamp(start)
    parts, empty = [], 0
    y = a
    try:
        while y <= today:
            b = min(y + pd.DateOffset(years=1) - pd.Timedelta(days=1), today)
            s = _ft_year(xid, y, b)
            if len(s):
                parts.append(s)
            elif old is None and not parts:
                empty += 1  # fondo non ancora nato: salto avanti
            y = b + pd.Timedelta(days=1)
            time.sleep(0.3)
    except Exception as e:  # noqa: BLE001
        log.warning("FT %s: %s", isin, e)
    new = pd.concat(([old] if old is not None else []) + parts) if (parts or old is not None) else None
    if new is None or not len(new):
        return None
    new = new[~new.index.duplicated(keep="last")].sort_index()
    pd.DataFrame({"v": new, "cur": cur, "xid": xid}).to_csv(f)
    STATUS.setdefault(label, {"ok": True})
    return new, cur


def splice(long: pd.Series | None, recent: pd.Series | None) -> pd.Series | None:
    """Unisce uno storico lungo (FT) con una serie recente (Yahoo): la recente, riscalata al livello della
    lunga nell'ultimo giorno in comune, aggiunge solo i giorni dopo la fine della lunga."""
    if long is None or not len(long):
        return recent
    if recent is None or not len(recent):
        return long
    common = long.index.intersection(recent.index)
    if not len(common):
        return long
    d = common.max()
    k = long.loc[d] / recent.loc[d]
    tail = recent[recent.index > long.index.max()] * k
    return pd.concat([long, tail]).sort_index()


def yahoo_daily(tickers: list[str], start: str = "2000-01-01", label: str = "Yahoo") -> dict[str, pd.Series]:
    """Chiusure giornaliere aggiustate (dividendi reinvestiti) per ogni ticker."""
    import yfinance as yf

    tickers = list(dict.fromkeys(tickers))
    out: dict[str, pd.Series] = {}
    try:
        df = yf.download(tickers, start=start, auto_adjust=True, progress=False, group_by="ticker", threads=True)
    except Exception as e:  # noqa: BLE001
        _fail(label, e)
        return out
    for t in tickers:
        try:
            s = df[t]["Close"] if isinstance(df.columns, pd.MultiIndex) else df["Close"]
            s = s.dropna()
            s.index = pd.to_datetime(s.index).tz_localize(None).normalize()
            s = s[~s.index.duplicated(keep="last")]
            if len(s):
                out[t] = s.astype(float)
        except Exception:  # noqa: BLE001
            pass
    missing = [t for t in tickers if t not in out]
    if len(out) == 0:
        _fail(label, "nessun dato ricevuto")
    elif missing:
        STATUS[label] = {"ok": True, "note": "mancano: " + ", ".join(missing)}
        log.warning("%s: nessun dato per %s", label, ", ".join(missing))
    else:
        _ok(label)
    return out


def yahoo_intraday(tickers: list[str]) -> dict[str, pd.Series]:
    """Barre da 5 minuti degli ultimi 5 giorni (ritardo Yahoo ~15 minuti)."""
    import yfinance as yf

    label = "Yahoo intraday (pagina Oggi)"
    out: dict[str, pd.Series] = {}
    try:
        df = yf.download(tickers, period="5d", interval="5m", auto_adjust=False, progress=False,
                         group_by="ticker", threads=True, prepost=False)
    except Exception as e:  # noqa: BLE001
        _fail(label, e)
        return out
    for t in tickers:
        try:
            s = (df[t]["Close"] if isinstance(df.columns, pd.MultiIndex) else df["Close"]).dropna()
            if s.index.tz is None:
                s.index = s.index.tz_localize("UTC")
            else:
                s.index = s.index.tz_convert("UTC")
            if len(s):
                out[t] = s.astype(float)
        except Exception:  # noqa: BLE001
            pass
    if out:
        _ok(label)
    else:
        _fail(label, "nessun dato ricevuto")
    return out


# ----------------------------------------------------------------------------- FRED (senza chiave)
def fred(series_id: str, start: str = "1947-01-01") -> pd.Series | None:
    name = f"FRED {series_id}"
    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series_id}&cosd={start}"
    try:
        r = _get(url)
        df = pd.read_csv(io.StringIO(r.text))
        df.columns = ["date", "v"]
        df["date"] = pd.to_datetime(df["date"])
        df["v"] = pd.to_numeric(df["v"], errors="coerce")
        s = df.dropna().set_index("date")["v"]
        if s.empty:
            raise ValueError("serie vuota")
        _ok(name)
        return s
    except Exception as e:  # noqa: BLE001
        _fail(name, e)
        return None


# ----------------------------------------------------------------------------- BCE (SDMX, senza chiave)
_ECB_CACHE = __import__("pathlib").Path(__file__).resolve().parent.parent / "cache" / "bce"
_ECB_FAILS = [0]  # serie BCE fallite in questo giro: se la BCE è proprio giù non insisto (il giro ha un tempo massimo)


def ecb(flow: str, key: str, label: str, start: str = "2004-01-01") -> pd.Series | None:
    """Serie dalla BCE. Il server della BCE a volte risponde "503 non disponibile" o non risponde per
    qualche minuto: per questo
    - riprova più volte con attese crescenti (fino a circa 1 minuto in tutto);
    - salva ogni serie in pipeline/cache/bce e ai giri successivi scarica solo gli ultimi mesi (richiesta leggera);
    - se la BCE resta irraggiungibile usa l'ultima copia salvata, invece di lasciare il dato vuoto."""
    _ECB_CACHE.mkdir(parents=True, exist_ok=True)
    f = _ECB_CACHE / (f"{flow}_{key}".replace("/", "_").replace("+", "_") + ".csv")
    old = None
    if f.exists():
        try:
            old = pd.read_csv(f, index_col=0, parse_dates=True).iloc[:, 0].dropna().sort_index()
            old = old if len(old) else None
        except Exception:  # noqa: BLE001
            old = None
    # con una copia salvata basta scaricare l'ultimo anno (le revisioni BCE toccano solo i dati recenti)
    since = (old.index.max() - pd.DateOffset(years=1)).strftime("%Y-%m-%d") if old is not None else start
    url = f"https://data-api.ecb.europa.eu/service/data/{flow}/{key}?format=csvdata&startPeriod={since}"
    try:
        down = _ECB_FAILS[0] >= 2
        r = _get(url, tries=2 if down else 5, timeout=20 if down else 45, wait=4)
        df = pd.read_csv(io.StringIO(r.text))
        s = pd.Series(pd.to_numeric(df["OBS_VALUE"], errors="coerce").values,
                      index=pd.to_datetime(df["TIME_PERIOD"])).dropna().sort_index()
        if s.empty:
            raise ValueError("serie vuota")
        if old is not None:
            s = pd.concat([old[old.index < s.index.min()], s])
        s = s[~s.index.duplicated(keep="last")]
        try:
            s.rename("v").to_csv(f, index_label="date")
        except Exception:  # noqa: BLE001
            log.warning("Copia BCE non salvata: %s", f)
        _ok(label)
        return s
    except Exception as e:  # noqa: BLE001
        _ECB_FAILS[0] += 1
        if old is not None:
            log.warning("BCE non raggiungibile per %s (%s): uso la copia salvata (ultimo dato %s)",
                        label, e, f"{old.index.max():%Y-%m-%d}")
            STATUS[label] = {"ok": True, "note": f"BCE non raggiungibile: dati dell'ultimo scarico (fino al "
                                                 f"{old.index.max():%d/%m/%Y})"}
            return old
        _fail(label, e)
        return None


def ecb_hicp_new(core: bool, label: str) -> pd.Series | None:
    """HICP area euro dal nuovo dataset BCE "HICP" (ECOICOP 2, base 2025, da febbraio 2026).
    La chiave della serie non è documentata in modo stabile: la cerco nel catalogo del dataset
    (titoli delle serie) e scarico la più aggiornata tra le candidate."""
    try:
        cat = pd.read_csv(io.StringIO(_get("https://data-api.ecb.europa.eu/service/data/HICP"
                                           "?detail=nodata&format=csvdata", timeout=120).text), dtype=str)
        cols = {c.upper(): c for c in cat.columns}
        title = next((cols[c] for c in ("TITLE", "TITLE_COMPL") if c in cols), None)
        keyc = cols.get("KEY")
        if keyc is None:
            dims = [c for c in cat.columns if c.isupper() and c not in ("TITLE", "TITLE_COMPL")]
            cat["KEY"] = cat[dims].astype(str).agg(".".join, axis=1)
            keyc = "KEY"
        tparts = [cat[cols[c]].fillna("") for c in ("TITLE", "TITLE_COMPL") if c in cols]
        txt = (tparts[0] + " " + tparts[1] if len(tparts) > 1 else tparts[0] if tparts else cat[keyc]).str.lower()
        k = cat[keyc].astype(str)
        ok = k.str.startswith("HICP.M.") | k.str.startswith("M.")
        ok &= k.str.contains(r"\.(?:U2|I9)\.", regex=True) & k.str.contains("ANR")
        if core:
            ok &= txt.str.contains("energy") & txt.str.contains("food")
            ok &= txt.str.contains("excl") | txt.str.contains("exclud")
        else:
            ok &= txt.str.contains("overall") | txt.str.contains("all-items") | txt.str.contains("all items")
            ok &= ~txt.str.contains("excl")
        keys = [x.split("HICP.", 1)[-1] for x in k[ok].tolist()][:8]
        if not keys:
            raise ValueError("nessuna serie trovata nel catalogo HICP")
        best = None
        for key in keys:
            try:
                df = pd.read_csv(io.StringIO(_get(f"https://data-api.ecb.europa.eu/service/data/HICP/{key}"
                                                  "?format=csvdata&startPeriod=1997-01", tries=2).text))
                x = pd.Series(pd.to_numeric(df["OBS_VALUE"], errors="coerce").values,
                              index=pd.to_datetime(df["TIME_PERIOD"])).dropna().sort_index()
                if len(x) and x.abs().max() < 30 and (best is None or x.index.max() > best[1].index.max()):
                    best = (key, x)
            except Exception:  # noqa: BLE001
                continue
        if best is None:
            raise ValueError("serie candidate vuote")
        STATUS[label] = {"ok": True, "note": f"serie {best[0]}, ultimo dato {best[1].index.max():%Y-%m}"}
        return best[1]
    except Exception as e:  # noqa: BLE001
        _fail(label, e)
        return None


def ecb_yield(tenor: str, all_issuers: bool = False) -> pd.Series | None:
    """Curva BCE (spot rate). tenor: SR_3M, SR_1Y, ..., SR_30Y."""
    kind = "G_N_C" if all_issuers else "G_N_A"
    label = f"BCE curva {'tutti emittenti' if all_issuers else 'AAA'} {tenor}"
    return ecb("YC", f"B.U2.EUR.4F.{kind}.SV_C_YM.{tenor}", label)


def ecb_long_rate(country: str) -> pd.Series | None:
    """Rendimento decennale mensile dei titoli di Stato (statistiche di convergenza)."""
    names = {"IT": "BCE BTP 10A (mensile)", "DE": "BCE Bund 10A (mensile)"}
    return ecb("IRS", f"M.{country}.L.L40.CI.0000.EUR.N.Z", names.get(country, f"BCE 10A {country}"), start="1995-01-01")


# ----------------------------------------------------------------------------- Shiller (CAPE)
def _parse_shiller(content: bytes) -> pd.DataFrame:
    raw = pd.read_excel(io.BytesIO(content), sheet_name="Data", header=None)
    # la riga d'intestazione è quella che contiene "Date" nella prima colonna;
    # alcune intestazioni sono spezzate su più righe, quindi unisco le 3 righe sopra
    hdr = raw.index[raw.iloc[:, 0].astype(str).str.strip().eq("Date")][0]
    cols = []
    for j in range(raw.shape[1]):
        parts = [str(raw.iat[k, j]).strip() for k in range(max(0, hdr - 3), hdr + 1)]
        cols.append(" ".join(p for p in parts if p and p.lower() != "nan"))
    df = raw.iloc[hdr + 1:].copy()
    df.columns = range(raw.shape[1])
    low = [c.lower() for c in cols]
    cape_j = next(j for j, c in enumerate(low) if c.endswith("cape") and "tr" not in c.split())
    ecy_j = next((j for j, c in enumerate(low) if "excess" in c and "yield" in c), None)
    d = pd.to_numeric(df[0], errors="coerce")
    year = d.floordiv(1)
    month = ((d - year) * 100).round().astype("Int64")
    ok = year.notna() & month.between(1, 12)
    idx = pd.to_datetime(dict(year=year[ok].astype(int), month=month[ok].astype(int), day=1))
    out = pd.DataFrame({"cape": pd.to_numeric(df.loc[ok, cape_j], errors="coerce").values}, index=idx.values)
    if ecy_j is not None:
        e = pd.to_numeric(df.loc[ok, ecy_j], errors="coerce").values
        out["ecy"] = e * 100 if pd.Series(e).dropna().abs().max() < 1 else e
    return out.dropna(how="all")


def shiller() -> pd.DataFrame | None:
    """CAPE ed Excess CAPE Yield dal file mensile di Robert Shiller (tiene la versione più aggiornata)."""
    label = "Shiller CAPE (ie_data.xls)"
    urls = []
    # il link al file cambia a ogni aggiornamento: lo leggo dalla pagina ufficiale shillerdata.com
    try:
        import re
        page = _get("https://shillerdata.com/", tries=2).text
        urls += [h.replace("&amp;", "&") for h in re.findall(r'href="([^"]*ie_data\.xls[^"]*)"', page)]
        urls = [("https:" + u) if u.startswith("//") else u for u in urls]
    except Exception as e:  # noqa: BLE001
        log.warning("shillerdata.com non raggiungibile: %s", e)
    urls += ["https://img1.wsimg.com/blobby/go/e5e77e0b-59d1-44d9-ab25-4763ac982e53/downloads/ie_data.xls",
             "http://www.econ.yale.edu/~shiller/data/ie_data.xls"]
    best, last = None, None
    for url in urls:
        try:
            df = _parse_shiller(_get(url, timeout=60).content)
            if best is None or df["cape"].dropna().index.max() > best["cape"].dropna().index.max():
                best = df
        except Exception as e:  # noqa: BLE001
            last = e
    if best is None:
        _fail(label, last or "errore")
        return None
    # se il file è indietro, completo il CAPE con le copie mensili pubbliche dei dati di Shiller
    end = best["cape"].dropna().index.max()
    if end < pd.Timestamp.today() - pd.DateOffset(months=2):
        for url in ("https://www.thetrading.tools/data/indicators/shiller-cape.csv",
                    "https://eco3min.fr/dataset/sp500-cape-ratio.csv"):
            try:
                c = pd.read_csv(io.StringIO(_get(url, tries=2).text))
                dcol = next(x for x in c.columns if "date" in x.lower())
                vcol = next(x for x in c.columns if x != dcol and pd.api.types.is_numeric_dtype(c[x]))
                ext = pd.Series(c[vcol].values, index=pd.to_datetime(c[dcol]).dt.to_period("M").dt.to_timestamp())
                ext = ext[(ext.index > end) & ext.between(3, 80)].dropna()
                if len(ext):
                    best = pd.concat([best, pd.DataFrame({"cape": ext})]).sort_index()
                    STATUS[label] = {"ok": True, "note": f"file Shiller fino a {end:%Y-%m}, completato fino a "
                                                        f"{ext.index.max():%Y-%m} con {url.split('/')[2]}"}
                    return best
            except Exception as e:  # noqa: BLE001
                log.warning("CAPE da %s non disponibile: %s", url, e)
    if end < pd.Timestamp.today() - pd.DateOffset(months=6):
        STATUS[label] = {"ok": True, "note": f"file fermo a {end:%Y-%m}"}
    else:
        _ok(label)
    return best


# ----------------------------------------------------------------------------- CBOE (opzioni)
def cboe_chain(symbol: str = "_SPX") -> dict | None:
    label = "CBOE catena opzioni"
    try:
        r = _get(f"https://cdn.cboe.com/api/global/delayed_quotes/options/{symbol}.json", timeout=60)
        j = r.json()
        _ok(label)
        return j
    except Exception as e:  # noqa: BLE001
        _fail(label, e)
        return None


_MESI = {m: i + 1 for i, m in enumerate(["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"])}


def parse_occ_series(text: str, products: tuple[str, ...] = ("SPX", "SPXW")) -> pd.DataFrame:
    """Legge il file "Series Search" dell'OCC (testo separato da tabulazioni, una riga per scadenza e strike):
    ProductSymbol, anno, mese, giorno, strike intero, strike decimali (millesimi), C/P, OI call, OI put, limite.
    Restituisce expiry, strike, product, call_oi, put_oi (sommati se lo stesso contratto compare due volte)."""
    rows = []
    for line in text.splitlines():
        f = [x.strip() for x in (line.split("\t") if "\t" in line else line.split())]
        f = [x for x in f if x != ""]
        if len(f) < 8 or f[0].upper() not in products:
            continue
        try:
            y, mo, d = int(f[1]), f[2].upper(), int(f[3])
            mo = int(mo) if mo.isdigit() else _MESI[mo[:3]]
            if y < 100:
                y += 2000
            strike = int(f[4]) + int(f[5]) / 1000 if f[5].isdigit() else float(f[4])
            nums = [x.replace(",", "") for x in f[6:]]
            nums = [float(x) for x in nums if x.replace(".", "", 1).isdigit()]
            if len(nums) < 2:
                continue
            rows.append({"expiry": pd.Timestamp(y, mo, d), "strike": strike, "product": f[0].upper(),
                         "call_oi": nums[0], "put_oi": nums[1]})
        except (ValueError, KeyError):
            continue
    df = pd.DataFrame(rows)
    if df.empty:
        return df
    return df.groupby(["expiry", "strike"], as_index=False)[["call_oi", "put_oi"]].sum()


def occ_open_interest(symbol: str = "SPX") -> pd.DataFrame | None:
    """Open interest ufficiale per contratto dall'OCC (cassa di compensazione USA), aggiornato una volta al
    giorno. L'OCC prevede lo scarico automatico di questo report ("batch processing")."""
    label = "OCC open interest"
    try:
        r = _get(f"https://marketdata.theocc.com/series-search?symbolType=U&symbol={symbol}", timeout=90)
        df = parse_occ_series(r.text)
        if df.empty or df.call_oi.sum() + df.put_oi.sum() <= 0:
            raise ValueError("file OCC vuoto o in formato inatteso: " + r.text[:200].replace("\n", " | "))
        _ok(label)
        return df
    except Exception as e:  # noqa: BLE001
        _fail(label, e)
        return None


def yahoo_spx_chain(max_days: int = 90, max_expiries: int = 25, underlying: str = "^SPX") -> dict | None:
    """Catena opzioni SPX da Yahoo Finance, convertita nello stesso formato CBOE.

    Yahoo non fornisce le greche: gamma e delta sono calcolate con Black-Scholes dalla
    volatilità implicita di ogni opzione (tasso 4%, dividendi ignorati)."""
    import math
    from datetime import datetime, timezone

    import yfinance as yf

    label = "Yahoo opzioni SPX" if underlying == "^SPX" else f"Yahoo opzioni {underlying} (convertite in punti SPX)"
    try:
        tk = yf.Ticker(underlying)
        hist = tk.history(period="5d", interval="1m")
        spot = float(hist["Close"].dropna().iloc[-1]) if len(hist) else float(tk.fast_info["last_price"])
        # opzioni su un ETF (es. SPY): converto strike e prezzi in punti SPX e riduco l'open interest in
        # proporzione, così la gamma in dollari resta quella vera dell'ETF
        k = 1.0
        if underlying != "^SPX":
            sh = yf.Ticker("^SPX").history(period="5d", interval="1m")["Close"].dropna()
            k = float(sh.iloc[-1]) / spot
            spot = spot * k
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        today = pd.Timestamp(now.date())
        exps = [e for e in tk.options if today <= pd.Timestamp(e) <= today + pd.Timedelta(days=max_days)][:max_expiries]
        if not exps:
            raise ValueError("nessuna scadenza disponibile")
        rate = 0.04
        opts = []
        for e in exps:
            ch = tk.option_chain(e)
            T = max((pd.Timestamp(e) + pd.Timedelta(hours=21) - pd.Timestamp(now)).total_seconds() / (365 * 24 * 3600),
                    1 / (365 * 24))
            for typ, df in (("C", ch.calls), ("P", ch.puts)):
                for row in df.itertuples(index=False):
                    K = float(row.strike) * k
                    iv = float(row.impliedVolatility or 0)
                    if not (0.01 < iv < 5):
                        gamma = delta = 0.0
                    else:
                        d1 = (math.log(spot / K) + (rate + 0.5 * iv * iv) * T) / (iv * math.sqrt(T))
                        gamma = math.exp(-0.5 * d1 * d1) / (math.sqrt(2 * math.pi) * spot * iv * math.sqrt(T))
                        nd1 = 0.5 * (1 + math.erf(d1 / math.sqrt(2)))
                        delta = nd1 if typ == "C" else nd1 - 1
                    oi = (row.openInterest if row.openInterest == row.openInterest else 0) / k
                    vol = (row.volume if row.volume == row.volume else 0) / k
                    opts.append({"option": f"SPX{pd.Timestamp(e):%y%m%d}{typ}{int(round(K * 1000)):08d}",
                                 "iv": iv, "gamma": gamma, "delta": delta, "open_interest": float(oi or 0),
                                 "volume": float(vol or 0), "bid": float(row.bid or 0) * k, "ask": float(row.ask or 0) * k})
        if not opts:
            raise ValueError("catena vuota")
        _ok(label)
        return {"timestamp": now.strftime("%Y-%m-%d %H:%M:%S"), "data": {"current_price": spot, "options": opts},
                "source": "yahoo", "underlying": underlying}
    except Exception as e:  # noqa: BLE001
        _fail(label, e)
        return None


# ----------------------------------------------------------------------------- Eurostat (SDMX, senza chiave)
def eurostat(dataset: str, keys: list[str], label: str, start: str = "1997-01") -> pd.Series | None:
    """Prova più chiavi (es. EA20 e EA) e tiene la serie più aggiornata."""
    best, last = None, None
    for key in keys:
        url = (f"https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/{dataset}/{key}"
               f"?format=SDMX-CSV&startPeriod={start}")
        try:
            df = pd.read_csv(io.StringIO(_get(url, tries=2).text))
            s = pd.Series(pd.to_numeric(df["OBS_VALUE"], errors="coerce").values,
                          index=pd.to_datetime(df["TIME_PERIOD"])).dropna().sort_index()
            if len(s) and (best is None or s.index.max() > best.index.max()):
                best = s
        except Exception as e:  # noqa: BLE001
            last = e
    if best is None:
        _fail(label, last or "serie vuota")
        return None
    STATUS[label] = {"ok": True, "note": f"ultimo dato {best.index.max():%Y-%m}"}
    return best


def eurostat_json(dataset: str, params: dict, geos: list[str], label: str) -> pd.Series | None:
    """API Eurostat a parametri (indipendente dall'ordine delle dimensioni); tiene l'area più aggiornata."""
    best, last = None, None
    for g in geos:
        q = "&".join(f"{k}={v}" for k, v in {**params, "geo": g}.items())
        try:
            j = _get(f"https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/{dataset}?{q}", tries=2).json()
            pos = j["dimension"]["time"]["category"]["index"]
            inv = {v: k for k, v in pos.items()}
            s = pd.Series({pd.Timestamp(inv[int(k)].replace("M", "-") + ("-01" if "M" in inv[int(k)] else "")): float(v)
                           for k, v in j["value"].items() if int(k) in inv}).sort_index()
            if len(s) and (best is None or s.index.max() > best.index.max()):
                best = s
        except Exception as e:  # noqa: BLE001
            last = e
    if best is None:
        _fail(label, last or "serie vuota")
        return None
    STATUS[label] = {"ok": True, "note": f"ultimo dato {best.index.max():%Y-%m}"}
    return best


def oecd_cpi(country: str, label: str) -> pd.Series | None:
    """Inflazione CPI % annua dall'OCSE (API SDMX pubblica, senza chiave), es. JPN, CHN."""
    url = ("https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,1.0/"
           f"{country}.M.N.CPI.PA._T.N.GY?startPeriod=2000-01&dimensionAtObservation=AllDimensions")
    try:
        r = _session.get(url + "&format=csvfile", timeout=60)
        if r.status_code != 200 or "OBS_VALUE" not in r.text[:3000]:
            r = _session.get(url, timeout=60, headers={"Accept": "application/vnd.sdmx.data+csv; charset=utf-8"})
        r.raise_for_status()
        df = pd.read_csv(io.StringIO(r.text))
        s = pd.Series(pd.to_numeric(df["OBS_VALUE"], errors="coerce").values,
                      index=pd.to_datetime(df["TIME_PERIOD"])).dropna().sort_index()
        s = s[~s.index.duplicated(keep="last")]
        if not len(s):
            raise ValueError("serie vuota")
        STATUS[label] = {"ok": True, "note": f"ultimo dato {s.index.max():%Y-%m}"}
        return s
    except Exception as e:  # noqa: BLE001
        _fail(label, e)
        return None


def freshest(*series: pd.Series | None) -> pd.Series | None:
    """Tra più fonti dello stesso dato, la versione più completa e aggiornata.
    Parte dalla serie con lo storico più lungo e aggiunge i mesi più recenti delle altre
    (utile quando una fonte cambia codice e la nuova serie ha poco storico)."""
    ok = [s.dropna() for s in series if s is not None and len(s.dropna())]
    if not ok:
        return None
    out = min(ok, key=lambda s: s.index.min())
    for s in sorted(ok, key=lambda s: s.index.max()):
        newer = s[s.index > out.index.max()]
        if len(newer):
            out = pd.concat([out, newer])
    return out

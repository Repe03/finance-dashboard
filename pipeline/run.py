"""Finance Dashboard: aggiornamento dati e server locale.

Uso:
  python run.py            avvia la dashboard (server locale + aggiornamenti automatici)
  python run.py full       ricalcola tutto una volta (macro, mercati, fondi, prezzi, opzioni)
  python run.py live       aggiorna solo i prezzi del giorno
  python run.py options    aggiorna solo le opzioni SPX
"""
from __future__ import annotations

import functools
import json
import logging
import sys
import threading
import time
import webbrowser
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import yaml

from fd import builders

ROOT = Path(__file__).resolve().parent
SITE = ROOT.parent / "site"
DATA = SITE / "data"

logging.basicConfig(level=logging.INFO, format="%(asctime)s  %(message)s", datefmt="%H:%M:%S")
logging.getLogger("yfinance").setLevel(logging.CRITICAL)
log = logging.getLogger("fd")


def load_cfg() -> dict:
    with open(ROOT / "config.yaml", encoding="utf-8") as f:
        return yaml.safe_load(f)


def safe_run(mode: str, cfg: dict) -> None:
    t0 = time.time()
    try:
        builders.run(mode, cfg, DATA)
        log.info("Aggiornamento '%s' completato in %.0f s", mode, time.time() - t0)
    except Exception:  # noqa: BLE001
        log.exception("Aggiornamento '%s' fallito: la pagina continua a mostrare i dati precedenti", mode)


def hours_since_full() -> float:
    try:
        m = json.loads((DATA / "meta.json").read_text(encoding="utf-8"))
        if m.get("demo") or m.get("schema", 1) < builders.SCHEMA:
            return 1e9
        t = datetime.fromisoformat(m["full_updated_at"])
        return (datetime.now(timezone.utc) - t).total_seconds() / 3600
    except Exception:  # noqa: BLE001
        return 1e9


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *a):  # niente righe di log per ogni richiesta
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def serve(cfg: dict) -> None:
    upd = cfg.get("aggiornamento", {})
    port = int(upd.get("porta", 8000))
    handler = functools.partial(QuietHandler, directory=str(SITE))
    httpd = ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    url = f"http://localhost:{port}/"
    log.info("Dashboard su %s  (chiudi questa finestra per fermarla)", url)

    if hours_since_full() >= float(upd.get("analisi_complete_ore", 12)):
        log.info("Primo calcolo completo: può richiedere qualche minuto…")
        safe_run("full", cfg)
    webbrowser.open(url)

    every_live = 60 * float(upd.get("prezzi_minuti", 5))
    every_opt = 60 * float(upd.get("opzioni_minuti", 15))
    last_live = time.time()
    last_opt = 0.0  # opzioni subito al primo giro
    while True:
        time.sleep(20)
        now = time.time()
        try:
            cfg = load_cfg()  # le modifiche a config.yaml valgono dal giro successivo
        except Exception:  # noqa: BLE001
            log.exception("config.yaml non leggibile, uso la versione precedente")
        if hours_since_full() >= float(upd.get("analisi_complete_ore", 12)):
            safe_run("full", cfg)
            last_live = last_opt = time.time()
            continue
        if now - last_live >= every_live:
            safe_run("live", cfg)
            last_live = time.time()
        if now - last_opt >= every_opt:
            safe_run("options", cfg)
            last_opt = time.time()


def main() -> None:
    cfg = load_cfg()
    mode = sys.argv[1] if len(sys.argv) > 1 else "serve"
    if mode == "serve":
        try:
            serve(cfg)
        except KeyboardInterrupt:
            pass
    elif mode in ("full", "live", "options"):
        safe_run(mode, cfg)
    else:
        print(__doc__)


if __name__ == "__main__":
    main()

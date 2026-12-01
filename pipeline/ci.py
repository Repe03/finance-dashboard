"""Aggiornamento automatico online (GitHub Actions).

Decide da solo cosa fare a ogni giro:
- analisi complete (fondi, macro, mercati) se le ultime hanno più di N ore (config: aggiornamento.analisi_complete_ore)
- altrimenti solo i prezzi del giorno e le opzioni SPX.
Con l'argomento "full" ricalcola tutto comunque.
"""
import sys

import run

cfg = run.load_cfg()
ore = float(cfg.get("aggiornamento", {}).get("analisi_complete_ore", 12))
forza = len(sys.argv) > 1 and sys.argv[1] == "full"
mode = "full" if forza or run.hours_since_full() >= ore else "live"
run.log.info("Giro automatico: modalità %s", mode)
run.safe_run(mode, cfg)
if mode == "live":  # le opzioni SPX seguono i prezzi del giorno (nel giro completo sono già incluse)
    run.safe_run("options", cfg)

# Finance Dashboard

La dashboard gira sul tuo computer: uno script Python scarica i dati, la pagina web li mostra nel browser.

## Avvio

1. Doppio clic su **avvia_dashboard.bat**.
2. La prima volta installa le librerie (1-2 minuti) e fa il primo calcolo completo (qualche minuto).
3. Il browser si apre da solo su http://localhost:8000. Tieni aperta la finestra nera: finché è aperta i dati si aggiornano.

## Cosa si aggiorna e quando

| Dati | Frequenza | Fonte |
| --- | --- | --- |
| Prezzi del giorno (Mercati) | ogni 5 minuti, ritardo ~15 min | Yahoo Finance |
| Opzioni SPX (gamma, livelli) | ogni 15 minuti, ritardo ~15 min | CBOE |
| Fondi, tassi, macro, valutazioni | ogni 12 ore | Yahoo, FRED, BCE, Shiller |

La pagina si ricarica da sola ogni 5 minuti. Le frequenze si cambiano in `pipeline/config.yaml`, sezione `aggiornamento`.
In fondo alla pagina, "Stato delle fonti dati" dice se qualche fonte non ha risposto.

## Comandi manuali (dalla cartella pipeline)

```
python run.py full      ricalcola tutto
python run.py live      solo prezzi del giorno
python run.py options   solo opzioni SPX
```

## Aggiungere i tuoi fondi

In `pipeline/config.yaml`, sezione `fondi`, sostituisci gli strumenti di esempio con i tuoi (ticker Yahoo).
Il passo successivo sarà collegare ogni fondo al suo ETF di confronto.

## Cartelle

- `site/` la pagina (index.html, app.js, style.css) e i dati in `site/data/`
- `pipeline/` lo script Python (`run.py`, codice in `fd/`, impostazioni in `config.yaml`)

/* Icona "i" con spiegazione accanto a ogni titolo, indicatore e colonna della dashboard.
   Le spiegazioni sono abbinate al testo del titolo: la prima regola che corrisponde vince. */
const INFO = [
  [/^caratteristiche del fondo/, "Cosa porta il fondo al portafoglio nel suo ruolo: costi dalla scheda FT, gestori attuali e anno di inizio, extra-rendimento sul benchmark negli ultimi 5 anni ed effetto dell'ultimo cambio di gestione. Descrittiva, senza giudizi."],
  [/^ocf$/, "Ongoing charges figure: costi correnti annui della classe, già dedotti dal NAV (fonte FT). Non comprende eventuali commissioni di performance."],
  [/^entrata max$/, "Commissione massima di sottoscrizione prevista dal prospetto; quella applicata da ING può essere più bassa."],
  [/^sri stimato$/, "Indicatore sintetico di rischio PRIIPs (1-7) stimato dalla volatilità a 5 anni: va confrontato con quello scritto nel KID."],
  [/^extra 5a$/, "Rendimento annuo del fondo meno quello del suo benchmark negli ultimi 5 anni, al netto di tutti i costi del fondo."],
  [/^ir 5a$/, "Information ratio: extra-rendimento diviso tracking error. Quanto extra-rendimento il gestore produce per unità di scostamento dall'indice."],
  [/^down capture 5a$/, "Quota dei mesi negativi del benchmark che il fondo subisce: sotto 100 il fondo cade meno dell'indice, sopra 100 di più."],
  [/^cambio di gestione/, "Extra-rendimento prima e dopo l'ultimo cambio di gestore o di politica d'investimento. t sopra 2 = risultato difficilmente dovuto al caso; con pochi anni di storia nessuna conclusione è possibile."],
  // ---------------------------------------------------------------- generali / Mercati
  [/^umore del mercato/, "Indice composito da 0 (paura estrema) a 100 (avidità estrema), calcolato dalla dashboard come media di: livello del VIX rispetto all'ultimo anno, struttura del VIX (VIX/VIX a 3 mesi), spread high yield rispetto all'ultimo anno, distanza dell'S&P 500 dalla media a 200 giorni e quota di settori sopra la propria media a 200 giorni. Paura estrema spesso coincide con buoni punti d'ingresso, avidità estrema con mercati tirati."],
  [/^oggi$/, "Quotazioni della giornata per i principali strumenti del mercato scelto. La linea è l'andamento intraday; il colore indica se il prezzo è sopra o sotto la chiusura precedente. I dati Yahoo possono avere 15 minuti di ritardo."],
  [/^andamento$/, "Grafico del prezzo (fondi: valore quota con dividendi reinvestiti dove la fonte li include) nel periodo scelto, con il benchmark ribasato allo stesso punto di partenza. Sotto, la perdita dal massimo precedente (drawdown)."],
  [/^strumento$/, "Nome dell'indice, ETF o strumento."],
  [/^ultimo$/, "Ultimo prezzo o valore disponibile."],
  [/^1g$/, "Variazione dell'ultimo giorno di borsa."],
  [/^1s$/, "Variazione dell'ultima settimana (5 giorni di borsa)."],
  [/^1m$/, "Variazione dell'ultimo mese."],
  [/^3m$/, "Variazione degli ultimi 3 mesi."],
  [/^ytd$/, "Variazione da inizio anno (year to date)."],
  [/^1a$/, "Variazione dell'ultimo anno."],
  [/^vs media 200g$/, "Distanza percentuale del prezzo dalla sua media mobile a 200 giorni. Sopra zero = trend di lungo periodo al rialzo; molto sopra (es. oltre +15%) = mercato tirato; sotto zero = trend negativo."],
  [/^vol 1m$/, "Volatilità realizzata dell'ultimo mese, annualizzata: quanto ha oscillato il prezzo nelle ultime settimane."],
  [/^1 anno$/, "Mini grafico dell'ultimo anno."],
  [/^settori oggi$/, "Variazione di oggi dei settori dell'S&P 500 (ETF settoriali): mostra chi guida la giornata e se il rialzo o il ribasso è diffuso o concentrato."],
  [/^settori e fattori$/, "Rendimenti dei settori e dei fattori (value, growth, small cap, momentum, qualità…) su più orizzonti. Serve a capire quale stile sta guidando il mercato."],
  [/^settori europei$/, "Rendimenti dei settori dello STOXX Europe 600 su più orizzonti."],
  [/^economia usa$/, "Principali dati macro degli Stati Uniti dalla Fed di St. Louis (FRED), con l'ultimo valore e la variazione rispetto alla rilevazione precedente."],
  [/^economia dell'eurozona$/, "Principali dati macro dell'area euro (BCE ed Eurostat)."],
  [/^economia di giappone e cina$/, "Principali dati macro di Giappone e Cina (fonti OCSE e banche centrali)."],
  [/^pil reale/, "Crescita del prodotto interno lordo al netto dell'inflazione, rispetto all'anno precedente (o al trimestre, annualizzata, dove indicato). Sotto zero per due trimestri = recessione tecnica."],
  [/^inflazione cpi$/, "Inflazione USA: variazione annua dei prezzi al consumo. Obiettivo Fed circa 2%."],
  [/^cpi core$/, "Inflazione USA senza energia e alimentari, più stabile e più guardata dalla Fed."],
  [/^pce core$/, "Inflazione dei consumi personali senza energia e alimentari: è la misura su cui la Fed fissa l'obiettivo del 2%."],
  [/^disoccupazione/, "Tasso di disoccupazione. Un aumento rapido (oltre mezzo punto dai minimi) storicamente anticipa le recessioni (regola di Sahm)."],
  [/^nuovi occupati$/, "Posti di lavoro creati nel mese fuori dall'agricoltura (non-farm payrolls). Sotto 100 mila al mese = mercato del lavoro che rallenta."],
  [/^richieste sussidi$/, "Nuove richieste settimanali di sussidio di disoccupazione: il dato più tempestivo sul lavoro USA. Un aumento costante è un segnale di rallentamento."],
  [/^fed funds$/, "Tasso di riferimento della Federal Reserve."],
  [/^tasso bce/, "Tasso sui depositi della BCE, il tasso guida della politica monetaria europea."],
  [/^inflazione hicp$/, "Inflazione dell'area euro (indice armonizzato). Obiettivo BCE 2%."],
  [/^hicp core$/, "Inflazione dell'area euro senza energia, alimentari, alcol e tabacco."],
  [/^spread btp-bund$/, "Differenza tra il rendimento del BTP decennale e del Bund tedesco. Misura il rischio Italia: sopra 250 punti base = tensione."],
  [/^inflazione giappone$/, "Variazione annua dei prezzi al consumo in Giappone."],
  [/^inflazione cina$/, "Variazione annua dei prezzi al consumo in Cina. Valori vicini o sotto zero = rischio deflazione."],
  [/^jgb 10 anni$/, "Rendimento del titolo di Stato giapponese a 10 anni. Il suo rialzo può far rientrare capitali in Giappone e pesare sui mercati globali."],
  [/^valutazioni$/, "Indicatori di quanto è caro il mercato azionario USA rispetto alla sua storia. Non servono a prevedere il breve periodo, ma i rendimenti dei 10 anni successivi."],
  [/^cape di shiller/, "Prezzo dell'S&P 500 diviso la media degli utili reali degli ultimi 10 anni (Robert Shiller). Media storica circa 17; sopra 30 è successo solo nel 1929, 1999-2000 e dal 2021. CAPE alto = rendimenti attesi a 10 anni più bassi."],
  [/^media$/, "Valore medio sullo storico disponibile."],
  [/^mediana$/, "Valore centrale sullo storico disponibile, meno influenzato dagli estremi rispetto alla media."],
  [/^media 10a$/, "Media degli ultimi 10 anni."],
  [/^massimo$/, "Valore massimo raggiunto nello storico."],
  [/^excess cape yield/, "Rendimento degli utili corretto per il ciclo (1/CAPE) meno il rendimento reale del Treasury a 10 anni. Misura il premio delle azioni sulle obbligazioni: più è basso, meno le azioni pagano per il rischio in più."],
  [/^buffett indicator/, "Capitalizzazione totale della borsa USA divisa per il PIL. Warren Buffett lo ha definito la migliore misura singola delle valutazioni: sopra 150-200% il mercato è storicamente caro."],
  [/^opzioni spx in breve$/, "Sintesi della pagina Opzioni: i livelli dell'S&P 500 dove si concentrano le coperture degli operatori."],
  [/^stato delle fonti dati/, "Elenco delle fonti da cui la dashboard scarica i dati e se l'ultimo aggiornamento è riuscito. Una fonte non raggiungibile lascia vuoti i dati che dipendono da lei."],
  [/^tassi europei$/, "Rendimenti dei titoli di Stato europei e spread principali."],
  [/^curva euro aaa/, "Curva dei rendimenti dei titoli di Stato dell'area euro con rating AAA (molto vicina al Bund) per scadenza. Inclinata in su = normale; invertita = il mercato si aspetta tagli dei tassi e rallentamento."],
  [/^tasso \/ spread$/, "Nome del tasso o dello spread."],
  [/^livello$/, "Valore attuale."],
  [/^δ 1g/, "Variazione dell'ultimo giorno (per i tassi in punti base: 1 bp = 0,01%)."],
  [/^δ 1s$/, "Variazione dell'ultima settimana."],
  [/^δ 1m$/, "Variazione dell'ultimo mese."],
  [/^δ 1a$/, "Variazione dell'ultimo anno."],
  [/^data$/, "Data dell'ultimo dato disponibile."],
  [/^valute asiatiche$/, "Cambi delle principali valute asiatiche contro dollaro."],
  [/^curva e spread usa$/, "Rendimenti dei Treasury USA per scadenza e spread principali (10 anni meno 2 anni, 10 anni meno 3 mesi, spread di credito). L'inversione della curva ha anticipato quasi tutte le recessioni USA."],
  [/^curva treasury usa$/, "Rendimento dei titoli di Stato USA per scadenza, oggi e nel passato recente."],
  [/^struttura del vix$/, "Confronto tra VIX (volatilità attesa a 30 giorni) e VIX a 3 mesi. Normalmente il VIX è più basso; quando lo supera (rapporto sopra 1) il mercato è in stress acuto."],
  [/^struttura a termine$/, "Volatilità attesa implicita nelle opzioni per diverse scadenze. Curva in salita = calma; in discesa = paura concentrata sul breve."],
  [/^vix \/ vix 3 mesi/, "Rapporto tra VIX e VIX a 3 mesi nell'ultimo anno. Sopra 1 = stress acuto (spesso vicino ai minimi di mercato)."],
  [/^indici di volatilità$/, "Indici di volatilità implicita: VIX (S&P 500), VXN (Nasdaq), MOVE (Treasury) e altri, con il loro livello rispetto all'ultimo anno."],
  [/^indice$/, "Nome dell'indice."],
  [/^percentile 1a$/, "Posizione del valore attuale rispetto all'ultimo anno: 90° percentile = più alto del 90% dei giorni dell'anno."],
  [/^media 1a$/, "Media dell'ultimo anno."],
  [/^min 1a$/, "Minimo dell'ultimo anno."],
  [/^max 1a$/, "Massimo dell'ultimo anno."],
  // strumenti
  [/^s&p 500$/, "Le 500 maggiori società USA, pesate per capitalizzazione."],
  [/^nasdaq 100$/, "Le 100 maggiori società non finanziarie del Nasdaq: molto concentrato su tecnologia."],
  [/^russell 2000$/, "Le piccole società USA: più sensibili al ciclo economico e ai tassi."],
  [/^stoxx europe 600$/, "Le 600 maggiori società europee (incluse UK e Svizzera)."],
  [/^euro stoxx 50$/, "Le 50 maggiori società dell'area euro."],
  [/^(dax|cac 40|ftse mib|ibex 35|aex|ftse 100|smi|nikkei 225|hang seng|shanghai|kospi|taiwan|sensex|asx 200)$/, "Indice azionario principale del paese."],
  [/^eur\/usd$/, "Dollari per un euro: se sale, l'euro si rafforza e gli investimenti in dollari valgono meno in euro."],
  [/^eur\/chf$/, "Franchi svizzeri per un euro: se scende, il franco (bene rifugio) si rafforza."],
  [/^usd\/jpy$/, "Yen per un dollaro: se scende, lo yen (bene rifugio) si rafforza."],
  [/^usd\/cny$/, "Yuan cinesi per un dollaro."],
  [/^emergenti \(eem\)$/, "ETF sui mercati emergenti (MSCI Emerging Markets), in dollari."],
  [/^t-bill 3 mesi$/, "Rendimento dei titoli di Stato USA a 3 mesi: segue da vicino il tasso Fed."],
  [/^treasury (5a|10a|30a)$/, "Rendimento del titolo di Stato USA alla scadenza indicata."],
  [/^vix$/, "Volatilità attesa dell'S&P 500 nei prossimi 30 giorni, ricavata dai prezzi delle opzioni. Sotto 15 = calma; sopra 30 = paura."],
  [/^vix 3 mesi$/, "Come il VIX, ma sui prossimi 3 mesi."],
  [/^vxn nasdaq$/, "Volatilità attesa del Nasdaq 100 a 30 giorni."],
  [/^move treasury$/, "Volatilità attesa dei titoli di Stato USA: il VIX delle obbligazioni."],
  [/^oro$/, "Prezzo dell'oro in dollari per oncia: bene rifugio e copertura contro inflazione e sfiducia nelle valute."],
  [/^petrolio wti$/, "Petrolio americano, dollari al barile."],
  [/^brent$/, "Petrolio del Mare del Nord, riferimento per l'Europa, dollari al barile."],
  [/^rame$/, "Prezzo del rame: termometro della domanda industriale globale."],
  [/^gas ttf$/, "Prezzo del gas naturale europeo (Amsterdam), euro per MWh."],
  [/^dollar index$/, "Valore del dollaro contro un paniere di valute (euro in testa)."],
  [/^bitcoin$/, "Prezzo del bitcoin in dollari."],
  // ---------------------------------------------------------------- Opzioni SPX
  [/^regime gamma$/, "Dice se gli operatori che vendono opzioni (market maker) frenano o amplificano i movimenti dell'S&P 500. Gamma positiva = comprano sui cali e vendono sui rialzi, mercato più calmo. Gamma negativa = fanno il contrario, movimenti più ampi."],
  [/^gamma netta$/, "Somma della gamma di call e put pesata per l'open interest: quanti dollari di S&P 500 i market maker devono comprare o vendere per ogni 1% di movimento. Positiva = effetto stabilizzante."],
  [/^range supporto–resistenza$/, "Distanza tra il supporto (strike con più gamma put) e la resistenza (strike con più gamma call): il corridoio in cui le coperture tendono a contenere il prezzo."],
  [/^rapporto call \/ put$/, "Rapporto tra la gamma delle call e quella delle put. Sopra 1 prevalgono le call (posizionamento rialzista)."],
  [/^livelli chiave$/, "I livelli dell'S&P 500 più importanti per le coperture in opzioni, in ordine di prezzo."],
  [/^supporto put/, "Strike con la maggiore gamma put: livello dove le coperture tendono a frenare i ribassi. Se viene rotto, i ribassi possono accelerare."],
  [/^prezzo/, "Prezzo attuale dell'S&P 500."],
  [/^gamma zero/, "Livello dell'S&P 500 dove la gamma netta passa da positiva a negativa. Sopra = mercato più calmo; sotto = movimenti amplificati."],
  [/^resistenza call/, "Strike con la maggiore gamma call: livello dove le coperture tendono a frenare i rialzi."],
  [/^soglia di regime$/, "Il gamma zero: sopra questo livello il mercato tende a essere calmo, sotto a muoversi di più."],
  [/^gamma call vs put$/, "Gamma delle call e delle put a confronto: quale lato domina il posizionamento."],
  [/^gamma call$/, "Gamma totale delle opzioni call."],
  [/^gamma put$/, "Gamma totale delle opzioni put."],
  [/^sintesi$/, "Lettura sintetica dei livelli delle opzioni."],
  [/^resistenza( vicina)?$/, "La resistenza più vicina sopra il prezzo attuale."],
  [/^supporto( vicino)?$/, "Il supporto più vicino sotto il prezzo attuale."],
  [/^livello da osservare$/, "Il livello che cambierebbe il regime di mercato se attraversato."],
  [/^dati di mercato$/, "Dati di sintesi della catena di opzioni SPX (open interest OCC, prezzi e volatilità Yahoo)."],
  [/^gamma totale$/, "Gamma complessiva di tutte le opzioni aperte."],
  [/^iv atm/, "Volatilità implicita delle opzioni at-the-money a circa 30 giorni: quanto il mercato si aspetta che l'S&P 500 oscilli, su base annua."],
  [/^skew 25δ$/, "Volatilità implicita delle put 25 delta meno quella delle call 25 delta. Più è alta, più gli investitori pagano per proteggersi dai ribassi."],
  [/^put\/call oi$/, "Rapporto tra open interest su put e su call. Valori alti = molte coperture in essere."],
  [/^max pain$/, "Strike alla scadenza più vicina in cui il valore totale delle opzioni comprate sarebbe minimo. Alcuni lo usano come calamita del prezzo verso la scadenza; effetto debole."],
  [/^movimento atteso$/, "Movimento dell'S&P 500 atteso fino alla scadenza più vicina, ricavato dal prezzo dello straddle at-the-money (call + put allo stesso strike)."],
  [/^gamma per strike$/, "Gamma netta per ogni strike: barre verdi = gamma call (frenano i rialzi), rosse = gamma put (frenano i ribassi)."],
  [/^gamma netta al variare del prezzo$/, "Come cambierebbe la gamma netta se l'S&P 500 si spostasse: dove la curva attraversa lo zero c'è il gamma zero."],
  [/^per scadenza$/, "Livelli chiave delle opzioni separati per data di scadenza."],
  [/^scadenza$/, "Data di scadenza delle opzioni."],
  [/^giorni$/, "Giorni mancanti alla scadenza."],
  [/^open interest$/, "Numero di contratti di opzione aperti."],
  // ---------------------------------------------------------------- Fondi
  [/^rendimento (max|\d+a|1a)/, "Rendimento totale del fondo nel periodo scelto sul grafico; sotto, quello del benchmark."],
  [/^drawdown max/, "Perdita massima dal picco al minimo nel periodo scelto sul grafico."],
  [/^volatilità 1a$/, "Volatilità annualizzata dell'ultimo anno, su rendimenti settimanali."],
  [/^beta (1a|3a)$/, "Quanto il fondo si muove quando il benchmark si muove dell'1%: 1 = uguale, 0,7 = 30% in meno. Le frecce mostrano il beta nelle settimane di calo (↓) e di rialzo (↑)."],
  [/^scheda del fondo$/, "Tutte le metriche del fondo scelto nella finestra temporale selezionata (1, 3, 5 o 10 anni), confrontate con il suo ETF benchmark."],
  [/^rendimento annuo$/, "Rendimento medio annuo composto (CAGR) del fondo e del benchmark sui vari periodi. Extra = fondo meno benchmark."],
  [/^periodo$/, "Finestra di tempo fino all'ultimo dato."],
  [/^fondo$/, "Il fondo (o il portafoglio)."],
  [/^benchmark$/, "L'ETF scelto come metro di confronto per il fondo (solo come riferimento, non come prodotto da proporre)."],
  [/^extra$/, "Rendimento annuo del fondo meno quello del benchmark: positivo = il gestore ha aggiunto valore dopo i costi."],
  [/^in sintesi/, "Giudizio automatico costruito dai numeri: rendimento contro benchmark, comportamento nei mesi negativi, perdita massima e qualità dell'extra rendimento."],
  [/^rischio ·/, "Quanto oscilla il fondo e quanto può perdere."],
  [/^volatilità$/, "Deviazione standard annualizzata dei rendimenti settimanali: quanto oscilla il valore in un anno tipico. Circa due anni su tre il rendimento sta entro ±1 volatilità dalla media."],
  [/^perdita massima$/, "La peggior perdita dal massimo precedente al minimo successivo (maximum drawdown) nel periodo, con le date di picco e minimo. È la misura di rischio che il cliente sente davvero."],
  [/^(recupero|tempo di recupero)$/, "Tempo dal minimo della perdita massima fino al ritorno sul massimo precedente. 'In corso' = non ancora recuperato."],
  [/^perdita attuale$/, "Distanza attuale dal massimo storico del periodo. 0 = sui massimi."],
  [/^nei crolli e nei rialzi/, "Come si comporta il fondo nei mesi negativi e positivi del suo benchmark: la protezione nei crolli è il motivo per pagare un gestore attivo."],
  [/^rispetto all'azionario globale/, "Le stesse misure, ma contro l'azionario globale (MSCI World): per capire quanto il fondo decorrela davvero dalle azioni."],
  [/^cattura dei ribassi$/, "Rendimento del fondo nei mesi in cui il riferimento scende, diviso il calo del riferimento. 0,7 = prende il 70% del calo; sotto 0 = guadagna mentre il mercato perde. Più è bassa, minore la parte del calo subita."],
  [/^cattura dei rialzi$/, "Rendimento del fondo nei mesi in cui il riferimento sale, diviso il rialzo del riferimento. Sopra 1 = sale più del riferimento nei mesi positivi. Va letta insieme alla cattura dei ribassi."],
  [/^beta nei ribassi$/, "Beta calcolato solo sulle settimane in cui il riferimento scende: sensibilità nei momenti che contano. Sotto 1 = protegge."],
  [/^beta nei rialzi$/, "Beta calcolato solo sulle settimane in cui il riferimento sale."],
  [/^beta$/, "Sensibilità del fondo al riferimento: 1 = si muove uguale; 0,5 = la metà; vicino a 0 = indipendente. Calcolato su rendimenti settimanali."],
  [/^efficienza/, "Quanto rendimento ottiene il fondo per il rischio che prende, e se batte il benchmark in modo regolare."],
  [/^extra rendimento$/, "Rendimento annuo in più (o in meno) rispetto al benchmark, al netto dei costi del fondo."],
  [/^information ratio$/, "Extra rendimento diviso tracking error: quanto extra rendimento si ottiene per ogni punto di scostamento dal benchmark. Più alto = più extra rendimento per unità di scostamento; sotto 0 il benchmark ha fatto meglio."],
  [/^tracking error$/, "Deviazione standard annua della differenza di rendimento tra fondo e benchmark: quanto il gestore si discosta dall'indice. Basso = quasi un indice; alto = gestione molto attiva."],
  [/^alpha$/, "Rendimento annuo oltre quello spiegato dal beta verso il benchmark (alpha di Jensen). Positivo = il gestore aggiunge valore anche tenendo conto del rischio di mercato preso."],
  [/^sharpe$/, "Rendimento sopra il monetario (€STR) diviso la volatilità. Più alto = più rendimento per unità di rischio. Permette di confrontare fondi con rischi diversi."],
  [/^sortino$/, "Come lo Sharpe ma divide solo per le oscillazioni al ribasso: non penalizza chi sale molto. Più alto = meglio."],
  [/^calmar$/, "Rendimento annuo diviso la perdita massima. Misura quanto si guadagna per ogni punto di crollo sopportato."],
  [/^correlazione$/, "Quanto i rendimenti settimanali si muovono insieme: 1 = identici, 0 = indipendenti, -1 = opposti. Più è bassa, più i due strumenti si compensano."],
  [/^analisi quantitativa$/, "Indicatori statistici più avanzati, oltre a quelli di Quantalys: costanza dei risultati nel tempo, alpha al netto dello stile, comportamento nei crolli veri, rischio USA, stile effettivo e rischio di coda. Clicca su una sezione per aprirla."],
  [/^costanza dell'extra rendimento/, "Il fondo batte il benchmark con costanza? Guarda tutte le finestre di 3 anni (una per mese): quante volte il fondo ha fatto meglio, l'extra rendimento tipico, il migliore e il peggiore."],
  [/^finestre battute$/, "Quota delle finestre di 3 anni (una per ogni mese dello storico) in cui il fondo ha fatto meglio del benchmark. Più è alta, più spesso il fondo ha battuto il benchmark sui 3 anni."],
  [/^con ir sopra 0,3$/, "Quota delle finestre di 3 anni con information ratio sopra 0,3: misura quanto spesso l'extra rendimento è stato ampio rispetto allo scostamento dal benchmark. Lo 0,3 è solo un riferimento di calcolo, non un giudizio."],
  [/^extra mediano$/, "Extra rendimento annuo della finestra di 3 anni tipica (mediana): meno sensibile ai periodi eccezionali della media."],
  [/^finestra peggiore$/, "La peggiore finestra di 3 anni per l'extra rendimento annuo: quanto si può restare indietro rispetto al benchmark nel caso peggiore."],
  [/^finestra migliore$/, "La migliore finestra di 3 anni per l'extra rendimento annuo."],
  [/^ultima finestra$/, "Extra rendimento annuo degli ultimi 3 anni."],
  [/^alpha ·/, "Alpha annuo nella finestra scelta: rendimento del fondo oltre quanto spiegato dal benchmark e dal beta."],
  [/^bravura o vento a favore/, "Separa la bravura del gestore da due effetti che la imitano: il tilt di stile (es. value o ex-USA, che si può comprare con un indice) e gli anni eccezionali (es. il 2022). Confronta l'alpha sul benchmark con quello al netto dello stile, nelle due metà dello storico e senza l'anno eccezionale."],
  [/^alpha al netto dello stile/, "Rendimento annuo del fondo oltre il suo mix di stile (gli indici dell'analisi di Sharpe che lo replicano meglio). È la parte dovuta alla selezione dei titoli. Se l'alpha sul benchmark è alto ma questo è vicino a zero, il gestore ha 'solo' un tilt di stile."],
  [/^alpha su tutto lo storico$/, "Alpha di Jensen annuo contro il benchmark su tutto lo storico comune."],
  [/^prima metà$/, "Alpha annuo nella prima metà dello storico. Confrontalo con la seconda: un gestore bravo dovrebbe avere alpha positivo in entrambe."],
  [/^seconda metà$/, "Alpha annuo nella seconda metà dello storico."],
  [/^senza il \d{4}$/, "Alpha annuo su tutto lo storico escludendo un anno eccezionale. Se scende molto, l'alpha dipende soprattutto da quell'anno."],
  [/^nei crolli veri/, "Prende le settimane peggiori dell'azionario globale (il 10% più negativo su tutto lo storico) e guarda cosa ha fatto il fondo proprio lì. È il test più diretto della funzione di copertura."],
  [/^fondo nei crolli$/, "Rendimento medio settimanale del fondo nelle settimane di crollo dell'azionario globale."],
  [/^mercato nei crolli$/, "Rendimento medio settimanale dell'azionario globale nelle sue settimane peggiori."],
  [/^quota del colpo$/, "Rendimento del fondo (o portafoglio) nelle settimane di crollo diviso quello del mercato. 30% = prende un terzo del calo; negativo = guadagna mentre il mercato crolla."],
  [/^settimane positive$/, "Quota delle settimane di crollo in cui il fondo (o portafoglio) ha chiuso in guadagno."],
  [/^correlazione nei crolli$/, "Correlazione con l'azionario globale solo nelle settimane di crollo, confrontata con quella delle altre settimane. Se sale molto nei crolli, la decorrelazione sparisce proprio quando serve."],
  [/^protezione dalla sfiducia verso gli usa/, "Misura come reagisce il fondo quando gli USA vanno peggio del resto del mondo (S&P 500 meno azioni sviluppate ex-USA): lo scenario di sfiducia verso gli USA con CAPE alto."],
  [/^sfiducia verso gli usa/, "Come reagisce il portafoglio quando gli USA vanno peggio del resto del mondo (S&P 500 meno azioni sviluppate ex-USA)."],
  [/^beta spread usa$/, "Coefficiente della regressione dei rendimenti sullo spread S&P 500 meno sviluppati ex-USA, a parità di mercato globale. Negativo = guadagna quando gli USA perdono terreno; positivo = soffre di più."],
  [/^mesi peggiori usa$/, "Rendimento medio mensile del fondo nel quarto dei mesi in cui gli USA sono andati peggio del resto del mondo."],
  [/^mercato in quei mesi$/, "Rendimento medio mensile dell'azionario globale negli stessi mesi, e di quanto gli USA sono andati peggio in media."],
  [/^beta mercato$/, "Beta verso l'azionario globale nella stessa regressione del beta spread USA."],
  [/^stile effettivo/, "Analisi di stile di Sharpe (1992): ricostruisce il fondo come il mix di indici (USA value, growth, small cap, ex-USA, emergenti, obbligazioni, monetario) che meglio ne spiega i rendimenti. Mostra cosa c'è davvero dentro, al di là di quanto dichiarato: non usa le partecipazioni pubblicate dal fondo, ma solo i suoi rendimenti settimanali. Sotto la sezione trovi indici usati, periodo e qualità dell'adattamento (R²)."],
  [/^quota usa$/, "Peso effettivo degli indici azionari USA nel mix che ricostruisce il fondo."],
  [/^quota azionaria$/, "Somma dei pesi delle componenti azionarie nel mix di stile."],
  [/^r² dello stile$/, "Quota delle oscillazioni del fondo spiegata dal mix di indici. Più è alta, più il fondo somiglia a un mix di indici; più è bassa, più la gestione si discosta dagli indici."],
  [/^scostamento dallo stile$/, "Tracking error rispetto al mix di stile: la parte di rendimento dovuta a vera selezione del gestore."],
  [/^rischio fine/, "Misure di rischio che la volatilità non coglie: quanto a lungo si sta sotto i massimi, asimmetria e code della distribuzione, VaR storico confrontato con quello normale."],
  [/^ulcer index$/, "Radice della media dei quadrati delle perdite dal massimo: combina profondità e durata dei ribassi. Più è basso, meno 'stress' per il cliente."],
  [/^pain index$/, "Perdita media dal massimo precedente su tutto il periodo."],
  [/^tempo sott'acqua$/, "Quota dei giorni in cui il fondo era sotto il suo massimo precedente."],
  [/^tratto più lungo$/, "Il periodo più lungo, in giorni di borsa, passato sotto il massimo precedente."],
  [/^asimmetria$/, "Skewness dei rendimenti settimanali. Negativa = i crolli sono più ampi dei rialzi (rischio nascosto); positiva = il contrario."],
  [/^curtosi in eccesso$/, "Quanto sono frequenti gli eventi estremi rispetto a una distribuzione normale (0). Sopra 3 = code molto pesanti: la volatilità sottostima il rischio."],
  [/^var 95% storico$/, "La perdita settimanale superata solo nel 5% delle settimane, presa direttamente dai dati."],
  [/^var 95% normale$/, "VaR settimanale calcolato supponendo rendimenti a campana (gaussiani): spesso sottostima il rischio."],
  [/^correlazione tra i due fondi$/, "Quanto i due fondi si muovono insieme: 1 = identici, 0 = indipendenti, negativo = opposti. Più è bassa, più si compensano. Il confronto con l'anno precedente mostra se il legame sta cambiando."],
  [/^comportamento nelle crisi$/, "Rendimento del fondo e del benchmark durante le crisi storiche, dal picco pre-crisi al minimo dell'indice."],
  [/^crisi storiche/, "Per ogni crisi: rendimento nel periodo, perdita massima tra parentesi e giorni di borsa per tornare al livello pre-crisi."],
  [/^asset$/, "Fondo o benchmark."],
  [/^crisi finanziaria 2008$/, "Fallimento di Lehman e crisi dei mutui subprime: ottobre 2007 – marzo 2009."],
  [/^crisi debito euro 2011$/, "Crisi del debito sovrano europeo e declassamento degli USA: estate-autunno 2011."],
  [/^shock volatilità feb 2018$/, "Crollo dei prodotti short volatility e scossone ai mercati: febbraio 2018."],
  [/^stretta fed q4 2018$/, "Calo per i rialzi dei tassi Fed e la riduzione del bilancio: ottobre – dicembre 2018."],
  [/^covid 2020$/, "Crollo della pandemia: febbraio – marzo 2020."],
  [/^rialzo tassi 2022$/, "Inflazione e rialzo rapido dei tassi: calo di azioni e obbligazioni insieme nel 2022."],
  [/^dazi aprile 2025$/, "Scossone dei dazi USA: aprile 2025."],
  [/^confronto/, "Le metriche principali dei due fondi affiancate, nella stessa finestra temporale, più la loro correlazione."],
  [/^metrica$/, "Nome della misura confrontata."],
  // ---------------------------------------------------------------- Portafoglio
  [/^portafoglio$/, "I fondi scelti con i loro pesi. Cerca un fondo per aggiungerlo; il peso si modifica nella casella."],
  [/^parametri$/, "Impostazioni dell'analisi: ribilanciamento (a calendario: mensile, trimestrale, semestrale, annuale; oppure a soglia, quando un fondo si stacca dal suo peso iniziale oltre la soglia), periodo e allungamento dello storico prima del lancio dei fondi più giovani (simulato, benchmark o niente)."],
  [/^risultati/, "Rendimento, rischio e grafico del portafoglio simulato con i pesi scelti."],
  [/^come avrebbe retto le crisi$/, "Rendimento del portafoglio, dei benchmark e dell'azionario globale nelle crisi storiche, con la perdita massima e le settimane per recuperare."],
  [/^correlazione, vif/, "Quanto i fondi del portafoglio sono doppioni l'uno dell'altro e quanto ciascuno pesa sul rischio totale."],
  [/^peso$/, "Peso del fondo nel portafoglio."],
  [/^quota rischio$/, "Parte della volatilità del portafoglio che viene da quel fondo. Se supera molto il peso, il fondo concentra il rischio."],
  [/^vol\.$/, "Volatilità annua del singolo fondo."],
  [/^vif$/, "Variance Inflation Factor: quanto il fondo è spiegato dagli altri fondi insieme. 1 = unico; sopra 5 = in buona parte doppione; sopra 10 = ridondante."],
  [/^metriche di rischio$/, "Tutte le misure di rischio del portafoglio nel periodo scelto."],
  [/^perdite$/, "Le perdite del portafoglio: massima, attuale, peggiori 12 mesi e mese peggiore."],
  [/^perdite e recupero rispetto a/, "Confronta il portafoglio con l'azionario globale (MSCI World) sullo stesso periodo: quanto ha perso al massimo, quanto è durato il recupero più lungo, il tratto più lungo passato sotto il massimo precedente e per quanta parte del tempo è stato sotto. È il modo più concreto di mostrare a un cliente il vantaggio di un portafoglio bilanciato: meno tempo passato in perdita."],
  [/^recupero più lungo$/, "Tra tutte le discese del periodo, quella che ha richiesto più tempo per tornare dal punto più basso al massimo precedente. Se una discesa non si è ancora chiusa e dura già di più, conta quella, con la scritta 'non ancora recuperato'."],
  [/^quota di tempo sott'acqua$/, "Percentuale delle settimane in cui il valore era sotto il massimo raggiunto in precedenza."],
  [/^misura$/, "Nome della misura confrontata."],
  [/^tratto più lungo sott'acqua$/, "Il periodo più lungo passato sotto il massimo precedente, dall'inizio della discesa al ritorno sul massimo (o fino a oggi se non è ancora tornato)."],
  [/^peggiori 12 mesi$/, "Il peggior rendimento su 12 mesi consecutivi: cosa avrebbe visto un cliente nel suo anno peggiore."],
  [/^mese peggiore$/, "Il peggior rendimento mensile del periodo."],
  [/^mesi positivi$/, "Quota dei mesi chiusi in guadagno."],
  [/^rischio di coda/, "Quanto si può perdere nei mesi peggiori."],
  [/^var 95%$/, "Value at Risk mensile: la perdita superata solo in 1 mese su 20, presa dallo storico."],
  [/^cvar 95%$/, "Conditional VaR (expected shortfall): la perdita media nel 5% dei mesi peggiori. Più completo del VaR perché guarda quanto sono gravi i casi estremi."],
  [/^rendimento per rischio$/, "Rapporti tra rendimento e rischio: più alti sono, meglio è."],
  [/^rispetto a /, "Il portafoglio confrontato con l'azionario globale: quanto lo segue e quanto protegge."],
  [/^rispetto agli stessi pesi/, "Il portafoglio confrontato con lo stesso portafoglio fatto con gli ETF benchmark: misura quanto aggiungono (o tolgono) i gestori attivi tutti insieme."],
  [/^nelle settimane di crollo/, "Il 10% delle settimane peggiori dell'azionario globale nel periodo: cosa ha fatto il portafoglio proprio lì."],
  [/^mercato$/, "Rendimento medio settimanale dell'azionario globale nelle sue settimane di crollo."],
  [/^ottimizzatore/, "Suggerisce i pesi dei fondi già scelti che minimizzano il rischio (CVaR o volatilità) o massimizzano la diversificazione, rispettando i limiti per fondo e per categoria. Non usa i rendimenti passati, così non insegue i fondi andati meglio."],
  [/^peso attuale$/, "Il peso che hai impostato."],
  [/^peso suggerito$/, "Il peso proposto dall'ottimizzatore; accanto la differenza rispetto all'attuale."],
  [/^nel periodo scelto$/, "Misure di rischio del portafoglio attuale e di quello suggerito, nel periodo scelto in alto."],
  [/^attuale$/, "Con i pesi attuali."],
  [/^suggerito$/, "Con i pesi suggeriti dall'ottimizzatore."],
  [/^rendimento per anno solare$/, "Rendimento del portafoglio anno per anno, confrontato con gli stessi pesi sugli ETF benchmark e con l'azionario globale."],
  [/^anno$/, "Anno solare."],
  [/^etf benchmark$/, "Lo stesso portafoglio costruito con gli ETF benchmark di ogni fondo."],
  [/^differenza$/, "Portafoglio meno portafoglio di ETF benchmark."],
  [/^msci world/, "L'azionario globale dei paesi sviluppati (ETF iShares Core MSCI World, SWDA), in euro."],
];

// Testi lunghi delle righe di tabella e voci varie che non sono titoli: niente icona.
function infoText(el) {
  const c = el.cloneNode(true);
  c.querySelectorAll("small, .ii").forEach((s) => s.remove());
  // per le schede di quotazione e i tile dell'opzione basta il titolo, senza il valore
  let t = c.textContent.replace(/[▶▼📦⚙️📊🔍]/gu, "").replace(/\s+/g, " ").trim().toLowerCase();
  t = t.replace(/^(supporto put|gamma zero|resistenza call|prezzo)\s*[\d.,]+$/, "$1");
  return t;
}

function infoFind(t) {
  for (const [re, txt] of INFO) if (re.test(t)) return txt;
  return null;
}

const INFO_SEL = ".kicker, .tile .t, th, .ss-toggle, .section-title, .ss-title, .mk, .qn, .card-head > div:first-child > div:first-child, summary.kicker, .lk";
function infoDecorate() {
  document.querySelectorAll(INFO_SEL).forEach((el) => {
    if (el.querySelector(":scope > .ii")) return;
    const t = infoText(el);
    if (!t) return;
    const txt = infoFind(t);
    if (!txt) return;
    const s = document.createElement("span");
    s.className = "ii";
    s.tabIndex = 0;
    s.textContent = "i";
    s.dataset.info = txt;
    el.appendChild(s);
  });
}

(function infoInit() {
  const pop = document.createElement("div");
  pop.className = "ii-pop";
  document.body.appendChild(pop);
  let cur = null;
  const show = (ic) => {
    cur = ic;
    pop.textContent = ic.dataset.info;
    pop.style.display = "block";
    const r = ic.getBoundingClientRect(), w = Math.min(340, window.innerWidth - 24);
    pop.style.width = `${w}px`;
    let x = r.left + r.width / 2 - w / 2;
    x = Math.max(12, Math.min(x, window.innerWidth - w - 12));
    const h = pop.offsetHeight;
    let y = r.bottom + 8;
    if (y + h > window.innerHeight - 8) y = r.top - h - 8;
    pop.style.left = `${x}px`;
    pop.style.top = `${Math.max(8, y)}px`;
  };
  const hide = () => { pop.style.display = "none"; cur = null; };
  // in fase di cattura: il clic sull'icona non apre le sezioni e non ordina le tabelle
  document.addEventListener("click", (e) => {
    const ic = e.target.closest && e.target.closest(".ii");
    if (ic) { e.stopPropagation(); e.preventDefault(); show(ic); return; }
    if (!e.target.closest(".ii-pop")) hide();
  }, true);
  document.addEventListener("mouseover", (e) => { const ic = e.target.closest && e.target.closest(".ii"); if (ic && ic !== cur) show(ic); });
  document.addEventListener("mouseout", (e) => { const ic = e.target.closest && e.target.closest(".ii"); if (ic && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest(".ii"))) hide(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
  window.addEventListener("scroll", hide, true);
  // aggiungo le icone dopo ogni ridisegno della pagina
  let pending = false;
  new MutationObserver(() => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; infoDecorate(); });
  }).observe(document.body, { childList: true, subtree: true });
  infoDecorate();
})();

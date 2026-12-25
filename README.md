# debiti

L'app si chiama **debiti**; il link resta lo stesso: https://k3v1ns1n.github.io/buckme/

**debiti** è una piccola app per tenere nota dei debiti e dei crediti con gli amici: chi deve dare, chi deve ricevere, senza scadenze e senza compensare mai i due totali tra loro.

- “Devo dare” e “Devo ricevere” restano sempre separati.
- Tutti gli importi partono nascosti e si mostrano solo toccandoli.
- Puoi aggiungere, modificare ed eliminare movimenti, segnarli come pagati o riaprirli, filtrarli e vedere il riepilogo per amico.
- Ogni movimento ha una priorità a tre livelli, ben visibile sulla scheda con barra, sfondo e distintivo colorati: **verde** (può aspettare), **giallo** (media importanza) o **rosso** (da saldare subito). Tra i movimenti aperti i rossi stanno in cima, poi i gialli e i verdi. La selezione dei colori sta nel pannello di controllo (⚙ in basso, riga **Priorità colori**), con il conteggio degli aperti per colore: toccando un colore vedi solo i movimenti di quel colore; in home resta solo un piccolo indicatore del filtro attivo, con la × per toglierlo. Per cambiare colore a un movimento, tocca uno dei tre pallini grandi sulla sua scheda.
- Il pulsante **Promemoria** su un movimento aperto prepara un messaggio con il tono giusto per il livello scelto — gentile per il verde, medio per il giallo, urgente ma educato per il rosso — e lo condivide o lo copia. Niente viene inviato da solo: sei tu a scegliere dove mandarlo.
- All'apertura compare una **schermata di benvenuto** con il grande logo D futuristica nero e oro e il pulsante **Entra** (niente debiti o importi in vista); si può spegnere dal pannello Impostazioni.
- La schermata principale è schematica: totali, filtri, movimenti e riepilogo per amico richiudibile. In basso ci sono **+ Nuovo debito** e la sola icona ⚙: il **pannello di controllo** è un elenco con tutte le voci chiuse (priorità colori, sincronizzazione GitHub, installazione sulla Home, tema Automatico/Chiaro/Scuro, mostra sempre gli importi, schermata di benvenuto, promemoria colori); toccando una riga si apre solo quella.
- È una PWA: si installa sulla schermata Home e funziona anche offline.

## Come è fatta

debiti è una PWA statica in HTML, CSS e JavaScript vanilla: nessuna dipendenza, nessuno step di build. I file di questa repository sono l'app pubblica; **i dati personali non stanno qui**.

I dati vengono salvati in un file `debts.json` dentro una **repository privata separata** (di default `buckme-data`), tramite la GitHub Contents API. Senza collegamento a GitHub, l'app funziona in locale sul dispositivo (i dati restano nel browser).

## Pubblicare con GitHub Pages

1. Apri la repository pubblica dell'app su GitHub.
2. Vai in **Settings → Pages**.
3. In **Build and deployment**, scegli **Deploy from a branch**.
4. Seleziona il branch `main` e la cartella `/ (root)`, poi salva.
5. Dopo qualche minuto l'app sarà online all'indirizzo `https://<utente>.github.io/buckme/`.

L'app usa solo percorsi relativi, quindi funziona sotto il percorso `/buckme/` di GitHub Pages.

## Collegare i dati privati (token GitHub)

Per sincronizzare i dati tra dispositivi serve un token che l'app usa per leggere e scrivere `debts.json` nella repository privata. Crealo così:

1. Su GitHub vai in **Settings → Developer settings → Personal access tokens → Fine-grained tokens**.
2. Tocca **Generate new token** e dai un nome, per esempio `debiti`.
3. In **Repository access** scegli **Only select repositories** e seleziona **solo** la repository privata dei dati (`buckme-data`).
4. In **Permissions → Repository permissions** imposta **Contents** su **Read and write**. Non serve altro.
5. Genera il token e copialo subito (GitHub lo mostra una sola volta).
6. Apri debiti, tocca **⚙** in basso, apri la riga **Sincronizzazione GitHub**, poi **Gestisci collegamento**, incolla il token e tocca **Collega e sincronizza**.

Al primo collegamento: se nella repository privata esiste già `debts.json`, debiti lo scarica; se non esiste, lo crea con i dati presenti sul dispositivo.

> ⚠️ Non incollare mai il token nel codice, in un file o in una repository: va inserito solo dentro l'app, sul tuo dispositivo.

## Privacy

- I dati (nomi, importi, motivi) vivono **solo** nella repository privata dei dati e nella memoria locale del tuo dispositivo. Non sono presenti nel codice pubblico di questa repository.
- Il token GitHub viene salvato solo nel `localStorage` del browser sul tuo dispositivo: non viene mai scritto nel codice né committato.
- Limitando il token alla sola repository privata con permesso Contents, anche in caso di smarrimento il token non dà accesso ad altro. Puoi revocarlo in qualsiasi momento dalle impostazioni GitHub.
- Offline: le modifiche restano sul dispositivo e vengono sincronizzate al ritorno della connessione.

## Installare debiti come PWA

- **iPhone (Safari):** apri l'app, tocca **Condividi** (quadrato con freccia in alto) e poi **Aggiungi alla schermata Home**.
- **Android (Chrome):** apri l'app, tocca **⚙** in basso, apri la riga **Installa debiti sulla Home**, poi **Mostra come** e **Installa debiti** nella scheda che si apre; oppure usa il menu ⋮ → **Installa app** / **Aggiungi a schermata Home**. La scheda di installazione non appare più da sola all'apertura: si apre solo dal pannello Impostazioni.

Una volta installata, debiti si apre a schermo intero con la sua icona D e funziona anche senza connessione.

## Novità v14: nero e oro e funzioni nuove

- Tutta l'app è in **nero e oro**: tema scuro nero profondo con accenti oro, tema chiaro avorio caldo con oro e nero. La schermata di benvenuto ha la grande D oro con alone dorato.
- **Pagamenti parziali**: apri il dettaglio di un movimento (tocca la scheda o **Dettagli**) e tocca **Aggiungi pagamento**. Esempio: ti devono 100 €, ti danno 40 €, la scheda mostra la barra di avanzamento e il resto di 60 €. Quando il resto arriva a zero, il movimento diventa saldato da solo. Totali e riepilogo per amico contano sempre il **resto**, e il messaggio Promemoria chiede il resto.
- **Dettaglio e storico**: motivo, data di creazione, totale, pagati, resto ed elenco dei pagamenti con le date (puoi anche eliminare un pagamento sbagliato).
- **Dividi una spesa**: in **+ Nuovo debito** scegli **Dividi spesa**, scrivi gli amici uno per riga, scegli se ti devono la quota o se devi a ciascuno, e metti l'importo totale. Esempio: cena da 60 € con Marco, Luca e Sara → tre movimenti da 20 €. I centesimi di resto vengono distribuiti in modo che la somma delle quote sia esattamente il totale.
- **Ricerca**: la lente ⌕ accanto a Movimenti cerca per nome o motivo e si combina con filtri e colore.
- **Statistiche** nel pannello ⚙: devo dare contro devo ricevere, chi pesa di più, movimenti per colore e saldati nel tempo. Gli importi restano nascosti finché non li tocchi.
- **Esporta riepilogo** nel pannello ⚙: testo ordinato dei movimenti aperti (saldati facoltativi) da condividere, copiare o scaricare come file.
- **Annulla**: dopo Pagato o Elimina compare per qualche secondo il pulsante **Annulla** che ripristina tutto.

## Novità v15: categorie e budget

- Ogni movimento ha una **categoria**: 🍕 Cibo, 🎉 Svago, 🚗 Trasporti, 🏠 Casa, 🛒 Spesa o 📦 Altro. La scegli con le chip in **+ Nuovo debito** (anche in **Dividi spesa**) e in **Modifica**; la vedi come etichetta sulla scheda e nel dettaglio. I movimenti vecchi senza categoria risultano in **Altro**.
- Esempio: cena divisa con gli amici, categoria **🍕 Cibo** → le quote nascono già classificate come Cibo.
- Nel pannello ⚙, riga **Categorie e budget**: tocca una categoria per vedere solo quei movimenti (in home compare il piccolo filtro con la ×). Lì puoi anche **aggiungere una categoria tua** (nome e icona), rinominarla o eliminarla: eliminandola i suoi debiti passano ad **Altro**, non vengono cancellati.
- **Budget mensile** per categoria, facoltativo: per esempio imposti **Svago 100 €** e la barra mostra quanto hai accumulato questo mese in Svago (conta le quote e i debiti creati nel mese in quella categoria); se superi il budget la barra diventa rossa. Lascia il campo vuoto e tocca **Imposta** per togliere il budget.
- Le **Statistiche** mostrano anche il resto aperto **per categoria**, e la **ricerca** trova i movimenti anche per nome della categoria. L'**Esporta riepilogo** include la categoria di ogni movimento.
- Categorie tue e budget si sincronizzano nella stessa repository privata, nello stesso file `debts.json`.

## Novità v16: barra a pillola stile Muse

- In basso c'è una **barra a pillola flottante in vetro scuro** (vetro chiaro col tema chiaro), con le sezioni **Movimenti**, **Statistiche**, **Categorie** e **Impostazioni** e il grande pulsante oro **+** al centro per il nuovo debito. La sezione attiva è evidenziata nella pillola.
- **Statistiche** e **Categorie e budget** ora sono viste loro, raggiungibili dalla barra; nel pannello Impostazioni restano priorità colori, esporta, sincronizzazione, installazione, tema, importi, benvenuto e promemoria.
- Schede movimento corrette su iPhone: i pulsanti (Promemoria, Pagato, Dettagli, Modifica, Elimina) stanno dentro la scheda senza tagliarsi e i pallini colore sono di misura giusta.

## Novità v17: Categorie è una vera schermata

- In cima a **Categorie** c'è il **riepilogo del mese**: totale del mese, categoria più pesante, quanti budget hai impostato e quanti sono superati. Gli importi restano nascosti finché non li tocchi.
- Ogni categoria è una **scheda completa**: icona grande, resto aperto (devo dare e devo ricevere sempre separati), quanto hai accumulato questo mese, barra del budget (rossa se superato) e gli **ultimi movimenti** di quella categoria. Tocca un movimento per aprire il suo dettaglio.
- Da ogni scheda puoi fare tutto senza uscire: **Vedi movimenti** (filtra la home), **+ Aggiungi** (nuovo debito con la categoria già scelta) e **Budget** (imposta, modifica o togli il budget mensile). Le categorie tue si possono rinominare ed eliminare dalla scheda.
- Toccando la scheda si apre il **dettaglio categoria**: tutti i movimenti aperti e saldati, il resto per amico dentro la categoria, l'**andamento degli ultimi 6 mesi** con le mini barre e il budget da modificare.
- **Aggiungi una categoria tua** è ben visibile in alto, sotto il riepilogo del mese: nome e icona, e la categoria compare subito tra le schede.
- Se una categoria è vuota, la scheda te lo dice e ti invita ad aggiungere il primo movimento già in quella categoria.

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

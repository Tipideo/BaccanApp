# Baccanapp

Social privato del gruppo: bacheca, chi c'è a Grosseto, avvenimenti e anniversari, ping, eventi, spese condivise, massime.
Stessa infrastruttura di ManaGYM: script Google (dati su Drive, account, notifiche) + pagina di avvio su GitHub Pages + "pacchetto" con il codice dell'app.

## Cosa c'è qui
- `index.html`, `sw.js`, `manifest.webmanifest`, icone: la pagina di avvio servita da GitHub Pages. Non cambia tra una versione e l'altra.
- `app/`: il codice dell'app (html, css, js). Diventa un pacchetto con `node strumenti/crea-pacchetto.js` (versione in `app/VERSIONE`).
- `script/Codice.gs`: lo script Google (da incollare su script.google.com).
- `strumenti/`: strumenti per creare il pacchetto.

## Aggiornare
- App: cambia `app/`, alza `app/VERSIONE`, `node strumenti/crea-pacchetto.js`, poi dall'app: Profilo → Versioni → Pubblica il file `dist/Baccanapp-<versione>.pacchetto`.
- Script: incolla il nuovo `Codice.gs` → salva → Gestisci deployment → matita → Nuova versione (mai "Nuovo deployment": cambierebbe l'indirizzo).

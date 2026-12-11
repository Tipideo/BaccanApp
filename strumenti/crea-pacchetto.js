#!/usr/bin/env node
// Crea il pacchetto di Baccanapp (un file JSON con html, css e js dell'app) da pubblicare dall'app (Profilo → Versioni).
// Uso: node strumenti/crea-pacchetto.js   → dist/Baccanapp-<versione>.pacchetto
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..');
const versione = fs.readFileSync(path.join(R, 'app', 'VERSIONE'), 'utf8').trim();
const ORDINE = ['core.js', 'social.js', 'home.js', 'ping_massime.js', 'chi.js', 'eventi.js', 'spese.js', 'profilo.js', 'main.js'];
const js = ORDINE.map(n => {
  const testo = fs.readFileSync(path.join(R, 'app', 'js', n), 'utf8');
  new Function(testo);   // errore di sintassi: si ferma qui
  return { nome: 'js/' + n, testo };
});
const p = { app: 'Baccanapp', formato: 1, versione, creato: new Date().toISOString(), html: fs.readFileSync(path.join(R, 'app', 'index.html'), 'utf8'), css: [fs.readFileSync(path.join(R, 'app', 'style.css'), 'utf8')], js };
fs.mkdirSync(path.join(R, 'dist'), { recursive: true });
const out = path.join(R, 'dist', `Baccanapp-${versione}.pacchetto`);
fs.writeFileSync(out, JSON.stringify(p));
console.log(out, (fs.statSync(out).size / 1024).toFixed(0) + ' KB');

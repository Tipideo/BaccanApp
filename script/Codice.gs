/**
 * Baccanapp – lo "spazio" del gruppo su Google Drive: account, bacheca, presenze a Grosseto,
 * avvenimenti, ping, eventi, spese condivise, massime, notifiche e aggiornamenti dell'app.
 * Stessa infrastruttura di ManaGYM (script Google + Drive + pagina su GitHub Pages).
 *
 * Nel tuo Drive, cartella "Baccanapp":
 *   - baccanapp-dati.json        tutto quello che scrivete nell'app
 *   - baccanapp-account.json     gli account (password solo cifrate, mai in chiaro)
 *   - baccanapp-notifiche.json   i telefoni iscritti alle notifiche
 *   - App/                       il pacchetto dell'app (versione attuale e quella di prima)
 *   - Copie giornaliere/         una copia al giorno dei dati e degli account, le ultime 30
 *
 * Installazione (una volta sola): vedi LEGGIMI. In breve: progetto nuovo su script.google.com, incolla
 * questo codice, salva; Esegui → creaAmministratore (ti dà la password iniziale di Tom nel registro);
 * Esegui → attivaNotifiche; Esegui il deployment → Nuovo deployment → App web, "Esegui come: Me",
 * "Chi ha accesso: Chiunque". Per gli aggiornamenti: Gestisci deployment → matita → Nuova versione.
 *
 * Sicurezza: ogni richiesta porta il "gettone" personale avuto all'accesso. Tutti i permessi sono
 * controllati QUI (non basta che l'app nasconda i pulsanti): Tom è l'unico amministratore.
 */

const ISTANZA = 'Baccanapp';
const VERSIONE_SCRIPT = 'Baccanapp 1.0';
const CARTELLA = ISTANZA;
const FILE_DATI = 'baccanapp-dati.json';
const FILE_ACCOUNT = 'baccanapp-account.json';
const COPIE = 'Copie giornaliere';
const GIORNI_DI_COPIE = 30;
const ADMIN = 'tom';
const MAX_TESTO = 10000;          // un testo lunghissimo per sbaglio non riempie il file
const ORE_PING = 24;              // un ping (e le sue risposte) dura 24 ore
const MAX_GETTONI = 10;
const SCADENZA_GIORNI = 120;      // un telefono che non apre l'app da 4 mesi deve rientrare

function doGet() {
  return out({ ok: true, app: 'baccanapp', istanza: ISTANZA, versioneScript: VERSIONE_SCRIPT, messaggio: 'Lo script funziona. Apri la pagina di Baccanapp e incolla l\'indirizzo di questa pagina (quello che finisce con /exec).' });
}
function doPost(e) {
  try { return gestisci(e); } catch (err) {
    return out({ ok: false, error: 'errore nello script: ' + (err && err.message ? err.message : String(err)) });
  }
}
function out(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

// =====================================================================
// Smistamento delle richieste
// =====================================================================
const SENZA_PASSWORD_NUOVA = { io: 1, esci: 1, cambia_password: 1 };
function gestisci(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, error: 'richiesta non valida' }); }
  if (req.op === 'accesso') return out(accesso(req));

  const chi = req.t ? daGettone(String(req.t)) : null;
  if (!chi) return out({ ok: false, error: 'gettone' });
  if (chi.attivo === false) return out({ ok: false, error: 'disattivato' });
  const op = String(req.op || '');

  if (op === 'io') return out({ ok: true, account: pubblico(chi) });
  if (op === 'esci') return out(esci(chi, String(req.t)));
  if (op === 'cambia_password') return out(cambiaPassword(chi, req));
  if (chi.cambiaPassword && !SENZA_PASSWORD_NUOVA[op]) return out({ ok: false, error: 'cambia_password' });

  // ---- app ----
  if (op === 'pacchetto') return pacchetto(req);
  if (op === 'pacchetto_info') return out(pacchettoInfo());
  if (op === 'pacchetto_parte' || op === 'pacchetto_fine' || op === 'pacchetto_ripristina') {
    if (!eAdmin(chi)) return out({ ok: false, error: 'permesso' });
    if (op === 'pacchetto_parte') return out(pacchettoParte(req));
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try { return out(op === 'pacchetto_fine' ? pacchettoFine(req, chi) : pacchettoRipristina(chi)); } finally { lock.releaseLock(); }
  }
  if (op === 'dispositivi') return out(dispositivi(chi, String(req.t), !!req.esciAltri));

  // ---- notifiche ----
  if (op.indexOf('push_') === 0) return out(richiestaPush(chi, req));

  // ---- amici (account): solo Tom ----
  if (op.indexOf('amic') === 0) {
    if (!eAdmin(chi)) return out({ ok: false, error: 'permesso' });
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try { return out(gestioneAmici(chi, req)); } finally { lock.releaseLock(); }
  }

  // ---- dati ----
  if (op === 'stato') return out({ ok: true, stato: vista(chi, leggiDati()) });
  if (AZIONI[op]) {
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    let r, d;
    try {
      d = leggiDati();
      r = AZIONI[op](chi, req, d);
      if (r && r.ok !== false) salvaDati(d);
    } finally { lock.releaseLock(); }
    if (r && r.ok === false) return out(r);
    // notifiche dopo il salvataggio, fuori dal blocco (non devono rallentare gli altri)
    if (r && r.avvisi) r.avvisi.forEach(a => notifica(a.a, a.titolo, a.testo, a.dove));
    return out({ ok: true, id: r && r.id, stato: vista(chi, d) });
  }
  return out({ ok: false, error: 'operazione sconosciuta' });
}

// =====================================================================
// Cartella e file dei dati
// =====================================================================
function tz() { return Session.getScriptTimeZone() || 'Europe/Rome'; }
function oggi() { return Utilities.formatDate(new Date(), tz(), 'yyyy-MM-dd'); }
function adesso() { return new Date().toISOString(); }
function nuovoId(pref) { return pref + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 12); }
function cartellaDati() {
  const p = PropertiesService.getScriptProperties();
  const id = p.getProperty('cartellaId');
  if (id) { try { const c = DriveApp.getFolderById(id); if (!c.isTrashed()) return c; } catch (e) { /* ricreata sotto */ } }
  const it = DriveApp.getRootFolder().getFoldersByName(CARTELLA);
  const c = it.hasNext() ? it.next() : DriveApp.getRootFolder().createFolder(CARTELLA);
  p.setProperty('cartellaId', c.getId());
  return c;
}
function fileNome(nome) { const it = cartellaDati().getFilesByName(nome); return it.hasNext() ? it.next() : null; }
const VUOTO = () => ({ v: 1, posts: {}, comments: {}, presenze: {}, avvenimenti: {}, ping: {}, eventi: {}, spese: {}, massime: {} });
function leggiDati() {
  const f = fileNome(FILE_DATI);
  let d = null;
  if (f) { try { d = JSON.parse(f.getBlob().getDataAsString('UTF-8')); } catch (e) { throw new Error('il file dei dati non si legge: rimetti una copia da "Copie giornaliere"'); } }
  d = Object.assign(VUOTO(), d || {});
  pulisci(d);
  return d;
}
function salvaDati(d) {
  pulisci(d);
  d.salvatoIl = adesso();
  const testo = JSON.stringify(d);
  const f = fileNome(FILE_DATI);
  if (f) { copiaDelGiorno(f); f.setContent(testo); } else cartellaDati().createFile(FILE_DATI, testo, MimeType.PLAIN_TEXT);
}
/** La prima volta che si scrive in un giorno, tiene una copia di com'erano dati e account prima */
function copiaDelGiorno(f) {
  try {
    const c = cartellaDati();
    const it = c.getFoldersByName(COPIE);
    const sotto = it.hasNext() ? it.next() : c.createFolder(COPIE);
    const giorno = oggi();
    if (sotto.getFilesByName('baccanapp-dati ' + giorno + '.json').hasNext()) return;
    f.makeCopy('baccanapp-dati ' + giorno + '.json', sotto);
    const acc = fileNome(FILE_ACCOUNT);
    if (acc) acc.makeCopy('baccanapp-account ' + giorno + '.json', sotto);
    ['baccanapp-dati ', 'baccanapp-account '].forEach(pref => {
      const tutte = [];
      const files = sotto.getFiles();
      while (files.hasNext()) { const x = files.next(); if (x.getName().indexOf(pref) === 0) tutte.push(x); }
      tutte.sort((a, b) => b.getName().localeCompare(a.getName()));
      tutte.slice(GIORNI_DI_COPIE).forEach(x => x.setTrashed(true));
    });
  } catch (e) { /* la copia non deve mai bloccare il salvataggio */ }
}

/**
 * Pulizia a ogni lettura e scrittura:
 * - i ping scaduti (dopo 24 ore) spariscono con le risposte;
 * - un evento passato (il giorno dopo la sua data) è "concluso": la sua bacheca interna si cancella.
 */
function pulisci(d) {
  const ora = Date.now(), g = oggi();
  Object.keys(d.ping).forEach(id => { if (Date.parse(d.ping[id].scade || 0) < ora) delete d.ping[id]; });
  Object.keys(d.eventi).forEach(id => { const ev = d.eventi[id]; if (!ev.concluso && ev.data && ev.data < g) ev.concluso = true; });
  Object.keys(d.posts).forEach(id => {
    const p = d.posts[id];
    if (p.eventoId && (!d.eventi[p.eventoId] || d.eventi[p.eventoId].concluso)) delete d.posts[id];
  });
  Object.keys(d.comments).forEach(id => { if (!d.posts[d.comments[id].postId]) delete d.comments[id]; });
  return d;
}

// =====================================================================
// Cosa vede ognuno
// =====================================================================
const eAdmin = chi => !!(chi && chi.ruolo === 'admin');
function puoVedereEvento(chi, ev) { return eAdmin(chi) || ev.by === chi.user || ev.tutti || (ev.invitati || []).indexOf(chi.user) >= 0; }
function puoVederePing(chi, p) { return eAdmin(chi) || p.by === chi.user || (p.destinatari || []).indexOf(chi.user) >= 0; }
function puoVedereSpesa(chi, s) { return eAdmin(chi) || s.by === chi.user || (s.quote || []).some(q => q.user === chi.user); }
function vista(chi, d) {
  const filtra = (o, f) => { const x = {}; Object.keys(o).forEach(k => { if (f(o[k])) x[k] = o[k]; }); return x; };
  const eventi = filtra(d.eventi, ev => puoVedereEvento(chi, ev));
  const posts = filtra(d.posts, p => !p.eventoId || !!eventi[p.eventoId]);
  const comments = filtra(d.comments, c => !!posts[c.postId]);
  return {
    oggi: oggi(), ora: adesso(), io: pubblico(chi),
    utenti: elencoUtenti(),
    posts: posts, comments: comments, presenze: d.presenze, avvenimenti: d.avvenimenti, massime: d.massime,
    ping: filtra(d.ping, p => puoVederePing(chi, p)),
    eventi: eventi,
    spese: filtra(d.spese, s => puoVedereSpesa(chi, s))
  };
}

// ---------- presenze ----------
function dentro(giorno, r) { return !!r && r.da && r.a && giorno >= r.da && giorno <= r.a; }
function presente(pr, giorno) {
  if (!pr) return false;
  if ((pr.periodi || []).some(r => dentro(giorno, r))) return true;
  if (pr.sempreDal && giorno >= pr.sempreDal) return !(pr.assenze || []).some(r => dentro(giorno, r));
  return false;
}
function presentiOggi(d) {
  const g = oggi();
  return elencoUtenti().map(u => u.user).filter(u => presente(d.presenze[u], g));
}

// =====================================================================
// Controlli comuni
// =====================================================================
function testo(v, campo, obbligatorio) {
  const s = String(v == null ? '' : v).replace(/\r\n/g, '\n').trim();
  if (obbligatorio && !s) throw new Error('manca ' + campo);
  if (s.length > MAX_TESTO) throw new Error(campo + ': testo troppo lungo');
  return s;
}
function giorno(v, campo, obbligatorio) {
  const s = String(v || '').trim();
  if (!s && !obbligatorio) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(campo + ': data non valida');
  return s;
}
function proprio(chi, cosa) { return eAdmin(chi) || (cosa && cosa.by === chi.user); }
const errore = msg => ({ ok: false, error: msg });
function utentiValidi(lista) {
  const ok = {};
  elencoUtenti().forEach(u => { ok[u.user] = true; });
  return (Array.isArray(lista) ? lista : []).map(String).filter((u, i, a) => ok[u] && a.indexOf(u) === i);
}
function nomeDi(user) { const a = leggiAccount().account[user]; return a ? a.nome : user; }
function primoNome(user) { return String(nomeDi(user)).split(' ')[0]; }
function euro(c) { return (c / 100).toFixed(2).replace('.', ',').replace(/,00$/, '') + ' €'; }

// =====================================================================
// Azioni (scritture). Ogni azione riceve i dati letti sotto blocco e li modifica; se va bene si salvano.
// Ritornano { ok, id, avvisi: [{ a: [utenti], titolo, testo, dove }] }.
// =====================================================================
const AZIONI = {};
function azione(nome, fn) { AZIONI[nome] = function (chi, req, d) { try { return fn(chi, req, d) || { ok: true }; } catch (e) { return errore(e.message); } }; }

// ---------- bacheca (generale e degli eventi) ----------
azione('post_nuovo', (chi, req, d) => {
  const t = testo(req.testo, 'il testo', true);
  let eventoId = null;
  if (req.eventoId) {
    const ev = d.eventi[String(req.eventoId)];
    if (!ev || !puoVedereEvento(chi, ev)) return errore('evento non trovato');
    if (ev.concluso) return errore('l\'evento è concluso: la sua bacheca è chiusa');
    eventoId = ev.id;
  }
  const id = nuovoId('p');
  d.posts[id] = { id: id, by: chi.user, testo: t, at: adesso(), eventoId: eventoId };
  return { ok: true, id: id };
});
azione('post_modifica', (chi, req, d) => {
  const p = d.posts[String(req.id)];
  if (!p) return errore('post non trovato');
  if (!proprio(chi, p)) return errore('permesso');
  p.testo = testo(req.testo, 'il testo', true); p.modAt = adesso();
});
azione('post_elimina', (chi, req, d) => {
  const p = d.posts[String(req.id)];
  if (!p) return { ok: true };
  if (!proprio(chi, p)) return errore('permesso');
  delete d.posts[p.id];
  Object.keys(d.comments).forEach(k => { if (d.comments[k].postId === p.id) delete d.comments[k]; });
});
azione('commento_nuovo', (chi, req, d) => {
  const p = d.posts[String(req.postId)];
  if (!p) return errore('post non trovato');
  if (p.eventoId && !puoVedereEvento(chi, d.eventi[p.eventoId] || {})) return errore('permesso');
  let parentId = null;
  if (req.parentId) {
    const c = d.comments[String(req.parentId)];
    if (!c || c.postId !== p.id) return errore('commento non trovato');
    parentId = c.parentId || c.id;   // le risposte stanno tutte sotto il commento principale
  }
  const id = nuovoId('c');
  d.comments[id] = { id: id, postId: p.id, parentId: parentId, by: chi.user, testo: testo(req.testo, 'il testo', true), at: adesso(), aChi: req.aChi && parentId ? String(req.aChi) : null };
  return { ok: true, id: id };
});
azione('commento_modifica', (chi, req, d) => {
  const c = d.comments[String(req.id)];
  if (!c) return errore('commento non trovato');
  if (!proprio(chi, c)) return errore('permesso');
  c.testo = testo(req.testo, 'il testo', true); c.modAt = adesso();
});
azione('commento_elimina', (chi, req, d) => {
  const c = d.comments[String(req.id)];
  if (!c) return { ok: true };
  if (!proprio(chi, c)) return errore('permesso');
  delete d.comments[c.id];
  Object.keys(d.comments).forEach(k => { if (d.comments[k].parentId === c.id) delete d.comments[k]; });
});

// ---------- presenze a Grosseto ----------
function periodi(lista) {
  return (Array.isArray(lista) ? lista : []).slice(0, 500).map(r => {
    const da = giorno(r.da, 'inizio', true), a = giorno(r.a || r.da, 'fine', true);
    if (a < da) throw new Error('un periodo finisce prima di cominciare');
    return { id: r.id ? String(r.id).slice(0, 40) : nuovoId('r'), da: da, a: a };
  }).sort((x, y) => x.da.localeCompare(y.da));
}
azione('presenza_salva', (chi, req, d) => {
  const user = req.user ? String(req.user) : chi.user;
  if (user !== chi.user && !eAdmin(chi)) return errore('permesso');
  if (!utentiValidi([user]).length) return errore('utente non trovato');
  d.presenze[user] = { sempreDal: giorno(req.sempreDal, 'sempre dal', false) || null, periodi: periodi(req.periodi), assenze: periodi(req.assenze), modAt: adesso(), modDa: chi.user };
});

// ---------- avvenimenti ----------
azione('avvenimento_nuovo', (chi, req, d) => {
  const id = nuovoId('a');
  d.avvenimenti[id] = { id: id, by: chi.user, data: giorno(req.data, 'la data', true), titolo: testo(req.titolo, 'il titolo', true), descrizione: testo(req.descrizione, 'la descrizione', false), at: adesso() };
  return { ok: true, id: id };
});
azione('avvenimento_modifica', (chi, req, d) => {
  const a = d.avvenimenti[String(req.id)];
  if (!a) return errore('avvenimento non trovato');
  if (!proprio(chi, a)) return errore('permesso');
  a.data = giorno(req.data, 'la data', true); a.titolo = testo(req.titolo, 'il titolo', true); a.descrizione = testo(req.descrizione, 'la descrizione', false); a.modAt = adesso();
});
azione('avvenimento_elimina', (chi, req, d) => {
  const a = d.avvenimenti[String(req.id)];
  if (!a) return { ok: true };
  if (!proprio(chi, a)) return errore('permesso');
  delete d.avvenimenti[a.id];
});

// ---------- ping ----------
azione('ping_nuovo', (chi, req, d) => {
  const t = testo(req.testo, 'il messaggio', true);
  const dest = presentiOggi(d).filter(u => u !== chi.user);
  if (!dest.length) return errore('oggi a Grosseto non c\'è nessun altro (secondo il calendario)');
  const id = nuovoId('g');
  d.ping[id] = { id: id, by: chi.user, testo: t, at: adesso(), scade: new Date(Date.now() + ORE_PING * 3600000).toISOString(), destinatari: dest, risposte: [] };
  // la notifica parte solo adesso: per le risposte niente
  return { ok: true, id: id, avvisi: [{ a: dest, titolo: 'Ping da ' + primoNome(chi.user), testo: t, dove: '#/ping/' + id }] };
});
azione('ping_risposta', (chi, req, d) => {
  const p = d.ping[String(req.id)];
  if (!p || !puoVederePing(chi, p)) return errore('il ping non c\'è più');
  p.risposte.push({ id: nuovoId('r'), by: chi.user, testo: testo(req.testo, 'la risposta', true), at: adesso() });
});
azione('ping_elimina', (chi, req, d) => {
  const p = d.ping[String(req.id)];
  if (!p) return { ok: true };
  if (!proprio(chi, p)) return errore('permesso');
  delete d.ping[p.id];
});

// ---------- eventi ----------
function datiEvento(req) {
  return { titolo: testo(req.titolo, 'il titolo', true), data: giorno(req.data, 'la data', true), ora: /^\d{2}:\d{2}$/.test(String(req.ora || '')) ? String(req.ora) : '', luogo: testo(req.luogo, 'il luogo', false), descrizione: testo(req.descrizione, 'la descrizione', false) };
}
azione('evento_nuovo', (chi, req, d) => {
  const id = nuovoId('e');
  const tutti = !!req.tutti;
  const invitati = tutti ? elencoUtenti().map(u => u.user) : utentiValidi(req.invitati).concat([chi.user]).filter((u, i, a) => a.indexOf(u) === i);
  if (invitati.length < 2 && !tutti) return errore('invita almeno un amico');
  const ev = Object.assign({ id: id, by: chi.user, at: adesso(), tutti: tutti, invitati: invitati, risposte: {}, concluso: false }, datiEvento(req));
  ev.risposte[chi.user] = 'si';
  d.eventi[id] = ev;
  const a = invitati.filter(u => u !== chi.user);
  return { ok: true, id: id, avvisi: [{ a: a, titolo: 'Invito: ' + ev.titolo, testo: primoNome(chi.user) + ' ti invita · ' + dataBella(ev.data) + (ev.ora ? ' alle ' + ev.ora : ''), dove: '#/eventi/' + id }] };
});
azione('evento_modifica', (chi, req, d) => {
  const ev = d.eventi[String(req.id)];
  if (!ev) return errore('evento non trovato');
  if (!proprio(chi, ev)) return errore('permesso');
  Object.assign(ev, datiEvento(req), { modAt: adesso() });
  const prima = ev.invitati.slice();
  if (req.tutti !== undefined || req.invitati) {
    ev.tutti = !!req.tutti;
    ev.invitati = ev.tutti ? elencoUtenti().map(u => u.user) : utentiValidi(req.invitati).concat([ev.by]).filter((u, i, a) => a.indexOf(u) === i);
  }
  if (ev.data >= oggi()) ev.concluso = false;
  const nuovi = ev.invitati.filter(u => prima.indexOf(u) < 0 && u !== chi.user);
  return { ok: true, avvisi: nuovi.length ? [{ a: nuovi, titolo: 'Invito: ' + ev.titolo, testo: primoNome(ev.by) + ' ti invita · ' + dataBella(ev.data), dove: '#/eventi/' + ev.id }] : [] };
});
azione('evento_cancella', (chi, req, d) => {
  const ev = d.eventi[String(req.id)];
  if (!ev) return { ok: true };
  if (!proprio(chi, ev)) return errore('permesso');
  delete d.eventi[ev.id];   // la bacheca interna sparisce con lui (pulisci)
});
azione('evento_risposta', (chi, req, d) => {
  const ev = d.eventi[String(req.id)];
  if (!ev || !puoVedereEvento(chi, ev)) return errore('evento non trovato');
  if (!ev.tutti && ev.invitati.indexOf(chi.user) < 0) return errore('non sei tra gli invitati');
  if (ev.concluso) return errore('l\'evento è concluso');
  if (req.risposta !== 'si' && req.risposta !== 'no') return errore('risposta non valida');
  ev.risposte[chi.user] = req.risposta;
});
function dataBella(s) {
  const M = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const p = String(s).split('-');
  return Number(p[2]) + ' ' + M[Number(p[1]) - 1];
}

// ---------- spese condivise (come in ManaGYM, più l'approvazione della quota) ----------
// Flusso: chi crea la spesa divide il totale (calcolatore nell'app) → gli altri ricevono la notifica e
// APPROVANO la loro quota → pagano e dicono "Ho pagato" → il creatore riceve la segnalazione → conferma.
// Stato di una quota: approvata (data), pagato (data della dichiarazione), confermato (data).
function cent(v) { const n = Math.round(Number(v)); if (!isFinite(n) || n < 0 || n > 99999999) throw new Error('importo non valido'); return n; }
azione('spesa_nuova', (chi, req, d) => {
  const titolo = testo(req.titolo, 'il titolo', true);
  const quote = (Array.isArray(req.quote) ? req.quote : []).map(q => ({ user: String(q.user), importo: cent(q.importo) }));
  const validi = utentiValidi(quote.map(q => q.user));
  if (quote.some(q => validi.indexOf(q.user) < 0)) return errore('c\'è un partecipante che non esiste');
  if (!quote.length) return errore('aggiungi almeno un amico');
  if (quote.filter(q => q.user !== chi.user).length < 1) return errore('aggiungi almeno un amico oltre a te');
  const id = nuovoId('s');
  const t = adesso();
  const s = { id: id, by: chi.user, titolo: titolo, nota: testo(req.nota, 'la nota', false), at: t, archiviata: false,
    quote: quote.map(q => q.user === chi.user ? { user: q.user, importo: q.importo, approvata: t, pagato: t, confermato: t } : { user: q.user, importo: q.importo, approvata: null, pagato: null, confermato: null }) };
  s.totale = s.quote.reduce((x, q) => x + q.importo, 0);
  d.spese[id] = s;
  const altri = s.quote.filter(q => q.user !== chi.user);
  return { ok: true, id: id, avvisi: altri.map(q => ({ a: [q.user], titolo: 'Spesa da approvare: ' + titolo, testo: primoNome(chi.user) + ' · la tua quota è ' + euro(q.importo), dove: '#/spese/' + id })) };
});
function quotaDi(s, user) { return (s.quote || []).find(q => q.user === user); }
azione('spesa_approva', (chi, req, d) => {
  const s = d.spese[String(req.id)];
  if (!s || !puoVedereSpesa(chi, s)) return errore('spesa non trovata');
  const q = quotaDi(s, chi.user);
  if (!q) return errore('non partecipi a questa spesa');
  if (!q.approvata) q.approvata = adesso();
});
azione('spesa_pagato', (chi, req, d) => {
  const s = d.spese[String(req.id)];
  if (!s || !puoVedereSpesa(chi, s)) return errore('spesa non trovata');
  const q = quotaDi(s, chi.user);
  if (!q) return errore('non partecipi a questa spesa');
  if (!q.approvata) q.approvata = adesso();
  if (q.confermato) return { ok: true };
  q.pagato = adesso();
  return { ok: true, avvisi: [{ a: [s.by], titolo: primoNome(chi.user) + ' dice di aver pagato', testo: s.titolo + ' · ' + euro(q.importo) + ': controlla e conferma', dove: '#/spese/' + s.id }] };
});
azione('spesa_conferma', (chi, req, d) => {
  const s = d.spese[String(req.id)];
  if (!s) return errore('spesa non trovata');
  if (!proprio(chi, s)) return errore('permesso');
  const q = quotaDi(s, String(req.user));
  if (!q) return errore('partecipante non trovato');
  const t = adesso();
  q.approvata = q.approvata || t; q.pagato = q.pagato || t; q.confermato = t;
});
azione('spesa_non_risulta', (chi, req, d) => {
  const s = d.spese[String(req.id)];
  if (!s) return errore('spesa non trovata');
  if (!proprio(chi, s)) return errore('permesso');
  const q = quotaDi(s, String(req.user));
  if (!q) return errore('partecipante non trovato');
  q.pagato = null; q.confermato = null;
});
azione('spesa_archivia', (chi, req, d) => {
  const s = d.spese[String(req.id)];
  if (!s) return errore('spesa non trovata');
  if (!proprio(chi, s)) return errore('permesso');
  s.archiviata = !!req.archiviata;
});
azione('spesa_elimina', (chi, req, d) => {
  const s = d.spese[String(req.id)];
  if (!s) return { ok: true };
  if (!proprio(chi, s)) return errore('permesso');
  if (!eAdmin(chi) && s.quote.some(q => q.user !== s.by && q.confermato)) return errore('qualcuno ha già pagato: archiviala invece di eliminarla');
  delete d.spese[s.id];
});

// ---------- massime ----------
const normale = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
azione('massima_nuova', (chi, req, d) => {
  const t = testo(req.testo, 'il testo della massima', true).replace(/^["“«]+|["”»]+$/g, '').trim();
  const autore = testo(req.autore, 'l\'autore', true);
  if (Object.keys(d.massime).some(k => normale(d.massime[k].testo) === normale(t))) return errore('questa massima c\'è già');
  const id = nuovoId('m');
  d.massime[id] = { id: id, testo: t, autore: autore, by: chi.user, at: adesso() };
  return { ok: true, id: id };
});
azione('massima_elimina', (chi, req, d) => {
  if (!eAdmin(chi)) return errore('permesso');
  delete d.massime[String(req.id)];
});

// =====================================================================
// Account: Tom (amministratore) e gli amici, creati da Tom e invitati per mail
// =====================================================================
const GIRI = 1000;
function sha(t) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t, Utilities.Charset.UTF_8)
    .map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
}
function cifra(pw, sale) { let h = sale; for (let i = 0; i < GIRI; i++) h = sha(h + '|' + pw); return h; }

let ACCOUNT_IN_MEMORIA = null;
function leggiAccount() {
  if (ACCOUNT_IN_MEMORIA) return ACCOUNT_IN_MEMORIA;
  const f = fileNome(FILE_ACCOUNT);
  ACCOUNT_IN_MEMORIA = f ? JSON.parse(f.getBlob().getDataAsString('UTF-8')) : { v: 1, account: {} };
  ACCOUNT_IN_MEMORIA.account = ACCOUNT_IN_MEMORIA.account || {};
  return ACCOUNT_IN_MEMORIA;
}
function salvaAccount(dati) {
  const t = JSON.stringify(dati);
  const f = fileNome(FILE_ACCOUNT);
  if (f) f.setContent(t); else cartellaDati().createFile(FILE_ACCOUNT, t, MimeType.PLAIN_TEXT);
  ACCOUNT_IN_MEMORIA = dati;
}
/** Quello che l'app può sapere di un account (niente password né gettoni) */
function pubblico(a) { return { user: a.user, nome: a.nome, ruolo: a.ruolo === 'admin' ? 'admin' : 'amico', cambiaPassword: !!a.cambiaPassword, attivo: a.attivo !== false }; }
function elencoUtenti() {
  const acc = leggiAccount().account;
  return Object.keys(acc).map(u => acc[u]).filter(a => a.attivo !== false).map(a => ({ user: a.user, nome: a.nome, admin: a.ruolo === 'admin' }))
    .sort((x, y) => x.nome.localeCompare(y.nome, 'it'));
}
function scaduto(g) { const t = Date.parse(g.usato || g.creato || ''); return !!t && Date.now() - t > SCADENZA_GIORNI * 86400000; }
function daGettone(t) {
  if (t.length < 32) return null;
  const h = sha(t);
  const dati = leggiAccount();
  for (const u in dati.account) {
    const a = dati.account[u];
    const g = (a.gettoni || []).find(x => x.h === h);
    if (!g) continue;
    if (scaduto(g)) return null;
    if (!g.usato || Date.now() - Date.parse(g.usato) > 86400000) {
      const lock = LockService.getScriptLock();
      if (lock.tryLock(5000)) {
        try { ACCOUNT_IN_MEMORIA = null; const d = leggiAccount(); const gg = (d.account[u].gettoni || []).find(x => x.h === h); if (gg) { gg.usato = adesso(); salvaAccount(d); } } finally { lock.releaseLock(); }
      }
    }
    return a;
  }
  return null;
}
function accesso(req) {
  const user = String(req.user || '').trim().toLowerCase();
  const pw = String(req.pw || '');
  if (!user || !pw) return { ok: false, error: 'Scrivi nome utente e password.' };
  const cache = CacheService.getScriptCache();
  const k = 'tentativi:' + user;
  const n = Number(cache.get(k) || 0);
  if (n >= 8) return { ok: false, error: 'Troppi tentativi sbagliati: riprova tra un quarto d\'ora.' };
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    ACCOUNT_IN_MEMORIA = null;
    const dati = leggiAccount();
    const a = dati.account[user];
    if (!a || cifra(pw, a.sale) !== a.hash) { cache.put(k, String(n + 1), 900); return { ok: false, error: 'Nome utente o password sbagliati.' }; }
    if (a.attivo === false) return { ok: false, error: 'Questo account è disattivato: chiedi a Tom.' };
    cache.remove(k);
    const t = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    a.gettoni = (a.gettoni || []).filter(g => !scaduto(g)).concat([{ h: sha(t), creato: adesso(), usato: adesso(), dove: String(req.dove || '').slice(0, 80) }]).slice(-MAX_GETTONI);
    salvaAccount(dati);
    return { ok: true, t: t, account: pubblico(a) };
  } finally { lock.releaseLock(); }
}
function esci(chi, t) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    ACCOUNT_IN_MEMORIA = null;
    const dati = leggiAccount(), a = dati.account[chi.user], h = sha(t);
    if (a) { a.gettoni = (a.gettoni || []).filter(g => g.h !== h); salvaAccount(dati); }
    return { ok: true };
  } finally { lock.releaseLock(); }
}
function cambiaPassword(chi, req) {
  const nuova = String(req.nuova || '');
  if (nuova.length < 8) return { ok: false, error: 'La password nuova deve avere almeno 8 caratteri.' };
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    ACCOUNT_IN_MEMORIA = null;
    const dati = leggiAccount(), a = dati.account[chi.user];
    if (!a) return { ok: false, error: 'gettone' };
    if (cifra(String(req.vecchia || ''), a.sale) !== a.hash) return { ok: false, error: 'La password attuale non è giusta.' };
    if (cifra(nuova, a.sale) === a.hash) return { ok: false, error: 'La password nuova deve essere diversa da quella di adesso.' };
    a.sale = Utilities.getUuid().replace(/-/g, '');
    a.hash = cifra(nuova, a.sale);
    a.cambiaPassword = false;
    salvaAccount(dati);
    return { ok: true, account: pubblico(a) };
  } finally { lock.releaseLock(); }
}
function dispositivi(chi, t, esciAltri) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    ACCOUNT_IN_MEMORIA = null;
    const dati = leggiAccount(), a = dati.account[chi.user], h = sha(t);
    const prima = (a.gettoni || []).length;
    a.gettoni = (a.gettoni || []).filter(g => !scaduto(g) && (!esciAltri || g.h === h));
    if (a.gettoni.length !== prima) salvaAccount(dati);
    return { ok: true, dispositivi: a.gettoni.map(g => ({ creato: g.creato || '', usato: g.usato || '', dove: g.dove || '', questo: g.h === h })) };
  } finally { lock.releaseLock(); }
}

// ---------- gestione degli amici (solo Tom) ----------
const LETTERE_PW = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function passwordCasuale() {
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid(), Utilities.Charset.UTF_8);
  let p = '';
  for (let i = 0; i < 10; i++) p += LETTERE_PW.charAt(((b[i] + 256) % 256) % LETTERE_PW.length);
  return p;
}
function nomeUtente(nome, dati) {
  const base = String(nome || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z\s'-]/g, ' ').replace(/['-]/g, '').trim().split(/\s+/).filter(Boolean).join('.') || 'amico';
  let u = base, n = 2;
  while (dati.account[u]) u = base + n++;
  return u;
}
const MAIL_OK = s => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(s || '').trim());
/** La pagina dell'app (GitHub Pages) da mettere nella mail: la manda l'app di Tom, si tiene da parte */
function paginaApp(req) {
  const p = PropertiesService.getScriptProperties();
  const pg = String(req.pagina || '');
  if (/^https:\/\/[a-z0-9.-]+(\/[A-Za-z0-9._~\/-]*)?$/.test(pg)) p.setProperty('paginaApp', pg);
  return p.getProperty('paginaApp') || '';
}
function linkInvito(req) {
  const pg = paginaApp(req);
  const m = String(req.script || ScriptApp.getService().getUrl() || '').match(/\/macros\/s\/([A-Za-z0-9_-]+)\/exec/);
  return pg && m ? pg.replace(/\/?$/, '/') + '#s=' + m[1] : '';
}
function mandaInvito(a, pw, req) {
  const link = linkInvito(req);
  const nome = String(a.nome).split(' ')[0];
  const righe = ['Ciao ' + nome + ',', 'Tom ti ha invitato su Baccanapp, lo spazio del gruppo: bacheca, chi c\'è a Grosseto, ping, eventi, spese e massime.', '',
    'Nome utente: ' + a.user, 'Password provvisoria: ' + pw, '(al primo accesso ti chiede di sceglierne una tua)', ''];
  if (link) righe.push('APRI QUESTO LINK DAL TELEFONO', link, '',
    '- iPhone: aprilo con Safari, tocca Condividi e poi "Aggiungi alla schermata Home".',
    '- Android: aprilo con Chrome, menu ⋮ e poi "Installa app".',
    'Poi apri Baccanapp dall\'icona, entra e consenti le notifiche.',
    'Se dall\'icona ti chiede il link: torna su questa mail, tieni premuto sul link, Copia, e incollalo nell\'app.', '');
  righe.push('Link e password sono solo per te.');
  MailApp.sendEmail({ to: String(a.email).trim(), subject: 'Sei dentro Baccanapp', body: righe.join('\n'), name: 'Baccanapp' });
}
function elencoAmici(dati) {
  return Object.keys(dati.account).map(u => {
    const a = dati.account[u];
    const usati = (a.gettoni || []).map(g => g.usato || g.creato).filter(Boolean).sort();
    return Object.assign(pubblico(a), { email: a.email || '', creato: a.creato || '', invitato: a.invitato || '', ultimoAccesso: usati.length ? usati[usati.length - 1] : '' });
  }).sort((x, y) => x.nome.localeCompare(y.nome, 'it'));
}
function gestioneAmici(chi, req) {
  ACCOUNT_IN_MEMORIA = null;
  const dati = leggiAccount();
  const op = req.op;
  if (op === 'amici_lista') return { ok: true, amici: elencoAmici(dati), pagina: paginaApp(req) };
  if (op === 'amico_crea') {
    const nome = String(req.nome || '').trim().replace(/\s+/g, ' ');
    const email = String(req.email || '').trim();
    if (nome.length < 2) return { ok: false, error: 'scrivi il nome' };
    if (!MAIL_OK(email)) return { ok: false, error: 'serve una mail valida: l\'invito parte per mail' };
    if (Object.keys(dati.account).some(u => String(dati.account[u].email || '').toLowerCase() === email.toLowerCase())) return { ok: false, error: 'c\'è già un account con questa mail' };
    const user = nomeUtente(nome, dati), pw = passwordCasuale(), sale = Utilities.getUuid().replace(/-/g, '');
    dati.account[user] = { user: user, nome: nome, email: email, ruolo: 'amico', sale: sale, hash: cifra(pw, sale), cambiaPassword: true, attivo: true, gettoni: [], creato: adesso() };
    try { mandaInvito(dati.account[user], pw, req); dati.account[user].invitato = adesso(); } catch (e) { salvaAccount(dati); return { ok: true, amici: elencoAmici(dati), avviso: 'Account creato ma la mail non è partita (' + e.message + '): usa "Manda di nuovo l\'invito".' }; }
    salvaAccount(dati);
    return { ok: true, amici: elencoAmici(dati), user: user };
  }
  const a = dati.account[String(req.user || '')];
  if (!a) return { ok: false, error: 'account non trovato' };
  if (op === 'amico_reinvita') {
    if (a.ruolo === 'admin') return { ok: false, error: 'per il tuo account usa "Cambia password"' };
    if (!MAIL_OK(a.email)) return { ok: false, error: 'manca la mail' };
    const pw = passwordCasuale();
    a.sale = Utilities.getUuid().replace(/-/g, ''); a.hash = cifra(pw, a.sale); a.cambiaPassword = true; a.gettoni = [];
    mandaInvito(a, pw, req);
    a.invitato = adesso();
    salvaAccount(dati);
    return { ok: true, amici: elencoAmici(dati) };
  }
  if (op === 'amico_modifica') {
    const nome = String(req.nome || '').trim().replace(/\s+/g, ' ');
    if (nome.length < 2) return { ok: false, error: 'scrivi il nome' };
    if (req.email !== undefined && String(req.email).trim() && !MAIL_OK(req.email)) return { ok: false, error: 'mail non valida' };
    a.nome = nome;
    if (req.email !== undefined) a.email = String(req.email).trim();
    salvaAccount(dati);
    return { ok: true, amici: elencoAmici(dati) };
  }
  if (op === 'amico_stato') {
    if (a.ruolo === 'admin') return { ok: false, error: 'permesso' };
    a.attivo = !!req.attivo;
    if (!a.attivo) a.gettoni = [];
    salvaAccount(dati);
    return { ok: true, amici: elencoAmici(dati) };
  }
  if (op === 'amico_elimina') {
    if (a.ruolo === 'admin') return { ok: false, error: 'permesso' };
    delete dati.account[a.user];
    salvaAccount(dati);
    // via anche le sue presenze e i suoi telefoni iscritti alle notifiche (quello che ha scritto resta)
    try { const d = leggiDati(); delete d.presenze[a.user]; salvaDati(d); } catch (e) { /* niente */ }
    try { const n = leggiNotifiche(); Object.keys(n.iscrizioni).forEach(k => { if (n.iscrizioni[k].user === a.user) delete n.iscrizioni[k]; }); salvaNotifiche(n); } catch (e) { /* niente */ }
    return { ok: true, amici: elencoAmici(dati) };
  }
  return { ok: false, error: 'operazione sconosciuta' };
}

// ---------- da eseguire dall'editor ----------
/** UNA VOLTA, all'installazione (Esegui → creaAmministratore): crea l'account "tom" e scrive nel registro la password iniziale */
function creaAmministratore() {
  const dati = leggiAccount();
  if (dati.account[ADMIN]) { Logger.log('L\'account "tom" c\'è già. Se hai perso la password: Esegui → nuovaPasswordAmministratore.'); return; }
  const pw = passwordCasuale(), sale = Utilities.getUuid().replace(/-/g, '');
  dati.account[ADMIN] = { user: ADMIN, nome: 'Tom', email: Session.getEffectiveUser().getEmail() || '', ruolo: 'admin', sale: sale, hash: cifra(pw, sale), cambiaPassword: true, attivo: true, gettoni: [], creato: adesso() };
  salvaAccount(dati);
  Logger.log('Account amministratore creato. Nome utente: Tom   Password iniziale: ' + pw + '   (al primo accesso la cambi)');
}
/** Se Tom perde la password: ne crea una nuova (e scollega tutti i suoi telefoni) */
function nuovaPasswordAmministratore() {
  const dati = leggiAccount(), a = dati.account[ADMIN];
  if (!a) { creaAmministratore(); return; }
  const pw = passwordCasuale();
  a.sale = Utilities.getUuid().replace(/-/g, ''); a.hash = cifra(pw, a.sale); a.cambiaPassword = true; a.gettoni = []; a.attivo = true;
  salvaAccount(dati);
  Logger.log('Password nuova per Tom: ' + pw + '   (al primo accesso la cambi)');
}

// =====================================================================
// Pacchetto dell'app (come ManaGYM): la pagina su GitHub lo scarica, lo tiene nel telefono e lo
// usa anche senza rete. Pubblicando una versione nuova, la precedente resta lì per tornare indietro.
// =====================================================================
const CARTELLA_APP = 'App';
const PACCHETTO = 'baccanapp-pacchetto.json';
const PACCHETTO_PREC = 'baccanapp-pacchetto-precedente.json';
function cartellaApp() { const it = cartellaDati().getFoldersByName(CARTELLA_APP); return it.hasNext() ? it.next() : cartellaDati().createFolder(CARTELLA_APP); }
function cartellaPezzi() { const a = cartellaApp(); const it = a.getFoldersByName('.in arrivo'); return it.hasNext() ? it.next() : a.createFolder('.in arrivo'); }
function filePacchetto(nome) { const it = cartellaApp().getFilesByName(nome); return it.hasNext() ? it.next() : null; }
function infoPacchetto(nome) { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(nome) || 'null'); } catch (e) { return null; } }
function pacchettoInfo() { return { ok: true, attuale: infoPacchetto('pacchetto'), precedente: infoPacchetto('pacchettoPrec'), versioneScript: VERSIONE_SCRIPT }; }
function pacchetto(req) {
  const info = infoPacchetto('pacchetto');
  const f = info ? filePacchetto(PACCHETTO) : null;
  if (!info || !f) return out({ ok: true, vuoto: true });
  const id = info.versione + '@' + info.il;
  if (req.ha && req.ha === id) return out({ ok: true, uguale: true, id: id, versione: info.versione });
  return ContentService.createTextOutput('{"ok":true,"id":' + JSON.stringify(id) + ',"info":' + JSON.stringify(info) + ',"p":' + f.getBlob().getDataAsString('UTF-8') + '}').setMimeType(ContentService.MimeType.JSON);
}
function pacchettoParte(req) {
  if (!req.carico || req.indice === undefined || typeof req.testo !== 'string') return { ok: false, error: 'dati mancanti' };
  const id = String(req.carico).replace(/[^a-z0-9-]/gi, '');
  cartellaPezzi().createFile(Utilities.newBlob(req.testo, 'text/plain', id + '.' + String(req.indice).padStart(3, '0')));
  return { ok: true };
}
function pacchettoFine(req, chi) {
  const id = String(req.carico || '').replace(/[^a-z0-9-]/gi, '');
  const n = Number(req.pezzi);
  if (!id || !n) return { ok: false, error: 'dati mancanti' };
  const cart = cartellaPezzi(), parti = [];
  for (let i = 0; i < n; i++) {
    const it = cart.getFilesByName(id + '.' + String(i).padStart(3, '0'));
    if (!it.hasNext()) return { ok: false, error: 'manca un pezzo del pacchetto (' + (i + 1) + ' di ' + n + '): riprova' };
    parti.push(it.next());
  }
  const t = parti.map(f => f.getBlob().getDataAsString('UTF-8')).join('');
  parti.forEach(f => f.setTrashed(true));
  let p;
  try { p = JSON.parse(t); } catch (e) { return { ok: false, error: 'Il file non è un pacchetto di Baccanapp (non si legge).' }; }
  if (!p || p.app !== ISTANZA || !p.versione || !Array.isArray(p.js)) return { ok: false, error: 'Il file non è un pacchetto di Baccanapp.' };
  const props = PropertiesService.getScriptProperties();
  const vecchio = filePacchetto(PACCHETTO), vecchioPrec = filePacchetto(PACCHETTO_PREC);
  if (vecchio) {
    if (vecchioPrec) vecchioPrec.setTrashed(true);
    vecchio.setName(PACCHETTO_PREC);
    props.setProperty('pacchettoPrec', props.getProperty('pacchetto') || 'null');
  }
  cartellaApp().createFile(PACCHETTO, t, MimeType.PLAIN_TEXT);
  const info = { versione: String(p.versione), il: adesso(), da: String(chi.nome) };
  props.setProperty('pacchetto', JSON.stringify(info));
  return { ok: true, attuale: info, precedente: infoPacchetto('pacchettoPrec') };
}
function pacchettoRipristina(chi) {
  const att = filePacchetto(PACCHETTO), prec = filePacchetto(PACCHETTO_PREC);
  if (!prec) return { ok: false, error: 'Non c\'è una versione precedente.' };
  const props = PropertiesService.getScriptProperties();
  const iAtt = props.getProperty('pacchetto'), iPrec = infoPacchetto('pacchettoPrec') || {};
  if (att) att.setName(PACCHETTO + '.tmp');
  prec.setName(PACCHETTO);
  if (att) att.setName(PACCHETTO_PREC);
  iPrec.il = adesso(); iPrec.da = String(chi.nome) + ' (ripristino)';
  props.setProperty('pacchetto', JSON.stringify(iPrec));
  props.setProperty('pacchettoPrec', iAtt || 'null');
  return { ok: true, attuale: iPrec, precedente: infoPacchetto('pacchettoPrec') };
}

// =====================================================================
// Notifiche push (stessa crittografia di ManaGYM). Nessuna scelta personale: le regole sono queste.
//  - ping: solo quando viene creato, a chi è a Grosseto oggi (le risposte non avvisano);
//  - eventi: invito nuovo;
//  - spese: quota da approvare; "ho pagato" a chi ha creato la spesa.
// =====================================================================
const FILE_NOTIFICHE = 'baccanapp-notifiche.json';
const MAX_ISCRIZIONI = 5;     // telefoni per persona
function fileNotifiche(crea) {
  const f = fileNome(FILE_NOTIFICHE);
  if (f) return f;
  return crea ? cartellaDati().createFile(FILE_NOTIFICHE, JSON.stringify({ iscrizioni: {} }), MimeType.PLAIN_TEXT) : null;
}
function leggiNotifiche() {
  const f = fileNotifiche(false);
  let d = null;
  if (f) { try { d = JSON.parse(f.getBlob().getDataAsString('UTF-8')); } catch (e) { d = null; } }
  d = d || {};
  d.iscrizioni = d.iscrizioni || {};
  return d;
}
function salvaNotifiche(d) { fileNotifiche(true).setContent(JSON.stringify(d)); }
function idIscrizione(endpoint) { return pB64(pSha(pUtf8(endpoint))).slice(0, 22); }
function richiestaPush(chi, req) {
  if (req.op === 'push_chiave') return { ok: true, chiave: pChiaviVapid().pub };
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const d = leggiNotifiche();
    if (req.op === 'push_iscrivi') {
      const s = req.sub || {}, k = s.keys || {};
      const endpoint = String(s.endpoint || '');
      if (!POSTINI.some(r => r.test(endpoint)) || !k.p256dh || !k.auth) return { ok: false, error: 'iscrizione non valida' };
      try { pPunto(pDeB64(k.p256dh)); } catch (e) { return { ok: false, error: 'iscrizione non valida' }; }
      const pg = String(req.pagina || '');
      if (/^https:\/\/[a-z0-9.-]+(\/[A-Za-z0-9._~\/-]*)?$/.test(pg) && !PropertiesService.getScriptProperties().getProperty('pushContatto')) PropertiesService.getScriptProperties().setProperty('pushContatto', pg);
      const id = idIscrizione(endpoint), nuovo = !d.iscrizioni[id];
      d.iscrizioni[id] = { user: chi.user, endpoint: endpoint, p256dh: String(k.p256dh), auth: String(k.auth), at: adesso(), chiave: pChiaviVapid().pub };
      const sue = Object.keys(d.iscrizioni).filter(x => d.iscrizioni[x].user === chi.user).sort((a, b) => String(d.iscrizioni[b].at).localeCompare(String(d.iscrizioni[a].at)));
      sue.slice(MAX_ISCRIZIONI).forEach(x => { delete d.iscrizioni[x]; });
      salvaNotifiche(d);
      if (nuovo && req.prova !== false) inviaPush([d.iscrizioni[id]], { t: 'Notifiche attive', b: 'Da ora Baccanapp ti avvisa per ping, inviti e spese.', u: '#/home', tag: 'prova' });
      return { ok: true };
    }
    if (req.op === 'push_togli') {
      const id = idIscrizione(String(req.endpoint || ''));
      if (d.iscrizioni[id] && d.iscrizioni[id].user === chi.user) { delete d.iscrizioni[id]; salvaNotifiche(d); }
      return { ok: true };
    }
    if (req.op === 'push_stato') {
      const ha = req.endpoint ? !!d.iscrizioni[idIscrizione(String(req.endpoint))] : false;
      return { ok: true, iscritto: ha, telefoni: Object.keys(d.iscrizioni).filter(x => d.iscrizioni[x].user === chi.user).length };
    }
    return { ok: false, error: 'operazione sconosciuta' };
  } finally { lock.releaseLock(); }
}
function inviaPush(iscr, msg) {
  if (!iscr.length) return 0;
  const chiavi = pChiaviVapid();
  const t = JSON.stringify(msg);
  const richieste = [], quali = [];
  iscr.forEach(s => {
    try {
      if (s.chiave && s.chiave !== chiavi.pub) return;
      richieste.push({ url: s.endpoint, method: 'post', contentType: 'application/octet-stream', payload: pS(pCifra(t, s.p256dh, s.auth)),
        headers: { TTL: '86400', Urgency: 'normal', 'Content-Encoding': 'aes128gcm', Authorization: pVapid(s.endpoint, chiavi) }, muteHttpExceptions: true });
      quali.push(s);
    } catch (e) { /* iscrizione rovinata: la salta */ }
  });
  if (!richieste.length) return 0;
  let risposte = [];
  try { risposte = UrlFetchApp.fetchAll(richieste); } catch (e) { return 0; }
  const via = [];
  let ok = 0;
  risposte.forEach((r, i) => { const c = r.getResponseCode(); if (c >= 200 && c < 300) ok++; else if (c === 404 || c === 410) via.push(idIscrizione(quali[i].endpoint)); });
  if (via.length) { try { const d = leggiNotifiche(); via.forEach(id => { delete d.iscrizioni[id]; }); salvaNotifiche(d); } catch (e) { /* ci riprova */ } }
  return ok;
}
/** Avvisa delle persone (per nome utente). Non blocca mai la richiesta che l'ha causata */
function notifica(utenti, titolo, t, dove) {
  try {
    if (!utenti || !utenti.length || !fileNotifiche(false)) return 0;
    const d = leggiNotifiche(), voglio = {};
    utenti.forEach(u => { voglio[u] = true; });
    const iscr = Object.keys(d.iscrizioni).map(k => d.iscrizioni[k]).filter(s => voglio[s.user]);
    return inviaPush(iscr, { t: String(titolo).slice(0, 80), b: String(t || '').slice(0, 180), u: dove || '#/home' });
  } catch (e) { return 0; }
}
/** Da eseguire UNA VOLTA dall'editor (Esegui → attivaNotifiche): autorizza lo script a mandare le notifiche e crea la chiave */
function attivaNotifiche() {
  const k = pChiaviVapid();
  const prova = pFirma(pUtf8('prova'), k.d);
  try { MailApp.getRemainingDailyQuota(); } catch (e) { /* chiede anche il permesso per le mail */ }
  Logger.log('Notifiche pronte (chiave ' + k.pub.slice(0, 12) + '…, firma di prova di ' + prova.length + ' byte).');
}

// =====================================================================
// Crittografia delle notifiche push (presa da ManaGYM): lo script firma (VAPID) e cifra (RFC 8291) ogni avviso;
// postino e non leggono niente. La chiave privata la crea lo script e sta solo nelle sue proprietà.
// Tutta la crittografia è qui sotto in JavaScript puro (curva P-256, SHA-256/HMAC di Apps Script, AES-128-GCM).
// =====================================================================
// (l'editor di Apps Script non accetta i numeri BigInt scritti con la n finale: si creano con BigInt())
const BI0 = BigInt(0), BI1 = BigInt(1), BI2 = BigInt(2), BI3 = BigInt(3), BI4 = BigInt(4), BI8 = BigInt(8), BI120 = BigInt(120), BI127 = BigInt(127), BI255 = BigInt(255);
// solo i servizi di notifica veri (lo script non deve chiamare indirizzi qualunque)
const POSTINI = [/^https:\/\/fcm\.googleapis\.com\//, /^https:\/\/[a-z0-9.-]*\.push\.apple\.com\//, /^https:\/\/updates\.push\.services\.mozilla\.com\//, /^https:\/\/[a-z0-9.-]*\.notify\.windows\.com\//, /^https:\/\/[a-z0-9.-]*\.push\.services\.mozilla\.com\//];

// ---------- byte ----------
const pU = a => Array.prototype.map.call(a, b => (b < 0 ? b + 256 : b));
const pS = a => a.map(b => (b > 127 ? b - 256 : b));
function pUtf8(s) { const x = unescape(encodeURIComponent(String(s))); const o = []; for (let i = 0; i < x.length; i++) o.push(x.charCodeAt(i)); return o; }
function pSha(a) { return pU(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, pS(a))); }
function pHmac(k, a) { return pU(Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_256, pS(a), pS(k))); }
function pB64(a) { return Utilities.base64EncodeWebSafe(pS(a)).replace(/=+$/, ''); }
function pDeB64(s) { s = String(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); while (s.length % 4) s += '='; return pU(Utilities.base64DecodeWebSafe(s)); }
let pCont = 0;
function pCaso(n) {
  let o = [];
  while (o.length < n) o = o.concat(pSha(pUtf8(Utilities.getUuid() + Utilities.getUuid() + Date.now() + '|' + (pCont++) + '|' + Math.random())));
  return o.slice(0, n);
}
function pBig(a) { let x = BI0; a.forEach(b => { x = (x << BI8) | BigInt(b); }); return x; }
function pBytes(x, n) { const o = new Array(n); for (let i = n - 1; i >= 0; i--) { o[i] = Number(x & BI255); x >>= BI8; } return o; }

// ---------- curva P-256 ----------
const EC_P = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
const EC_N = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
const EC_B = BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b');
const EC_G = [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5'), BI1];
const pMod = (x, m) => { const r = x % m; return r < BI0 ? r + m : r; };
function pInv(a, m) {
  let lo = BI1, hi = BI0, low = pMod(a, m), high = m;
  while (low > BI1) { const r = high / low; [lo, hi] = [hi - lo * r, lo]; [low, high] = [high - low * r, low]; }
  return pMod(lo, m);
}
function pDoppio(P) {
  const [X, Y, Z] = P;
  if (Y === BI0 || Z === BI0) return [BI0, BI1, BI0];
  const d = pMod(Z * Z, EC_P), g = pMod(Y * Y, EC_P), be = pMod(X * g, EC_P), al = pMod(BI3 * (X - d) * (X + d), EC_P);
  const X3 = pMod(al * al - BI8 * be, EC_P);
  const Z3 = pMod((Y + Z) * (Y + Z) - g - d, EC_P);
  const Y3 = pMod(al * (BI4 * be - X3) - BI8 * g * g, EC_P);
  return [X3, Y3, Z3];
}
function pSomma(P, Q) {
  if (P[2] === BI0) return Q;
  if (Q[2] === BI0) return P;
  const z1 = pMod(P[2] * P[2], EC_P), z2 = pMod(Q[2] * Q[2], EC_P);
  const u1 = pMod(P[0] * z2, EC_P), u2 = pMod(Q[0] * z1, EC_P);
  const s1 = pMod(P[1] * z2 * Q[2], EC_P), s2 = pMod(Q[1] * z1 * P[2], EC_P);
  if (u1 === u2) return s1 === s2 ? pDoppio(P) : [BI0, BI1, BI0];
  const h = pMod(u2 - u1, EC_P), r = pMod(s2 - s1, EC_P), h2 = pMod(h * h, EC_P), h3 = pMod(h2 * h, EC_P), u1h2 = pMod(u1 * h2, EC_P);
  const X3 = pMod(r * r - h3 - BI2 * u1h2, EC_P);
  const Y3 = pMod(r * (u1h2 - X3) - s1 * h3, EC_P);
  const Z3 = pMod(h * P[2] * Q[2], EC_P);
  return [X3, Y3, Z3];
}
function pPer(k, P) {
  let R = [BI0, BI1, BI0];
  for (let i = BigInt(k.toString(2).length) - BI1; i >= BI0; i--) { R = pDoppio(R); if ((k >> i) & BI1) R = pSomma(R, P); }
  return R;
}
function pAffine(P) { const zi = pInv(P[2], EC_P), zi2 = pMod(zi * zi, EC_P); return [pMod(P[0] * zi2, EC_P), pMod(P[1] * zi2 * zi, EC_P)]; }
function pPunto(bytes) {
  if (bytes.length !== 65 || bytes[0] !== 4) throw new Error('chiave del telefono non valida');
  const x = pBig(bytes.slice(1, 33)), y = pBig(bytes.slice(33));
  if (pMod(y * y - (x * x * x - BI3 * x + EC_B), EC_P) !== BI0) throw new Error('chiave del telefono non valida');
  return [x, y, BI1];
}
function pPubblica(d) { const a = pAffine(pPer(d, EC_G)); return [4].concat(pBytes(a[0], 32), pBytes(a[1], 32)); }
function pNuovaChiave() { const d = pMod(pBig(pCaso(40)), EC_N - BI1) + BI1; return { d: d, pub: pPubblica(d) }; }

/** Firma ECDSA P-256 / SHA-256 con k deterministico (RFC 6979): r||s, 64 byte */
function pFirma(msg, d) {
  const h = pSha(msg), z = pMod(pBig(h), EC_N), x = pBytes(d, 32), zb = pBytes(z, 32);
  let V = new Array(32).fill(1), K = new Array(32).fill(0);
  K = pHmac(K, V.concat([0], x, zb)); V = pHmac(K, V);
  K = pHmac(K, V.concat([1], x, zb)); V = pHmac(K, V);
  for (;;) {
    V = pHmac(K, V);
    const k = pBig(V);
    if (k >= BI1 && k < EC_N) {
      const r = pMod(pAffine(pPer(k, EC_G))[0], EC_N);
      if (r !== BI0) {
        const s = pMod(pInv(k, EC_N) * (z + r * d), EC_N);
        if (s !== BI0) return pBytes(r, 32).concat(pBytes(s, 32));
      }
    }
    K = pHmac(K, V.concat([0])); V = pHmac(K, V);
  }
}

// ---------- AES-128-GCM ----------
let AES_S = null;
function pAesInit() {
  if (AES_S) return;
  AES_S = new Array(256);
  const rot = (x, k) => ((x << k) | (x >> (8 - k))) & 255;
  let p = 1, q = 1;
  do {
    p = (p ^ (p << 1) ^ (p & 128 ? 0x1b : 0)) & 255;
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 128) q ^= 0x09;
    AES_S[p] = (q ^ rot(q, 1) ^ rot(q, 2) ^ rot(q, 3) ^ rot(q, 4) ^ 0x63) & 255;
  } while (p !== 1);
  AES_S[0] = 0x63;
}
const pXt = b => ((b << 1) ^ (b & 128 ? 0x1b : 0)) & 255;
function pAesChiave(k) {
  pAesInit();
  const w = k.slice();
  let rc = 1;
  for (let i = 16; i < 176; i += 4) {
    let t = w.slice(i - 4, i);
    if (i % 16 === 0) { t = [AES_S[t[1]] ^ rc, AES_S[t[2]], AES_S[t[3]], AES_S[t[0]]]; rc = pXt(rc); }
    for (let j = 0; j < 4; j++) w[i + j] = w[i - 16 + j] ^ t[j];
  }
  return w;
}
function pAesBlocco(w, inp) {
  let s = inp.map((b, i) => b ^ w[i]);
  for (let r = 1; r <= 10; r++) {
    s = s.map(b => AES_S[b]);
    s = [s[0], s[5], s[10], s[15], s[4], s[9], s[14], s[3], s[8], s[13], s[2], s[7], s[12], s[1], s[6], s[11]];
    if (r < 10) {
      const m = [];
      for (let c = 0; c < 16; c += 4) {
        const a0 = s[c], a1 = s[c + 1], a2 = s[c + 2], a3 = s[c + 3], t = a0 ^ a1 ^ a2 ^ a3;
        m.push(a0 ^ t ^ pXt(a0 ^ a1), a1 ^ t ^ pXt(a1 ^ a2), a2 ^ t ^ pXt(a2 ^ a3), a3 ^ t ^ pXt(a3 ^ a0));
      }
      s = m;
    }
    s = s.map((b, i) => b ^ w[r * 16 + i]);
  }
  return s;
}
const GCM_R = BigInt('0xe1') << BI120;
function pGmul(x, y) {
  const R = GCM_R;
  let z = BI0, v = y;
  for (let i = BI127; i >= BI0; i--) { if ((x >> i) & BI1) z ^= v; v = (v & BI1) ? (v >> BI1) ^ R : v >> BI1; }
  return z;
}
function pGcm(chiave, iv, testo) {
  const w = pAesChiave(chiave);
  const H = pBig(pAesBlocco(w, new Array(16).fill(0)));
  const j0 = iv.concat([0, 0, 0, 1]);
  const out = [];
  for (let i = 0, n = 2; i < testo.length; i += 16, n++) {
    const ks = pAesBlocco(w, iv.concat(pBytes(BigInt(n), 4)));
    testo.slice(i, i + 16).forEach((b, j) => out.push(b ^ ks[j]));
  }
  let g = BI0;
  for (let i = 0; i < out.length; i += 16) { const blk = out.slice(i, i + 16); while (blk.length < 16) blk.push(0); g = pGmul(g ^ pBig(blk), H); }
  g = pGmul(g ^ BigInt(out.length * 8), H);
  const tag = pBytes(g ^ pBig(pAesBlocco(w, j0)), 16);
  return out.concat(tag);
}

/** Cifra il contenuto per un telefono (RFC 8291, aes128gcm) */
function pCifra(testo, p256dh, auth) {
  const ua = pDeB64(p256dh), segreto = pDeB64(auth);
  const io = pNuovaChiave();
  const condiviso = pBytes(pAffine(pPer(io.d, pPunto(ua)))[0], 32);
  const prkKey = pHmac(segreto, condiviso);
  const ikm = pHmac(prkKey, pUtf8('WebPush: info').concat([0], ua, io.pub, [1]));
  const sale = pCaso(16);
  const prk = pHmac(sale, ikm);
  const cek = pHmac(prk, pUtf8('Content-Encoding: aes128gcm').concat([0, 1])).slice(0, 16);
  const nonce = pHmac(prk, pUtf8('Content-Encoding: nonce').concat([0, 1])).slice(0, 12);
  const cifrato = pGcm(cek, nonce, pUtf8(testo).concat([2]));
  return sale.concat([0, 0, 16, 0], [65], io.pub, cifrato);
}

// ---------- chiavi e firma VAPID ----------
function pChiaviVapid() {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty('pushChiave');
  if (!s) {
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      s = props.getProperty('pushChiave');
      if (!s) { const k = pNuovaChiave(); s = JSON.stringify({ d: pB64(pBytes(k.d, 32)), pub: pB64(k.pub) }); props.setProperty('pushChiave', s); }
    } finally { lock.releaseLock(); }
  }
  const o = JSON.parse(s);
  return { d: pBig(pDeB64(o.d)), pub: o.pub };
}
function pVapid(endpoint, chiavi) {
  const aud = endpoint.match(/^https:\/\/[^/]+/)[0];
  const sub = PropertiesService.getScriptProperties().getProperty('pushContatto') || 'mailto:notifiche@baccanapp.invalid';
  const cache = CacheService.getScriptCache(), ck = 'vapid:' + aud + '|' + pB64(pSha(pUtf8(sub + chiavi.pub))).slice(0, 10);
  const c = cache.get(ck);
  if (c) return c;
  const testa = pB64(pUtf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const corpo = pB64(pUtf8(JSON.stringify({ aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: sub })));
  const firma = pB64(pFirma(pUtf8(testa + '.' + corpo), chiavi.d));
  const v = 'vapid t=' + testa + '.' + corpo + '.' + firma + ', k=' + chiavi.pub;
  try { cache.put(ck, v, 11 * 3600); } catch (e) { /* senza cache si rifirma */ }
  return v;
}



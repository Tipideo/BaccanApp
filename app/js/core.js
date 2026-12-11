/*
 * Baccanapp – nucleo: elementi, chiamate allo script, stato, date, persone, presenze, router e pezzi comuni.
 * Lo stato arriva tutto dallo script (che controlla i permessi) e resta salvato nel telefono per aprire
 * subito l'app; ogni scrittura risponde con lo stato aggiornato.
 */
window.BA = (function () {
  'use strict';
  const BOOT = window.BA_BOOT || {};
  const BA = { BOOT, started: false, views: {} };

  // ---------- elementi ----------
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (v === null || v === undefined || v === false) return;
      if (k === 'text') n.textContent = v;
      else if (k === 'html') n.innerHTML = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else if (k === 'checked') n.checked = !!v;
      else if (k === 'disabled') n.disabled = !!v;
      else n.setAttribute(k, v === true ? '' : v);
    });
    kids.flat(9).forEach(c => { if (c !== null && c !== undefined && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c))); });
    return n;
  }
  BA.el = el;
  const ICONE = {
    home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
    bacheca: 'M4 5h16v11H9l-5 4z',
    chi: 'M3 6h18v15H3zM3 11h18M8 3v5M16 3v5',
    eventi: 'M5 21l3-14 9 9-12 5zM14 4l1 3M19 6l-2 2M20 11h-3',
    spese: 'M3 6h18v13H3zM3 10h18M16 15h2',
    freccia: 'M5 12h14M13 6l6 6-6 6',
    indietro: 'M19 12H5M11 6l-6 6 6 6',
    campana: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
    piu: 'M12 5v14M5 12h14',
    chiudi: 'M6 6l12 12M18 6L6 18',
    matita: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3',
    cestino: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    aggiorna: 'M20 11a8 8 0 1 0-2 5.3M20 5v6h-6'
  };
  BA.ico = (n, size) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size || 22); s.setAttribute('height', size || 22);
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2.2');
    s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', ICONE[n] || ''); s.append(p);
    return s;
  };

  // ---------- stato ----------
  const LS = 'ba-stato';
  let stato = null;
  try { stato = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { stato = null; }
  if (stato && stato.io && BOOT.account && stato.io.user !== BOOT.account.user) stato = null;   // stato di un altro account
  BA.s = () => stato;
  BA.io = () => (stato && stato.io) || BOOT.account || {};
  BA.admin = () => BA.io().ruolo === 'admin';
  function setStato(s) {
    stato = s;
    try { localStorage.setItem(LS, JSON.stringify(s)); } catch (e) { /* niente */ }
    BA.ultimoAgg = Date.now();
    BA.render();
  }
  BA.setStato = setStato;

  // ---------- chiamate ----------
  let online = true;
  async function api(op, extra, opts) {
    let r;
    try { r = await BOOT.call(op, extra || {}); online = true; } catch (e) { online = false; BA.render(); throw e; }
    if (r && (r.error === 'gettone' || r.error === 'disattivato')) { expired(r.error); throw new Error(r.error === 'disattivato' ? 'Account disattivato.' : 'Devi rientrare.'); }
    if (r && r.error === 'cambia_password') { BOOT.logout(false); throw new Error('Devi scegliere una password nuova.'); }
    if (!r || r.ok === false) throw new Error((r && r.error) || 'Non riuscito.');
    if (r.stato) setStato(r.stato);
    if (!(opts && opts.quiet)) BA.render();
    return r;
  }
  BA.api = api;
  BA.online = () => online;
  function expired(why) {
    try { localStorage.removeItem(LS); } catch (e) { /* niente */ }
    alert(why === 'disattivato' ? 'Il tuo account è stato disattivato.' : 'L\'accesso su questo telefono non vale più: rientra.');
    BOOT.logout(false);
  }
  BOOT.onExpired = expired;
  let refreshing = null;
  BA.refresh = function () {
    if (refreshing) return refreshing;
    refreshing = api('stato', {}, { quiet: true }).catch(e => { console.warn(e); }).finally(() => { refreshing = null; });
    return refreshing;
  };
  /** Esegue un'azione: blocca il pulsante, mostra l'errore se c'è, un messaggio se va */
  BA.fai = async function (btn, op, extra, ok) {
    if (btn) btn.disabled = true;
    try {
      const r = await api(op, extra);
      if (ok) BA.toast(ok);
      return r;
    } catch (e) { BA.toast(e.message, true); return null; } finally { if (btn) btn.disabled = false; }
  };

  // ---------- date ----------
  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
  BA.MESI = MESI;
  const pad = n => String(n).padStart(2, '0');
  BA.iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  BA.daIso = s => { const p = String(s).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); };
  BA.oggi = () => (stato && stato.oggi) || BA.iso(new Date());
  BA.piuGiorni = (s, n) => { const d = BA.daIso(s); d.setDate(d.getDate() + n); return BA.iso(d); };
  BA.data = (s, anno) => { if (!s) return ''; const d = BA.daIso(s); return `${d.getDate()} ${MESI[d.getMonth()]}${anno ? ' ' + d.getFullYear() : ''}`; };
  BA.dataCorta = s => { if (!s) return ''; const d = BA.daIso(s); return `${d.getDate()} ${MESI[d.getMonth()].slice(0, 3)}`; };
  BA.giornoSett = s => GIORNI[BA.daIso(s).getDay()];
  BA.fa = at => {
    const t = Date.parse(at); if (!t) return '';
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'adesso';
    if (m < 60) return `${m} min fa`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} ${h === 1 ? 'ora' : 'ore'} fa`;
    const g = Math.round(h / 24);
    if (g === 1) return 'ieri';
    if (g < 7) return `${g} giorni fa`;
    const d = new Date(t);
    return `${d.getDate()} ${MESI[d.getMonth()].slice(0, 3)}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`;
  };

  // ---------- persone ----------
  BA.utenti = () => (stato && stato.utenti) || [];
  BA.nome = u => { const x = BA.utenti().find(a => a.user === u); return x ? x.nome : (u === BA.io().user ? BA.io().nome : u || '?'); };
  BA.primo = u => String(BA.nome(u)).split(' ')[0];
  BA.iniziali = u => String(BA.nome(u)).split(' ').filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase() || '?';
  const TINTE = ['#FFD23F', '#2148F5', '#ffffff', '#E8EDFF', '#111111'];
  BA.avatar = (u, cls) => {
    let h = 0; String(u).split('').forEach(c => { h = (h * 31 + c.charCodeAt(0)) >>> 0; });
    const bg = TINTE[h % TINTE.length];
    const scuro = bg === '#2148F5' || bg === '#111111';
    return el('span', { class: 'av ' + (cls || ''), style: `background:${bg};color:${scuro ? '#fff' : '#111'}`, 'aria-hidden': 'true', text: BA.iniziali(u) });
  };

  // ---------- presenze ----------
  const dentro = (g, r) => !!r && r.da && r.a && g >= r.da && g <= r.a;
  BA.presente = (u, g) => {
    const pr = stato && stato.presenze && stato.presenze[u];
    if (!pr) return false;
    if ((pr.periodi || []).some(r => dentro(g, r))) return true;
    if (pr.sempreDal && g >= pr.sempreDal) return !(pr.assenze || []).some(r => dentro(g, r));
    return false;
  };
  BA.presenti = g => BA.utenti().filter(u => BA.presente(u.user, g)).map(u => u.user);

  // ---------- soldi ----------
  BA.euro = c => (Number(c || 0) / 100).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  BA.euroCorto = c => BA.euro(c).replace(/,00 €$/, ' €');
  BA.cent = v => { const n = Number(String(v || '').replace(',', '.')); return isFinite(n) ? Math.round(n * 100) : 0; };

  // ---------- pezzi comuni ----------
  BA.toast = function (msg, bad) {
    const box = document.getElementById('ba-toasts');
    if (!box) return;
    const t = el('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status', text: msg });
    box.append(t);
    setTimeout(() => { t.classList.add('via'); setTimeout(() => t.remove(), 400); }, bad ? 4200 : 2400);
  };
  /** Foglio che sale dal basso, con un form dentro. Ritorna { close } */
  BA.sheet = function (titolo, body, onClose) {
    const back = el('div', { class: 'sheet-back', onclick: ev => { if (ev.target === back) close(); } });
    const close = () => { back.classList.add('via'); setTimeout(() => back.remove(), 220); if (onClose) onClose(); document.removeEventListener('keydown', esc); };
    const esc = ev => { if (ev.key === 'Escape') close(); };
    const sh = el('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': titolo },
      el('div', { class: 'sheet-head' }, el('h2', { text: titolo }), el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Chiudi', onclick: close }, BA.ico('chiudi'))),
      body);
    back.append(sh);
    document.body.append(back);
    document.addEventListener('keydown', esc);
    const f = sh.querySelector('input, textarea, select'); if (f) setTimeout(() => f.focus(), 60);
    return { close, node: sh };
  };
  BA.campo = (label, input) => el('label', { class: 'campo' }, el('span', { text: label }), input);
  BA.vuoto = t => el('p', { class: 'vuoto', text: t });
  BA.testoLungo = t => el('p', { class: 'testo', text: t });
  BA.chip = (t, cls) => el('span', { class: 'chip ' + (cls || ''), text: t });
  BA.titolo = (t, extra) => el('div', { class: 'sez-titolo' }, el('h2', { text: t }), extra || null);

  // ---------- router ----------
  BA.route = () => {
    const h = (location.hash || '#/home').replace(/^#\/?/, '');
    const [view, id, sub] = h.split('/');
    return { view: view || 'home', id: id || null, sub: sub || null };
  };
  BA.vai = h => { if (location.hash === h) BA.render(true); else location.hash = h; };
  let ultimaVista = '';
  let rinviato = false;
  /** Disegna la pagina. Se stai scrivendo in un campo, aspetta che tu esca dal campo (non ti cancella il testo) */
  BA.render = function (forza) {
    const main = document.getElementById('main');
    if (!main || !BA.started) return;
    const a = document.activeElement;
    if (!forza && a && main.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && (a.value || a.tagName === 'SELECT')) {
      if (!rinviato) { rinviato = true; a.addEventListener('blur', () => { rinviato = false; setTimeout(() => BA.render(), 50); }, { once: true }); }
      return;
    }
    const r = BA.route();
    const chiave = r.view + '/' + (r.id || '');
    const nuova = chiave !== ultimaVista;
    ultimaVista = chiave;
    const v = BA.views[r.view] || BA.views.home;
    const y = window.scrollY;
    let node;
    try { node = v(r); } catch (e) { console.error(e); node = el('div', { class: 'card' }, el('p', { text: 'Qualcosa non va in questa pagina: ' + e.message })); }
    main.replaceChildren(node);
    if (nuova) { main.classList.remove('entra'); void main.offsetWidth; main.classList.add('entra'); window.scrollTo(0, 0); } else window.scrollTo(0, y);
    BA.nav();
  };
  BA.nav = function () {
    const nav = document.getElementById('nav');
    if (!nav) return;
    const r = BA.route();
    const sez = { home: 'home', bacheca: 'bacheca', chi: 'chi', archivio: 'chi', eventi: 'eventi', spese: 'spese' }[r.view] || '';
    const voce = (k, t) => el('a', { href: '#/' + k, class: 'nav-a' + (sez === k ? ' on' : ''), 'aria-current': sez === k ? 'page' : null }, BA.ico(k), el('span', { text: t }),
      k === 'spese' && BA.daFare && BA.daFare().filter(x => x.tipo !== 'evento').length ? el('i', { class: 'nav-dot', 'aria-label': 'da fare' }) : null,
      k === 'eventi' && BA.daFare && BA.daFare().some(x => x.tipo === 'evento') ? el('i', { class: 'nav-dot', 'aria-label': 'da fare' }) : null);
    nav.replaceChildren(voce('home', 'Home'), voce('bacheca', 'Bacheca'), voce('chi', 'Chi c\'è'), voce('eventi', 'Eventi'), voce('spese', 'Spese'));
  };
  /** Intestazione di una pagina interna, con la freccia indietro */
  BA.testa = (titolo, dietro, extra) => el('header', { class: 'testa' },
    dietro ? el('a', { href: dietro, class: 'icon-btn indietro', 'aria-label': 'Indietro' }, BA.ico('indietro')) : null,
    el('h1', { text: titolo }), el('span', { class: 'spazio' }), extra || null);

  /** Cose che aspettano te: inviti senza risposta, spese da approvare/pagare/confermare */
  BA.daFare = function () {
    if (!stato) return [];
    const io = BA.io().user, out = [];
    Object.values(stato.eventi || {}).forEach(ev => {
      if (ev.concluso || ev.by === io) return;
      if ((ev.tutti || (ev.invitati || []).includes(io)) && !(ev.risposte || {})[io]) out.push({ tipo: 'evento', id: ev.id, titolo: ev.titolo, testo: `Invito di ${BA.primo(ev.by)} · ${BA.dataCorta(ev.data)}`, dove: '#/eventi/' + ev.id, azione: 'Rispondi' });
    });
    Object.values(stato.spese || {}).forEach(s => {
      if (s.archiviata) return;
      const q = (s.quote || []).find(x => x.user === io);
      if (q && s.by !== io && !q.confermato) {
        if (!q.approvata) out.push({ tipo: 'approva', id: s.id, titolo: `${s.titolo} · ${BA.euroCorto(q.importo)}`, testo: `Spesa di ${BA.primo(s.by)} da approvare`, dove: '#/spese/' + s.id, azione: 'Approva', op: 'spesa_approva' });
        else if (!q.pagato) out.push({ tipo: 'paga', id: s.id, titolo: `${s.titolo} · ${BA.euroCorto(q.importo)}`, testo: `Da dare a ${BA.primo(s.by)}`, dove: '#/spese/' + s.id, azione: 'Ho pagato', op: 'spesa_pagato' });
      }
      if (s.by === io) (s.quote || []).filter(x => x.user !== io && x.pagato && !x.confermato).forEach(x => out.push({ tipo: 'conferma', id: s.id, user: x.user, titolo: `${BA.primo(x.user)} dice di aver pagato`, testo: `${s.titolo} · ${BA.euroCorto(x.importo)}`, dove: '#/spese/' + s.id, azione: 'Conferma', op: 'spesa_conferma' }));
    });
    return out;
  };

  return BA;
})();

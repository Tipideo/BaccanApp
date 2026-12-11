/*
 * Home: massime che girano, ping, cose da fare, anniversari, ultimi post della bacheca.
 */
(function () {
  'use strict';
  const { el } = BA;

  // ---------- massime: una alla volta, a caso, cambiano ogni 20 secondi ----------
  const GIRO = 20000;
  const M = { ordine: [], i: 0, timer: null };
  function mescola() {
    const ids = Object.keys((BA.s() || {}).massime || {});
    const prima = M.ordine[M.i];
    if (ids.length === M.ordine.length && ids.every(x => M.ordine.includes(x))) return;
    M.ordine = ids.slice();
    for (let i = M.ordine.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [M.ordine[i], M.ordine[j]] = [M.ordine[j], M.ordine[i]]; }
    const k = M.ordine.indexOf(prima);
    M.i = k >= 0 ? k : 0;
  }
  function riempi(box) {
    const m = ((BA.s() || {}).massime || {})[M.ordine[M.i]];
    const q = box.querySelector('.massima-testo'), a = box.querySelector('.massima-autore');
    if (!q) return;
    box.classList.remove('gira'); void box.offsetWidth; box.classList.add('gira');
    q.textContent = m ? `“${m.testo}”` : '';
    a.textContent = m ? `— ${m.autore}` : '';
    const bar = box.querySelector('.massima-tempo i');
    if (bar) { bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = ''; }
  }
  function passa(n) {
    if (!M.ordine.length) return;
    M.i = (M.i + n + M.ordine.length) % M.ordine.length;
    const box = document.getElementById('massima');
    if (box) riempi(box);
    riparti();
  }
  function riparti() { clearInterval(M.timer); M.timer = setInterval(() => { if (!document.hidden) passa(1); }, GIRO); }
  function massimaCard() {
    mescola();
    if (!M.ordine.length) return el('div', { class: 'card blu massima vuota', id: 'massima' }, el('p', { class: 'massima-testo', text: 'Ancora nessuna massima.' }), el('a', { href: '#/massime', class: 'btn giallo', text: 'Aggiungi la prima' }));
    const box = el('div', { class: 'card blu massima', id: 'massima', 'aria-live': 'polite' },
      el('p', { class: 'massima-testo' }),
      el('div', { class: 'riga' }, el('span', { class: 'massima-autore' }), el('span', { class: 'spazio' }),
        el('button', { type: 'button', class: 'freccia', 'aria-label': 'Massima precedente', id: 'massima-prec', text: '‹', onclick: () => passa(-1) }),
        el('button', { type: 'button', class: 'freccia', 'aria-label': 'Massima successiva', id: 'massima-succ', text: '›', onclick: () => passa(1) })),
      el('div', { class: 'massima-tempo', 'aria-hidden': 'true' }, el('i')),
      el('a', { href: '#/massime', class: 'massima-tutte', text: 'Tutte le massime →' }));
    riempi(box);
    if (!M.timer) riparti();
    return box;
  }

  // ---------- ping ----------
  function pingCard() {
    const g = BA.oggi(), io = BA.io().user;
    const qui = BA.presenti(g);
    const altri = qui.filter(u => u !== io);
    const input = el('input', { class: 'input', type: 'text', id: 'ping-testo', placeholder: 'Chi c\'è per una birra?', 'aria-label': 'Messaggio del ping', disabled: !altri.length });
    const go = el('button', { type: 'button', class: 'btn giallo', id: 'ping-go', text: 'Manda', disabled: !altri.length, onclick: async () => {
      if (!input.value.trim()) { input.focus(); return; }
      const t = input.value; input.value = ''; input.blur();
      const r = await BA.fai(go, 'ping_nuovo', { testo: t }, `Ping mandato a ${altri.length} ${altri.length === 1 ? 'persona' : 'persone'}`);
      if (r && r.id) BA.vai('#/ping/' + r.id); else input.value = t;
    } });
    input.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); go.click(); } });
    const pings = Object.values(BA.s().ping || {}).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return el('div', { class: 'card ping-card' },
      el('div', { class: 'riga' }, el('h2', { class: 'titoletto', text: 'Ping!' }), el('span', { class: 'spazio' }), el('a', { href: '#/chi', class: 'small forte', text: `${qui.length} a Grosseto oggi` })),
      el('div', { class: 'riga' }, input, go),
      el('p', { class: 'small muted', text: altri.length ? `Arriva a ${altri.map(BA.primo).join(', ')}.` : 'Oggi, secondo il calendario, a Grosseto non c\'è nessun altro.' }),
      pings.length ? el('div', { class: 'lista-ping' }, ...pings.map(p => el('a', { href: '#/ping/' + p.id, class: 'ping-riga', 'data-ping': p.id },
        BA.avatar(p.by, 'xs'), el('span', { class: 'col' }, el('b', { text: `“${p.testo}”` }), el('span', { class: 'small muted', text: `${BA.primo(p.by)} · ${BA.fa(p.at)} · ${p.risposte.length} ${p.risposte.length === 1 ? 'risposta' : 'risposte'}` })), BA.ico('freccia', 18)))) : null);
  }

  // ---------- da fare ----------
  function daFareCard() {
    const lista = BA.daFare();
    if (!lista.length) return null;
    return el('section', { class: 'blocco', id: 'da-fare' },
      el('h2', { class: 'titoletto' }, 'Da fare ', el('span', { class: 'conta', text: String(lista.length) })),
      ...lista.map(x => el('div', { class: 'card riga-fare', 'data-todo': x.tipo + ':' + x.id + (x.user ? ':' + x.user : '') },
        el('span', { class: 'etichetta', text: { evento: 'Invito', approva: 'Spesa', paga: 'Da pagare', conferma: 'Pagato?' }[x.tipo] }),
        el('a', { href: x.dove, class: 'col cresce' }, el('b', { text: x.titolo }), el('span', { class: 'small muted', text: x.testo })),
        x.op ? el('button', { type: 'button', class: 'btn piccolo', text: x.azione, onclick: ev => BA.fai(ev.currentTarget, x.op, { id: x.id, user: x.user }, 'Fatto') })
          : el('a', { href: x.dove, class: 'btn piccolo', text: x.azione }))));
  }

  // ---------- anniversari ----------
  const NUMERI = ['', 'Un anno', 'Due anni', 'Tre anni', 'Quattro anni', 'Cinque anni', 'Sei anni', 'Sette anni', 'Otto anni', 'Nove anni', 'Dieci anni'];
  BA.anniversari = function (g) {
    const md = g.slice(5), anno = Number(g.slice(0, 4));
    return Object.values(BA.s().avvenimenti || {}).filter(a => a.data.slice(5) === md && Number(a.data.slice(0, 4)) < anno)
      .map(a => ({ a, anni: anno - Number(a.data.slice(0, 4)) })).sort((x, y) => x.anni - y.anni);
  };
  function anniversariCard() {
    const l = BA.anniversari(BA.oggi());
    if (!l.length) return null;
    return el('section', { class: 'blocco', id: 'anniversari' }, ...l.map((x, i) => el('div', { class: 'sticker' + (i % 2 ? ' destra' : ''), 'data-anniversario': x.a.id },
      el('span', { class: 'sticker-tag', text: `${NUMERI[x.anni] || x.anni + ' anni'} fa oggi`.toUpperCase() }),
      el('b', { text: x.a.titolo }),
      x.a.descrizione ? el('span', { class: 'small', text: x.a.descrizione }) : null)));
  }

  BA.views.home = function () {
    if (!BA.s()) return el('div', { class: 'pagina' }, el('div', { class: 'card' }, el('p', { text: 'Carico…' })));
    const io = BA.io();
    const g = BA.oggi();
    const ultimi = BA.posts(null).slice(0, 2);
    return el('div', { class: 'pagina home' },
      el('header', { class: 'home-testa' },
        el('span', { class: 'logo', text: 'BACCANAPP' }), el('span', { class: 'spazio' }),
        el('a', { href: '#/profilo', class: 'av-link', 'aria-label': 'Il tuo profilo' }, BA.avatar(io.user, 'grande'))),
      el('p', { class: 'saluto' }, `Ciao ${String(io.nome || '').split(' ')[0]}, `, el('span', { class: 'muted', text: `${BA.giornoSett(g)} ${BA.data(g)}` })),
      massimaCard(),
      pingCard(),
      daFareCard(),
      anniversariCard(),
      el('section', { class: 'blocco' },
        el('div', { class: 'sez-titolo' }, el('h2', { class: 'titoletto', text: 'Bacheca' }), el('a', { href: '#/bacheca', class: 'small forte', text: 'Apri tutta →' })),
        ultimi.length ? ultimi.map(BA.postBox) : el('a', { href: '#/bacheca', class: 'card vuoto-link', text: 'Ancora niente in bacheca: scrivi il primo post →' })));
  };
})();

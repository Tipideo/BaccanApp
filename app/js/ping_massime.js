/*
 * Ping (thread temporaneo: 24 ore, notifica solo all'inizio) e massime (database comune).
 */
(function () {
  'use strict';
  const { el } = BA;

  BA.views.ping = function (r) {
    const p = (BA.s().ping || {})[r.id];
    if (!p) return el('div', { class: 'pagina' }, BA.testa('Ping', '#/home'), el('div', { class: 'card' }, el('p', { text: 'Questo ping non c\'è più: dura 24 ore.' })));
    const ore = Math.max(0, Math.round((Date.parse(p.scade) - Date.now()) / 3600000));
    const input = el('input', { class: 'input', type: 'text', id: 'ping-risposta', placeholder: 'Rispondi…', 'aria-label': 'Risposta' });
    const go = el('button', { type: 'button', class: 'btn icona', id: 'ping-risposta-go', 'aria-label': 'Invia risposta', onclick: async () => {
      if (!input.value.trim()) { input.focus(); return; }
      const t = input.value; input.value = ''; input.blur();
      if (!await BA.fai(go, 'ping_risposta', { id: p.id, testo: t })) input.value = t;
    } }, BA.ico('freccia', 18));
    input.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); go.click(); } });
    const puo = BA.admin() || p.by === BA.io().user;
    return el('div', { class: 'pagina' },
      BA.testa('Ping', '#/home', puo ? el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Elimina il ping', onclick: async ev => { if (confirm('Eliminare il ping e le risposte?') && await BA.fai(ev.currentTarget, 'ping_elimina', { id: p.id }, 'Eliminato')) BA.vai('#/home'); } }, BA.ico('cestino')) : null),
      el('div', { class: 'card blu ping-grande' },
        el('div', { class: 'riga small forte' }, el('span', { text: `PING DI ${BA.primo(p.by).toUpperCase()}` }), el('span', { class: 'spazio' }), el('span', { text: ore ? `si chiude tra ${ore} ${ore === 1 ? 'ora' : 'ore'}` : 'si chiude a momenti' })),
        el('p', { class: 'ping-testo', text: p.testo }),
        el('p', { class: 'small', text: `Arrivato a ${p.destinatari.map(BA.primo).join(', ')} · ${BA.fa(p.at)}` })),
      el('div', { class: 'thread' }, p.risposte.length ? p.risposte.map(x => el('div', { class: 'bolla' + (x.by === BA.io().user ? ' mia' : '') },
        el('span', { class: 'small forte', text: BA.primo(x.by) }), el('span', { class: 'testo', text: x.testo }), el('span', { class: 'small muted', text: BA.fa(x.at) }))) : BA.vuoto('Ancora nessuna risposta. Le risposte non mandano notifiche: chi vuole le legge qui.')),
      el('div', { class: 'card riga' }, input, go));
  };

  // ---------- massime ----------
  let cerca = '';
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  function simili(testo) {
    const parole = norm(testo).split(' ').filter(w => w.length > 3);
    if (!parole.length) return [];
    return Object.values(BA.s().massime || {}).map(m => ({ m, n: parole.filter(w => norm(m.testo).includes(w)).length }))
      .filter(x => x.n >= Math.min(2, parole.length)).sort((a, b) => b.n - a.n).slice(0, 4).map(x => x.m);
  }
  function aggiungi() {
    const t = el('textarea', { class: 'input', rows: 3, id: 'mas-testo', placeholder: 'Il testo, senza virgolette' });
    const a = el('input', { class: 'input', type: 'text', id: 'mas-autore', placeholder: 'Chi l\'ha detta' });
    const sim = el('div', { class: 'simili', id: 'mas-simili' });
    const aggiorna = () => {
      const l = simili(t.value);
      sim.replaceChildren(...(l.length ? [el('p', { class: 'small forte', text: 'Forse c\'è già:' }), ...l.map(m => el('p', { class: 'small', text: `“${m.testo}” — ${m.autore}` }))] : []));
    };
    t.addEventListener('input', aggiorna);
    const s = BA.sheet('Nuova massima', el('div', { class: 'form' },
      el('p', { class: 'small muted', text: 'Prima di aggiungerla, controlla che non ci sia già: qui sotto compaiono quelle simili, e nell\'elenco puoi cercare per testo o per autore.' }),
      BA.campo('Massima', t), sim, BA.campo('Autore', a),
      el('button', { type: 'button', class: 'btn primary larga', id: 'mas-salva', text: 'Aggiungi', onclick: async ev => {
        if (!t.value.trim()) { t.focus(); return; }
        if (!a.value.trim()) { a.focus(); return; }
        if (await BA.fai(ev.target, 'massima_nuova', { testo: t.value, autore: a.value }, 'Massima aggiunta')) s.close();
      } })));
  }
  BA.views.massime = function () {
    const tutte = Object.values(BA.s().massime || {}).sort((x, y) => x.autore.localeCompare(y.autore, 'it') || x.testo.localeCompare(y.testo, 'it'));
    const q = norm(cerca);
    const lista = q ? tutte.filter(m => norm(m.testo + ' ' + m.autore).includes(q)) : tutte;
    const input = el('input', { class: 'input', type: 'search', id: 'mas-cerca', value: cerca, placeholder: 'Cerca per testo o autore', 'aria-label': 'Cerca tra le massime' });
    input.addEventListener('input', () => { cerca = input.value; const pos = input.selectionStart; const n = document.getElementById('mas-lista'); if (n) n.replaceWith(elenco()); input.setSelectionRange(pos, pos); });
    const elenco = () => {
      const qq = norm(cerca);
      const l = qq ? tutte.filter(m => norm(m.testo + ' ' + m.autore).includes(qq)) : tutte;
      return el('div', { id: 'mas-lista', class: 'lista' }, l.length ? l.map(m => el('div', { class: 'card massima-riga', 'data-massima': m.id },
        el('p', { class: 'testo', text: `“${m.testo}”` }),
        el('div', { class: 'riga' }, el('span', { class: 'small forte', text: m.autore }), el('span', { class: 'small muted', text: ` · aggiunta da ${BA.primo(m.by)}` }), el('span', { class: 'spazio' }),
          BA.admin() ? el('button', { type: 'button', class: 'icon-btn small', 'aria-label': 'Elimina la massima', onclick: ev => { if (confirm('Eliminare questa massima?')) BA.fai(ev.currentTarget, 'massima_elimina', { id: m.id }, 'Eliminata'); } }, BA.ico('cestino', 16)) : null))) : BA.vuoto(tutte.length ? 'Nessuna massima trovata.' : 'Ancora nessuna massima.'));
    };
    void lista;
    return el('div', { class: 'pagina' },
      BA.testa('Massime', '#/home', el('button', { type: 'button', class: 'btn giallo piccolo', id: 'mas-nuova', text: '+ Aggiungi', onclick: aggiungi })),
      el('p', { class: 'small muted', text: `${tutte.length} ${tutte.length === 1 ? 'massima' : 'massime'} nel database. In Home ne gira una ogni 20 secondi.` }),
      input, elenco());
  };
})();

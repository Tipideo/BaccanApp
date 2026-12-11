/*
 * Eventi: feste, cene, gite. Chi crea invita tutti o solo alcuni; gli invitati rispondono Parteciperò /
 * Non parteciperò; ogni evento ha la sua bacheca, che sparisce quando l'evento è concluso o cancellato.
 */
(function () {
  'use strict';
  const { el } = BA;
  let mostraConclusi = false;

  function form(ev) {
    const t = el('input', { type: 'text', class: 'input', id: 'ev-titolo', value: ev ? ev.titolo : '', placeholder: 'Es. Capodanno da Ale' });
    const d = el('input', { type: 'date', class: 'input', id: 'ev-data', value: ev ? ev.data : '' });
    const o = el('input', { type: 'time', class: 'input', id: 'ev-ora', value: ev ? ev.ora : '' });
    const l = el('input', { type: 'text', class: 'input', id: 'ev-luogo', value: ev ? ev.luogo : '', placeholder: 'Dove' });
    const desc = el('textarea', { class: 'input', rows: 3, id: 'ev-desc', value: ev ? ev.descrizione : '', placeholder: 'Cosa portare, come arrivare…' });
    const io = BA.io().user;
    const tutti = el('input', { type: 'checkbox', id: 'ev-tutti', checked: ev ? !!ev.tutti : true });
    const box = el('div', { class: 'scelta-persone', id: 'ev-invitati' }, BA.utenti().filter(u => u.user !== io && (!ev || u.user !== ev.by)).map(u => el('label', { class: 'spunta persona' },
      el('input', { type: 'checkbox', value: u.user, checked: ev ? (ev.invitati || []).includes(u.user) : false }), BA.avatar(u.user, 'xs'), el('span', { text: u.nome }))));
    const aggiorna = () => { box.hidden = tutti.checked; };
    tutti.addEventListener('change', aggiorna); aggiorna();
    const s = BA.sheet(ev ? 'Modifica evento' : 'Nuovo evento', el('div', { class: 'form' },
      BA.campo('Titolo', t), el('div', { class: 'riga due' }, BA.campo('Data', d), BA.campo('Ora', o)), BA.campo('Luogo', l), BA.campo('Dettagli', desc),
      el('label', { class: 'spunta' }, tutti, el('span', { text: 'Invita tutti' })), box,
      el('button', { type: 'button', class: 'btn primary larga', id: 'ev-salva', text: ev ? 'Salva' : 'Crea e invita', onclick: async e => {
        if (!t.value.trim()) { t.focus(); return; }
        if (!d.value) { d.focus(); return; }
        const inv = [...box.querySelectorAll('input:checked')].map(x => x.value);
        if (!tutti.checked && !inv.length) { BA.toast('Scegli chi invitare (o "Invita tutti").', true); return; }
        const r = await BA.fai(e.target, ev ? 'evento_modifica' : 'evento_nuovo', { id: ev ? ev.id : undefined, titolo: t.value, data: d.value, ora: o.value, luogo: l.value, descrizione: desc.value, tutti: tutti.checked, invitati: inv }, ev ? 'Salvato' : 'Evento creato: inviti mandati');
        if (r) { s.close(); if (!ev && r.id) BA.vai('#/eventi/' + r.id); }
      } })));
  }

  const invitati = ev => (ev.tutti ? BA.utenti().map(u => u.user) : ev.invitati || []);
  function card(ev) {
    const io = BA.io().user, mia = (ev.risposte || {})[io];
    const si = invitati(ev).filter(u => ev.risposte[u] === 'si').length;
    const d = BA.daIso(ev.data);
    return el('a', { href: '#/eventi/' + ev.id, class: 'card evento-card' + (ev.concluso ? ' concluso' : ''), 'data-event': ev.id },
      el('span', { class: 'data-box' }, el('b', { text: String(d.getDate()) }), el('span', { text: BA.MESI[d.getMonth()].slice(0, 3).toUpperCase() })),
      el('span', { class: 'col cresce' }, el('b', { class: 'evento-titolo', text: ev.titolo }),
        el('span', { class: 'small muted', text: [BA.giornoSett(ev.data), ev.ora, ev.luogo, `di ${BA.primo(ev.by)}`].filter(Boolean).join(' · ') }),
        el('span', { class: 'small', text: `${si} ${si === 1 ? 'c\'è' : 'ci sono'}` })),
      ev.concluso ? BA.chip('concluso') : mia === 'si' ? BA.chip('ci sei', 'blu') : mia === 'no' ? BA.chip('non vai') : BA.chip('rispondi', 'giallo'));
  }

  BA.views.eventi = function (r) {
    if (r.id) return dettaglio(r.id);
    const tutti = Object.values(BA.s().eventi || {}).sort((a, b) => a.data.localeCompare(b.data));
    const prossimi = tutti.filter(e => !e.concluso), conclusi = tutti.filter(e => e.concluso).reverse();
    return el('div', { class: 'pagina' },
      BA.testa('Eventi', null, el('button', { type: 'button', class: 'btn giallo piccolo', id: 'ev-nuovo', text: '+ Nuovo', onclick: () => form(null) })),
      prossimi.length ? prossimi.map(card) : BA.vuoto('Nessun evento in arrivo. Organizzane uno!'),
      conclusi.length ? el('button', { type: 'button', class: 'link', id: 'ev-conclusi', text: `${mostraConclusi ? '▴' : '▾'} Conclusi (${conclusi.length})`, onclick: () => { mostraConclusi = !mostraConclusi; BA.render(true); } }) : null,
      mostraConclusi ? conclusi.map(card) : null);
  };

  function dettaglio(id) {
    const ev = (BA.s().eventi || {})[id];
    if (!ev) return el('div', { class: 'pagina' }, BA.testa('Evento', '#/eventi'), el('div', { class: 'card' }, el('p', { text: 'Questo evento non c\'è più (cancellato, o non sei tra gli invitati).' })));
    const io = BA.io().user, mia = (ev.risposte || {})[io];
    const inv = invitati(ev);
    const gruppi = { si: inv.filter(u => ev.risposte[u] === 'si'), no: inv.filter(u => ev.risposte[u] === 'no'), forse: inv.filter(u => !ev.risposte[u]) };
    const puo = BA.admin() || ev.by === io;
    const posso = inv.includes(io) && !ev.concluso;
    const risp = v => ev2 => BA.fai(ev2.currentTarget, 'evento_risposta', { id: ev.id, risposta: v }, v === 'si' ? 'Ci sei!' : 'Segnato: non ci sei');
    const gente = (t, l, cls) => el('div', { class: 'gruppo ' + cls }, el('p', { class: 'small forte', text: `${t} (${l.length})` }), l.length ? el('div', { class: 'chips' }, l.map(u => el('span', { class: 'chip persona' }, BA.avatar(u, 'xs'), BA.primo(u)))) : null);
    return el('div', { class: 'pagina' },
      BA.testa('Evento', '#/eventi', puo ? el('span', { class: 'riga' },
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Modifica evento', id: 'ev-modifica', onclick: () => form(ev) }, BA.ico('matita')),
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Cancella evento', id: 'ev-cancella', onclick: async e => { if (confirm(`Cancellare "${ev.titolo}"? Sparisce anche la sua bacheca.`) && await BA.fai(e.currentTarget, 'evento_cancella', { id: ev.id }, 'Evento cancellato')) BA.vai('#/eventi'); } }, BA.ico('cestino'))) : null),
      el('div', { class: 'card giallo evento-grande' },
        el('span', { class: 'small forte', text: `EVENTO · DI ${BA.primo(ev.by).toUpperCase()}` }),
        el('h2', { class: 'evento-h', text: ev.titolo.toUpperCase() }),
        el('p', { class: 'forte', text: `${BA.giornoSett(ev.data)} ${BA.data(ev.data, true)}${ev.ora ? ' · ore ' + ev.ora : ''}` }),
        ev.luogo ? el('p', { text: ev.luogo }) : null,
        ev.descrizione ? el('p', { class: 'testo', text: ev.descrizione }) : null,
        posso ? el('div', { class: 'riga due' },
          el('button', { type: 'button', class: 'btn ' + (mia === 'si' ? 'primary' : 'bianco'), id: 'ev-si', 'aria-pressed': mia === 'si' ? 'true' : 'false', text: 'Parteciperò', onclick: risp('si') }),
          el('button', { type: 'button', class: 'btn ' + (mia === 'no' ? 'nero' : 'bianco'), id: 'ev-no', 'aria-pressed': mia === 'no' ? 'true' : 'false', text: 'Non parteciperò', onclick: risp('no') })) : null,
        ev.concluso ? el('p', { class: 'small forte', text: 'Evento concluso.' }) : null),
      el('div', { class: 'card' }, gente('Ci sono', gruppi.si, 'si'), gente('Non ci sono', gruppi.no, 'no'), gente('Non hanno risposto', gruppi.forse, 'forse')),
      ev.concluso ? el('p', { class: 'small muted', text: 'La bacheca dell\'evento si è chiusa con l\'evento.' })
        : el('section', { class: 'blocco', id: 'ev-bacheca' }, BA.titolo('Bacheca dell\'evento'), BA.composer(ev.id, 'Scrivi agli invitati…'), BA.posts(ev.id).map(BA.postBox)));
  }
})();

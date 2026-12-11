/*
 * Chi c'è: calendario delle presenze a Grosseto (periodi, oppure "sempre dal" con le assenze) e archivio
 * degli avvenimenti del gruppo (con gli anniversari in Home). Ognuno modifica le sue presenze, Tom quelle di tutti.
 */
(function () {
  'use strict';
  const { el } = BA;
  let mese = null;           // 'YYYY-MM' mostrato
  let scelto = null;         // giorno scelto nel calendario
  let diChi = null;          // presenze che stai modificando (Tom può scegliere)
  let bozza = null;          // { user, sempreDal, periodi, assenze } finché non salvi

  const copia = pr => ({ sempreDal: (pr && pr.sempreDal) || '', periodi: ((pr && pr.periodi) || []).map(x => ({ ...x })), assenze: ((pr && pr.assenze) || []).map(x => ({ ...x })) });
  const uguale = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const inBozza = () => bozza && bozza.user === diChi;
  const attuale = () => inBozza() ? bozza.dati : copia((BA.s().presenze || {})[diChi]);
  const sporco = () => inBozza() && !uguale(bozza.dati, copia((BA.s().presenze || {})[diChi]));
  function cambia(fn) { if (!inBozza()) bozza = { user: diChi, dati: copia((BA.s().presenze || {})[diChi]) }; fn(bozza.dati); BA.render(true); }
  const periodo = r => r.da === r.a ? BA.data(r.da, true) : `${BA.data(r.da)} – ${BA.data(r.a, true)}`;

  // ---------- calendario ----------
  function calendario() {
    const g = BA.oggi();
    if (!mese) mese = g.slice(0, 7);
    const [y, m] = mese.split('-').map(Number);
    const primo = new Date(y, m - 1, 1, 12), giorni = new Date(y, m, 0).getDate();
    const vuoti = (primo.getDay() + 6) % 7;
    const sposta = n => { const d = new Date(y, m - 1 + n, 1, 12); mese = BA.iso(d).slice(0, 7); BA.render(true); };
    const avv = Object.values(BA.s().avvenimenti || {});
    const celle = [];
    for (let i = 0; i < vuoti; i++) celle.push(el('span', { class: 'cal-vuota', 'aria-hidden': 'true' }));
    for (let d = 1; d <= giorni; d++) {
      const iso = `${mese}-${String(d).padStart(2, '0')}`;
      const n = BA.presenti(iso).length;
      const ricordo = avv.some(a => a.data === iso || (a.data.slice(5) === iso.slice(5) && a.data < iso));
      celle.push(el('button', { type: 'button', class: 'cal-giorno' + (iso === g ? ' oggi' : '') + (iso === scelto ? ' scelto' : '') + (n ? ' liv' + Math.min(4, n) : ''), 'data-day': iso,
        'aria-label': `${BA.data(iso)}: ${n} a Grosseto`, onclick: () => { scelto = scelto === iso ? null : iso; BA.render(true); } },
        el('span', { class: 'cal-n', text: String(d) }), n ? el('b', { class: 'cal-c', text: String(n) }) : null, ricordo ? el('i', { class: 'cal-ricordo', 'aria-hidden': 'true' }) : null));
    }
    let dettaglio = null;
    if (scelto) {
      const chi = BA.presenti(scelto);
      const oggiA = avv.filter(a => a.data === scelto);
      const anni = avv.filter(a => a.data.slice(5) === scelto.slice(5) && a.data < scelto);
      dettaglio = el('div', { class: 'cal-dettaglio', id: 'cal-dettaglio' },
        el('b', { text: `${BA.giornoSett(scelto)} ${BA.data(scelto, true)}` }),
        el('p', { class: 'small', text: chi.length ? `A Grosseto: ${chi.map(BA.nome).join(', ')}` : 'Nessuno a Grosseto.' }),
        ...oggiA.map(a => el('p', { class: 'small' }, el('b', { text: '★ ' + a.titolo }))),
        ...anni.map(a => { const n = Number(scelto.slice(0, 4)) - Number(a.data.slice(0, 4)); return el('p', { class: 'small muted', text: `${n === 1 ? 'Un anno' : n + ' anni'} fa: ${a.titolo}` }); }));
    }
    return el('div', { class: 'card cal' },
      el('div', { class: 'riga' },
        el('button', { type: 'button', class: 'freccia', 'aria-label': 'Mese prima', id: 'cal-prec', text: '‹', onclick: () => sposta(-1) }),
        el('h2', { class: 'titoletto cresce centro', id: 'cal-mese', text: `${BA.MESI[m - 1]} ${y}`.toUpperCase() }),
        el('button', { type: 'button', class: 'freccia', 'aria-label': 'Mese dopo', id: 'cal-succ', text: '›', onclick: () => sposta(1) })),
      el('div', { class: 'cal-griglia' }, ...['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(x => el('span', { class: 'cal-sett', text: x })), ...celle),
      el('p', { class: 'small muted', text: 'Il numero è quanti sono a Grosseto; il pallino è un avvenimento o un anniversario.' }),
      dettaglio);
  }

  // ---------- le presenze di una persona ----------
  function editor() {
    const io = BA.io().user;
    if (!diChi) diChi = io;
    const d = attuale();
    const da = el('input', { type: 'date', class: 'input', id: 'pr-da', 'aria-label': 'Dal' });
    const a = el('input', { type: 'date', class: 'input', id: 'pr-a', 'aria-label': 'Al' });
    const aggiungi = (dove) => () => {
      if (!da.value) { da.focus(); return; }
      const fine = a.value || da.value;
      if (fine < da.value) { BA.toast('La fine viene prima dell\'inizio.', true); return; }
      cambia(x => { x[dove].push({ id: 'n' + Date.now().toString(36), da: da.value, a: fine }); x[dove].sort((p, q) => p.da.localeCompare(q.da)); });
    };
    const lista = (dove, vuoto) => d[dove].length ? el('div', { class: 'lista-periodi' }, d[dove].map((r, i) => el('div', { class: 'periodo ' + dove, 'data-period': dove + ':' + r.da },
      el('span', { text: periodo(r) }), r.a < BA.oggi() ? el('span', { class: 'small muted', text: ' (passato)' }) : null, el('span', { class: 'spazio' }),
      el('button', { type: 'button', class: 'icon-btn small', 'aria-label': 'Togli', onclick: () => cambia(x => x[dove].splice(i, 1)) }, BA.ico('chiudi', 16))))) : el('p', { class: 'small muted', text: vuoto });
    const sempre = el('input', { type: 'checkbox', id: 'pr-sempre', checked: !!d.sempreDal, onchange: ev => cambia(x => { x.sempreDal = ev.target.checked ? (x.sempreDal || BA.oggi()) : ''; if (!ev.target.checked) x.assenze = []; }) });
    const dal = el('input', { type: 'date', class: 'input', id: 'pr-sempre-dal', value: d.sempreDal || '', 'aria-label': 'Sempre a Grosseto dal', onchange: ev => cambia(x => { x.sempreDal = ev.target.value; }) });
    const scelta = BA.admin() ? el('select', { class: 'input', id: 'pr-chi', 'aria-label': 'Di chi modifichi le presenze', onchange: ev => {
      if (sporco() && !confirm('Ci sono modifiche non salvate: le perdi. Continuare?')) { ev.target.value = diChi; return; }
      diChi = ev.target.value; bozza = null; BA.render(true);
    } }, ...BA.utenti().map(u => el('option', { value: u.user, text: u.user === io ? `${u.nome} (tu)` : u.nome, selected: u.user === diChi ? 'selected' : null }))) : null;
    const salva = el('button', { type: 'button', class: 'btn primary larga', id: 'pr-salva', text: 'Salva le presenze', disabled: !sporco(), onclick: async () => {
      const x = attuale();
      if (x.sempreDal === '' && sempre.checked) { BA.toast('Scegli da quando.', true); return; }
      const r = await BA.fai(salva, 'presenza_salva', { user: diChi, sempreDal: x.sempreDal || '', periodi: x.periodi, assenze: x.assenze }, 'Presenze salvate');
      if (r) { bozza = null; BA.render(true); }
    } });
    return el('section', { class: 'card', id: 'presenze' },
      el('div', { class: 'riga' }, el('h2', { class: 'titoletto cresce', text: diChi === io ? 'Quando ci sei' : `Presenze di ${BA.primo(diChi)}` }), sporco() ? BA.chip('da salvare', 'giallo') : null),
      scelta ? BA.campo('Di chi', scelta) : null,
      el('label', { class: 'spunta' }, sempre, el('span', { text: 'Vivo a Grosseto: ci sono sempre, segno solo quando manco' })),
      d.sempreDal !== '' && sempre.checked ? el('div', { class: 'sotto' }, BA.campo('Sempre a Grosseto dal', dal),
        el('p', { class: 'small forte', text: 'Quando non ci sei' }), lista('assenze', 'Nessuna assenza segnata.')) : null,
      el('p', { class: 'small forte', text: d.sempreDal ? 'Altri periodi a Grosseto (prima di quella data)' : 'Periodi a Grosseto' }),
      lista('periodi', 'Nessun periodo: per il calendario non sei a Grosseto.'),
      el('div', { class: 'riga due' }, BA.campo('Dal', da), BA.campo('Al (vuoto = un giorno)', a)),
      el('div', { class: 'riga' },
        el('button', { type: 'button', class: 'btn', id: 'pr-aggiungi', text: '+ Periodo a Grosseto', onclick: aggiungi('periodi') }),
        d.sempreDal ? el('button', { type: 'button', class: 'btn', id: 'pr-assenza', text: '+ Assenza', onclick: aggiungi('assenze') }) : null),
      salva);
  }

  // ---------- avvenimenti ----------
  function formAvv(x) {
    const data = el('input', { type: 'date', class: 'input', id: 'av-data', value: x ? x.data : BA.oggi() });
    const tit = el('input', { type: 'text', class: 'input', id: 'av-titolo', value: x ? x.titolo : '', placeholder: 'Es. Nico e l\'albero' });
    const desc = el('textarea', { class: 'input', rows: 3, id: 'av-desc', value: x ? x.descrizione : '', placeholder: 'Cosa è successo, in breve' });
    const s = BA.sheet(x ? 'Modifica avvenimento' : 'Nuovo avvenimento', el('div', { class: 'form' },
      BA.campo('Quando è successo', data), BA.campo('Titolo', tit), BA.campo('Breve descrizione', desc),
      el('button', { type: 'button', class: 'btn primary larga', id: 'av-salva', text: x ? 'Salva' : 'Registra', onclick: async ev => {
        if (!data.value) { data.focus(); return; }
        if (!tit.value.trim()) { tit.focus(); return; }
        if (await BA.fai(ev.target, x ? 'avvenimento_modifica' : 'avvenimento_nuovo', { id: x ? x.id : undefined, data: data.value, titolo: tit.value, descrizione: desc.value }, x ? 'Salvato' : 'Avvenimento registrato')) s.close();
      } })));
  }
  function archivio() {
    const l = Object.values(BA.s().avvenimenti || {}).sort((a, b) => b.data.localeCompare(a.data));
    return el('section', { class: 'blocco', id: 'archivio' },
      BA.titolo('Avvenimenti', el('button', { type: 'button', class: 'btn giallo piccolo', id: 'av-nuovo', text: '+ Avvenimento', onclick: () => formAvv(null) })),
      el('p', { class: 'small muted', text: 'La memoria del gruppo: ogni anno, il giorno giusto, tornano in Home.' }),
      l.length ? l.map(a => el('article', { class: 'card avv', 'data-event-memory': a.id },
        el('span', { class: 'small forte', text: BA.data(a.data, true).toUpperCase() }),
        el('h3', { text: a.titolo }), a.descrizione ? el('p', { class: 'testo', text: a.descrizione }) : null,
        el('div', { class: 'riga' }, el('span', { class: 'small muted', text: `Registrato da ${BA.primo(a.by)}` }), el('span', { class: 'spazio' }),
          BA.admin() || a.by === BA.io().user ? [
            el('button', { type: 'button', class: 'icon-btn small', 'aria-label': 'Modifica', onclick: () => formAvv(a) }, BA.ico('matita', 16)),
            el('button', { type: 'button', class: 'icon-btn small', 'aria-label': 'Elimina', onclick: ev => { if (confirm('Eliminare questo avvenimento?')) BA.fai(ev.currentTarget, 'avvenimento_elimina', { id: a.id }, 'Eliminato'); } }, BA.ico('cestino', 16))] : null))) : BA.vuoto('Ancora nessun avvenimento.'));
  }

  BA.views.chi = function () {
    const g = BA.oggi();
    const qui = BA.presenti(g);
    return el('div', { class: 'pagina' },
      BA.testa('Chi c\'è'),
      el('div', { class: 'card giallo' },
        el('h2', { class: 'titoletto', text: `Oggi a Grosseto: ${qui.length}` }),
        qui.length ? el('div', { class: 'chips' }, qui.map(u => el('span', { class: 'chip persona' }, BA.avatar(u, 'xs'), BA.nome(u)))) : el('p', { class: 'small', text: 'Nessuno, secondo il calendario.' })),
      calendario(), editor(), archivio());
  };
  BA.views.archivio = BA.views.chi;
  BA.presenzeSporche = () => sporco();
})();

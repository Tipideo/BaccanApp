/*
 * Spese condivise, come in ManaGYM: calcolatore (totale con "fisso", quota per persona con barra, numero e
 * "fisso", arrotondamento a 1, 5 o 10 €, il resto al primo). Poi il flusso: gli altri ricevono la notifica,
 * APPROVANO la loro quota, pagano e dicono "Ho pagato"; chi ha creato la spesa riceve la segnalazione e conferma.
 * Tom vede tutte le spese; gli altri solo quelle create da loro o in cui sono coinvolti.
 */
(function () {
  'use strict';
  const { el } = BA;
  const MAX = 9999999;
  const num2 = c => (c / 100).toFixed(2);
  let mostraArchiviate = false;

  // ---------- divisione con arrotondamento (in centesimi): il resto sotto lo step va al primo ----------
  function split(amount, n, step) {
    if (n <= 0) return [];
    const sign = amount < 0 ? -1 : 1, a = Math.abs(amount);
    const per = Math.floor(a / n / step) * step;
    const out = Array(n).fill(per);
    let rem = a - per * n;
    for (let i = 0; i < n && rem >= step; i++) { out[i] += step; rem -= step; }
    out[0] += rem;
    return out.map(x => x * sign);
  }
  BA.split = split;

  // ---------- calcolatore ----------
  function calcolatore(righe0) {
    let rows = righe0.map(u => ({ user: u, c: 0, fixed: false }));
    let T = 0, totalFixed = true, step = 1;
    const msg = el('p', { class: 'small', id: 'calc-msg' });
    const say = (t, bad) => { msg.className = 'small' + (bad ? ' rosso' : ' muted'); msg.textContent = t || ''; };
    const free = except => rows.filter((r, i) => i !== except && !r.fixed);
    const sumC = () => rows.reduce((t, r) => t + r.c, 0);
    const totalIn = el('input', { type: 'number', inputmode: 'decimal', class: 'input num', id: 'calc-total', min: 0, step: 0.01, placeholder: '€', 'aria-label': 'Totale in euro' });
    const totalFix = el('input', { type: 'checkbox', id: 'calc-total-fixed', checked: true });
    const list = el('div', { class: 'calc-rows', id: 'calc-rows' });
    const steps = el('div', { class: 'segmenti', id: 'calc-step' });
    const sumLine = el('span', { class: 'small', id: 'calc-sum' });
    const rowEls = [];
    function setTotal(v) {
      v = Math.max(0, Math.min(MAX, v));
      const fr = free();
      const base = rows.filter(r => r.fixed).reduce((t, r) => t + r.c, 0);
      const rest = v - base;
      if (rest < 0 || (!fr.length && rest !== 0)) { say(`Impossibile: i fissi fanno già ${BA.euro(base)}${!fr.length ? ' e non c\'è nessuno libero' : ''}. Svincola qualcuno.`, true); paint(); return false; }
      const parts = split(rest, fr.length, step);
      fr.forEach((r, i) => { r.c = parts[i]; });
      T = v; say(parts.length > 1 && step > 1 && (rest % step) ? `Il resto (${BA.euro(rest % step)}) va a ${BA.primo(fr[0].user)}.` : ''); paint(); return true;
    }
    function setShare(i, v) {
      const r = rows[i];
      v = Math.max(0, Math.min(MAX, v));
      if (!totalFixed) { r.c = v; T = sumC(); say(''); paint(); return true; }
      const delta = v - r.c;
      if (!delta) { paint(); return true; }
      const fr = free(i);
      if (!fr.length) { say('Impossibile: il totale è fisso e gli altri sono tutti fissi. Svincola qualcuno o il totale.', true); paint(); return false; }
      const adds = split(-delta, fr.length, step);
      if (fr.some((x, k) => x.c + adds[k] < 0)) { say('Impossibile: qualcuno andrebbe sotto zero. Svincola qualcuno o il totale.', true); paint(); return false; }
      fr.forEach((x, k) => { x.c += adds[k]; });
      r.c = v; say(''); paint(); return true;
    }
    function remove(i) {
      const r = rows[i];
      if (totalFixed && r.c) {
        const fr = free(i);
        if (!fr.length) { say('Impossibile toglierlo: il totale è fisso e gli altri sono fissi. Svincola qualcuno.', true); return; }
        split(r.c, fr.length, step).forEach((x, k) => { fr[k].c += x; });
      }
      rows.splice(i, 1); T = sumC(); build();
    }
    function add(users) {
      users.filter(u => !rows.some(r => r.user === u)).forEach(u => rows.push({ user: u, c: 0, fixed: false }));
      if (totalFixed && T) setTotal(T); else { T = sumC(); build(); }
    }
    function paint() {
      totalIn.value = T ? num2(T) : '';
      const mx = totalFixed ? Math.max(T, 100) : Math.max(10000, T, ...rows.map(r => r.c * 2));
      rows.forEach((r, i) => { const x = rowEls[i]; if (!x) return; x.range.max = String(mx / 100); x.range.value = String(r.c / 100); x.num.value = num2(r.c); x.fix.checked = r.fixed; });
      sumLine.textContent = `Somma: ${BA.euro(sumC())}` + (totalFixed && sumC() !== T ? ` · non torna col totale (${BA.euro(T)})` : '');
    }
    const addSel = el('select', { class: 'input', id: 'calc-add', 'aria-label': 'Aggiungi una persona' });
    function fillAdd() {
      const fuori = BA.utenti().filter(u => !rows.some(r => r.user === u.user));
      addSel.replaceChildren(el('option', { value: '', text: fuori.length ? '+ aggiungi qualcuno…' : 'ci sono già tutti' }), ...fuori.map(u => el('option', { value: u.user, text: u.nome })));
    }
    function build() {
      rowEls.length = 0;
      list.replaceChildren(...rows.map((r, i) => {
        const range = el('input', { type: 'range', class: 'calc-range', min: 0, step: Math.max(step, 50) / 100, 'data-range': r.user, 'aria-label': 'Quota di ' + BA.nome(r.user) });
        const num = el('input', { type: 'number', inputmode: 'decimal', class: 'input num', min: 0, step: 0.01, 'data-amount': r.user, 'aria-label': 'Quota di ' + BA.nome(r.user) + ' in euro' });
        const fix = el('input', { type: 'checkbox', 'data-fixed': r.user });
        range.addEventListener('input', () => { if (!setShare(i, BA.cent(range.value))) paint(); });
        num.addEventListener('change', () => { if (!setShare(i, BA.cent(num.value))) paint(); });
        fix.addEventListener('change', () => { r.fixed = fix.checked; });
        rowEls[i] = { range, num, fix };
        return el('div', { class: 'calc-row', 'data-row': r.user },
          el('div', { class: 'riga' }, BA.avatar(r.user, 'xs'), el('b', { class: 'cresce', text: r.user === BA.io().user ? `${BA.nome(r.user)} (tu)` : BA.nome(r.user) }),
            el('button', { type: 'button', class: 'icon-btn small', 'aria-label': 'Togli ' + BA.nome(r.user), 'data-remove': r.user, onclick: () => remove(i) }, BA.ico('chiudi', 16))),
          range,
          el('div', { class: 'riga' }, num, el('span', { text: '€' }), el('label', { class: 'spunta small' }, fix, el('span', { text: 'fisso' }))));
      }));
      fillAdd(); paint();
    }
    addSel.addEventListener('change', () => { if (addSel.value) add([addSel.value]); });
    totalIn.addEventListener('change', () => { if (!setTotal(BA.cent(totalIn.value))) paint(); });
    totalFix.addEventListener('change', () => { totalFixed = totalFix.checked; if (!totalFixed) T = sumC(); say(''); paint(); });
    const paintSteps = () => steps.replaceChildren(...[[1, 'nessuno'], [100, '1 €'], [500, '5 €'], [1000, '10 €']].map(([v, t]) => el('button', { type: 'button', class: step === v ? 'on' : '', 'data-step': v, 'aria-pressed': step === v ? 'true' : 'false', text: t, onclick: () => { step = v; paintSteps(); build(); if (T && free().length) setTotal(T); } })));
    paintSteps();
    build();
    const node = el('div', { class: 'calc', id: 'calc' },
      el('div', { class: 'riga due' }, BA.campo('Totale (€)', totalIn), el('label', { class: 'spunta' }, totalFix, el('span', { text: 'totale fisso' }))),
      el('div', { class: 'campo' }, el('span', { text: 'Arrotonda a' }), steps),
      el('button', { type: 'button', class: 'btn piccolo', id: 'calc-even', text: 'Dividi in parti uguali', onclick: () => setTotal(T) }),
      list,
      el('div', { class: 'riga' }, addSel, el('button', { type: 'button', class: 'btn piccolo', id: 'calc-all', text: '+ tutti', onclick: () => add(BA.utenti().map(u => u.user)) })),
      el('div', { class: 'riga' }, sumLine), msg);
    return { node, value: () => ({ total: totalFixed ? T : sumC(), sum: sumC(), totalFixed, quote: rows.map(r => ({ user: r.user, importo: r.c })) }) };
  }

  // ---------- stato di una quota ----------
  const statoQuota = q => q.confermato ? 'pagato' : q.pagato ? 'dichiarato' : q.approvata ? 'approvata' : 'da approvare';
  const ETICHETTA = { pagato: 'pagato ✓', dichiarato: 'ha pagato? da confermare', approvata: 'approvata, da pagare', 'da approvare': 'da approvare' };
  const CLS = { pagato: 'blu', dichiarato: 'giallo', approvata: '', 'da approvare': 'vuoto' };

  function nuova() {
    const titolo = el('input', { type: 'text', class: 'input', id: 'sp-titolo', placeholder: 'Es. Cena sushi, benzina gita' });
    const nota = el('textarea', { class: 'input', rows: 2, id: 'sp-nota', placeholder: 'Nota (facoltativa): IBAN, come pagare…' });
    const calc = calcolatore([BA.io().user]);
    return el('div', { class: 'pagina' },
      BA.testa('Nuova spesa', '#/spese'),
      el('div', { class: 'card form' },
        BA.campo('Cosa', titolo), BA.campo('Nota', nota),
        el('p', { class: 'small muted', text: 'Tu ci sei già (la tua quota la consideri pagata). Aggiungi gli altri e dividi.' }),
        calc.node,
        el('button', { type: 'button', class: 'btn primary larga', id: 'sp-crea', text: 'Crea e manda', onclick: async ev => {
          const v = calc.value();
          if (!titolo.value.trim()) { titolo.focus(); return; }
          if (v.quote.filter(q => q.user !== BA.io().user).length < 1) { BA.toast('Aggiungi almeno un amico.', true); return; }
          if (v.totalFixed && v.sum !== v.total) { BA.toast(`La somma (${BA.euro(v.sum)}) non torna col totale fisso (${BA.euro(v.total)}).`, true); return; }
          if (!v.sum) { BA.toast('Scrivi il totale.', true); return; }
          const r = await BA.fai(ev.target, 'spesa_nuova', { titolo: titolo.value, nota: nota.value, quote: v.quote }, 'Spesa creata: gli altri la devono approvare');
          if (r && r.id) BA.vai('#/spese/' + r.id);
        } })));
  }

  function card(s) {
    const io = BA.io().user, q = (s.quote || []).find(x => x.user === io);
    const pagati = s.quote.filter(x => x.confermato).length;
    const mio = s.by === io ? null : q ? statoQuota(q) : null;
    const dich = s.by === io ? s.quote.filter(x => x.pagato && !x.confermato).length : 0;
    return el('a', { href: '#/spese/' + s.id, class: 'card spesa-card' + (s.archiviata ? ' archiviata' : ''), 'data-expense': s.id },
      el('span', { class: 'col cresce' }, el('b', { text: s.titolo }),
        el('span', { class: 'small muted', text: `di ${s.by === io ? 'te' : BA.primo(s.by)} · ${s.quote.length} persone · ${pagati}/${s.quote.length} pagato` }),
        mio ? BA.chip(q && !q.confermato && mio !== 'dichiarato' ? `tua quota: ${BA.euroCorto(q.importo)} · ${ETICHETTA[mio]}` : ETICHETTA[mio], CLS[mio]) : null,
        dich ? BA.chip(`${dich} da confermare`, 'giallo') : null),
      el('span', { class: 'importo', text: BA.euroCorto(s.totale) }));
  }

  function dettaglio(id) {
    const s = (BA.s().spese || {})[id];
    if (!s) return el('div', { class: 'pagina' }, BA.testa('Spesa', '#/spese'), el('div', { class: 'card' }, el('p', { text: 'Questa spesa non c\'è più (o non sei coinvolto).' })));
    const io = BA.io().user, q = s.quote.find(x => x.user === io);
    const gestisce = BA.admin() || s.by === io;
    const st = q ? statoQuota(q) : null;
    let mia = null;
    if (q && s.by !== io) {
      mia = el('div', { class: 'card giallo', id: 'sp-mia' },
        el('p', { class: 'small forte', text: 'LA TUA QUOTA' }), el('p', { class: 'importo grande', text: BA.euro(q.importo) }),
        st === 'da approvare' ? [el('p', { class: 'small', text: `${BA.primo(s.by)} ha diviso la spesa: approvala, poi quando paghi dillo qui.` }),
          el('button', { type: 'button', class: 'btn primary larga', id: 'sp-approva', text: 'Approva', onclick: ev => BA.fai(ev.target, 'spesa_approva', { id: s.id }, 'Approvata') })]
          : st === 'approvata' ? [el('p', { class: 'small', text: `Da dare a ${BA.primo(s.by)}. Quando hai pagato, premi qui: ${BA.primo(s.by)} poi conferma.` }),
            el('button', { type: 'button', class: 'btn primary larga', id: 'sp-pagato', text: 'Ho pagato', onclick: ev => BA.fai(ev.target, 'spesa_pagato', { id: s.id }, `Segnalato a ${BA.primo(s.by)}`) })]
            : st === 'dichiarato' ? el('p', { class: 'forte', text: `Hai detto di aver pagato: aspetta la conferma di ${BA.primo(s.by)}.` })
              : el('p', { class: 'forte', text: 'Pagato e confermato ✓' }));
    }
    return el('div', { class: 'pagina' },
      BA.testa('Spesa', '#/spese', gestisce ? el('span', { class: 'riga' },
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': s.archiviata ? 'Riapri' : 'Archivia', title: s.archiviata ? 'Riapri' : 'Archivia', id: 'sp-archivia', onclick: ev => BA.fai(ev.currentTarget, 'spesa_archivia', { id: s.id, archiviata: !s.archiviata }, s.archiviata ? 'Riaperta' : 'Archiviata') }, BA.ico('aggiorna')),
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Elimina la spesa', id: 'sp-elimina', onclick: async ev => { if (confirm(`Eliminare "${s.titolo}"?`) && await BA.fai(ev.currentTarget, 'spesa_elimina', { id: s.id }, 'Eliminata')) BA.vai('#/spese'); } }, BA.ico('cestino'))) : null),
      el('div', { class: 'card' },
        el('div', { class: 'riga' }, el('h2', { class: 'titoletto cresce', text: s.titolo }), el('span', { class: 'importo', text: BA.euro(s.totale) })),
        el('p', { class: 'small muted', text: `Creata da ${s.by === io ? 'te' : BA.nome(s.by)} · ${BA.fa(s.at)}${s.archiviata ? ' · archiviata' : ''}` }),
        s.nota ? el('p', { class: 'testo', text: s.nota }) : null),
      mia,
      el('section', { class: 'card' }, el('h3', { text: 'Chi deve cosa' }),
        ...s.quote.map(x => {
          const k = statoQuota(x);
          return el('div', { class: 'quota-riga', 'data-quota': x.user },
            BA.avatar(x.user, 'xs'),
            el('span', { class: 'col cresce' }, el('b', { text: x.user === s.by ? `${BA.nome(x.user)} (ha pagato tutto)` : BA.nome(x.user) }), BA.chip(ETICHETTA[k], CLS[k])),
            el('span', { class: 'forte', text: BA.euroCorto(x.importo) }),
            gestisce && x.user !== s.by && !x.confermato ? el('button', { type: 'button', class: 'btn piccolo ' + (x.pagato ? 'primary' : ''), 'data-confirm': x.user, text: x.pagato ? 'Conferma' : 'Segna pagato', onclick: ev => BA.fai(ev.target, 'spesa_conferma', { id: s.id, user: x.user }, 'Confermato') }) : null,
            gestisce && x.user !== s.by && x.pagato && !x.confermato ? el('button', { type: 'button', class: 'btn piccolo bianco', 'data-reject': x.user, text: 'Non risulta', onclick: ev => BA.fai(ev.target, 'spesa_non_risulta', { id: s.id, user: x.user }, 'Segnato: non risulta') }) : null,
            gestisce && x.user !== s.by && x.confermato ? el('button', { type: 'button', class: 'link small', 'data-undo': x.user, text: 'annulla', onclick: ev => { if (confirm('Togliere il pagamento?')) BA.fai(ev.target, 'spesa_non_risulta', { id: s.id, user: x.user }, 'Tolto'); } }) : null);
        })));
  }

  BA.views.spese = function (r) {
    if (r.id === 'nuova') return nuova();
    if (r.id) return dettaglio(r.id);
    const io = BA.io().user;
    const tutte = Object.values(BA.s().spese || {}).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const aperte = tutte.filter(s => !s.archiviata), arch = tutte.filter(s => s.archiviata);
    const mie = aperte.filter(s => s.by === io || s.quote.some(q => q.user === io));
    const altre = aperte.filter(s => !mie.includes(s));   // solo Tom le vede
    return el('div', { class: 'pagina' },
      BA.testa('Spese', null, el('a', { href: '#/spese/nuova', class: 'btn giallo piccolo', id: 'sp-nuova', text: '+ Nuova' })),
      mie.length ? mie.map(card) : BA.vuoto('Nessuna spesa aperta.'),
      altre.length ? [BA.titolo('Degli altri (le vedi perché sei l\'amministratore)'), altre.map(card)] : null,
      arch.length ? el('button', { type: 'button', class: 'link', id: 'sp-arch', text: `${mostraArchiviate ? '▴' : '▾'} Archiviate (${arch.length})`, onclick: () => { mostraArchiviate = !mostraArchiviate; BA.render(true); } }) : null,
      mostraArchiviate ? arch.map(card) : null);
  };
})();

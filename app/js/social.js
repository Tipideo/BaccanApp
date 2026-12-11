/*
 * Post, commenti e risposte (bacheca generale e bacheche degli eventi).
 * Si possono modificare e cancellare i propri; Tom tutto.
 */
(function () {
  'use strict';
  const { el } = BA;
  const aperti = {};       // post con i commenti aperti
  const rispondo = {};     // commento a cui stai rispondendo: { [postId]: commentId }

  function puo(x) { return BA.admin() || (x && x.by === BA.io().user); }

  /** Scrivi un post (in bacheca o in quella di un evento) */
  BA.composer = function (eventoId, placeholder) {
    const ta = el('textarea', { class: 'input', rows: 3, id: eventoId ? 'ev-post-testo' : 'post-testo', placeholder: placeholder || 'Scrivi qualcosa al gruppo…', 'aria-label': 'Nuovo post' });
    const go = el('button', { type: 'button', class: 'btn primary', id: eventoId ? 'ev-post-go' : 'post-go', text: 'Pubblica', onclick: async () => {
      if (!ta.value.trim()) { ta.focus(); return; }
      const t = ta.value;
      ta.value = '';
      ta.blur();
      const r = await BA.fai(go, 'post_nuovo', { testo: t, eventoId: eventoId || undefined }, 'Pubblicato');
      if (!r) ta.value = t;
    } });
    return el('div', { class: 'card composer' }, ta, el('div', { class: 'riga fine' }, go));
  };

  function modifica(op, x, titolo) {
    const ta = el('textarea', { class: 'input', rows: 4, value: x.testo });
    const s = BA.sheet(titolo, el('div', { class: 'form' }, ta, el('button', { type: 'button', class: 'btn primary larga', text: 'Salva', onclick: async ev => {
      if (!ta.value.trim()) return;
      if (await BA.fai(ev.target, op, { id: x.id, testo: ta.value }, 'Modificato')) s.close();
    } })));
  }
  function menu(op, x, titolo) {
    if (!puo(x)) return null;
    return el('span', { class: 'menu' },
      el('button', { type: 'button', class: 'icon-btn small', 'aria-label': 'Modifica', title: 'Modifica', onclick: () => modifica(op + '_modifica', x, titolo) }, BA.ico('matita', 16)),
      el('button', { type: 'button', class: 'icon-btn small', 'aria-label': 'Elimina', title: 'Elimina', onclick: ev => { if (confirm('Eliminare?')) BA.fai(ev.currentTarget, op + '_elimina', { id: x.id }, 'Eliminato'); } }, BA.ico('cestino', 16)));
  }

  function rigaCommento(c, risposta) {
    return el('div', { class: 'commento' + (risposta ? ' risposta' : ''), 'data-comment': c.id },
      el('div', { class: 'commento-testa' }, BA.avatar(c.by, 'xs'), el('b', { text: BA.primo(c.by) }),
        c.aChi ? el('span', { class: 'muted', text: '→ ' + BA.primo(c.aChi) }) : null,
        el('span', { class: 'muted', text: BA.fa(c.at) }), el('span', { class: 'spazio' }), menu('commento', c, 'Modifica il commento')),
      el('p', { class: 'testo', text: c.testo }),
      el('button', { type: 'button', class: 'link small', 'data-reply': c.id, text: '↳ Rispondi', onclick: () => { rispondo[c.postId] = c.id; aperti[c.postId] = true; BA.render(true); setTimeout(() => { const i = document.querySelector(`[data-reply-input="${c.postId}"]`); if (i) i.focus(); }, 30); } }));
  }

  /** Un post con commenti e risposte. compatto: commenti chiusi finché non li apri */
  BA.postBox = function (p) {
    const s = BA.s();
    const comm = Object.values(s.comments || {}).filter(c => c.postId === p.id).sort((a, b) => String(a.at).localeCompare(String(b.at)));
    const top = comm.filter(c => !c.parentId);
    const aperto = !!aperti[p.id];
    const target = rispondo[p.id] ? s.comments[rispondo[p.id]] : null;
    const input = el('input', { class: 'input', type: 'text', 'data-reply-input': p.id, placeholder: target ? `Rispondi a ${BA.primo(target.by)}…` : 'Di\' la tua…', 'aria-label': 'Scrivi un commento' });
    const invia = async btn => {
      if (!input.value.trim()) { input.focus(); return; }
      const t = input.value;
      input.value = ''; input.blur();
      const r = await BA.fai(btn, 'commento_nuovo', { postId: p.id, parentId: target ? target.id : undefined, aChi: target ? target.by : undefined, testo: t });
      if (r) { delete rispondo[p.id]; aperti[p.id] = true; BA.render(true); } else input.value = t;
    };
    input.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); invia(null); } });
    return el('article', { class: 'card post', 'data-post': p.id },
      el('div', { class: 'post-testa' }, BA.avatar(p.by), el('div', { class: 'col' }, el('b', { text: BA.nome(p.by) }), el('span', { class: 'muted small', text: BA.fa(p.at) + (p.modAt ? ' · modificato' : '') })),
        el('span', { class: 'spazio' }), menu('post', p, 'Modifica il post')),
      el('p', { class: 'testo grande', text: p.testo }),
      el('button', { type: 'button', class: 'link', 'data-toggle-comments': p.id, onclick: () => { aperti[p.id] = !aperto; BA.render(true); } },
        comm.length ? `${comm.length} ${comm.length === 1 ? 'commento' : 'commenti'} ${aperto ? '▴' : '▾'}` : 'Commenta'),
      aperto ? el('div', { class: 'commenti' },
        ...top.map(c => [rigaCommento(c), ...comm.filter(x => x.parentId === c.id).map(x => rigaCommento(x, true))]),
        el('div', { class: 'riga' }, target ? el('button', { type: 'button', class: 'chip chip-x', text: `↳ ${BA.primo(target.by)} ✕`, 'aria-label': 'Annulla risposta', onclick: () => { delete rispondo[p.id]; BA.render(true); } }) : null),
        el('div', { class: 'riga' }, input, el('button', { type: 'button', class: 'btn icona', 'aria-label': 'Invia commento', onclick: ev => invia(ev.currentTarget) }, BA.ico('freccia', 18)))) : null);
  };

  /** I post (della bacheca generale o di un evento), dal più nuovo */
  BA.posts = eventoId => Object.values((BA.s() || {}).posts || {}).filter(p => (p.eventoId || null) === (eventoId || null)).sort((a, b) => String(b.at).localeCompare(String(a.at)));

  BA.views.bacheca = function () {
    const ps = BA.posts(null);
    return el('div', { class: 'pagina' },
      BA.testa('Bacheca'),
      BA.composer(null),
      ps.length ? ps.map(BA.postBox) : BA.vuoto('Ancora niente: scrivi il primo post.'));
  };
})();

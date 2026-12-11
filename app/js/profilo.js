/*
 * Profilo (password, telefoni collegati, notifiche, esci) e, solo per Tom, gli amici (inviti per mail) e le versioni dell'app.
 * Le notifiche non si personalizzano: si chiede il permesso la prima volta e basta.
 */
(function () {
  'use strict';
  const { el } = BA;
  const BOOT = BA.BOOT;

  // ---------- notifiche ----------
  const supporta = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  function b64uU8(s) { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); }
  async function reg() {
    const r = await Promise.race([navigator.serviceWorker.ready, new Promise(ok => setTimeout(() => ok(null), 8000))]);
    if (!r) throw new Error('la pagina non è pronta: chiudi e riapri Baccanapp');
    return r;
  }
  async function iscrivi(prova) {
    const r = await reg();
    const k = await BOOT.call('push_chiave');
    if (!k || !k.ok) throw new Error((k && k.error) || 'lo script non ha le notifiche');
    const chiave = b64uU8(k.chiave);
    let sub = await r.pushManager.getSubscription();
    const uguale = sub && sub.options && sub.options.applicationServerKey && new Uint8Array(sub.options.applicationServerKey).every((b, i) => b === chiave[i]);
    if (sub && !uguale) { try { await sub.unsubscribe(); } catch (e) { /* niente */ } sub = null; }
    if (!sub) sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chiave });
    const x = await BOOT.call('push_iscrivi', { sub: sub.toJSON(), pagina: BOOT.pagina, prova: prova !== false });
    if (!x || !x.ok) throw new Error((x && x.error) || 'iscrizione non riuscita');
    try { localStorage.setItem('ba-push-rinnovo', BA.iso(new Date())); } catch (e) { /* niente */ }
  }
  /** Il permesso va chiesto dentro un tocco (iPhone lo vuole così) */
  BA.attivaNotifiche = function (btn, fatto) {
    if (btn) btn.disabled = true;
    try { localStorage.setItem('ba-notifiche-chieste', '1'); } catch (e) { /* niente */ }
    let p;
    try { p = Notification.requestPermission(); } catch (e) { p = Promise.resolve(Notification.permission); }
    Promise.resolve(p).then(perm => {
      if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Notifiche bloccate: riattivale dalle impostazioni del telefono (Baccanapp → Notifiche).' : 'Non hai dato il permesso.');
      return iscrivi(true);
    }).then(() => BA.toast('Notifiche attive'), e => BA.toast(e.message, true)).finally(() => { if (btn) btn.disabled = false; if (fatto) fatto(); BA.render(); });
  };
  /** All'apertura: se il permesso c'è già, rinnova l'iscrizione (una volta alla settimana) senza chiedere niente */
  BA.rinnovaNotifiche = async function () {
    if (!supporta() || Notification.permission !== 'granted') return;
    let ultimo = ''; try { ultimo = localStorage.getItem('ba-push-rinnovo') || ''; } catch (e) { /* niente */ }
    if (ultimo && ultimo > BA.piuGiorni(BA.iso(new Date()), -7)) return;
    try { await iscrivi(false); } catch (e) { console.warn('notifiche', e); }
  };
  /** La prima volta (una volta sola): un foglio che chiede di consentire le notifiche */
  BA.chiediNotifiche = function () {
    if (!supporta() || Notification.permission !== 'default') return;
    try { if (localStorage.getItem('ba-notifiche-chieste')) return; } catch (e) { return; }
    const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) && !(navigator.standalone || matchMedia('(display-mode: standalone)').matches);
    let s;
    const go = el('button', { type: 'button', class: 'btn primary larga', id: 'notif-si', text: 'Consenti le notifiche', onclick: () => BA.attivaNotifiche(go, () => s.close()) });
    s = BA.sheet('Notifiche', el('div', { class: 'form' },
      el('p', { text: 'Baccanapp ti avvisa solo quando serve: un ping di chi è a Grosseto, un invito a un evento, una spesa da approvare o un "ho pagato".' }),
      iphone ? el('p', { class: 'small forte', text: 'Su iPhone le notifiche funzionano solo aprendo Baccanapp dall\'icona sulla schermata Home.' }) : null,
      go, el('button', { type: 'button', class: 'link', id: 'notif-no', text: 'Non ora', onclick: () => s.close() })), () => { try { localStorage.setItem('ba-notifiche-chieste', '1'); } catch (e) { /* niente */ } });
  };
  function statoNotifiche() {
    if (!supporta()) return el('p', { class: 'small muted', text: 'Questo browser non riceve notifiche. Su iPhone: apri Baccanapp dall\'icona sulla schermata Home.' });
    const p = Notification.permission;
    if (p === 'granted') return el('p', { class: 'small', id: 'notif-stato', text: '✓ Notifiche attive su questo telefono.' });
    if (p === 'denied') return el('p', { class: 'small rosso', id: 'notif-stato', text: 'Notifiche bloccate: riattivale dalle impostazioni del telefono.' });
    return el('button', { type: 'button', class: 'btn', id: 'notif-attiva', text: 'Attiva le notifiche', onclick: ev => BA.attivaNotifiche(ev.target) });
  }

  // ---------- profilo ----------
  let telefoni = null;
  BA.views.profilo = function () {
    const io = BA.io();
    const vecchia = el('input', { type: 'password', class: 'input', id: 'pw-vecchia', autocomplete: 'current-password' });
    const nuova = el('input', { type: 'password', class: 'input', id: 'pw-nuova', autocomplete: 'new-password' });
    const rip = el('input', { type: 'password', class: 'input', id: 'pw-rip', autocomplete: 'new-password' });
    return el('div', { class: 'pagina' },
      BA.testa('Profilo', '#/home'),
      el('div', { class: 'card riga' }, BA.avatar(io.user, 'grande'), el('span', { class: 'col' }, el('b', { text: io.nome }), el('span', { class: 'small muted', text: `nome utente: ${io.user}${BA.admin() ? ' · amministratore' : ''}` }))),
      BA.admin() ? el('div', { class: 'card nero' }, el('h2', { class: 'titoletto', text: 'Amministrazione' }),
        el('div', { class: 'riga' }, el('a', { href: '#/amici', class: 'btn giallo', id: 'vai-amici', text: 'Amici e inviti' }), el('a', { href: '#/versioni', class: 'btn bianco', id: 'vai-versioni', text: 'Versioni dell\'app' }))) : null,
      el('a', { href: '#/massime', class: 'card riga link-card' }, el('b', { class: 'cresce', text: 'Massime' }), BA.ico('freccia', 18)),
      el('section', { class: 'card' }, el('h3', { text: 'Notifiche' }), statoNotifiche()),
      el('section', { class: 'card form' }, el('h3', { text: 'Cambia password' }),
        BA.campo('Password di adesso', vecchia), BA.campo('Nuova (almeno 8 caratteri)', nuova), BA.campo('Ripetila', rip),
        el('button', { type: 'button', class: 'btn', id: 'pw-salva', text: 'Cambia', onclick: async ev => {
          if (nuova.value.length < 8) { BA.toast('Almeno 8 caratteri.', true); return; }
          if (nuova.value !== rip.value) { BA.toast('Le due password non sono uguali.', true); return; }
          const b = ev.target; b.disabled = true;
          try { const r = await BOOT.call('cambia_password', { vecchia: vecchia.value, nuova: nuova.value }); if (!r.ok) throw new Error(r.error); BA.toast('Password cambiata'); vecchia.value = nuova.value = rip.value = ''; } catch (e) { BA.toast(e.message, true); } finally { b.disabled = false; }
        } })),
      el('section', { class: 'card' }, el('h3', { text: 'Telefoni e computer collegati' }),
        telefoni ? el('div', { class: 'lista' }, telefoni.map(d => el('p', { class: 'small', text: `${d.questo ? '● questo · ' : ''}${d.dove || 'dispositivo'} · ultimo uso ${BA.fa(d.usato)}` }))) : el('button', { type: 'button', class: 'link', id: 'disp-vedi', text: 'Vedi', onclick: async () => { try { const r = await BOOT.call('dispositivi'); telefoni = r.dispositivi || []; BA.render(true); } catch (e) { BA.toast(e.message, true); } } }),
        el('button', { type: 'button', class: 'btn bianco', id: 'disp-esci', text: 'Esci dagli altri', onclick: async () => { if (!confirm('Scollegare tutti gli altri telefoni e computer?')) return; try { const r = await BOOT.call('dispositivi', { esciAltri: true }); telefoni = r.dispositivi || []; BA.toast('Fatto'); BA.render(true); } catch (e) { BA.toast(e.message, true); } } })),
      el('button', { type: 'button', class: 'btn nero larga', id: 'esci', text: 'Esci', onclick: () => { if (confirm('Uscire da Baccanapp su questo telefono?')) BOOT.logout(true); } }),
      el('p', { class: 'small muted centro', text: `Baccanapp ${BOOT.versione || ''}` }));
  };

  // ---------- amici (solo Tom) ----------
  let amici = null, caricoAmici = false;
  async function caricaAmici() {
    if (caricoAmici) return; caricoAmici = true;
    try { const r = await BOOT.call('amici_lista', { pagina: BOOT.pagina }); if (!r.ok) throw new Error(r.error); amici = r.amici; BA.render(true); } catch (e) { BA.toast(e.message, true); } finally { caricoAmici = false; }
  }
  async function opAmici(btn, op, extra, ok) {
    if (btn) btn.disabled = true;
    try {
      const r = await BOOT.call(op, Object.assign({ pagina: BOOT.pagina, script: BOOT.url }, extra));
      if (!r.ok) throw new Error(r.error || 'non riuscito');
      amici = r.amici || amici;
      if (r.avviso) BA.toast(r.avviso, true); else if (ok) BA.toast(ok);
      BA.refresh();
      BA.render(true);
      return r;
    } catch (e) { BA.toast(e.message, true); return null; } finally { if (btn) btn.disabled = false; }
  }
  function modificaAmico(a) {
    const n = el('input', { type: 'text', class: 'input', id: 'am-mod-nome', value: a.nome });
    const m = el('input', { type: 'email', class: 'input', id: 'am-mod-mail', value: a.email });
    const s = BA.sheet('Modifica ' + a.nome, el('div', { class: 'form' }, BA.campo('Nome', n), BA.campo('Mail', m),
      el('button', { type: 'button', class: 'btn primary larga', text: 'Salva', onclick: async ev => { if (await opAmici(ev.target, 'amico_modifica', { user: a.user, nome: n.value, email: m.value }, 'Salvato')) s.close(); } })));
  }
  BA.views.amici = function () {
    if (!BA.admin()) return el('div', { class: 'pagina' }, BA.testa('Amici', '#/profilo'), el('p', { text: 'Solo Tom.' }));
    if (!amici) caricaAmici();
    const nome = el('input', { type: 'text', class: 'input', id: 'am-nome', placeholder: 'Nome e cognome' });
    const mail = el('input', { type: 'email', class: 'input', id: 'am-mail', placeholder: 'nome@esempio.it' });
    return el('div', { class: 'pagina' },
      BA.testa('Amici', '#/profilo'),
      el('section', { class: 'card form giallo' }, el('h2', { class: 'titoletto', text: 'Invita un amico' }),
        el('p', { class: 'small', text: 'Gli arriva una mail con il link dell\'app, il suo nome utente e una password provvisoria.' }),
        BA.campo('Nome', nome), BA.campo('Mail', mail),
        el('button', { type: 'button', class: 'btn primary larga', id: 'am-invita', text: 'Crea e invita', onclick: async ev => {
          if (nome.value.trim().length < 2) { nome.focus(); return; }
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail.value.trim())) { mail.focus(); return; }
          if (await opAmici(ev.target, 'amico_crea', { nome: nome.value, email: mail.value }, `Invito mandato a ${mail.value.trim()}`)) { nome.value = ''; mail.value = ''; }
        } })),
      amici ? amici.map(a => el('div', { class: 'card amico' + (a.attivo ? '' : ' spento'), 'data-amico': a.user },
        el('div', { class: 'riga' }, BA.avatar(a.user), el('span', { class: 'col cresce' }, el('b', { text: a.nome + (a.ruolo === 'admin' ? ' (tu)' : '') }),
          el('span', { class: 'small muted', text: `${a.user}${a.email ? ' · ' + a.email : ''}` }),
          el('span', { class: 'small', text: !a.attivo ? 'disattivato' : a.cambiaPassword ? `invitato ${a.invitato ? BA.fa(a.invitato) : ''}: non è ancora entrato` : `ultimo accesso ${a.ultimoAccesso ? BA.fa(a.ultimoAccesso) : 'mai'}` }))),
        a.ruolo === 'admin' ? null : el('div', { class: 'riga avvolge' },
          el('button', { type: 'button', class: 'btn piccolo', 'data-reinvita': a.user, text: 'Manda di nuovo l\'invito', onclick: ev => { if (confirm(`Mandare a ${a.nome} una password nuova per mail? Quella vecchia non vale più.`)) opAmici(ev.target, 'amico_reinvita', { user: a.user }, 'Invito mandato'); } }),
          el('button', { type: 'button', class: 'btn piccolo bianco', text: 'Modifica', onclick: () => modificaAmico(a) }),
          el('button', { type: 'button', class: 'btn piccolo bianco', 'data-stato': a.user, text: a.attivo ? 'Disattiva' : 'Riattiva', onclick: ev => opAmici(ev.target, 'amico_stato', { user: a.user, attivo: !a.attivo }, a.attivo ? 'Disattivato' : 'Riattivato') }),
          el('button', { type: 'button', class: 'btn piccolo bianco', 'data-elimina': a.user, text: 'Elimina', onclick: ev => { if (confirm(`Eliminare l'account di ${a.nome}? Quello che ha scritto resta.`)) opAmici(ev.target, 'amico_elimina', { user: a.user }, 'Eliminato'); } })))) : el('p', { class: 'small muted', text: 'Carico…' }));
  };

  // ---------- versioni (solo Tom) ----------
  let info = null;
  BA.views.versioni = function () {
    if (!BA.admin()) return el('div', { class: 'pagina' }, BA.testa('Versioni', '#/profilo'), el('p', { text: 'Solo Tom.' }));
    if (!info) BOOT.call('pacchetto_info').then(r => { info = r; BA.render(true); }).catch(e => BA.toast(e.message, true));
    const file = el('input', { type: 'file', id: 'ver-file', accept: '.pacchetto,.json', 'aria-label': 'File del pacchetto' });
    const msg = el('p', { class: 'small', id: 'ver-msg' });
    const go = el('button', { type: 'button', class: 'btn primary', id: 'ver-pubblica', text: 'Pubblica', onclick: async () => {
      const f = file.files[0];
      if (!f) { msg.textContent = 'Scegli prima il file.'; return; }
      go.disabled = true;
      try { const t = await f.text(); await BOOT.publish(t, s => { msg.textContent = s; }); msg.textContent = 'Pubblicata: la ricarico…'; setTimeout(() => location.reload(), 600); }
      catch (e) { msg.textContent = e.message; go.disabled = false; }
    } });
    const riga = (t, x) => el('p', { class: 'small', text: x ? `${t}: ${x.versione} · ${BA.fa(x.il)}${x.da ? ' · ' + x.da : ''}` : `${t}: —` });
    return el('div', { class: 'pagina' },
      BA.testa('Versioni', '#/profilo'),
      el('section', { class: 'card' }, el('h3', { text: 'Adesso' }), el('p', { class: 'small', text: `Questo telefono usa la ${BOOT.versione}.` }),
        info ? [riga('Sullo script', info.attuale), riga('Quella di prima', info.precedente), el('p', { class: 'small muted', text: info.versioneScript || '' })] : el('p', { class: 'small muted', text: 'Carico…' })),
      el('section', { class: 'card form' }, el('h3', { text: 'Pubblica una versione nuova' }),
        el('p', { class: 'small', text: 'Scegli il file Baccanapp-….pacchetto: lo carico sullo script e a tutti arriva da solo alla prossima apertura.' }), file, go, msg),
      info && info.precedente ? el('button', { type: 'button', class: 'btn bianco larga', id: 'ver-ripristina', text: 'Torna alla versione di prima', onclick: async ev => {
        if (!confirm('Tornare alla versione di prima per tutti?')) return;
        const r = await BA.fai(ev.target, 'pacchetto_ripristina', {}, 'Fatto: la ricarico…');
        if (r) { await BOOT.reloadApp(); }
      } }) : null);
  };
})();

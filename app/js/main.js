/*
 * Avvio: disegna subito con lo stato salvato nel telefono, poi chiede quello nuovo allo script.
 * Si riaggiorna quando torni nell'app e ogni minuto mentre è aperta; tocca una notifica e ti porta lì.
 */
(function () {
  'use strict';
  const BOOT = BA.BOOT;
  BA.started = true;
  window.addEventListener('hashchange', () => {
    if (BA.presenzeSporche && BA.presenzeSporche() && !location.hash.startsWith('#/chi') && !confirm('Le presenze non sono salvate: le perdi. Uscire lo stesso?')) { history.back(); return; }
    BA.render(true);
  });
  window.addEventListener('beforeunload', ev => { if (BA.presenzeSporche && BA.presenzeSporche()) { ev.preventDefault(); ev.returnValue = ''; } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - (BA.ultimoAgg || 0) > 15000) BA.refresh(); });
  setInterval(() => { if (!document.hidden) BA.refresh(); }, 60000);
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', ev => { const u = ev.data && ev.data.baccanappVai; if (u && /^#\/[a-z]/.test(u)) { BA.refresh(); location.hash = u; } });
  // versione nuova pronta (scaricata in sottofondo): una riga in alto per ricaricare
  BOOT.onUpdateReady = v => {
    const b = document.getElementById('aggiornamento');
    if (!b) return;
    b.hidden = false;
    b.replaceChildren(BA.el('span', { text: `C'è la versione ${v}` }), BA.el('button', { type: 'button', class: 'btn piccolo giallo', id: 'aggiorna-ora', text: 'Aggiorna', onclick: () => location.reload() }));
  };
  if (!location.hash) history.replaceState(null, '', '#/home');
  BA.render(true);
  BA.refresh().then(() => {
    BA.render();
    setTimeout(() => { BA.chiediNotifiche(); BA.rinnovaNotifiche(); }, 800);
  });
})();

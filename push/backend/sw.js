// Phone alerts from the new backend (js/backend.js). It shows the alert and opens the right tab on a tap; caches nothing.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('push', e => {
  const a = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(a.title || 'FGBF', { body: a.body || '', icon: '../../icons/icon-192.png', data: { hash: a.hash || '' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  // Alerts name a tab as '#trades/<league>'; this site uses the first part. The query is the page's (?backend=1).
  const tab = /^#(chat|trades|moves|lineup|matchup)\b/.exec(e.notification.data.hash);
  const url = new URL('../../' + self.location.search + (tab ? tab[0] : ''), self.registration.scope).href;
  e.waitUntil(self.clients.openWindow(url));
});

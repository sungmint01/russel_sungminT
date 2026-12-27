/* 관리프로그램 폰 알림 (웹 푸시)
   로그인 서버가 보낸 알림을 받아 화면에 띄우는 일만 한다. 페이지나 파일을 저장해 두지 않는다(캐시 없음). */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = {}; }
  var title = String(d.title || '관리프로그램 알림').slice(0, 60);
  e.waitUntil(self.registration.showNotification(title, {
    body: String(d.body || '').slice(0, 120),
    tag: String(d.tag || 'sungmint'),
    renotify: true,
    data: { url: String(d.url || '') }
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var scope = self.registration.scope, url = (e.notification.data && e.notification.data.url) || '';
  if (url.indexOf(scope) !== 0) url = scope + 'admin.html';   // 이 사이트 안의 주소만 연다
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) if (list[i].url.indexOf(url) === 0 && list[i].focus) return list[i].focus();
    return self.clients.openWindow(url);
  }));
});

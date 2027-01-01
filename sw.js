/* 관리프로그램 폰 알림 (웹 푸시)
   로그인 서버가 보낸 알림을 받아 화면에 띄우는 일만 한다. 페이지나 파일을 저장해 두지 않는다(캐시 없음). */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = {}; }
  if (/^hw/.test(String(d.tag || ''))) d.url = String(d.url || '').replace('student.html', 'grades.html');   // 숙제 알림은 숙제 화면으로
  if (/^chat/.test(String(d.tag || '')) && d.url) d.url = String(d.url).split('#')[0] + '#chat';   // 메시지 알림은 메시지 창으로
  var title = String(d.title || '관리프로그램 알림').slice(0, 60);
  e.waitUntil(self.registration.showNotification(title, {
    body: String(d.body || '').slice(0, 120),
    tag: String(d.tag || 'sungmint'),
    renotify: true,
    badge: self.registration.scope + 'app-badge.png',      // 상태창의 작은 그림 (안드로이드는 투명도만 읽어 한 가지 색으로 그린다)
    data: { url: String(d.url || '') }
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var scope = self.registration.scope, url = (e.notification.data && e.notification.data.url) || '';
  if (url.indexOf(scope) !== 0) url = scope + 'admin.html';   // 이 사이트 안의 주소만 연다
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    var page = url.split('#')[0], chat = /#chat$/.test(url);
    for (var i = 0; i < list.length; i++) if (list[i].url.indexOf(page) === 0 && list[i].focus) {
      if (chat) list[i].postMessage({ smOpen: 'chat' });   // 이미 열린 화면에서는 메시지 창만 연다
      return list[i].focus();
    }
    return self.clients.openWindow(url);
  }));
});

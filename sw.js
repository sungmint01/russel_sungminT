/* 관리프로그램 폰 알림 (웹 푸시)
   로그인 서버가 보낸 알림을 받아 화면에 띄우는 일만 한다. 페이지나 파일은 저장해 두지 않는다(앱 창의 번호만 적는다). */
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
/* 알림을 누르면 앱(홈 화면 아이콘으로 연 창)을 연다 (2027-01-02)
   앱으로 열린 창은 열릴 때 스스로 알려 오고(sm-push.js) 그 창 번호만 적어 둔다. 브라우저 탭이 열려 있어도 탭으로 가지 않는다.
   앱 창이 없으면 주소를 연다: 폰에 앱이 설치되어 있으면 폰이 앱으로 연다 */
var APPS = 'sm-app-windows', MOBILE = /Android|iPhone|iPad|iPod/i.test(self.navigator.userAgent || '');
function appKey(id) { return self.registration.scope + '__app/' + encodeURIComponent(id); }
function who(u) { var f = String(u).split(/[?#]/)[0].split('/').pop(); return f === 'admin.html' || f === 'view.html' ? f : 'student.html'; }   // 관리자·학부모·학생(여러 화면)
self.addEventListener('message', function (e) {
  if (!e.data || !e.data.smApp || !e.source || !e.source.id) return;
  e.waitUntil(self.caches.open(APPS).then(function (c) {
    return Promise.all([c.keys(), self.clients.matchAll({ type: 'window', includeUncontrolled: true })]).then(function (r) {
      var live = r[1].map(function (w) { return appKey(w.id); });      // 닫힌 창의 번호는 지운다
      return Promise.all(r[0].filter(function (q) { return live.indexOf(q.url) < 0; }).map(function (q) { return c.delete(q); }));
    }).then(function () { return c.put(appKey(e.source.id), new Response('1')); });
  }).catch(function () {}));
});
function isApp(w) { return self.caches.match(appKey(w.id), { cacheName: APPS }).then(function (r) { return !!r; }, function () { return false; }); }
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var scope = self.registration.scope, url = (e.notification.data && e.notification.data.url) || '';
  if (url.indexOf(scope) !== 0) url = scope + 'admin.html';   // 이 사이트 안의 주소만 연다
  var page = url.split('#')[0], chat = /#chat$/.test(url);
  function here(w) { return w.url.split(/[?#]/)[0] === page.split('?')[0]; }
  function open() { return self.clients.openWindow(url); }
  function show(w) {
    if (here(w)) { if (chat) w.postMessage({ smOpen: 'chat' }); return w.focus(); }   // 이미 열린 화면에서는 메시지 창만 연다
    return w.focus().then(function (f) { return (f || w).navigate(url); });
  }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    return Promise.all(list.map(isApp)).then(function (app) {
      var mine = list.filter(function (w, i) { return app[i] && who(w.url) === who(url); });
      var w = mine.filter(here)[0] || mine[0] || (MOBILE ? null : list.filter(here)[0]);      // PC 는 열려 있는 탭도 쓴다
      return w ? Promise.resolve().then(function () { return show(w); }).catch(open) : open();
    });
  }));
});

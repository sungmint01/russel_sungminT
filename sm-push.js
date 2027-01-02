/* 폰 알림 설정 창 (웹 푸시) — 관리자·학생·학부모 화면이 같이 쓴다
   - 관리자: 학생·학부모가 질문·상담·플래너를 올리면 알림
   - 학생·학부모: 선생님이 질문에 답하거나 수업 기록을 올리면 알림 (학생은 전달사항·플래너 코멘트도)
   로그인 서버(Cloudflare Worker /push/…)가 알림을 켜 둔 기기로 바로 보낸다.
   알림은 기기마다 따로 켜고 끈다. 언제든 다시 열어 끌 수 있다.
   홈 화면 아이콘으로 연 앱에서만 켤 수 있다 (2027-01-01 성민 결정). 브라우저에서는 권한을 묻지 않고 앱에서만 된다고 안내하며, 전에 브라우저에서 켠 알림은 끈다
   smPushOpen('admin' | 'student' | 'parent') */
(function () {
  'use strict';
  var J = { 'Content-Type': 'application/json' };
  var st = { reg: null, sub: null, key: '', kinds: [], mine: null, busy: false, who: 'admin' };
  var INTRO = {
    admin: '학생·학부모가 아래 일을 올리면 이 기기로 바로 알려 드려요. 알림에는 종류와 학생 이름만 보여요.',
    student: '선생님이 전달사항을 보내거나, 질문에 답하거나, 수업 기록을 올리면 이 기기로 바로 알려 드려요. 언제든 여기서 끌 수 있어요.',
    parent: '자녀의 수업 기록이 올라오거나 질문에 답변이 등록되면 이 기기로 바로 알려 드려요. 언제든 여기서 끌 수 있어요.'
  };
  var BTN = 'width:100%;margin-bottom:8px;border:none;border-radius:12px;padding:11px;font-size:14px;font-weight:700;font-family:inherit;cursor:pointer;text-align:center;';
  var BTN1 = BTN + 'background:#5443D6;color:#fff;', BTN2 = BTN + 'background:#F2EFFC;color:#453D78;';
  function $(id) { return document.getElementById(id); }
  // 플래너 코멘트 알림은 로그인 서버가 새 버전일 때만 있다: 있을 때만 안내 글에 넣는다
  function withPlan(t) { return st.kinds.some(function (k) { return k.id === 'planner'; }) ? t.replace('전달사항을 보내거나,', '전달사항을 보내거나, 플래너에 코멘트를 달거나,') : t; }
  // 메시지 알림도 서버에 있을 때만
  function withChat(t) { return st.kinds.some(function (k) { return k.id === 'chat'; }) ? t.replace('전달사항을 보내거나,', '메시지나 전달사항을 보내거나,') : t; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function supported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  function keyBytes(b64) {
    var s = String(b64).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function sameKey(sub, key) {
    try {
      var a = new Uint8Array(sub.options.applicationServerKey), b = keyBytes(key);
      if (a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
      return true;
    } catch (e) { return true; }   // 알아낼 수 없으면 그대로 쓴다
  }
  function call(path, body) { return smWorkerJson(path, JSON.stringify(body || {}), J); }
  // 이 기기에서 알림이 켜져 있는지 (종 모양 단추의 점). 브라우저에 적어 둔 값이라 서버에 묻지 않고 바로 그린다
  var LS_ON = 'smPushOn', LS_ASKED = 'smPushChoice';   // LS_ASKED: 처음 묻는 창에서 받기·받지 않기를 직접 고른 적이 있는가
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  // 갤럭시는 브라우저와 앱이 알림 등록을 같이 쓴다. 앱에서 켠(또는 앱을 연 적이 있는) 기기라는 표시가 있으면 브라우저에서 끄지 않는다
  var LS_APP = 'smPushApp';
  function inApp() { return !!(window.smIconHere && smIconHere()); }
  async function curSub() {
    if (!supported()) return null;
    var r = await navigator.serviceWorker.getRegistration();
    return r ? r.pushManager.getSubscription() : null;
  }
  // 앱: 쓰던 알림을 앱 것으로 표시한다. 브라우저: 전에 브라우저에서 켠 알림을 끈다 (서버의 등록은 다음에 보낼 때 저절로 지워진다)
  async function settle() {
    try {
      var s = await curSub();
      if (inApp()) { if (s) lsSet(LS_APP, '1'); return; }
      if (lsGet(LS_APP) === '1') return;
      if (s) { await s.unsubscribe(); try { localStorage.removeItem(LS_ASKED); } catch (e) {} }   // 앱을 열면 다시 묻는다
      mark(false);
    } catch (e) {}
  }
  function mark(on) {
    if (on != null) lsSet(LS_ON, on ? '1' : '0');
    var v = lsGet(LS_ON) === '1';
    [].forEach.call(document.querySelectorAll('.smui-bell'), function (b) {
      b.setAttribute('data-on', v ? '1' : '0'); b.setAttribute('aria-label', v ? '알림 (켜짐)' : '알림 (꺼짐)'); b.title = v ? '알림 켜짐' : '알림 꺼짐';
    });
  }
  window.smPushMark = function () { mark(); };
  function say(msg, bad) { var e = $('pushMsg'); if (e) { e.textContent = msg || ''; e.style.color = bad ? '#8A5A00' : '#357A63'; } }
  function close() { var o = $('pushOv'); if (o) o.remove(); }

  function draw() {
    var box = $('pushBody'); if (!box) return;
    var on = !!(st.sub && st.mine), h = '';
    var picked = st.mine || st.kinds.map(function (k) { return k.id; });
    h += '<div style="font-size:13px;line-height:1.65;color:#5F5B85;margin-bottom:14px">' + withChat(withPlan(INTRO[st.who])) + '</div>';
    st.kinds.forEach(function (k) {
      h += '<label style="display:flex;align-items:center;gap:10px;padding:10px 2px;font-size:14px;cursor:pointer;border-top:1px solid #EEECF7">' +
        '<input type="checkbox" class="push-kind" value="' + esc(k.id) + '"' + (picked.indexOf(k.id) >= 0 ? ' checked' : '') + ' style="width:18px;height:18px;accent-color:#5443D6"> ' + esc(k.name) + '</label>';
    });
    h += '<div style="font-size:12px;color:#7B76A8;margin:10px 0 8px">이 기기: ' + (on ? '알림 켜짐' : '알림 꺼짐') + '</div>';
    // 로그아웃해도 알림은 계속 온다는 점을 미리 알린다 (같이 쓰는 기기에서 남이 보게 되지 않도록)
    h += '<div style="font-size:12px;line-height:1.6;color:#5F5B85;background:#F6F4FC;border-radius:10px;padding:9px 11px;margin-bottom:14px">로그아웃해도 이 기기에는 알림이 계속 와요. 그만 받으려면 여기서 "이 기기 알림 끄기"를 눌러 주세요.</div>';
    h += '<button type="button" id="pushOn" style="' + BTN1 + '">' + (on ? '고른 종류 저장' : '이 기기에서 알림 받기') + '</button>';
    if (on) h += '<button type="button" id="pushTest" style="' + BTN2 + '">시험 알림 보내기</button>' +
      '<button type="button" id="pushOff" style="' + BTN2 + '">이 기기 알림 끄기</button>';
    box.innerHTML = h;
    $('pushOn').onclick = turnOn;
    if (on) { $('pushTest').onclick = test; $('pushOff').onclick = turnOff; }
  }
  function kindsPicked() { return [].slice.call(document.querySelectorAll('.push-kind')).filter(function (c) { return c.checked; }).map(function (c) { return c.value; }); }
  function lock(v) { st.busy = v; ['pushOn', 'pushTest', 'pushOff'].forEach(function (id) { var b = $(id); if (b) b.disabled = v; }); }

  // 서버 열쇠와 이 기기의 지금 상태를 받아 온다
  async function prepare() {
    st.reg = await navigator.serviceWorker.register('sw.js');
    st.sub = await st.reg.pushManager.getSubscription();
    var d = await call('/push/key', { endpoint: st.sub ? st.sub.endpoint : '' });
    st.key = d.key; st.kinds = d.kinds || []; st.mine = st.sub ? d.mine : null;
    mark(!!(st.sub && st.mine));
  }
  // 알림 켜기. 돌려주는 값: 'ok' | 'denied'(브라우저에서 막힘). 그 밖의 실패는 오류로 던진다
  async function enable(kinds) {
    if (!inApp()) throw new Error('알림은 앱에서만 켤 수 있어요');
    var perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (perm !== 'granted') return 'denied';
    await navigator.serviceWorker.ready;
    var sub = await st.reg.pushManager.getSubscription();
    if (sub && !sameKey(sub, st.key)) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await st.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(st.key) });
    var d = await call('/push/sub', { sub: sub.toJSON(), kinds: kinds });
    st.sub = sub; st.mine = d.kinds; lsSet(LS_APP, '1'); mark(true);
    return 'ok';
  }
  var DENIED = '알림이 막혀 있어요. 폰 설정의 알림에서 "성민T"(없으면 쓰는 인터넷 앱)를 찾아 허용으로 바꾼 뒤 다시 눌러 주세요';
  // 브라우저로 열었을 때: 권한을 묻지 않고 앱에서만 된다고 알린다
  async function onlyApp() {
    var s = null; try { s = await curSub(); } catch (e) {}
    var box = $('pushBody'); if (!box) return;
    box.innerHTML = '<div style="font-size:15px;font-weight:700;margin-bottom:6px">알림은 앱에서만 받을 수 있어요</div>' +
      '<div style="font-size:13.5px;line-height:1.7;color:#5F5B85;margin-bottom:14px">홈 화면의 S 아이콘으로 열고, 거기서 알림을 켜 주세요. 아이콘이 없으면 먼저 만들어 주세요.</div>' +
      (window.smIconOpen ? '<button type="button" id="pushIcon" style="' + BTN1 + '">아이콘 만들기</button>' : '') +
      (s ? '<button type="button" id="pushOff" style="' + BTN2 + '">이 기기 알림 끄기</button>' : '');
    if ($('pushIcon')) $('pushIcon').onclick = function () { close(); smIconOpen(); };
    if (s) { st.sub = s; $('pushOff').onclick = turnOff; }
  }
  async function load() {
    var box = $('pushBody');
    if (!inApp()) { await settle(); return onlyApp(); }
    if (!supported()) { box.innerHTML = '<div style="font-size:14px;line-height:1.7">이 폰은 알림을 받을 수 없어요. 폰을 최신 버전으로 업데이트한 뒤 다시 열어 주세요.</div>'; return; }
    try {
      await prepare();
      draw();
    } catch (e) {
      box.innerHTML = '<div style="font-size:14px;line-height:1.7">' + (e && (e.code === 404 || (e.code === 403 && st.who !== 'admin')) ? (st.who === 'admin' ? '로그인 서버에 알림 기능이 아직 올라가지 않았어요.' : '알림 기능을 준비하는 중이에요. 잠시 뒤 다시 열어 주세요.') : '알림 설정을 불러오지 못했어요. ' + esc((e && e.message) || '')) + '</div>';
    }
  }
  async function turnOn() {
    if (st.busy) return;
    var kinds = kindsPicked();
    if (!kinds.length) { say('알림 받을 종류를 하나 이상 골라 주세요', true); return; }
    lock(true); say('');
    try {
      if (await enable(kinds) === 'denied') { say(DENIED, true); lock(false); return; }
      draw(); say('알림을 켰어요. "시험 알림 보내기"로 확인해 보세요');
    } catch (e) { say('알림을 켜지 못했어요. ' + ((e && e.message) || ''), true); }
    lock(false);
  }
  async function test() {
    if (st.busy || !st.sub) return;
    lock(true); say('보내는 중...');
    try { await call('/push/test', { endpoint: st.sub.endpoint }); say('보냈어요. 몇 초 안에 알림이 오면 잘 연결된 거예요'); }
    catch (e) { say('보내지 못했어요. ' + ((e && e.message) || ''), true); }
    lock(false);
  }
  async function turnOff() {
    if (st.busy || !st.sub) return;
    lock(true); say('');
    try {
      var ep = st.sub.endpoint;
      await call('/push/unsub', { endpoint: ep });
      try { await st.sub.unsubscribe(); } catch (e) {}
      st.sub = null; st.mine = null; mark(false); if (inApp()) draw(); else await onlyApp(); say('이 기기의 알림을 껐어요');
    } catch (e) { say('끄지 못했어요. ' + ((e && e.message) || ''), true); }
    lock(false);
  }
  window.smPushOpen = function (who) {
    if ($('pushAsk')) return;   // 처음 묻는 창이 떠 있으면 그 창에서 먼저 고른다
    close();
    st.who = INTRO[who] ? who : 'admin'; st.sub = null; st.mine = null;
    var ov = document.createElement('div'); ov.id = 'pushOv';
    ov.style.cssText = 'position:fixed;inset:0;z-index:5000;background:rgba(61,56,96,.42);display:flex;align-items:center;justify-content:center;padding:16px';
    ov.innerHTML = '<div role="dialog" aria-label="폰 알림" style="width:100%;max-width:420px;max-height:calc(100vh - 32px);overflow:auto;background:#fff;color:#3D3860;border-radius:20px;padding:20px;box-shadow:0 20px 50px rgba(61,56,96,.22)">' +
      '<div style="font-size:18px;font-weight:700;letter-spacing:-.3px;margin-bottom:10px">폰 알림</div>' +
      '<div id="pushBody"><div style="font-size:13px;color:#7B76A8">불러오는 중...</div></div>' +
      '<div id="pushMsg" role="status" style="font-size:12.5px;line-height:1.6;min-height:20px;margin:2px 0 8px"></div>' +
      '<button type="button" id="pushClose" style="' + BTN2 + 'margin-bottom:0">닫기</button></div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    $('pushClose').onclick = close;
    load();
  };

  /* ── 처음 로그인했을 때 한 번 묻는다 (학생·학부모): 알림 받기 / 받지 않기 ──
     기본은 받는 쪽이지만, 브라우저 규칙상 본인이 한 번 눌러 허용해야 켜진다. 그 뒤에는 종 모양 단추로 언제든 켜고 끈다 */
  function whoHere() {
    var b = document.querySelector('[onclick*="smPushOpen("]'), m = b && /smPushOpen\('(\w+)'\)/.exec(b.getAttribute('onclick') || '');
    return m ? m[1] : '';
  }
  function signedIn() { try { return !!(window.firebase && firebase.auth && firebase.auth().currentUser); } catch (e) { return false; } }
  function askFirst(who) {
    if ($('pushAsk')) return;
    close();
    // 받기·받지 않기 중 하나를 눌러야만 닫힌다 (바깥을 눌러도, Esc 를 눌러도 닫히지 않는다)
    var ov = document.createElement('div'); ov.id = 'pushAsk';
    ov.style.cssText = 'position:fixed;inset:0;z-index:4900;background:rgba(61,56,96,.42);display:flex;align-items:center;justify-content:center;padding:16px';
    ov.innerHTML = '<div role="dialog" aria-label="알림 받기" style="width:100%;max-width:400px;background:#fff;color:#3D3860;border-radius:20px;padding:22px 20px 16px;box-shadow:0 20px 50px rgba(61,56,96,.22)">' +
      '<div style="font-size:18px;font-weight:700;letter-spacing:-.3px;margin-bottom:8px">알림을 받을까요?</div>' +
      '<div style="font-size:13.5px;line-height:1.7;color:#5F5B85;margin-bottom:10px">' + (who === 'parent' ? '자녀의 수업 기록이 올라오거나 질문에 답변이 등록되면' : withPlan('선생님이 전달사항을 보내거나, 질문에 답하거나, 수업 기록을 올리면')) + ' 이 기기로 바로 알려 드려요.</div>' +
      '<div style="font-size:12px;line-height:1.6;color:#5F5B85;background:#F6F4FC;border-radius:10px;padding:9px 11px;margin-bottom:14px">로그아웃해도 이 기기에는 알림이 계속 와요. 화면 위 종 모양 단추에서 언제든 켜고 끌 수 있어요.</div>' +
      '<div id="pushAskMsg" role="status" style="font-size:12.5px;line-height:1.6;color:#8A5A00;min-height:0;margin-bottom:6px"></div>' +
      '<button type="button" id="pushAskYes" style="' + BTN1 + '">알림 받기</button>' +
      '<button type="button" id="pushAskNo" style="' + BTN2 + 'margin-bottom:0">받지 않기</button></div>';
    document.body.appendChild(ov);
    var done = function () { lsSet(LS_ASKED, '1'); ov.remove(); };
    $('pushAskNo').onclick = done;
    $('pushAskYes').onclick = async function () {
      var y = $('pushAskYes'), n = $('pushAskNo'), msg = $('pushAskMsg');
      y.disabled = n.disabled = true; y.textContent = '켜는 중...';
      try {
        var r = await enable(st.kinds.map(function (k) { return k.id; }));
        if (r === 'denied') { msg.textContent = DENIED; y.style.display = 'none'; n.textContent = '닫기'; n.disabled = false; return; }
        msg.style.color = '#357A63'; msg.textContent = '알림을 켰어요'; y.style.display = 'none'; n.textContent = '닫기'; n.disabled = false;
        setTimeout(function () { if (document.body.contains(ov)) done(); }, 1500);
      } catch (e) {
        msg.textContent = '알림을 켜지 못했어요. ' + ((e && e.message) || '') + ' 종 모양 단추에서 다시 켤 수 있어요'; y.style.display = 'none'; n.textContent = '닫기'; n.disabled = false;
      }
    };
  }
  // 앱으로 열린 창이라고 알림 담당(sw.js)에게 알린다: 알림을 누르면 브라우저 탭이 아니라 이 창으로 온다
  async function tellApp() {
    try {
      if (!inApp() || !('serviceWorker' in navigator)) return;
      var r = await navigator.serviceWorker.getRegistration(); if (!r) return;
      try { await r.update(); } catch (e) {}
      var w = r.installing || r.waiting || r.active; if (!w) return;
      if (w.state !== 'activated') await new Promise(function (ok) { w.addEventListener('statechange', function () { if (w.state === 'activated' || w.state === 'redundant') ok(); }); });
      (r.active || w).postMessage({ smApp: 1 });
    } catch (e) {}
  }
  function firstRun() {
    mark(); settle(); tellApp();
    if (!inApp()) return;      // 브라우저에서는 묻지 않는다
    var who = whoHere();
    if ((who !== 'student' && who !== 'parent') || !supported()) return;
    if (lsGet(LS_ASKED) === '1') return;
    var tries = 0;
    var t = setInterval(async function () {
      if (++tries > 800) { clearInterval(t); return; }   // 로그인 화면에 오래 머물러도 기다린다 (20분)
      // 로그인이 끝나고, 다른 창(동의 창 등)이 떠 있지 않을 때까지 기다린다
      if (!signedIn() || document.querySelector('.sm-ov') || (window.smIconBusy && smIconBusy())) return;   // 아이콘을 만들지 먼저 묻는다 (sm-icon.js)
      clearInterval(t);
      if (lsGet(LS_ASKED) === '1') return;
      try {
        st.who = who; await prepare();
        if (st.sub && st.mine) { lsSet(LS_ASKED, '1'); return; }   // 이 기기는 이미 알림을 켜 두었다
        if (!st.kinds.length) return;
        askFirst(who);
      } catch (e) {}   // 서버가 아직 준비되지 않았으면 다음에 다시 묻는다
    }, 1500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', firstRun); else firstRun();
})();

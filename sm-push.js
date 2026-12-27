/* 폰 알림 설정 창 (웹 푸시) — 관리자·학생·학부모 화면이 같이 쓴다
   - 관리자: 학생·학부모가 질문·상담을 올리면 알림
   - 학생·학부모: 선생님이 질문에 답하거나 수업 기록을 올리면 알림
   로그인 서버(Cloudflare Worker /push/…)가 알림을 켜 둔 기기로 바로 보낸다.
   알림은 기기마다 따로 켜고 끈다: 알림을 받고 싶은 폰의 브라우저에서 이 창을 열어 누른다. 언제든 다시 열어 끌 수 있다.
   smPushOpen('admin' | 'student' | 'parent') */
(function () {
  'use strict';
  var J = { 'Content-Type': 'application/json' };
  var st = { reg: null, sub: null, key: '', kinds: [], mine: null, busy: false, who: 'admin' };
  var INTRO = {
    admin: '학생·학부모가 아래 일을 올리면 이 기기로 바로 알려 드려요. 알림에는 종류와 학생 이름만 보여요.',
    student: '선생님이 질문에 답하거나 수업 기록을 올리면 이 기기로 바로 알려 드려요. 언제든 여기서 끌 수 있어요.',
    parent: '자녀의 수업 기록이 올라오거나 질문에 답변이 등록되면 이 기기로 바로 알려 드려요. 언제든 여기서 끌 수 있어요.'
  };
  var BTN = 'width:100%;margin-bottom:8px;border:none;border-radius:12px;padding:11px;font-size:14px;font-weight:700;font-family:inherit;cursor:pointer;text-align:center;';
  var BTN1 = BTN + 'background:#5443D6;color:#fff;', BTN2 = BTN + 'background:#F2EFFC;color:#453D78;';
  function $(id) { return document.getElementById(id); }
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
  function say(msg, bad) { var e = $('pushMsg'); if (e) { e.textContent = msg || ''; e.style.color = bad ? '#8A5A00' : '#357A63'; } }
  function close() { var o = $('pushOv'); if (o) o.remove(); }

  function draw() {
    var box = $('pushBody'); if (!box) return;
    var on = !!(st.sub && st.mine), h = '';
    var picked = st.mine || st.kinds.map(function (k) { return k.id; });
    h += '<div style="font-size:13px;line-height:1.65;color:#5F5B85;margin-bottom:14px">' + INTRO[st.who] + '</div>';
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

  async function load() {
    var box = $('pushBody');
    if (!supported()) { box.innerHTML = '<div style="font-size:14px;line-height:1.7">이 브라우저는 알림을 받을 수 없어요. 삼성 인터넷이나 크롬에서 열어 주세요.<br><span style="font-size:12px;color:#7B76A8">아이폰은 공유 단추에서 "홈 화면에 추가"로 만든 아이콘으로 열어야 알림을 켤 수 있어요.</span></div>'; return; }
    try {
      st.reg = await navigator.serviceWorker.register('sw.js');
      st.sub = await st.reg.pushManager.getSubscription();
      var d = await call('/push/key', { endpoint: st.sub ? st.sub.endpoint : '' });
      st.key = d.key; st.kinds = d.kinds || []; st.mine = st.sub ? d.mine : null;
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
      var perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (perm !== 'granted') { say('브라우저에서 알림이 막혀 있어요. 주소창 왼쪽 자물쇠(또는 사이트 설정)에서 알림을 "허용"으로 바꾼 뒤 다시 눌러 주세요', true); lock(false); return; }
      await navigator.serviceWorker.ready;
      var sub = await st.reg.pushManager.getSubscription();
      if (sub && !sameKey(sub, st.key)) { await sub.unsubscribe(); sub = null; }
      if (!sub) sub = await st.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(st.key) });
      var d = await call('/push/sub', { sub: sub.toJSON(), kinds: kinds });
      st.sub = sub; st.mine = d.kinds; draw(); say('알림을 켰어요. "시험 알림 보내기"로 확인해 보세요');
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
      st.sub = null; st.mine = null; draw(); say('이 기기의 알림을 껐어요');
    } catch (e) { say('끄지 못했어요. ' + ((e && e.message) || ''), true); }
    lock(false);
  }
  window.smPushOpen = function (who) {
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
})();

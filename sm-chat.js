/* sm-chat.js — 선생님과 학생 한 명이 주고받는 메시지 (2027-01-01)
   smChat/{학생 id}/m/{글 id} = { f:'t'(선생님)|'s'(학생), t:글, at:보낸 때 }
   smChat/{학생 id}/r = { t: 선생님이 마지막으로 읽은 때, s: 학생이 마지막으로 읽은 때 }
   - 안 읽은 수 = 상대가 내가 읽은 때보다 나중에 보낸 글의 수
   - 학생은 자기 것만 읽고, 자기 글만 새로 쓸 수 있다 (고치거나 지울 수 없음, 데이터베이스 규칙)
   학생 화면(student·textbook_q·grades·clinic)이 로그인한 뒤 smChatStart(db, 학생 id) 를 부르면 종 모양 단추 옆에 메시지 단추가 생긴다.
   규칙을 아직 게시하지 않았으면 단추가 나타나지 않는다. 관리자 화면은 admin-chat.js 가 SM_CHAT 을 쓴다. */
(function () {
  'use strict';
  var W = ['일', '월', '화', '수', '목', '금', '토'], MAX = 1000;
  var ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.500 5h13A2.500 2.500 0 0 1 21 7.500v7a2.500 2.500 0 0 1-2.500 2.500H12l-4.500 3.500V17h-2A2.500 2.500 0 0 1 3 14.500v-7A2.500 2.500 0 0 1 5.500 5z"/><path d="M8 11h.01M12 11h.01M16 11h.01"/></svg>';
  function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function link(t) {
    return esc(t).replace(/https?:\/\/[^\s<]+/g, function (u) {
      var m = /^(.*?)((?:[.,!?)\]]|&quot;|&gt;|&#39;)*)$/.exec(u);
      return '<a href="' + m[1] + '" target="_blank" rel="noopener noreferrer">' + m[1] + '</a>' + m[2];
    });
  }
  function kst(ms) { return new Date(ms + 9 * 36e5); }
  function time(ms) { var d = kst(ms), h = d.getUTCHours(); return (h < 12 ? '오전 ' : '오후 ') + (h % 12 || 12) + ':' + String(d.getUTCMinutes()).padStart(2, '0'); }
  function day(ms) { var d = kst(ms); return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일(' + W[d.getUTCDay()] + ')'; }
  function list(c) {
    var m = c && c.m || {};
    return Object.keys(m).filter(function (k) { return m[k] && typeof m[k].t === 'string' && m[k].at; }).map(function (k) { return { k: k, f: m[k].f, t: m[k].t, at: m[k].at }; })
      .sort(function (a, b) { return a.at - b.at || (a.k < b.k ? -1 : 1); });
  }
  function unread(c, me) { var r = c && c.r && c.r[me] || 0; return list(c).filter(function (x) { return x.f !== me && x.at > r; }).length; }
  function css() {
    if (document.getElementById('smChatCss')) return;
    var s = document.createElement('style');
    s.id = 'smChatCss';
    s.textContent =
      '.smc-l{flex:1;min-height:0;overflow:auto;padding:12px 16px;display:flex;flex-direction:column;gap:6px;overscroll-behavior:contain}' +
      '.smc-d{align-self:center;font-size:12px;color:#6B6690;margin:10px 0 4px}' +
      '.smc-m{display:flex;align-items:flex-end;gap:6px;max-width:86%}.smc-m.me{align-self:flex-end;flex-direction:row-reverse}' +
      '.smc-t{background:#F1EFFA;color:#3D3860;border-radius:16px 16px 16px 5px;padding:9px 13px;font-size:14px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere;word-break:keep-all}.smc-m.me .smc-t{background:#5443D6;color:#fff;border-radius:16px 16px 5px 16px}.smc-t a{color:inherit;text-decoration:underline;text-underline-offset:3px}' +
      '.smc-i{flex:none;font-size:11.5px;color:#6B6690;line-height:1.45;text-align:left;white-space:nowrap}.smc-m.me .smc-i{text-align:right}.smc-i button{display:block;border:0;background:none;padding:2px 0;margin-left:auto;font:inherit;color:#6B6690;text-decoration:underline;cursor:pointer}' +
      '.smc-e{margin:auto;text-align:center;font-size:13px;color:#6B6690;line-height:1.7;word-break:keep-all}' +
      '.smc-f{display:flex;align-items:flex-end;gap:8px;padding:10px 12px calc(12px + env(safe-area-inset-bottom));border-top:1px solid #EFECF9}' +
      '.smc-f textarea{flex:1;min-width:0;min-height:44px;max-height:132px;field-sizing:content;box-sizing:border-box;border:1px solid #D9D3F0;border-radius:16px;padding:10px 14px;font-family:inherit;font-size:16px;line-height:1.45;color:#3D3860;background:#fff;resize:none;outline:none}.smc-f textarea:focus{border-color:#6B5FB8}' +
      '.smc-f button{flex:none;min-width:64px;height:44px;border:0;border-radius:16px;background:#5443D6;color:#fff;font-family:inherit;font-size:14px;font-weight:700;cursor:pointer}.smc-f button:disabled{opacity:.5;cursor:default}' +
      '.smc-err{padding:0 16px 8px;font-size:13px;color:#B0497A}.smc-err:empty{display:none}' +
      '.smc-n{display:inline-block;min-width:18px;box-sizing:border-box;padding:0 5px;border-radius:99px;background:#C0346F;color:#fff;font-size:11px;font-weight:700;line-height:18px;text-align:center;font-variant-numeric:tabular-nums}' +
      '.smui-chat{position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;padding:0}.smui-chat .smc-n{position:absolute;top:-4px;right:-4px}.smui-chat .smc-n:empty{display:none}' +
      '.smc-ov{position:fixed;inset:0;z-index:4800;display:flex;align-items:flex-end;justify-content:center;background:rgba(20,16,40,.42)}' +
      '.smc-b{display:flex;flex-direction:column;width:100%;max-width:520px;height:min(86dvh,680px);background:#fff;color:#3D3860;border-radius:24px 24px 0 0;overflow:hidden;font-family:inherit}@media(min-width:600px){.smc-ov{align-items:center}.smc-b{border-radius:24px}}' +
      '.smc-h{display:flex;align-items:center;gap:8px;padding:16px 8px 12px 20px;border-bottom:1px solid #EFECF9}.smc-h b{flex:1;font-size:17px;font-weight:700}.smc-h button{width:44px;height:44px;margin:-8px 0;border:0;background:none;color:#5C5680;font-size:22px;cursor:pointer}' +
      '.smui-chat:focus-visible,.smc-f button:focus-visible,.smc-h button:focus-visible,.smc-i button:focus-visible{outline:2px solid #6B5FB8;outline-offset:2px}';
    document.head.appendChild(s);
  }
  // 글 목록. del: 내가 보낸 글에 지우기 단추 (관리자만)
  function html(c, me, del, empty) {
    var L = list(c), other = me === 't' ? 's' : 't', seen = c && c.r && c.r[other] || 0, last = '', h = '';
    L.forEach(function (x) {
      var d = day(x.at), mine = x.f === me;
      if (d !== last) { h += '<div class="smc-d">' + d + '</div>'; last = d; }
      h += '<div class="smc-m' + (mine ? ' me' : '') + '"><div class="smc-t">' + link(x.t) + '</div><div class="smc-i">' + (mine ? (x.at <= seen ? '읽음<br>' : '') : '') + time(x.at) + (mine && del ? '<button type="button" data-del="' + esc(x.k) + '">지우기</button>' : '') + '</div></div>';
    });
    return h || '<div class="smc-e">' + esc(empty || '') + '</div>';
  }
  function send(db, sid, me, text) { return db.ref('smChat/' + sid + '/m').push({ f: me, t: text, at: firebase.database.ServerValue.TIMESTAMP }); }
  function read(db, sid, me) { return db.ref('smChat/' + sid + '/r/' + me).set(firebase.database.ServerValue.TIMESTAMP); }
  // 글 쓰는 칸: 컴퓨터에서는 엔터로 보내고, 폰에서는 엔터가 줄 바꿈
  function wire(ta, btn, err, go) {
    var busy = false;
    var run = async function () {
      var t = ta.value.trim();
      if (!t || busy) return;
      busy = true; btn.disabled = true; err.textContent = '';
      try { await go(t); if (ta.value.trim() === t) ta.value = ''; }
      catch (e) { err.textContent = '보내지 못했어요. 다시 눌러 주세요'; }
      busy = false; btn.disabled = false; ta.focus();
    };
    btn.onclick = run;
    ta.onkeydown = function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && !window.matchMedia('(pointer:coarse)').matches) { e.preventDefault(); run(); } };
  }
  function onPush(go) {
    if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && e.data.smOpen === 'chat') go(); });
  }
  // 알림을 눌러 새로 열린 화면이면 한 번만 참
  function fromPush() { if (location.hash !== '#chat') return false; history.replaceState(null, '', location.pathname + location.search); return true; }
  window.SM_CHAT = { onPush: onPush, fromPush: fromPush, list: list, unread: unread, html: html, css: css, send: send, read: read, wire: wire, time: time, day: day, MAX: MAX };

  /* ── 학생 화면 ── */
  var _sid = null, _db = null, _c = {}, _ov = null;
  function button() {
    var b = document.querySelector('.smui-chat'), bar = document.querySelector('.app-bar');
    if (b || !bar) return b;
    b = document.createElement('button');
    b.type = 'button'; b.className = 'smui-acct-btn smui-chat'; b.innerHTML = ICO + '<span class="smc-n"></span>';
    b.style.marginLeft = 'auto'; b.onclick = open;
    var next = bar.querySelector('.smui-bell') || bar.querySelector('.smui-acct');
    if (next) next.style.marginLeft = '8px';
    bar.insertBefore(b, next);
    return b;
  }
  function draw() {
    css();
    var b = button(), n = unread(_c, 's');
    if (b) { b.querySelector('.smc-n').textContent = n ? (n > 99 ? '99+' : n) : ''; b.setAttribute('aria-label', n ? '메시지, 안 읽은 메시지 ' + n + '개' : '메시지'); b.title = '메시지'; }
    if (!_ov) return;
    var l = _ov.querySelector('.smc-l');
    l.innerHTML = html(_c, 's', false, '선생님께 하고 싶은 말을 적어 보세요. 선생님과 나만 볼 수 있어요.');
    l.scrollTop = l.scrollHeight;
    if (n && !document.hidden) read(_db, _sid, 's').catch(function () {});
  }
  function key(e) { if (e.key === 'Escape') close(); }
  function close() {
    if (!_ov) return;
    if (_ov.querySelector('textarea').value.trim() && !confirm('아직 보내지 않은 글이 있어요. 지우고 닫을까요?')) return;
    _ov.remove(); _ov = null; document.body.style.overflow = ''; document.removeEventListener('keydown', key);
    var b = document.querySelector('.smui-chat'); if (b) b.focus();
  }
  function open() {
    if (_ov) return;
    _ov = document.createElement('div');
    _ov.className = 'smc-ov';
    _ov.innerHTML = '<div class="smc-b" role="dialog" aria-modal="true" aria-label="선생님과 메시지"><div class="smc-h"><b>선생님과 메시지</b><button type="button" aria-label="닫기">×</button></div>' +
      '<div class="smc-l" aria-live="polite"></div><div class="smc-err" role="alert"></div><div class="smc-f"><textarea rows="1" maxlength="' + MAX + '" aria-label="메시지 쓰기" placeholder="메시지 쓰기"></textarea><button type="button">보내기</button></div></div>';
    document.body.appendChild(_ov); document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', key);
    _ov.onclick = function (e) { if (e.target === _ov) close(); };
    _ov.querySelector('.smc-h button').onclick = close;
    wire(_ov.querySelector('textarea'), _ov.querySelector('.smc-f button'), _ov.querySelector('.smc-err'), async function (t) {
      await send(_db, _sid, 's', t);
      if (window.smPushNotify) smPushNotify('chat');      // 선생님 폰으로 알림 (내용은 담지 않는다)
    });
    draw();
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && _ov) draw(); });
  window.smChatStart = function (db, sid) {
    if (!db || !sid || _sid === sid) return;
    if (!_sid) onPush(open);
    _db = db; _sid = sid;
    db.ref('smChat/' + sid).on('value', function (s) { _c = s.val() || {}; draw(); if (fromPush()) open(); }, function () {});
  };
})();

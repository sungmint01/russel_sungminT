/* admin-chat.js — '메시지' 메뉴: 학생 한 명과 주고받는 글 (2027-01-01)
   자료와 글 모양은 sm-chat.js (SM_CHAT). 안 읽은 수는 메뉴와 학생 줄에 숫자로 보인다.
   여러 명에게 한꺼번에 알릴 때는 '전달사항'을 쓴다. 메시지는 그 학생만 볼 수 있다 (학부모 화면에는 없음).
   admin.html의 db, students, mode, uid_, csEsc, toast, smShowPanel, SM_PANELS, renderSidebar, closeSidebar 를 쓴다. */
(function () {
  'use strict';
  var _all = {}, _sid = null, _q = '', _on = false, _draft = {};
  function el(id) { return document.getElementById(id); }
  function num(n) { return n ? '<span class="smc-n">' + (n > 99 ? '99+' : n) + '</span>' : ''; }
  function un(sid) { return SM_CHAT.unread(_all[sid], 't'); }
  function total() { return Object.keys(_all).reduce(function (a, sid) { return a + (students[sid] ? un(sid) : 0); }, 0); }

  function ensureDom() {
    if (el('chatView')) return;
    SM_CHAT.css();
    var st = document.createElement('style');
    st.textContent =
      '.cht h2{font-size:26px;font-weight:800;letter-spacing:-.035em;color:#1D1C24;margin:0 0 14px}' +
      '.cht-w{display:grid;grid-template-columns:280px minmax(0,1fr);max-width:1000px;height:calc(100dvh - 110px);min-height:420px;background:#fff;border-radius:18px;box-shadow:var(--sh-card);overflow:hidden}' +
      '.cht-s{display:flex;flex-direction:column;min-height:0;border-right:1px solid #EFECF9}.cht-s input{margin:12px;border:1px solid #E1DDF1;border-radius:10px;padding:9px 12px;font:inherit;font-size:13px;background:#fff;color:#3D3860}' +
      '.cht-l{flex:1;min-height:0;overflow:auto;padding:0 8px 12px}.cht-l p{font-size:12px;font-weight:700;color:#6E6C78;margin:12px 8px 4px}' +
      '.cht-i{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;border:0;border-radius:10px;background:none;padding:7px 8px;font-family:inherit;text-align:left;cursor:pointer;color:#3D3860}.cht-i:hover{background:#F7F5FE}.cht-i.on{background:#EEEBFA}' +
      '.cht-i>span:first-child{flex:1;min-width:0}.cht-i b{font-size:13.5px;font-weight:700}.cht-i small{font-size:12px;color:#6E6C78;margin-left:6px}.cht-i em{display:block;font-style:normal;font-size:12px;color:#6E6C78;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.cht-t{display:flex;flex-direction:column;min-width:0;min-height:0}.cht-h{display:flex;align-items:center;gap:8px;padding:14px 16px;border-bottom:1px solid #EFECF9;font-size:15px;font-weight:700;color:#3D3860}.cht-h small{font-size:12px;font-weight:500;color:#6E6C78}.cht-h button{display:none;border:0;background:none;color:#5443D6;font:inherit;font-size:13px;font-weight:700;min-height:44px;padding:0 10px 0 0;margin:-12px 0;cursor:pointer}' +
      '.cht-t .smc-f textarea{font-size:14px}.cht-t.no .smc-f{display:none}' +
      '#chatBtn .smc-n{margin-left:5px}' +
      '@media(max-width:768px){.cht h2{padding-left:44px;min-height:36px}.cht-w{grid-template-columns:1fr;height:calc(100dvh - 96px)}.cht-s{border:0}.cht-t{display:none}.cht-w.one .cht-s{display:none}.cht-w.one .cht-t{display:flex}.cht-h button{display:block}.cht-t .smc-f textarea{font-size:16px}}';
    document.head.appendChild(st);
    var main = document.querySelector('.main'), p = document.createElement('div');
    p.id = 'chatView'; p.style.cssText = 'display:none;padding:22px';
    p.innerHTML = '<div class="cht"><h2>메시지</h2><div class="cht-w"><div class="cht-s"><input type="search" id="chtQ" placeholder="학생 이름 찾기" aria-label="학생 이름 찾기"><div class="cht-l" id="chtList"></div></div>' +
      '<div class="cht-t no" id="chtT"><div class="cht-h" id="chtH"></div><div class="smc-l" id="chtM" aria-live="polite"></div><div class="smc-err" id="chtErr" role="alert"></div>' +
      '<div class="smc-f"><textarea id="chtText" rows="1" maxlength="' + SM_CHAT.MAX + '" aria-label="메시지 쓰기" placeholder="메시지 쓰기"></textarea><button type="button" id="chtSend">보내기</button></div></div></div></div>';
    main.insertBefore(p, main.firstChild);
    if (typeof SM_PANELS !== 'undefined' && SM_PANELS.indexOf('chatView') < 0) SM_PANELS.push('chatView');
    el('chtQ').oninput = function () { _q = this.value; drawList(); };
    el('chtText').oninput = function () { if (_sid) _draft[_sid] = this.value; };
    el('chtList').onclick = function (e) { var b = e.target.closest('.cht-i'); if (b) pick(b.getAttribute('data-id')); };
    el('chtM').onclick = function (e) { var b = e.target.closest('[data-del]'); if (b) del(b.getAttribute('data-del')); };
    SM_CHAT.wire(el('chtText'), el('chtSend'), el('chtErr'), async function (t) {
      var sid = _sid;
      await SM_CHAT.send(db, sid, 't', t);
      delete _draft[sid];
      if (_sid !== sid) el('chtText').value = _draft[_sid] || '';
      if (window.smPushTell) smPushTell('chat', [sid]);      // 알림을 켠 학생의 폰으로 (내용은 담지 않는다)
    });
    var before = el('sbConsult'), it = document.createElement('div');
    it.className = 'sb-consult'; it.id = 'sbChat'; it.onclick = function () { showChatView(); };
    it.innerHTML = '<span class="sb-consult-label">메시지</span><span class="rdot" id="chatCnt" style="display:none"></span>';
    if (before && before.parentNode) before.parentNode.insertBefore(it, before);
    var nb = el('noticeBtn') || el('noteBtn');
    if (nb) { var b = document.createElement('button'); b.type = 'button'; b.className = 'btn-sm bo'; b.id = 'chatBtn'; b.textContent = '메시지'; b.onclick = function () { showChatView(uid_); }; nb.parentNode.insertBefore(b, nb); }
  }
  function marks() {
    var n = total(), c = el('chatCnt'), b = el('chatBtn');
    if (c) { c.textContent = n > 99 ? '99+' : n; c.style.display = n ? '' : 'none'; }
    if (b) b.innerHTML = '메시지' + (uid_ ? num(un(uid_)) : '');
  }
  function row(sid, last) {
    var s = students[sid];
    return '<button type="button" class="cht-i' + (sid === _sid ? ' on' : '') + '" data-id="' + csEsc(sid) + '"><span><b>' + csEsc(s.name || '?') + '</b><small>' + csEsc(s.cls || '미지정') + '</small>' +
      (last ? '<em>' + (last.f === 't' ? '나: ' : '') + csEsc(last.t.replace(/\s+/g, ' ').slice(0, 60)) + '</em>' : '') + '</span>' + num(un(sid)) + '</button>';
  }
  function drawList() {
    var box = el('chtList'); if (!box) return;
    var q = _q.replace(/\s/g, ''), y = box.scrollTop, ids = Object.keys(students).filter(function (id) { return students[id] && (!q || String(students[id].name || '').replace(/\s/g, '').indexOf(q) >= 0); });
    var talk = [], rest = {};
    ids.forEach(function (id) { var L = SM_CHAT.list(_all[id]); if (L.length) talk.push({ id: id, last: L[L.length - 1] }); else { var c = students[id].cls || '미지정'; (rest[c] = rest[c] || []).push(id); } });
    talk.sort(function (a, b) { return !!un(b.id) - !!un(a.id) || b.last.at - a.last.at; });
    box.innerHTML = (talk.length ? '<p>주고받은 학생</p>' + talk.map(function (x) { return row(x.id, x.last); }).join('') : '') +
      Object.keys(rest).sort(function (a, b) { return a.localeCompare(b, 'ko'); }).map(function (c) {
        return '<p>' + csEsc(c) + '</p>' + rest[c].sort(function (a, b) { return String(students[a].name || '').localeCompare(String(students[b].name || ''), 'ko'); }).map(function (id) { return row(id); }).join('');
      }).join('') || '<div class="smc-e" style="padding:20px">찾는 학생이 없어요</div>';
    box.scrollTop = y;
  }
  function drawTalk() {
    var t = el('chtT'); if (!t) return;
    var s = _sid && students[_sid];
    t.classList.toggle('no', !s);
    document.querySelector('.cht-w').classList.toggle('one', !!s);
    el('chtH').innerHTML = s ? '<button type="button" onclick="chatBack()">‹ 목록</button><span>' + csEsc(s.name || '?') + ' <small>' + csEsc(s.cls || '미지정') + '</small></span>' : '';
    el('chtM').innerHTML = s ? SM_CHAT.html(_all[_sid], 't', true, '아직 주고받은 메시지가 없어요. 이 학생만 볼 수 있어요.') : '<div class="smc-e">왼쪽에서 학생을 골라 주세요</div>';
    el('chtM').scrollTop = el('chtM').scrollHeight;
    if (s && mode === 'chat' && !document.hidden && un(_sid)) SM_CHAT.read(db, _sid, 't').catch(function () {});
  }
  function pick(sid) {
    if (!students[sid]) return;
    _sid = sid; el('chtErr').textContent = ''; el('chtText').value = _draft[sid] || '';
    drawList(); drawTalk();
    if (!window.matchMedia('(pointer:coarse)').matches) el('chtText').focus();
  }
  async function del(k) {
    var sid = _sid, x = SM_CHAT.list(_all[sid]).filter(function (m) { return m.k === k; })[0];
    if (!x || !confirm('이 메시지를 지울까요?\n학생 화면에서도 사라지고 되돌릴 수 없어요.\n\n' + x.t.slice(0, 80))) return;
    try { await db.ref('smChat/' + sid + '/m/' + k).remove(); } catch (e) { toast('지우지 못했어요: ' + (e.message || e)); }
  }
  window.chatBack = function () { _sid = null; drawList(); drawTalk(); };
  window.showChatView = function (sid) {
    if (typeof closeSidebar === 'function') closeSidebar();
    ensureDom();
    mode = 'chat'; uid_ = null;
    smShowPanel('chatView'); renderSidebar();
    if (sid && students[sid]) pick(sid); else { drawList(); drawTalk(); }
  };
  function start() {
    if (_on || !Object.keys(students || {}).length) return;
    _on = true;
    if (SM_CHAT.fromPush()) setTimeout(showChatView, 0);
    db.ref('smChat').on('value', function (s) {
      _all = s.val() || {}; marks();
      if (mode === 'chat') { drawList(); drawTalk(); }
    }, function () { _on = false; });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && mode === 'chat') drawTalk(); });
  ensureDom();
  SM_CHAT.onPush(function () { if (Object.keys(students || {}).length) showChatView(); });
  if (typeof window.renderSidebar === 'function') {
    var rs = window.renderSidebar;
    window.renderSidebar = renderSidebar = function () {
      var r = rs.apply(this, arguments), s = el('sbChat');
      if (s) s.className = 'sb-consult' + (mode === 'chat' ? ' on' : '');
      start(); marks();
      return r;
    };
  }
})();

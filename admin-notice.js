/* admin-notice.js — '전달사항' 메뉴: 반별·학생별로 글을 보내면 학생 화면 맨 위에 보인다 (2026-12-28)
   smNotices/{학생 id}/{전달 id} = { text, at, until, seen }   학생이 읽는 것 (학생마다 한 벌)
   smNoticeLog/{전달 id} = { text, at, until, to:'고1 수금반', sids:{학생 id:true} }   보낸 목록 (관리자만)
   - 보내기를 눌러 확인해야만 나간다. 나중에 반에 들어온 학생에게는 가지 않는다.
   - 보내거나 고치면 알림을 켜 둔 학생의 폰으로도 알림이 간다.
   - 고치면 받은 학생 모두의 글이 바뀌고 '확인'이 풀려 다시 맨 위에 보인다. 지우면 학생 화면에서도 사라진다.
   admin.html의 db, students, mode, uid_, today, csEsc, toast, smShowPanel, SM_PANELS, renderSidebar, closeSidebar 를 쓴다. */
(function () {
  'use strict';
  var TERM = [[3, '3일'], [7, '1주'], [14, '2주'], [30, '한 달'], [0, '지울 때까지']];
  var _pick = {}, _log = {}, _open = {}, _seen = {}, _edit = null, _busy = false, _err = '', _q = '', _fold = true, _loaded = false;
  function el(id) { return document.getElementById(id); }
  function clsOf(id) { return (students[id] && students[id].cls) || '미지정'; }
  function byName(a, b) { return String((students[a] || {}).name || '').localeCompare(String((students[b] || {}).name || ''), 'ko'); }
  function groups() {
    var g = {};
    Object.keys(students).forEach(function (id) { if (students[id]) (g[clsOf(id)] = g[clsOf(id)] || []).push(id); });
    return Object.keys(g).sort(function (a, b) { return a.localeCompare(b, 'ko'); }).map(function (c) { return { cls: c, ids: g[c].sort(byName) }; });
  }
  function picked() { return Object.keys(_pick).filter(function (id) { return students[id]; }).sort(byName); }
  // 받는 사람 이름표: 반 전체면 반 이름, 아니면 학생 이름
  function label(ids) {
    var out = [], left = {};
    ids.forEach(function (id) { left[id] = 1; });
    groups().forEach(function (g) { if (g.ids.length > 1 && g.ids.every(function (id) { return left[id]; })) { out.push(g.cls); g.ids.forEach(function (id) { delete left[id]; }); } });
    var r = Object.keys(left).sort(byName).map(function (id) { return students[id].name || '?'; });
    if (r.length > 4) r = r.slice(0, 3).concat('외 ' + (r.length - 3) + '명');
    return out.concat(r).join(', ');
  }
  function untilOf(n) { if (!n) return null; return new Date(Date.parse(today() + 'T00:00:00Z') + (n - 1) * 864e5).toISOString().slice(0, 10); }
  function md(d) { var p = String(d).split('-'); return +p[1] + '월 ' + +p[2] + '일'; }
  function at(ms) { var d = new Date(ms + 9 * 36e5); return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일 ' + d.getUTCHours() + ':' + String(d.getUTCMinutes()).padStart(2, '0'); }

  function ensureDom() {
    if (el('noticeView')) return;
    var st = document.createElement('style');
    st.textContent =
      '.ntc{max-width:760px}.ntc h2{font-size:26px;font-weight:800;letter-spacing:-.035em;color:#1D1C24;margin:0 0 14px}@media(max-width:768px){.ntc h2{padding-left:44px;min-height:36px}}' +
      '.ntc-card{background:#fff;border-radius:18px;padding:18px;margin-bottom:16px}' +
      '.ntc-lb{font-size:13px;font-weight:700;color:#5F5B85;margin:0 0 8px}.ntc-lb+*{margin-bottom:16px}' +
      '.ntc-chips{display:flex;flex-wrap:wrap;gap:7px}' +
      '.ntc-chip{border:1.5px solid rgba(139,127,217,.28);background:#fff;color:#3D3860;border-radius:99px;padding:7px 13px;font:inherit;font-size:13px;font-weight:600;cursor:pointer}' +
      '.ntc-chip small{font-size:12px;font-weight:500;color:#6E6C78;margin-left:4px}.ntc-chip.on{background:#5443D6;border-color:#5443D6;color:#fff}.ntc-chip.on small{color:#DCD6FA}.ntc-chip.part{background:#F2EFFC;border-color:#8B7FD9}' +
      '.ntc-more{border:none;background:none;color:#5443D6;font:inherit;font-size:13px;font-weight:700;cursor:pointer;padding:4px 0}' +
      '.ntc-stu{background:#F7F5FE;border-radius:14px;padding:12px;max-height:300px;overflow:auto}.ntc-stu input[type=search]{width:100%;border:1.5px solid rgba(139,127,217,.2);border-radius:10px;padding:8px 11px;font:inherit;font-size:13px;background:#fff;margin-bottom:6px}' +
      '.ntc-stu p{font-size:12px;font-weight:700;color:#5F5B85;margin:10px 0 6px}' +
      '.ntc textarea{width:100%;min-height:120px;border:1.5px solid rgba(139,127,217,.2);border-radius:12px;padding:12px 14px;font:inherit;font-size:14px;line-height:1.65;color:#3D3860;background:#fff;resize:vertical;outline:none}.ntc textarea:focus,.ntc-stu input:focus{border-color:#8B7FD9;outline:none}' +
      '.ntc-ft{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.ntc-ft select{border:1.5px solid rgba(139,127,217,.2);border-radius:10px;padding:8px 10px;font:inherit;font-size:13px;background:#fff;color:#3D3860}.ntc-ft label{font-size:13px;color:#5F5B85}.ntc-ft .sp{flex:1}' +
      '.ntc-i{border-top:1px solid #EEECF7;padding:14px 0}.ntc-i:first-of-type{border-top:none;padding-top:4px}.ntc-i.end{opacity:.62}' +
      '.ntc-ih{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin-bottom:5px}.ntc-ih b{font-size:14px;color:#3D3860}.ntc-ih span{font-size:12px;color:#6E6C78}' +
      '.ntc-i p{font-size:14px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere;color:#3D3860}' +
      '.ntc-ia{display:flex;gap:14px;margin-top:8px}.ntc-ia button{border:none;background:none;padding:4px 0;font:inherit;font-size:13px;font-weight:600;color:#6B5FB8;cursor:pointer}' +
      '.ntc-seen{background:#F7F5FE;border-radius:12px;padding:10px 13px;margin-top:8px;font-size:13px;line-height:1.7;color:#3D3860}.ntc-seen b{color:#23705A}.ntc-seen b.no{color:#8A5418}' +
      '.ntc-empty{font-size:13px;color:#6E6C78;line-height:1.7}';
    document.head.appendChild(st);
    var main = document.querySelector('.main'), p = document.createElement('div');
    p.id = 'noticeView'; p.style.cssText = 'display:none;padding:22px';
    p.innerHTML = '<div class="ntc"><h2>전달사항</h2><div class="ntc-card" id="ntcForm"><div class="ntc-lb">받는 사람</div><div id="ntcWho"></div>' +
      '<div class="ntc-lb">내용</div><textarea id="ntcText" maxlength="1000" aria-label="전달할 내용" placeholder="예) 이번 주 토요일 수업은 2시에 시작해요. 교재와 누적테스트 오답 노트를 꼭 가져오세요."></textarea>' +
      '<div class="ntc-ft"><label for="ntcTerm">보이는 기간</label><select id="ntcTerm">' + TERM.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === 7 ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') +
      '</select><span class="sp"></span><button type="button" class="btn-cn" id="ntcCancel" onclick="ntcCancel()">고치기 그만</button><button type="button" class="btn-sv" id="ntcSend" onclick="ntcSend()"></button></div></div>' +
      '<div class="ntc-card"><div class="ntc-lb">보낸 전달사항</div><div id="ntcList"></div></div></div>';
    main.insertBefore(p, main.firstChild);
    if (typeof SM_PANELS !== 'undefined' && SM_PANELS.indexOf('noticeView') < 0) SM_PANELS.push('noticeView');
    var before = el('sbClinic'), it = document.createElement('div');
    it.className = 'sb-consult'; it.id = 'sbNotice';
    it.onclick = function () { showNoticeView(); };
    it.innerHTML = '<span class="sb-consult-label">전달사항</span>';
    if (before && before.parentNode) before.parentNode.insertBefore(it, before);
    // 학생 화면 머리의 단추
    var nb = el('noteBtn');
    if (nb) { var b = document.createElement('button'); b.type = 'button'; b.className = 'btn-sm bo'; b.id = 'noticeBtn'; b.textContent = '전달사항'; b.onclick = function () { showNoticeView(uid_); }; nb.parentNode.insertBefore(b, nb); }
  }

  function drawWho() {
    var box = el('ntcWho'); if (!box) return;
    if (_edit) { box.innerHTML = '<div class="ntc-empty">' + csEsc((_log[_edit] || {}).to || '') + ' · 고치면 받은 학생 모두의 글이 바뀌고, 새 전달사항처럼 다시 맨 위에 보여요</div>'; return; }
    var g = groups(), n = picked().length;
    var h = '<div class="ntc-chips">' + g.map(function (x, i) {
      var c = x.ids.filter(function (id) { return _pick[id]; }).length, all = c === x.ids.length;
      return '<button type="button" class="ntc-chip ' + (all ? 'on' : c ? 'part' : '') + '" aria-pressed="' + all + '" onclick="ntcCls(' + i + ')">' + csEsc(x.cls) + '<small>' + (c && !all ? c + '/' : '') + x.ids.length + '명</small></button>';
    }).join('') + '</div><button type="button" class="ntc-more" aria-expanded="' + !_fold + '" onclick="ntcFold()">' + (_fold ? '학생을 골라 보내기' : '학생 목록 접기') + '</button>';
    if (!_fold) h += '<div class="ntc-stu"><input type="search" id="ntcQ" placeholder="학생 이름 찾기" aria-label="학생 이름 찾기" value="' + csEsc(_q) + '" oninput="ntcFind(this.value)"><div id="ntcStu"></div></div>';
    if (n) h += '<div class="ntc-empty" style="margin-top:6px">받는 학생 ' + n + '명: ' + csEsc(label(picked())) + '</div>';
    box.innerHTML = h;
    drawStu();
  }
  function drawStu() {
    var box = el('ntcStu'); if (!box) return;
    var q = _q.replace(/\s/g, '');
    box.innerHTML = groups().map(function (x) {
      var ids = x.ids.filter(function (id) { return !q || String(students[id].name || '').replace(/\s/g, '').indexOf(q) >= 0; });
      return ids.length ? '<p>' + csEsc(x.cls) + '</p><div class="ntc-chips">' + ids.map(function (id) {
        return '<button type="button" class="ntc-chip ' + (_pick[id] ? 'on' : '') + '" aria-pressed="' + !!_pick[id] + '" data-id="' + csEsc(id) + '" onclick="ntcStu(this.getAttribute(\'data-id\'))">' + csEsc(students[id].name || '?') + '</button>';
      }).join('') + '</div>' : '';
    }).join('') || '<div class="ntc-empty">찾는 학생이 없어요</div>';
  }
  function drawBtn() {
    var b = el('ntcSend'); if (!b) return;
    var n = picked().length;
    b.textContent = _busy ? '저장하는 중...' : _edit ? '고친 내용 보내기' : n ? n + '명에게 보내기' : '보내기';
    b.disabled = _busy;
    el('ntcCancel').style.display = _edit ? '' : 'none';
  }
  function drawList() {
    var box = el('ntcList'); if (!box) return;
    if (_err) { box.innerHTML = '<div class="ntc-empty">' + csEsc(_err) + '</div>'; return; }
    if (!_loaded) { box.innerHTML = '<div class="ntc-empty">불러오는 중...</div>'; return; }
    var t = today(), ks = Object.keys(_log).filter(function (k) { return _log[k] && _log[k].text; }).sort(function (a, b) { return (_log[b].at || 0) - (_log[a].at || 0); });
    box.innerHTML = ks.map(function (k) {
      var v = _log[k], end = v.until && v.until < t, n = Object.keys(v.sids || {}).length, s = _seen[k];
      return '<div class="ntc-i' + (end ? ' end' : '') + '"><div class="ntc-ih"><b>' + csEsc(v.to || '') + '</b><span>' + n + '명 · ' + at(v.at) + ' · ' + (end ? '기간 끝남' : v.until ? md(v.until) + '까지 보임' : '지울 때까지 보임') + '</span></div><p>' + csEsc(v.text) + '</p>' +
        '<div class="ntc-ia"><button type="button" aria-expanded="' + !!_open[k] + '" onclick="ntcSeen(\'' + csEsc(k) + '\')">누가 확인했는지 보기</button><button type="button" onclick="ntcEdit(\'' + csEsc(k) + '\')">고치기</button><button type="button" onclick="ntcDel(\'' + csEsc(k) + '\')">지우기</button></div>' +
        (_open[k] ? '<div class="ntc-seen">' + (s ? '<b>확인 ' + s.yes.length + '명</b> ' + csEsc(s.yes.join(', ')) + '<br><b class="no">아직 ' + s.no.length + '명</b> ' + csEsc(s.no.join(', ')) : '불러오는 중...') + '</div>' : '') + '</div>';
    }).join('') || '<div class="ntc-empty">아직 보낸 전달사항이 없어요</div>';
  }
  function draw() { drawWho(); drawBtn(); drawList(); }

  async function load() {
    try { _log = (await db.ref('smNoticeLog').orderByKey().limitToLast(50).get()).val() || {}; _err = ''; _loaded = true; }
    catch (e) { _err = '불러오지 못했어요: ' + (e.message || e); }
    drawList();
  }

  // who: 학생 id 하나 또는 여럿, text: 미리 적어 둘 글 (적던 글이 없을 때만)
  window.showNoticeView = function (who, text) {
    if (_busy) return;
    if (typeof closeSidebar === 'function') closeSidebar();
    ensureDom();
    var ids = [].concat(who || []).filter(function (id) { return students[id]; });
    if (ids.length) { if (_edit) ntcCancel(); _pick = {}; ids.forEach(function (id) { _pick[id] = 1; }); if (text && !el('ntcText').value.trim()) el('ntcText').value = text; }
    mode = 'notice'; uid_ = null;
    smShowPanel('noticeView');
    renderSidebar();
    draw(); load();
  };
  window.ntcCls = function (i) {
    var g = groups()[i]; if (!g || _busy) return;
    var all = g.ids.every(function (id) { return _pick[id]; });
    g.ids.forEach(function (id) { if (all) delete _pick[id]; else _pick[id] = 1; });
    drawWho(); drawBtn();
  };
  window.ntcStu = function (id) { if (_busy) return; if (_pick[id]) delete _pick[id]; else _pick[id] = 1; var y = document.querySelector('.ntc-stu').scrollTop; drawWho(); drawBtn(); document.querySelector('.ntc-stu').scrollTop = y; };
  window.ntcFold = function () { _fold = !_fold; _q = ''; drawWho(); };
  window.ntcFind = function (q) { _q = String(q || ''); drawStu(); };
  window.ntcCancel = function () { _edit = null; el('ntcText').value = ''; el('ntcTerm').value = '7'; draw(); };
  window.ntcEdit = function (k) {
    var v = _log[k]; if (!v || _busy) return;
    if (el('ntcText').value.trim() && !_edit && !confirm('적던 내용이 있어요. 지우고 이 전달사항을 고칠까요?')) return;
    _edit = k;
    el('ntcText').value = v.text;
    el('ntcTerm').value = v.until ? '7' : '0';
    draw();
    el('ntcForm').scrollIntoView({ block: 'start' });
    el('ntcText').focus();
  };
  window.ntcSend = async function () {
    if (_busy) return;
    var text = el('ntcText').value.trim(), until = untilOf(+el('ntcTerm').value), now = Date.now(), up = {}, ids, to, k = _edit;
    if (k) ids = Object.keys((_log[k] || {}).sids || {}).filter(function (id) { return students[id]; });
    else ids = picked();
    if (!ids.length) { toast('받는 반이나 학생을 골라 주세요'); return; }
    if (!text) { toast('전달할 내용을 적어 주세요'); el('ntcText').focus(); return; }
    to = k ? _log[k].to : label(ids);
    if (!confirm(to + ' (' + ids.length + '명)에게 ' + (k ? '고친 내용을 ' : '') + '보낼까요?\n학생 화면 맨 위에 ' + (until ? md(until) + '까지' : '지울 때까지') + ' 보여요.')) return;
    if (!k) k = db.ref('smNoticeLog').push().key;
    var sids = {};
    ids.forEach(function (id) { sids[id] = true; up['smNotices/' + id + '/' + k] = until ? { text: text, at: now, until: until } : { text: text, at: now }; });
    up['smNoticeLog/' + k] = { text: text, at: now, until: until, to: to, sids: sids };
    _busy = true; drawBtn();
    try {
      await db.ref().update(up);
      if (window.smPushTell) smPushTell('notice', ids);   // 알림을 켠 학생의 폰으로도 (내용은 담지 않는다)
      _log[k] = { text: text, at: now, until: until, to: to, sids: sids }; delete _seen[k]; delete _open[k];
      toast(ids.length + '명에게 보냈어요');
      _edit = null; _pick = {}; _fold = true; el('ntcText').value = ''; el('ntcTerm').value = '7';
    } catch (e) { alert('보내지 못했습니다: ' + (e.message || e)); }
    _busy = false; draw();
  };
  window.ntcSeen = async function (k) {
    _open[k] = !_open[k]; delete _seen[k]; drawList();
    if (!_open[k]) return;
    var ids = Object.keys((_log[k] || {}).sids || {}).filter(function (id) { return students[id]; }).sort(byName), r = { yes: [], no: [] };
    try {
      var got = await Promise.all(ids.map(function (id) { return db.ref('smNotices/' + id + '/' + k + '/seen').get(); }));
      ids.forEach(function (id, i) { r[got[i].val() ? 'yes' : 'no'].push(students[id].name || '?'); });
      _seen[k] = r;
    } catch (e) { _open[k] = false; toast('불러오지 못했어요: ' + (e.message || e)); }
    drawList();
  };
  window.ntcDel = async function (k) {
    var v = _log[k]; if (!v || _busy) return;
    if (!confirm((v.to || '') + '에게 보낸 전달사항을 지울까요?\n학생 화면에서도 사라지고 되돌릴 수 없어요.')) return;
    var up = {}; up['smNoticeLog/' + k] = null;
    Object.keys(v.sids || {}).forEach(function (id) { up['smNotices/' + id + '/' + k] = null; });
    _busy = true;
    try { await db.ref().update(up); delete _log[k]; if (_edit === k) ntcCancel(); toast('전달사항을 지웠어요'); }
    catch (e) { alert('지우지 못했습니다: ' + (e.message || e)); }
    _busy = false; draw();
  };

  ensureDom();
  if (typeof window.renderSidebar === 'function') {
    var _rs = window.renderSidebar;
    window.renderSidebar = renderSidebar = function () { var r = _rs.apply(this, arguments), s = el('sbNotice'); if (s) s.className = 'sb-consult' + (mode === 'notice' ? ' on' : ''); return r; };
  }
})();

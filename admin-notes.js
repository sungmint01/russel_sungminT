/* admin-notes.js — 관리자: 학생마다 상담 기록을 쌓아 적는다 (2026-12-28).
   smStuNotes/{학생 id}/{기록 id} = { date:'YYYY-MM-DD', who:'student'|'parent'|'etc', text, at, upd }
   - 선생님만 보는 기록이다. Firebase 규칙의 맨 위 규칙(관리자만 읽고 쓰기)을 그대로 쓰므로 학생·학부모·조교 화면에는 나가지 않는다.
     (학부모·학생이 보내는 '상담 요청'(smConsultations·smStuConsults)과는 다른 것이다.)
   - 기록은 계속 쌓인다. 고치거나 지울 수 있다. 학생을 지우면 함께 지워진다 (admin.html의 STU_NODES).
   admin.html의 db, students, uid_, today, csEsc, toast, selectStu 를 쓴다. 단추는 학생 화면 머리의 #noteBtn. */
(function () {
  var WHO = { student: '학생', parent: '학부모', etc: '기타' };
  var _cache = {}, _sid = null, _edit = null, _who = 'student', _busy = false;

  function el(id) { return document.getElementById(id); }
  function dayLabel(d) {
    var p = String(d || '').split('-').map(Number);
    if (p.length !== 3 || !p[0]) return String(d || '');
    var dt = new Date(p[0], p[1] - 1, p[2]);
    return p[0] + '년 ' + p[1] + '월 ' + p[2] + '일 (' + ['일', '월', '화', '수', '목', '금', '토'][dt.getDay()] + ')';
  }
  function listOf(sid) {
    var o = _cache[sid] || {};
    return Object.keys(o).map(function (k) { return { k: k, v: o[k] || {} }; }).filter(function (x) { return x.v && typeof x.v.text === 'string'; })
      .sort(function (a, b) { return String(b.v.date || '').localeCompare(String(a.v.date || '')) || (b.v.at || 0) - (a.v.at || 0); });
  }
  function style() {
    if (el('noteCss')) return;
    var s = document.createElement('style');
    s.id = 'noteCss';
    s.textContent =
      '#noteOv .mb{max-width:600px}' +
      '.nt-form{background:#F7F5FE;border-radius:16px;padding:14px;margin-bottom:16px}' +
      '.nt-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}' +
      '.nt-row input[type=date]{border:1.5px solid rgba(139,127,217,.2);border-radius:10px;padding:7px 10px;font:inherit;font-size:13px;background:#fff;color:#3D3860}' +
      '.nt-seg{display:inline-flex;background:#fff;border:1.5px solid rgba(139,127,217,.2);border-radius:10px;overflow:hidden}' +
      '.nt-seg button{border:none;background:none;padding:7px 13px;font:inherit;font-size:13px;font-weight:600;color:#5F5B85;cursor:pointer}' +
      '.nt-seg button.on{background:#5443D6;color:#fff}' +
      '.nt-form textarea{width:100%;min-height:110px;border:1.5px solid rgba(139,127,217,.2);border-radius:12px;padding:11px 13px;font:inherit;font-size:14px;line-height:1.6;background:#fff;color:#3D3860;resize:vertical;outline:none}' +
      '.nt-form textarea:focus,.nt-row input[type=date]:focus{border-color:#8B7FD9}' +
      '.nt-acts{display:flex;align-items:center;gap:8px;justify-content:flex-end;margin-top:10px}' +
      '.nt-acts span{margin-right:auto;font-size:12px;color:#6E6C78}' +
      '.nt-sum{font-size:12.5px;font-weight:700;color:#5F5B85;margin-bottom:8px}' +
      '.nt-item{border:1px solid rgba(139,127,217,.16);border-radius:14px;padding:12px 14px;margin-bottom:8px}' +
      '.nt-item.on{border-color:#8B7FD9;background:#FBFAFF}' +
      '.nt-h{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px}' +
      '.nt-h b{font-size:13px;color:#3D3860}' +
      '.nt-who{font-size:12px;font-weight:700;border-radius:99px;padding:2px 9px;background:#F2EFFC;color:#6B5FB8}' +
      '.nt-who.parent{background:#E2F4EC;color:#23705A}.nt-who.etc{background:#F1F0F5;color:#5F5B85}' +
      '.nt-h span.sp{margin-left:auto;display:flex;gap:10px}' +
      '.nt-h .lnk{color:#6B5FB8;font-weight:600}' +
      '.nt-item p{font-size:14px;line-height:1.65;color:#3D3860;white-space:pre-wrap;word-break:break-word;margin:0}' +
      '.nt-item small{display:block;margin-top:6px;font-size:12px;color:#8F8D9B}' +
      '.nt-empty{padding:22px 12px;text-align:center;font-size:13px;color:#6E6C78;line-height:1.7}';
    document.head.appendChild(s);
  }
  function ensureDom() {
    style();
    if (el('noteOv')) return;
    var ov = document.createElement('div');
    ov.className = 'ov'; ov.id = 'noteOv';
    ov.innerHTML = '<div class="mb"><div class="mh"><h3 id="noteTitle">상담 기록</h3><button class="mc" aria-label="닫기" onclick="closeNotes()">✕</button></div>' +
      '<div class="mbd"><div class="nt-form">' +
      '<div class="nt-row"><input type="date" id="noteDate" aria-label="상담한 날짜"><div class="nt-seg" id="noteWho"></div></div>' +
      '<textarea id="noteText" maxlength="4000" aria-label="상담 내용" placeholder="상담한 내용을 적어 주세요. 선생님만 볼 수 있어요."></textarea>' +
      '<div class="nt-acts"><span id="noteHint"></span><button class="btn-cn" type="button" id="noteCancel" style="display:none" onclick="noteCancel()">고치기 그만</button>' +
      '<button class="btn-sv" type="button" id="noteSave" onclick="noteSave()">기록 추가</button></div></div>' +
      '<div id="noteList"></div></div></div>';
    document.body.appendChild(ov);
  }
  function drawWho() {
    el('noteWho').innerHTML = Object.keys(WHO).map(function (w) {
      return '<button type="button" class="' + (w === _who ? 'on' : '') + '" aria-pressed="' + (w === _who) + '" onclick="noteWho(\'' + w + '\')">' + WHO[w] + '</button>';
    }).join('');
  }
  function drawBtn() {
    var b = el('noteBtn'); if (!b) return;
    var n = typeof uid_ !== 'undefined' && uid_ && _cache[uid_] ? listOf(uid_).length : 0;
    b.textContent = n ? '상담 기록 ' + n : '상담 기록';
  }
  function draw() {
    var box = el('noteList'); if (!box) return;
    el('noteSave').textContent = _busy ? '저장하는 중...' : _edit ? '고친 내용 저장' : '기록 추가';
    el('noteSave').disabled = _busy;
    el('noteCancel').style.display = _edit ? '' : 'none';
    el('noteHint').textContent = _edit ? '기록을 고치는 중이에요' : '';
    if (!_cache[_sid]) { box.innerHTML = '<div class="nt-empty">불러오는 중...</div>'; return; }
    var list = listOf(_sid);
    if (!list.length) { box.innerHTML = '<div class="nt-empty">아직 상담 기록이 없어요.<br>위에 적고 [기록 추가]를 누르면 여기에 쌓여요.</div>'; return; }
    box.innerHTML = '<div class="nt-sum">쌓인 기록 ' + list.length + '개</div>' + list.map(function (x) {
      var w = WHO[x.v.who] ? x.v.who : 'etc';
      return '<div class="nt-item' + (x.k === _edit ? ' on' : '') + '"><div class="nt-h"><b>' + csEsc(dayLabel(x.v.date)) + '</b><span class="nt-who ' + w + '">' + WHO[w] + '</span>' +
        '<span class="sp"><button class="lnk" type="button" data-k="' + csEsc(x.k) + '" onclick="noteEdit(this.getAttribute(\'data-k\'))">수정</button>' +
        '<button class="lnk" type="button" data-k="' + csEsc(x.k) + '" onclick="noteDel(this.getAttribute(\'data-k\'))">삭제</button></span></div>' +
        '<p>' + csEsc(x.v.text) + '</p>' + (x.v.upd && x.v.upd !== x.v.at ? '<small>고침</small>' : '') + '</div>';
    }).join('');
  }
  async function load(sid) {
    try {
      var v = (await db.ref('smStuNotes/' + sid).get()).val() || {};
      _cache[sid] = v;
    } catch (e) { if (!_cache[sid]) _cache[sid] = {}; if (sid === _sid) toast('상담 기록을 불러오지 못했어요: ' + (e.message || e)); }
    drawBtn();
    if (sid === _sid && el('noteOv') && el('noteOv').classList.contains('open')) draw();
  }
  function resetForm() {
    _edit = null; _who = 'student';
    el('noteDate').value = today();
    el('noteText').value = '';
    drawWho();
  }

  window.openNotes = function () {
    var sid = typeof uid_ !== 'undefined' ? uid_ : null, s = sid && students[sid];
    if (!s) return;
    ensureDom();
    _sid = sid;
    el('noteTitle').textContent = (s.name || '학생') + ' · 상담 기록';
    resetForm(); draw();
    el('noteOv').classList.add('open');
    load(sid);
    setTimeout(function () { el('noteText').focus(); }, 100);
  };
  window.closeNotes = function () {
    if (_busy) return;
    var dirty = el('noteText').value.trim() && (!_edit || el('noteText').value !== (((_cache[_sid] || {})[_edit] || {}).text || ''));
    if (dirty && !confirm('적던 내용이 저장되지 않았어요. 그래도 닫을까요?')) return;
    el('noteOv').classList.remove('open');
    _edit = null;
  };
  window.noteWho = function (w) { if (WHO[w]) { _who = w; drawWho(); } };
  window.noteEdit = function (k) {
    var v = (_cache[_sid] || {})[k]; if (!v) return;
    _edit = k; _who = WHO[v.who] ? v.who : 'etc';
    el('noteDate').value = v.date || today();
    el('noteText').value = v.text || '';
    drawWho(); draw();
    el('noteText').focus();
    el('noteOv').querySelector('.mb').scrollTop = 0;
  };
  window.noteCancel = function () { resetForm(); draw(); };
  window.noteSave = async function () {
    if (_busy || !_sid) return;
    var text = el('noteText').value.replace(/\s+$/, ''), date = el('noteDate').value;
    if (!text.trim()) { toast('상담 내용을 적어 주세요'); el('noteText').focus(); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('날짜를 골라 주세요'); return; }
    if (!students[_sid]) { toast('이 학생은 지워졌어요'); return; }
    _busy = true; draw();
    var sid = _sid, now = Date.now();
    try {
      if (_edit) {
        // 다른 칸을 건드리지 않도록 update 로 고친다
        await db.ref('smStuNotes/' + sid + '/' + _edit).update({ date: date, who: _who, text: text.slice(0, 4000), upd: now });
        toast('상담 기록을 고쳤어요');
      } else {
        await db.ref('smStuNotes/' + sid).push({ date: date, who: _who, text: text.slice(0, 4000), at: now, upd: now });
        toast('상담 기록을 추가했어요');
      }
      resetForm();
    } catch (e) { alert('저장하지 못했습니다: ' + (e.message || e)); }
    _busy = false;
    await load(sid);
    draw();
  };
  window.noteDel = async function (k) {
    var v = (_cache[_sid] || {})[k]; if (!v || _busy) return;
    if (!confirm(dayLabel(v.date) + ' 상담 기록을 지울까요?\n지우면 되돌릴 수 없어요.')) return;
    var sid = _sid;
    try { await db.ref('smStuNotes/' + sid + '/' + k).remove(); toast('상담 기록을 지웠어요'); if (_edit === k) resetForm(); }
    catch (e) { alert('지우지 못했습니다: ' + (e.message || e)); }
    await load(sid);
  };

  // 학생을 고르면 그 학생의 기록 수를 단추에 보인다 (기록은 학생별로 작아서 고를 때 한 번 읽는다)
  if (typeof window.selectStu === 'function') {
    var _sel = window.selectStu;
    window.selectStu = selectStu = function (id) {
      var r = _sel.apply(this, arguments);
      drawBtn();
      if (id) load(id);
      return r;
    };
  }
  window.__notes = { cache: function () { return _cache; }, list: listOf };
})();

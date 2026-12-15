/* admin-grades.js — 관리자: 채점 결과 입력 (누적테스트 · 숙제프린트 · 교재 숙제)
   smGradeTests/{tid} = { type, title, date, total, cls, range, createdAt, updAt, n, avg }   (관리자만)
   smGrades/{sid}/{tid} = { type, title, date, total, range, score, wrong, absent, memo, at } (학생·학부모 본인 읽기)
   admin.html의 db, students, mode, uid_, renderSidebar, toast, closeSidebar를 그대로 쓴다. */
var gradeTests = {}, _grFilter = 'all', _grEditTid = null, _grType = 'cumul', _grListening = false;

function grEsc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function grTypes() { return window.SM_GRADE_TYPES || { cumul: '누적테스트', print: '숙제프린트', book: '교재 숙제' }; }
function grToday() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function grClasses() {
  var set = {};
  Object.values(students || {}).forEach(function (s) { if (s && s.cls) set[s.cls] = 1; });
  return Object.keys(set).sort(function (a, b) { return a.localeCompare(b, 'ko'); });
}

function grEnsureDom() {
  if (document.getElementById('grModal')) return;
  var st = document.createElement('style');
  st.textContent =
    '.gr-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px}' +
    '.gr-badge{font-size:11px;font-weight:700;border-radius:6px;padding:2px 7px;margin-right:6px}' +
    '.gr-b-cumul{background:#EEEBFA;color:#5B4FA8}.gr-b-print{background:#EAF6F1;color:#2A6352}.gr-b-book{background:#FDF2E6;color:#9A5F1F}' +
    '.gr-meta{font-size:12px;color:#7B76A8;margin-top:4px}' +
    '.gr-tbl{width:100%;border-collapse:collapse;font-size:13px}' +
    '.gr-tbl th{font-size:11px;color:#7B76A8;font-weight:700;text-align:left;padding:6px 4px;border-bottom:1px solid #F2EFFC;white-space:nowrap}' +
    '.gr-tbl td{padding:5px 4px;border-bottom:1px solid #F7F5FE;vertical-align:middle}' +
    '.gr-tbl .inp{margin:0;padding:7px 8px;font-size:13px;border-radius:9px}' +
    '.gr-tbl .gr-name{font-weight:700;color:#3D3860;white-space:nowrap}' +
    '.gr-tbl .gr-cls{font-size:11px;color:#AAA5C8;font-weight:500;margin-left:4px}' +
    '.gr-tbl tr.gr-abs .gr-in{opacity:.35}' +
    '.gr-hint{font-size:11.5px;color:#7B76A8;background:#F7F5FE;border-radius:10px;padding:8px 10px;margin:8px 0 12px;line-height:1.6}' +
    '.gr-stat{font-size:12px;color:#3D3860;font-weight:700}';
  document.head.appendChild(st);
  var ov = document.createElement('div');
  ov.className = 'ov'; ov.id = 'grModal';
  ov.innerHTML =
    '<div class="mb wide"><div class="mh"><h3 id="grFormTitle">새 채점 항목</h3><button class="mc" onclick="grCloseForm()">✕</button></div>' +
    '<div class="mbd">' +
    '<div class="fg"><label class="fl">종류</label><div id="grTypeChips"></div></div>' +
    '<div class="fg"><label class="fl">제목 *</label><input class="inp" id="grTitle" type="text" placeholder="예: 누적테스트 3회"></div>' +
    '<div class="fg"><label class="fl">날짜 *</label><input class="inp" id="grDate" type="date"></div>' +
    '<div class="fg"><label class="fl">만점(문항 수)</label><input class="inp" id="grTotal" type="number" min="1" max="1000" placeholder="예: 20"></div>' +
    '<div class="fg"><label class="fl">대상 반</label><select class="inp" id="grCls"></select></div>' +
    '<div class="fg"><label class="fl">범위 (선택)</label><input class="inp" id="grRange" type="text" placeholder="예: 빅뱅 001~040"></div>' +
    '</div><div class="mf"><button class="btn-cn" onclick="grCloseForm()">취소</button><button class="btn-sv" onclick="grSaveTest()">저장</button></div></div>';
  ov.addEventListener('click', function (e) { if (e.target === ov) grCloseForm(); });
  document.body.appendChild(ov);
}

function showGradeMgr() {
  if (typeof closeSidebar === 'function') closeSidebar();
  ['empty', 'detail', 'consultView', 'plannerStatus', 'od4pStatus', 'clinicMgr', 'textbookMgr', 'hwMgr', 'ansMgr'].forEach(function (id) {
    var el = document.getElementById(id); if (el) el.style.display = 'none';
  });
  mode = 'grade'; uid_ = null;
  grEnsureDom();
  document.getElementById('gradeMgr').style.display = '';
  renderSidebar();
  if (!_grListening) {
    _grListening = true;
    db.ref('smGradeTests').on('value', function (s) {
      gradeTests = s.val() || {};
      if (mode === 'grade' && !document.getElementById('grEntry')) grRenderList();
    });
  }
  grRenderList();
}

function grRenderList() {
  var el = document.getElementById('gradeMgr');
  if (!el) return;
  var T = grTypes();
  var arr = Object.entries(gradeTests).filter(function (e) { return e[1] && (_grFilter === 'all' || e[1].type === _grFilter); })
    .sort(function (a, b) { return (b[1].date || '').localeCompare(a[1].date || '') || (b[1].createdAt || 0) - (a[1].createdAt || 0); });
  var h = '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">' +
    '<div style="font-size:16px;font-weight:700">채점 결과 입력</div>' +
    '<button class="btn-sv" onclick="grOpenForm()">+ 새로 만들기</button></div>' +
    '<div class="gr-hint">여기서 입력한 결과는 저장하는 즉시 학생 \'채점 결과\' 탭과 학부모 화면에 보여요.</div>' +
    '<div class="gr-chips">';
  [['all', '전체']].concat(Object.entries(T)).forEach(function (c) {
    h += '<button type="button" class="bm-class-chip' + (_grFilter === c[0] ? ' sel' : '') + '" onclick="_grFilter=\'' + c[0] + '\';grRenderList()">' + c[1] + '</button>';
  });
  h += '</div>';
  if (!arr.length) h += '<p class="etbl">아직 만든 항목이 없습니다</p>';
  arr.forEach(function (e) {
    var tid = e[0], t = e[1];
    var meta = [t.date || '', t.cls ? '반: ' + grEsc(t.cls) : '전체 학생'];
    if (t.total) meta.push('만점 ' + t.total);
    if (t.range) meta.push(grEsc(t.range));
    var stat = t.n ? ('입력 ' + t.n + '명' + (t.avg != null ? ' · 평균 ' + t.avg : '')) : '아직 입력 없음';
    h += '<div class="cl-card"><div class="cl-card-head"><span class="cl-card-title"><span class="gr-badge gr-b-' + grEsc(t.type) + '">' + grEsc(T[t.type] || '') + '</span>' + grEsc(t.title) + '</span>' +
      '<div style="display:flex;gap:8px;align-items:center">' +
      '<button class="lnk le" onclick="grOpenEntry(\'' + tid + '\')">결과 입력</button>' +
      '<button class="lnk le" onclick="grOpenForm(\'' + tid + '\')">수정</button>' +
      '<button class="lnk ld" onclick="grDeleteTest(\'' + tid + '\')">삭제</button></div></div>' +
      '<div class="gr-meta">' + meta.join(' · ') + '</div><div class="gr-meta gr-stat">' + stat + '</div></div>';
  });
  el.innerHTML = h;
}

function grSetType(t) {
  _grType = t;
  var T = grTypes();
  document.getElementById('grTypeChips').innerHTML = Object.entries(T).map(function (c) {
    return '<button type="button" class="bm-class-chip' + (c[0] === t ? ' sel' : '') + '" onclick="grSetType(\'' + c[0] + '\')">' + c[1] + '</button>';
  }).join('');
}

function grOpenForm(tid) {
  grEnsureDom();
  _grEditTid = tid || null;
  var t = (tid && gradeTests[tid]) || {};
  document.getElementById('grFormTitle').textContent = tid ? '채점 항목 수정' : '새 채점 항목';
  grSetType(t.type || (_grFilter !== 'all' ? _grFilter : 'cumul'));
  document.getElementById('grTitle').value = t.title || '';
  document.getElementById('grDate').value = t.date || grToday();
  document.getElementById('grTotal').value = t.total || '';
  document.getElementById('grRange').value = t.range || '';
  var sel = document.getElementById('grCls');
  var cls = grClasses();
  if (t.cls && cls.indexOf(t.cls) < 0) cls.push(t.cls);
  sel.innerHTML = '<option value="">전체 학생</option>' + cls.map(function (c) { return '<option value="' + grEsc(c) + '">' + grEsc(c) + '</option>'; }).join('');
  sel.value = t.cls || '';
  document.getElementById('grModal').classList.add('open');
  setTimeout(function () { document.getElementById('grTitle').focus(); }, 50);
}
function grCloseForm() { var m = document.getElementById('grModal'); if (m) m.classList.remove('open'); }

async function grSaveTest() {
  var title = document.getElementById('grTitle').value.trim();
  var date = document.getElementById('grDate').value;
  var totalRaw = document.getElementById('grTotal').value.trim();
  var total = totalRaw ? parseFloat(totalRaw) : null;
  if (!title) { alert('제목을 입력하세요'); return; }
  if (!date) { alert('날짜를 입력하세요'); return; }
  if (totalRaw && !(total > 0)) { alert('만점은 0보다 큰 수로 적어 주세요'); return; }
  var data = { type: _grType, title: title, date: date, total: total, cls: document.getElementById('grCls').value || null,
    range: document.getElementById('grRange').value.trim() || null, updAt: Date.now() };
  try {
    if (_grEditTid) {
      var tid = _grEditTid;
      var up = {};
      Object.keys(data).forEach(function (k) { up['smGradeTests/' + tid + '/' + k] = data[k]; });
      // 이미 입력된 학생 결과에도 제목·날짜 등을 같이 고친다
      var all = (await db.ref('smGrades').get()).val() || {};
      Object.keys(all).forEach(function (sid) {
        if (all[sid] && all[sid][tid]) ['type', 'title', 'date', 'total', 'range'].forEach(function (k) { up['smGrades/' + sid + '/' + tid + '/' + k] = data[k]; });
      });
      await db.ref().update(up);
      toast('수정되었습니다');
    } else {
      data.createdAt = Date.now();
      Object.keys(data).forEach(function (k) { if (data[k] === null) delete data[k]; });
      var ref = await db.ref('smGradeTests').push(data);
      grCloseForm();
      toast('만들었습니다. 결과를 입력하세요');
      grOpenEntry(ref.key);
      return;
    }
  } catch (e) { alert('저장하지 못했습니다: ' + e.message); return; }
  grCloseForm();
}

async function grDeleteTest(tid) {
  var t = gradeTests[tid] || {};
  if (!confirm('"' + (t.title || '') + '"을(를) 삭제할까요?\n입력한 학생 결과도 모두 지워지고, 학생·학부모 화면에서도 사라집니다.')) return;
  try {
    var all = (await db.ref('smGrades').get()).val() || {};
    var up = { ['smGradeTests/' + tid]: null };
    Object.keys(all).forEach(function (sid) { if (all[sid] && all[sid][tid]) up['smGrades/' + sid + '/' + tid] = null; });
    await db.ref().update(up);
    toast('삭제되었습니다');
  } catch (e) { alert('삭제하지 못했습니다: ' + e.message); }
}

// 틀린 번호 "3,7 12" → "3, 7, 12" / 개수
function grParseWrong(s) {
  var parts = String(s || '').split(/[,\s·]+/).map(function (x) { return x.replace(/번$/, '').trim(); }).filter(Boolean);
  return { text: parts.join(', '), count: parts.length };
}

async function grOpenEntry(tid) {
  var t = gradeTests[tid];
  var el = document.getElementById('gradeMgr');
  if (!t) { toast('항목을 찾지 못했습니다'); return; }
  el.innerHTML = '<p class="etbl">불러오는 중...</p>';
  var all;
  try { all = (await db.ref('smGrades').get()).val() || {}; }
  catch (e) { el.innerHTML = '<p class="etbl">불러오지 못했습니다: ' + grEsc(e.message) + '</p>'; return; }
  var ids = Object.keys(students || {}).filter(function (id) {
    var s = students[id]; if (!s) return false;
    return !t.cls || s.cls === t.cls || (all[id] && all[id][tid]);
  }).sort(function (a, b) {
    var A = students[a] || {}, B = students[b] || {};
    return (A.cls || '').localeCompare(B.cls || '', 'ko') || (A.name || '').localeCompare(B.name || '', 'ko');
  });
  var T = grTypes();
  var h = '<div id="grEntry"><div style="display:flex;align-items:center;gap:10px;margin-bottom:6px">' +
    '<button class="lnk le" onclick="grRenderList()">← 목록</button>' +
    '<div style="font-size:16px;font-weight:700;flex:1"><span class="gr-badge gr-b-' + grEsc(t.type) + '">' + grEsc(T[t.type] || '') + '</span>' + grEsc(t.title) + '</div></div>' +
    '<div class="gr-meta">' + grEsc(t.date) + ' · ' + (t.cls ? '반: ' + grEsc(t.cls) : '전체 학생') + (t.total ? ' · 만점 ' + t.total : '') + (t.range ? ' · ' + grEsc(t.range) : '') + '</div>' +
    '<div class="gr-hint">점수(맞은 개수)를 적으세요. ' + (t.total ? '점수를 비우고 틀린 번호만 적으면 만점에서 틀린 개수를 뺀 점수로 저장해요. ' : '') +
    '빈 줄은 저장하지 않고, 이미 저장된 줄을 비우면 지워져요. Enter는 아래 칸으로 갑니다.</div>';
  if (!ids.length) {
    h += '<p class="etbl">대상 학생이 없습니다</p></div>';
    el.innerHTML = h; return;
  }
  h += '<div class="cl-card" style="padding:10px 12px;overflow-x:auto"><table class="gr-tbl"><thead><tr><th>학생</th><th style="width:80px">점수</th><th>틀린 번호</th><th style="width:52px">미응시</th><th>메모(학생·학부모에게 보임)</th></tr></thead><tbody>';
  ids.forEach(function (sid, i) {
    var s = students[sid] || {}, r = (all[sid] || {})[tid] || {};
    h += '<tr data-sid="' + sid + '"' + (r.absent ? ' class="gr-abs"' : '') + '>' +
      '<td class="gr-name">' + grEsc(s.name || '?') + (t.cls ? '' : '<span class="gr-cls">' + grEsc(s.cls || '') + '</span>') + '</td>' +
      '<td><input class="inp gr-in" data-c="0" data-r="' + i + '" type="number" step="any" min="0" value="' + (r.score != null ? r.score : '') + '"></td>' +
      '<td><input class="inp gr-in" data-c="1" data-r="' + i + '" type="text" placeholder="예: 3, 7, 12" value="' + grEsc(r.wrong || '') + '"></td>' +
      '<td style="text-align:center"><input type="checkbox" class="gr-abs-chk"' + (r.absent ? ' checked' : '') + '></td>' +
      '<td><input class="inp" data-c="2" data-r="' + i + '" type="text" maxlength="200" value="' + grEsc(r.memo || '') + '"></td></tr>';
  });
  h += '</tbody></table></div><div style="display:flex;gap:8px;justify-content:flex-end;align-items:center">' +
    '<span id="grSaveInfo" style="font-size:12px;color:#7B76A8;margin-right:auto"></span>' +
    '<button class="btn-cn" onclick="grRenderList()">닫기</button><button class="btn-sv" id="grSaveBtn" onclick="grSaveEntry(\'' + tid + '\')">저장</button></div></div>';
  el.innerHTML = h;
  el.querySelectorAll('input[data-c]').forEach(function (inp) {
    inp.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      var nx = el.querySelector('input[data-c="' + inp.dataset.c + '"][data-r="' + (+inp.dataset.r + 1) + '"]');
      if (nx) nx.focus(); else document.getElementById('grSaveBtn').focus();
    });
  });
  el.querySelectorAll('.gr-abs-chk').forEach(function (c) {
    c.addEventListener('change', function () { c.closest('tr').classList.toggle('gr-abs', c.checked); });
  });
  var first = el.querySelector('input[data-c="0"]'); if (first) first.focus();
}

async function grSaveEntry(tid) {
  var t = gradeTests[tid];
  if (!t) { toast('항목이 삭제되었습니다'); grRenderList(); return; }
  var rows = document.querySelectorAll('#grEntry tr[data-sid]');
  var up = {}, sum = 0, n = 0, probs = [];
  var stored;
  try { stored = (await db.ref('smGrades').get()).val() || {}; }
  catch (e) { alert('저장하지 못했습니다: ' + e.message); return; }
  rows.forEach(function (tr) {
    var sid = tr.dataset.sid, name = (students[sid] || {}).name || '?';
    var scoreRaw = tr.querySelector('input[data-c="0"]').value.trim();
    var w = grParseWrong(tr.querySelector('input[data-c="1"]').value);
    var memo = tr.querySelector('input[data-c="2"]').value.trim();
    var absent = tr.querySelector('.gr-abs-chk').checked;
    var path = 'smGrades/' + sid + '/' + tid;
    var had = !!(stored[sid] && stored[sid][tid]);
    if (!scoreRaw && !w.text && !memo && !absent) { if (had) up[path] = null; return; }
    var score = scoreRaw === '' ? null : parseFloat(scoreRaw);
    if (!absent && score === null && w.text && t.total) score = Math.max(0, t.total - w.count);
    if (!absent && (score === null || isNaN(score))) { probs.push(name + ': 점수가 없어요'); return; }
    if (!absent && t.total && score > t.total) { probs.push(name + ': 점수가 만점보다 커요'); return; }
    var rec = { type: t.type, title: t.title, date: t.date, at: Date.now() };
    if (t.total) rec.total = t.total;
    if (t.range) rec.range = t.range;
    if (absent) rec.absent = true; else { rec.score = score; if (w.text) rec.wrong = w.text; }
    if (memo) rec.memo = memo;
    up[path] = rec;
    if (!absent) { sum += score; n++; }
  });
  if (probs.length) { alert('저장하지 않았습니다. 고쳐 주세요.\n\n' + probs.join('\n')); return; }
  // 이 반 밖에 있던(목록에 없는) 기존 결과는 그대로 둔다
  var keep = 0, keepSum = 0;
  Object.keys(stored).forEach(function (sid) {
    var r = stored[sid] && stored[sid][tid];
    if (!r || document.querySelector('#grEntry tr[data-sid="' + sid + '"]')) return;
    if (!r.absent && r.score != null) { keep++; keepSum += r.score; }
  });
  var N = n + keep;
  up['smGradeTests/' + tid + '/n'] = N || null;
  up['smGradeTests/' + tid + '/avg'] = N ? Math.round((sum + keepSum) / N * 10) / 10 : null;
  up['smGradeTests/' + tid + '/updAt'] = Date.now();
  var btn = document.getElementById('grSaveBtn');
  btn.disabled = true;
  try {
    await db.ref().update(up);
    toast('저장되었습니다');
    document.getElementById('grSaveInfo').textContent = '저장됨 · 입력 ' + N + '명' + (N ? ' · 평균 ' + up['smGradeTests/' + tid + '/avg'] : '');
    // 자동 계산된 점수를 칸에 보여 준다
    rows.forEach(function (tr) {
      var r = up['smGrades/' + tr.dataset.sid + '/' + tid];
      if (r && r.score != null) tr.querySelector('input[data-c="0"]').value = r.score;
      if (r && r.wrong) tr.querySelector('input[data-c="1"]').value = r.wrong;
    });
  } catch (e) { alert('저장하지 못했습니다: ' + e.message); }
  btn.disabled = false;
}

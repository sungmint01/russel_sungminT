/* admin-today.js — 관리자 첫 화면 '오늘 할 일'과 학생별 '주간 요약' (학부모 카톡용 문장, 복사만)
   계산은 sm-today.js의 smTodayCompute (로그인 서버의 아침 요약과 같은 계산).
   admin.html의 db, students, consults, stuConsults, mode, uid_, smShowPanel, SM_PANELS, renderSidebar,
   closeSidebar, selectStu, showPlannerStatus, openPlannerPreview, showTextbookMgr, openBM, toast를 그대로 쓴다.
   admin.html에는 이 파일을 불러오는 줄만 있다: 메뉴·화면·버튼은 여기서 붙인다. */
var _tdLast = null, _tdBusy = false, _wkSid = null, _wkEnd = null;

function tdEsc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function tdMd(ds) { var p = String(ds).split('-'); var W = ['일', '월', '화', '수', '목', '금', '토']; return (+p[1]) + '/' + (+p[2]) + '(' + W[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()] + ')'; }
function tdKstYmd(ms) { var t = new Date(ms + 9 * 3600000); return t.getUTCFullYear() + '-' + String(t.getUTCMonth() + 1).padStart(2, '0') + '-' + String(t.getUTCDate()).padStart(2, '0'); }
function tdAddDays(ds, n) { var p = ds.split('-'); return tdKstYmd(Date.UTC(+p[0], +p[1] - 1, +p[2]) - 9 * 3600000 + n * 86400000 + 12 * 3600000); }

function tdEnsureDom() {
  if (document.getElementById('todayView')) return;
  var st = document.createElement('style');
  st.textContent =
    '.td-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px;max-width:980px}' +
    '.td-card{background:#fff;border-radius:18px;box-shadow:var(--sh-card);padding:14px 16px}' +
    '.td-h{display:flex;align-items:center;gap:8px;margin-bottom:8px}' +
    '.td-t{font-size:13.5px;font-weight:700;color:#3D3860;flex:1;cursor:pointer}' +
    '.td-n{font-size:12px;font-weight:800;border-radius:99px;padding:2px 9px;background:#F3F1FB;color:#5F5B85}' +
    '.td-n.hot{background:#FCE8F0;color:#B0497A}.td-n.ok{background:#E6F4EE;color:#357A63}' +
    '.td-sub{font-size:12px;color:#6E6C78;margin:-4px 0 8px}' +
    '.td-cls{font-size:12px;font-weight:700;color:#6E6C78;margin:8px 0 4px}' +
    '.td-chips{display:flex;flex-wrap:wrap;gap:5px}' +
    '.td-chip{border:1px solid rgba(139,127,217,.25);background:#FBFAFF;color:#4A4570;border-radius:99px;padding:4px 10px;font-size:12px;cursor:pointer;font-family:inherit}' +
    '.td-chip:hover{background:#F0EDFB}.td-chip small{color:#6E6C78;margin-left:3px}' +
    '.td-row{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:10px;cursor:pointer;font-size:12.5px;color:#3D3860}' +
    '.td-row:hover{background:#F7F5FE}.td-row .td-r{margin-left:auto;font-size:12px;color:#6E6C78;white-space:nowrap}' +
    '.td-empty{font-size:12px;color:#6E6C78;padding:4px 0}' +
    '.td-more{font-size:12px;color:#5443D6;cursor:pointer;margin-top:6px;display:inline-block}' +
    '.wk-ta{width:100%;min-height:340px;border:1px solid rgba(139,127,217,.25);border-radius:12px;padding:12px;font-size:13px;line-height:1.65;font-family:inherit;resize:vertical;color:#3D3860}' +
    '.wk-nav{display:flex;align-items:center;gap:8px;margin-bottom:10px;font-size:13px;font-weight:700;color:#4A4570}' +
    '.wk-hint{font-size:12px;color:#5F5B85;background:#F7F5FE;border-radius:10px;padding:8px 10px;margin-top:10px;line-height:1.6}';
  document.head.appendChild(st);

  // 오른쪽 화면
  var main = document.querySelector('.main');
  var panel = document.createElement('div');
  panel.id = 'todayView';
  panel.style.cssText = 'display:none;padding:22px';
  main.insertBefore(panel, main.firstChild);
  if (typeof SM_PANELS !== 'undefined' && SM_PANELS.indexOf('todayView') < 0) SM_PANELS.push('todayView');

  // 사이드바 '현황' 맨 위 메뉴
  var anchor = document.getElementById('sbPlanner');
  if (anchor) {
    var it = document.createElement('div');
    it.className = 'sb-consult'; it.id = 'sbToday';
    it.onclick = function () { showTodayView(); };
    it.innerHTML = '<span class="sb-consult-label">오늘 할 일</span><span class="rdot" id="todayCnt" style="display:none"></span>';
    anchor.parentNode.insertBefore(it, anchor);
  }

  // 주간 요약 창
  var ov = document.createElement('div');
  ov.className = 'ov'; ov.id = 'wkModal';
  ov.innerHTML =
    '<div class="mb wide"><div class="mh"><h3 id="wkTitle">주간 요약</h3><button class="mc" onclick="wkClose()">✕</button></div>' +
    '<div class="mbd">' +
    '<div class="wk-nav"><button class="btn-sm bo" onclick="wkShift(-7)">‹ 지난주</button><span id="wkRange" style="flex:1;text-align:center"></span><button class="btn-sm bo" id="wkNext" onclick="wkShift(7)">다음 주 ›</button></div>' +
    '<textarea class="wk-ta" id="wkText" spellcheck="false"></textarea>' +
    '<div class="wk-hint">고쳐서 복사할 수 있어요. 여기서는 아무것도 보내지 않아요. 복사한 뒤 카톡에 직접 붙여 넣어 보내 주세요.</div>' +
    '</div><div class="mf"><button class="btn-cn" onclick="wkClose()">닫기</button><button class="btn-sv" onclick="wkCopy()">복사</button></div></div>';
  ov.addEventListener('click', function (e) { if (e.target === ov) wkClose(); });
  document.body.appendChild(ov);

  // 학생 화면 위쪽 버튼 줄에 '주간 요약'
  var hb = document.querySelector('#detail .hbtns');
  if (hb && !document.getElementById('wkBtn')) {
    var b = document.createElement('button');
    b.className = 'btn-sm bo'; b.id = 'wkBtn'; b.textContent = '주간 요약';
    b.title = '학부모님께 보낼 이번 주 요약 문장 만들기 (복사만)';
    b.onclick = function () { wkOpen(uid_); };
    hb.insertBefore(b, hb.firstChild);
  }
}

// ── 오늘 할 일 ──
function showTodayView() {
  if (typeof closeSidebar === 'function') closeSidebar();
  tdEnsureDom();
  mode = 'today'; uid_ = null;
  smShowPanel('todayView');
  renderSidebar();
  if (_tdLast) tdRender(_tdLast);
  else document.getElementById('todayView').innerHTML = '<div class="etbl">불러오는 중...</div>';
  tdLoad();
}

async function tdLoad() {
  if (_tdBusy) return;
  _tdBusy = true;
  try {
    var names = ['smPlanners', 'smTbQuestions', 'smTextbooks', 'smFreeQuestions', 'smSessions', 'smClassDays'];
    var snaps = await Promise.all(names.map(function (n) { return db.ref(n).get(); }));
    var v = function (i) { return snaps[i].val() || {}; };
    if (typeof planners !== 'undefined') planners = v(0);
    _tdLast = smTodayCompute({
      students: students, planners: v(0), consults: consults, stuConsults: stuConsults,
      tbQuestions: v(1), textbooks: v(2), freeQuestions: v(3), sessions: v(4), classDays: v(5)
    }, Date.now());
    _tdLast._planners = v(0);
    if (window.voCollect) voCollect(v(0), v(4));   // 직접 쓴 코멘트를 말투 본보기로 모은다 (PC에서만)
    tdBadge();
    if (mode === 'today') tdRender(_tdLast);
  } catch (e) {
    if (mode === 'today') document.getElementById('todayView').innerHTML = '<div class="etbl">불러오지 못했어요: ' + tdEsc(e.message || e) + '</div>';
  } finally { _tdBusy = false; }
}

// 플래너 코멘트를 달거나 지웠을 때: 다시 읽지 않고 '코멘트 안 단 플래너'에서 바로 뺀다 (admin.html의 plannerTouched가 부른다)
function tdPlannerTouched(sid, pid, patch) {
  if (!_tdLast) return;
  var ps = _tdLast._planners || {}, m = ps[sid] = ps[sid] || {};
  if (patch === null) delete m[pid]; else m[pid] = Object.assign({}, m[pid], patch);
  if (patch && !('comment' in patch) || patch && !String(patch.comment || '').trim()) { if (mode === 'today') tdLoad(); return; }
  _tdLast.noComment = _tdLast.noComment.filter(function (w) { return !(w.sid === sid && w.pid === pid); });
  tdBadge();
  if (mode === 'today') tdRender(_tdLast);
}
// 상담 요청 수는 실시간으로 바뀌므로 화면을 그릴 때 다시 센다
function tdConsultsNow() {
  if (!_tdLast) return [];
  return smTodayCompute({ students: students, consults: consults, stuConsults: stuConsults }, Date.now()).consults;
}
function tdBadge() {
  var el = document.getElementById('todayCnt');
  if (!el || !_tdLast) return;
  var n = tdConsultsNow().length + _tdLast.noComment.length + _tdLast.recordsYday.length +
    _tdLast.books.filter(function (b) { return b.newNums.length; }).length + _tdLast.free.filter(function (f) { return f.fresh; }).length;
  el.textContent = n; el.style.display = n ? '' : 'none';
}

function tdChips(list, cb, extra) {
  if (!list.length) return '';
  var groups = {};
  list.forEach(function (w, i) { (groups[w.cls] = groups[w.cls] || []).push([w, i]); });
  return Object.keys(groups).sort(function (a, b) { return a.localeCompare(b, 'ko'); }).map(function (cls) {
    return '<div class="td-cls">' + tdEsc(cls) + ' · ' + groups[cls].length + '명</div><div class="td-chips">' +
      groups[cls].map(function (x) {
        return '<button class="td-chip" onclick="' + cb + '(' + x[1] + ')">' + tdEsc(x[0].name) + (extra ? '<small>' + tdEsc(extra(x[0])) + '</small>' : '') + '</button>';
      }).join('') + '</div>';
  }).join('');
}
// 같은 학생의 플래너를 한 줄에 모은다 (누르면 열리는 것은 그대로)
function tdChipsByStu(list, cb, label) {
  if (!list.length) return '';
  var groups = {};
  list.forEach(function (w, i) { var g = groups[w.cls] = groups[w.cls] || {}; (g[w.sid] = g[w.sid] || []).push([w, i]); });
  return '<div class="td-cols">' + Object.keys(groups).sort(function (a, b) { return a.localeCompare(b, 'ko'); }).map(function (cls) {
    var sids = Object.keys(groups[cls]).sort(function (a, b) { return String(groups[cls][a][0][0].name).localeCompare(String(groups[cls][b][0][0].name), 'ko'); });
    return '<div class="td-clsbox"><div class="td-cls">' + tdEsc(cls) + ' · ' + sids.length + '명</div>' + sids.map(function (sid) {
      var xs = groups[cls][sid].slice().sort(function (a, b) { return a[0].date < b[0].date ? -1 : a[0].date > b[0].date ? 1 : (a[0].type === 'done') - (b[0].type === 'done'); });
      return '<div class="td-stu"><span class="td-nm">' + tdEsc(xs[0][0].name) + '</span><span class="td-chips">' + xs.map(function (x) {
        return '<button class="td-chip ' + (x[0].type === 'done' ? 'done' : 'plan') + '" aria-label="' + tdEsc(x[0].name + ' ' + label(x[0])) + '" onclick="' + cb + '(' + x[1] + ')">' + tdEsc(label(x[0])) + '</button>';
      }).join('') + '</span></div>';
    }).join('') + '</div>';
  }).join('') + '</div>';
}
function tdCard(title, n, onTitle, body, sub, good) {
  return '<div class="td-card"><div class="td-h"><span class="td-t"' + (onTitle ? ' onclick="' + onTitle + '"' : '') + '>' + title + '</span>' +
    '<span class="td-n ' + (n ? 'hot' : (good ? 'ok' : '')) + '">' + n + '</span></div>' +
    (sub ? '<div class="td-sub">' + sub + '</div>' : '') +
    (body || '<div class="td-empty">없어요</div>') + '</div>';
}

function tdRender(t) {
  var el = document.getElementById('todayView');
  if (!el) return;
  var cs = tdConsultsNow();
  t._cs = cs;
  var h = '<div style="display:flex;align-items:center;gap:10px;margin-bottom:14px;max-width:980px">' +
    '<div style="font-size:16px;font-weight:700;flex:1">오늘 할 일 <span style="font-size:12.5px;font-weight:600;color:#6E6C78;margin-left:6px">' + tdMd(t.day) + ' · 학생 ' + t.students + '명</span></div>' +
    '<button class="btn-sm bo" onclick="tdOpenStart()">개강 날짜</button>' +
    '<button class="btn-sm bo" onclick="tdLoad()">새로 고침</button></div>' +
    (t.before.length ? '<div class="td-sub" style="margin:-6px 0 12px">개강 전이라 뺀 반: ' + t.before.map(function (b) { return tdEsc(b.cls) + ' ' + tdMd(b.start); }).join(' · ') + '</div>' : '') +
    (typeof _scTell !== 'undefined' && _scTell === 0 ? '<div class="td-sub" id="tdTell" style="margin:-6px 0 12px"><span style="color:#C0346F;font-weight:600">채점이 멈춰도 알림을 받을 폰이 없어요.</span> 폰에서 성민T 관리자 앱을 열고 종 단추로 알림을 켜 주세요</div>' : ''), c = [];

  // 1. 상담 요청
  c[0] = tdCard('읽지 않은 상담 요청', cs.length, 'showConsultView()',
    cs.map(function (w, i) {
      var who = [w.parent ? '학부모 ' + w.parent : '', w.student ? '학생 ' + w.student : ''].filter(Boolean).join(' · ');
      return '<div class="td-row" onclick="tdGoConsult(' + i + ')"><b>' + tdEsc(w.name) + '</b><span style="color:#6E6C78;font-size:12px">' + tdEsc(w.cls) + '</span><span class="td-r">' + who + '</span></div>';
    }).join(''), '', true);

  // 2. 코멘트 안 단 플래너
  c[1] = tdCard('코멘트 안 단 플래너', t.noComment.length, 'tdGoPlanner(\'' + t.day + '\')',
    tdChipsByStu(t.noComment, 'tdGoNoComment', function (w) { return tdMd(w.date).replace(/\(.\)/, '') + ' ' + (w.type === 'done' ? '완료' : '계획'); }),
    '3일 전부터 오늘까지 날짜의 플래너', true);

  // 3. 어제 완료 플래너 미제출
  c[2] = tdCard('어제 완료 플래너 미제출', t.doneYday.length, 'tdGoPlanner(\'' + t.yday + '\')',
    tdChips(t.doneYday, 'tdGoDoneYday'), tdMd(t.yday) + ' 완료 플래너 · 이름을 누르면 학생 화면', true);

  // 4. 오늘 계획 플래너 미제출
  c[3] = tdCard('오늘 계획 플래너 미제출', t.planToday.length, 'tdGoPlanner(\'' + t.day + '\')',
    tdChips(t.planToday, 'tdGoPlanToday'), tdMd(t.day) + ' 계획 플래너', true);

  // 오늘 완료 플래너 미제출
  c[6] = tdCard('오늘 완료 플래너 미제출', t.doneToday.length, 'tdGoPlanner(\'' + t.day + '\')',
    tdChips(t.doneToday, 'tdGoDoneToday'), tdMd(t.day) + ' 완료 플래너 · 이름을 누르면 학생 화면', true);

  // 5. 수업 기록 빠진 반 (학생 이름은 반을 눌러 일괄 입력에서 본다)
  var recs = t.recordsYday.map(function (r) { return [r, '어제']; }).concat(t.recordsToday.map(function (r) { return [r, '오늘']; }));
  t._recs = recs;
  c[4] = tdCard('수업 기록 빠진 반', recs.length, '',
    recs.map(function (x, i) {
      var r = x[0];
      return '<div class="td-row" onclick="tdGoRec(' + i + ')"><b>' + tdEsc(r.cls) + '</b><span style="color:#6E6C78;font-size:12px">' + x[1] + ' ' + tdMd(r.date) + '</span>' +
        '<span class="td-r">' + r.missing.length + '/' + r.total + '명 빠짐</span></div>';
    }).join(''), '수업 요일을 정한 반만 · 반을 누르면 반 일괄 입력', true);

  // 6. 질문
  var newQ = t.books.filter(function (b) { return b.newNums.length; });
  var freeNew = t.free.filter(function (f) { return f.fresh; });
  var waitAll = t.books.reduce(function (a, b) { return a + b.wait; }, 0) + t.free.reduce(function (a, f) { return a + f.wait; }, 0);
  var qBody = newQ.map(function (b) {
    var nums = b.newNums.slice(0, 12).join(', ') + (b.newNums.length > 12 ? ' 외 ' + (b.newNums.length - 12) + '개' : '');
    return '<div class="td-row" onclick="showTextbookMgr()"><b>' + tdEsc(b.title) + '</b><span class="td-r">' + b.newNums.length + '문제 · ' + b.newStudents + '명</span></div>' +
      '<div style="font-size:12px;color:#5F5B85;margin:0 8px 6px">' + tdEsc(nums) + '번</div>';
  }).join('') + (freeNew.length ? '<div class="td-row" onclick="showTextbookMgr()"><b>자유 질문</b><span class="td-r">' +
    freeNew.reduce(function (a, f) { return a + f.fresh; }, 0) + '개 · ' + freeNew.map(function (f) { return tdEsc(f.name); }).join(', ') + '</span></div>' : '');
  c[5] = tdCard('새 질문 (최근 36시간)', newQ.reduce(function (a, b) { return a + b.newNums.length; }, 0) + freeNew.reduce(function (a, f) { return a + f.fresh; }, 0),
    'showTextbookMgr()', qBody, '영상 없는 질문 전체 ' + waitAll + '개 · 누르면 교재 관리', true);

  // 보내기를 기다리는 숙제 첨삭 (admin-hwfb.js)
  var hf = typeof _hf !== 'undefined' && _hf && _hf.length ? _hf : null;
  var hfC = hf ? tdCard('보낼 숙제 첨삭', hf.length, 'showHfView()', '<div class="td-chips">' + hf.slice(0, 12).map(function (x) { return '<button class="td-chip" onclick="showHfView()">' + tdEsc(x.stu) + '</button>'; }).join('') + '</div>', '확인하고 보내야 학생에게 보여요') : '';

  // 왼쪽: 상담·수업 기록·질문 / 오른쪽: 플래너
  h += '<div class="td-grid"><div class="td-col">' + c[0] + hfC + c[4] + c[5] + '</div><div class="td-col">' + c[1] + '<div class="td-two">' + c[3] + c[6] + c[2] + '</div></div></div>';
  el.innerHTML = h;
}

function tdGoStu(sid) { if (students[sid]) selectStu(sid); }
function tdGoConsult(i) { var w = (_tdLast && _tdLast._cs || [])[i]; if (w) tdGoStu(w.sid); }
function tdGoDoneYday(i) { var w = _tdLast && _tdLast.doneYday[i]; if (w) tdGoStu(w.sid); }
function tdGoDoneToday(i) { var w = _tdLast && _tdLast.doneToday[i]; if (w) tdGoStu(w.sid); }
function tdGoPlanToday(i) { var w = _tdLast && _tdLast.planToday[i]; if (w) tdGoStu(w.sid); }
function tdGoPlanner(ds) { if (typeof _psDate !== 'undefined') _psDate = ds; showPlannerStatus(); }
function tdGoNoComment(i) {
  var w = _tdLast && _tdLast.noComment[i];
  if (!w) return;
  var ps = (_tdLast._planners || {})[w.sid] || {};
  var items = Object.keys(ps).map(function (pid) { return Object.assign({}, ps[pid], { _pid: pid }); })
    .filter(function (p) { return p.date === w.date && (p.type === 'done' ? 'done' : 'plan') === w.type; });
  openPlannerPreview(w.name, w.type === 'done' ? '완료 플래너' : '계획 플래너', items, w.sid);
}
function tdGoRec(i) { var x = _tdLast && _tdLast._recs[i]; if (x) openBM(x[0].cls); }

// ── 주간 요약 (학부모 카톡용 문장. 복사만, 보내지 않는다) ──
function wkOpen(sid) {
  if (!sid || !students[sid]) return;
  tdEnsureDom();
  _wkSid = sid;
  _wkEnd = tdKstYmd(Date.now());
  document.getElementById('wkModal').classList.add('open');
  wkBuild();
}
function wkClose() { document.getElementById('wkModal').classList.remove('open'); }
function wkShift(n) {
  var today = tdKstYmd(Date.now());
  var next = tdAddDays(_wkEnd, n);
  _wkEnd = next > today ? today : next;
  wkBuild();
}
async function wkBuild() {
  var sid = _wkSid, s = students[sid] || {};
  var end = _wkEnd, start = tdAddDays(end, -6);
  document.getElementById('wkTitle').textContent = (s.name || '') + ' 주간 요약';
  document.getElementById('wkRange').textContent = tdMd(start) + ' ~ ' + tdMd(end);
  document.getElementById('wkNext').disabled = end >= tdKstYmd(Date.now());
  var ta = document.getElementById('wkText');
  ta.value = '불러오는 중...';
  try {
    var snaps = await Promise.all([db.ref('smSessions/' + sid).get(), db.ref('smPlanners/' + sid).get()]);
    if (_wkSid !== sid || _wkEnd !== end) return;
    ta.value = wkText(s, snaps[0].val() || {}, snaps[1].val() || {}, start, end);
  } catch (e) { ta.value = '불러오지 못했어요: ' + (e.message || e); }
}
function wkTxt(v) { return v != null && String(v).trim() !== ''; }
function wkHasRec(r) {
  return !!(r && (r.eval != null || wkTxt(r.prog) || wkTxt(r.hwC) || wkTxt(r.cli) || wkTxt(r.comment) || wkTxt(r.special) ||
    r.absent || r.late || wkTxt(r.prevHw) || wkTxt(r.note) || (window.smHasTests && smHasTests(r))));
}
// 학부모 화면(view.html)과 같은 규칙으로 날짜별 대표 기록을 고르고, 같은 항목만 쓴다
function wkText(s, ses, pls, start, end) {
  var GL = { 5: 'A', 4: 'B', 3: 'C', 2: 'D', 1: 'E', 0: 'F' };
  var TY = window.SM_GRADE_TYPES || { cumul: '누적테스트', print: '숙제프린트', book: '교재 숙제' };
  var rec = {};
  Object.keys(ses).forEach(function (k) {
    var r = ses[k];
    if (!r || !r.date || r.date < start || r.date > end || !wkHasRec(r)) return;
    var p = rec[r.date];
    var rc = wkTxt(r.cli), pc = p && wkTxt(p.cli);
    if (!p || (rc && !pc) || (rc === !!pc && (r.upd || 0) > (p.upd || 0))) rec[r.date] = r;
  });
  var days = Object.keys(rec).sort();
  var name = s.name || '';
  var L = [];
  L.push('안녕하세요, ' + name + ' 학생 이번 주(' + tdMd(start) + '~' + tdMd(end) + ') 학습 내용 전해 드립니다.');
  L.push('');
  L.push('■ 수업 ' + days.length + '회');
  if (!days.length) L.push('- 이 기간 수업 기록이 없습니다.');
  days.forEach(function (ds) {
    var r = rec[ds];
    var head = '[' + tdMd(ds) + (r.num ? ' ' + r.num + '회차' : '') + ']';
    if (r.absent) { L.push(head + ' 결석'); return; }
    var ev = r.eval != null && r.eval >= 0 && r.eval <= 5 ? r.eval : null;
    var tags = [];
    if (ev !== null) tags.push('숙제 완성도 ' + GL[ev]);
    if (r.late) tags.push('지각');
    L.push(head + (tags.length ? ' ' + tags.join(' · ') : ''));
    [['진도', r.prog], ['지난 숙제', r.prevHw], ['오늘 숙제', r.hwC], ['클리닉', r.cli], ['숙제 피드백', r.comment]].forEach(function (x) {
      if (wkTxt(x[1])) L.push('- ' + x[0] + ': ' + String(x[1]).trim().replace(/\s*\n\s*/g, ' / '));
    });
    var tests = window.smTestsList ? smTestsList(r.tests) : [];
    tests.forEach(function (g) {
      var t = (TY[g.type] || '시험') + (wkTxt(g.title) ? ' ' + String(g.title).trim() : '');
      var sc = g.absent ? '미응시' : (g.score != null && g.score !== '' ? (window.smScore && smScore(g).both ? smScore(g).text : g.score + (g.total ? '/' + g.total : '') + (g.type === 'cumul' ? '점' : '개')) : '');
      var wr = !g.absent && wkTxt(g.wrong) ? ' (틀린 문제 ' + String(g.wrong).trim() + ')' : '';
      L.push('- ' + t + (sc ? ': ' + sc : '') + wr);
    });
    if (wkTxt(r.note)) L.push('- 전하는 말: ' + String(r.note).trim().replace(/\s*\n\s*/g, ' / '));
    if (wkTxt(r.special)) L.push('- 특이사항: ' + String(r.special).trim().replace(/\s*\n\s*/g, ' / '));
  });
  // 플래너: 날짜별 제출 여부
  var plan = {}, done = {};
  Object.keys(pls).forEach(function (k) {
    var p = pls[k];
    if (!p || !p.date || p.date < start || p.date > end) return;
    if (p.type === 'done') done[p.date] = 1; else plan[p.date] = 1;
  });
  var all = [];
  for (var ds = start; ds <= end; ds = tdAddDays(ds, 1)) all.push(ds);
  L.push('');
  L.push('■ 플래너 (7일)');
  L.push('- 계획 ' + Object.keys(plan).length + '일 · 완료 ' + Object.keys(done).length + '일 제출');
  // 오늘 완료 플래너는 아직 낼 시간이 남아 있어 빼고 센다
  var miss = all.filter(function (d) { return !done[d] && d < tdKstYmd(Date.now() - 4 * 3600000); });
  if (miss.length && miss.length < all.length) L.push('- 완료 플래너 안 낸 날: ' + miss.map(tdMd).join(', '));
  L.push('');
  L.push('감사합니다.');
  return L.join('\n');
}
async function wkCopy() {
  var ta = document.getElementById('wkText');
  try { await navigator.clipboard.writeText(ta.value); }
  catch (e) { ta.select(); document.execCommand('copy'); }
  toast('복사했어요. 카톡에 붙여 넣어 보내 주세요');
}

// ── 개강 날짜: 반마다 정하면 그날부터 플래너·수업 기록이 '오늘 할 일'에 나온다 (smClassDays/{반}/start) ──
function tdOpenStart() {
  var ov = document.getElementById('stModal');
  if (!ov) {
    ov = document.createElement('div');
    ov.className = 'ov'; ov.id = 'stModal';
    ov.innerHTML = '<div class="mb"><div class="mh"><h3>개강 날짜</h3><button class="mc" aria-label="닫기" onclick="tdCloseStart()">✕</button></div>' +
      '<div class="mbd"><div class="wk-hint" style="margin:0 0 12px">개강 날짜부터 플래너와 수업 기록이 오늘 할 일에 나와요. 비워 두면 늘 나와요.</div>' +
      '<div style="display:flex;align-items:center;gap:8px;margin-bottom:12px"><input class="inp" type="date" id="stAll" aria-label="모든 반의 개강 날짜" style="margin-bottom:0"><button class="btn-sm bo" style="white-space:nowrap" onclick="tdStartAll()">모든 반에 넣기</button></div>' +
      '<div id="stList"></div></div>' +
      '<div class="mf"><button class="btn-cn" onclick="tdCloseStart()">취소</button><button class="btn-sv" id="stSave" onclick="tdSaveStart()">저장</button></div></div>';
    ov.addEventListener('click', function (e) { if (e.target === ov) tdCloseStart(); });
    document.body.appendChild(ov);
  }
  var set = {};
  Object.keys(students || {}).forEach(function (k) { if (students[k]) set[students[k].cls || '미지정'] = 1; });
  document.getElementById('stAll').value = '';
  document.getElementById('stList').innerHTML = Object.keys(set).sort(function (a, b) { return a.localeCompare(b, 'ko'); }).map(function (c) {
    return '<label style="display:flex;align-items:center;gap:10px;padding:6px 0;font-size:13px;color:#3D3860"><span style="flex:1;min-width:0">' + tdEsc(c) + '</span>' +
      '<input class="inp stIn" type="date" data-cls="' + tdEsc(c) + '" value="' + tdEsc(classStarts[c] || '') + '" style="margin-bottom:0;width:160px;flex:none"></label>';
  }).join('') || '<div class="td-empty">아직 반이 없어요</div>';
  ov.classList.add('open');
}
function tdCloseStart() { var ov = document.getElementById('stModal'); if (ov) ov.classList.remove('open'); }
function tdStartAll() {
  var v = document.getElementById('stAll').value;
  if (!v) { toast('날짜를 먼저 골라 주세요'); return; }
  document.querySelectorAll('#stList .stIn').forEach(function (i) { i.value = v; });
}
async function tdSaveStart() {
  var btn = document.getElementById('stSave'), up = {}, n = 0;
  document.querySelectorAll('#stList .stIn').forEach(function (i) {
    var c = i.getAttribute('data-cls'), k = 'smClassDays/' + clsKey(c) + '/';
    if (i.value === (classStarts[c] || '')) return;       // 바꾼 반만 적는다. 요일·시간은 건드리지 않는다
    n++;
    up[k + 'start'] = i.value || null;
    up[k + 'cls'] = i.value || classDays[c] || classTimes[c] ? c : null;
    up[k + 'upd'] = i.value || classDays[c] || classTimes[c] ? Date.now() : null;
  });
  if (!n) { tdCloseStart(); return; }
  btn.disabled = true;
  try { await db.ref().update(up); toast(n + '개 반의 개강 날짜를 저장했어요'); tdCloseStart(); tdLoad(); }
  catch (e) { toast('저장 실패: ' + (e.message || e)); }
  btn.disabled = false;
}

// 로그인하면 첫 화면을 '오늘 할 일'로, 사이드바 선택 표시도 맞춘다
(function () {
  var _show = window.showApp;
  if (typeof _show === 'function') {
    window.showApp = function () {
      _show.apply(this, arguments);
      tdEnsureDom();
      showTodayView();
    };
  }
  var _rs = window.renderSidebar;
  if (typeof _rs === 'function') {
    window.renderSidebar = function () {
      _rs.apply(this, arguments);
      var it = document.getElementById('sbToday');
      if (it) it.className = 'sb-consult' + (mode === 'today' ? ' on' : '');
      if (_tdLast) tdBadge();
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tdEnsureDom);
  else tdEnsureDom();
})();

/* admin-answers.js — 관리자: 빠른답안·해설지 올리기와 공개 시각
   smAnsFiles/{fid} = { title, kind: quick|sol, cls, openAt, name, size, type, createdAt, updAt }  (관리자만 씀)
   파일 자체는 로그인 서버(Cloudflare Worker)의 KV에 둔다. 학생은 공개 시각이 지나야 서버에서 받을 수 있다.
   admin.html의 db, students, mode, uid_, renderSidebar, closeSidebar, toast를 그대로 쓴다. */
var ansFiles = {}, _ansEditFid = null, _ansKind = 'quick', _ansListening = false, _ansBusy = false;
var ANS_KINDS = { quick: '빠른답안', sol: '해설지' };
var ANS_MAX = 24 * 1024 * 1024;

function ansEsc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function ansPad(n) { return String(n).padStart(2, '0'); }
function ansWhen(ms) {
  var d = new Date(ms), W = ['일', '월', '화', '수', '목', '금', '토'];
  return (d.getMonth() + 1) + '/' + d.getDate() + ' (' + W[d.getDay()] + ') ' + ansPad(d.getHours()) + ':' + ansPad(d.getMinutes());
}
function ansLocalInput(ms) {
  var d = new Date(ms);
  return d.getFullYear() + '-' + ansPad(d.getMonth() + 1) + '-' + ansPad(d.getDate()) + 'T' + ansPad(d.getHours()) + ':' + ansPad(d.getMinutes());
}
function ansSize(b) { b = Number(b) || 0; return b >= 1048576 ? (b / 1048576).toFixed(1) + 'MB' : (b > 0 ? Math.max(1, Math.round(b / 1024)) : 0) + 'KB'; }
function ansClasses() {
  var set = {};
  Object.values(students || {}).forEach(function (s) { if (s && s.cls) set[s.cls] = 1; });
  return Object.keys(set).sort(function (a, b) { return a.localeCompare(b, 'ko'); });
}

function ansEnsureDom() {
  if (document.getElementById('ansModal')) return;
  var st = document.createElement('style');
  st.textContent =
    '.ans-badge{font-size:12px;font-weight:700;border-radius:6px;padding:2px 7px;margin-right:6px}' +
    '.ans-b-quick{background:#EAF6F1;color:#2A6352}.ans-b-sol{background:#EEEBFA;color:#5B4FA8}' +
    '.ans-meta{font-size:12px;color:#5F5B85;margin-top:4px}' +
    '.ans-open{color:#2A6352;font-weight:700}.ans-wait{color:#9A5F1F;font-weight:700}' +
    '.ans-hint{font-size:12px;color:#5F5B85;background:#F7F5FE;border-radius:10px;padding:8px 10px;margin:0 0 12px;line-height:1.6}' +
    '.ans-quick-row{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}';
  document.head.appendChild(st);
  var ov = document.createElement('div');
  ov.className = 'ov'; ov.id = 'ansModal';
  ov.innerHTML =
    '<div class="mb wide"><div class="mh"><h3 id="ansFormTitle">빠른답안·해설지 올리기</h3><button class="mc" onclick="ansCloseForm()">✕</button></div>' +
    '<div class="mbd">' +
    '<div class="fg"><label class="fl">종류</label><div id="ansKindChips" style="display:flex;gap:6px"></div></div>' +
    '<div class="fg"><label class="fl">제목 *</label><input class="inp" id="ansTitle" type="text" placeholder="예: 누적테스트 3회 빠른답안"></div>' +
    '<div class="fg"><label class="fl">대상 반</label><select class="inp" id="ansCls"></select></div>' +
    '<div class="fg" id="ansHowBox"><label class="fl">여는 방법</label><div id="ansHowChips" style="display:flex;gap:6px"></div></div>' +
    '<div class="fg" id="ansNeedBox"><label class="fl">어느 숙제를 내면 열까요? *</label><div style="display:flex;gap:6px"><select class="inp" id="ansUnit" aria-label="단원"></select><select class="inp" id="ansLv" aria-label="숙제 종류">' +
    '<option value="Core">Core</option><option value="Plus">Plus</option><option value="Max">Max</option><option value="">프린트 아무 것이나</option><option value="교재">교재 숙제</option></select></div>' +
    '<div class="ans-hint" style="margin:8px 0 0">문항의 절반 넘게 답을 쓴 숙제가 채점되면, 그 학생에게만 바로 열려요.</div></div>' +
    '<div class="fg" id="ansTimeBox"><label class="fl">공개 시각 *</label><input class="inp" id="ansOpenAt" type="datetime-local">' +
    '<div class="ans-quick-row">' +
    '<button type="button" class="bm-class-chip" onclick="ansSetOpen(0)">지금 바로</button>' +
    '<button type="button" class="bm-class-chip" onclick="ansSetOpen(1)">오늘 22:00</button>' +
    '<button type="button" class="bm-class-chip" onclick="ansSetOpen(2)">내일 22:00</button></div></div>' +
    '<div class="fg"><label class="fl" id="ansFileLabel">파일 * (PDF·사진, 24MB까지)</label><input class="inp" id="ansFile" type="file" accept=".pdf,application/pdf,image/png,image/jpeg,image/webp"></div>' +
    '<div class="ans-hint" id="ansFormInfo" style="display:none"></div>' +
    '</div><div class="mf"><button class="btn-cn" onclick="ansCloseForm()">취소</button><button class="btn-sv" id="ansSaveBtn" onclick="ansSave()">저장</button></div></div>';
  ov.addEventListener('click', function (e) { if (e.target === ov && !_ansBusy) ansCloseForm(); });
  document.body.appendChild(ov);
}

function showAnsMgr() {
  if (typeof closeSidebar === 'function') closeSidebar();
  mode = 'ans'; uid_ = null;
  ansEnsureDom();
  smShowPanel('ansMgr');
  renderSidebar();
  if (!_ansListening) {
    _ansListening = true;
    db.ref('smAnsFiles').on('value', function (s) {
      ansFiles = s.val() || {};
      if (mode === 'ans') ansRenderList();
    });
  }
  ansRenderList();
}

function ansRenderList() {
  var el = document.getElementById('ansMgr');
  if (!el) return;
  var now = Date.now();
  var arr = Object.entries(ansFiles).filter(function (e) { return e[1]; })
    .sort(function (a, b) { return Math.abs((a[1].openAt || 0) - now) - Math.abs((b[1].openAt || 0) - now) || String(a[1].title).localeCompare(String(b[1].title), 'ko'); });   // 공개 시각이 지금과 가까운 것부터
  var used = arr.reduce(function (t, e) { return t + (Number(e[1].size) || 0); }, 0);
  var h = '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">' +
    '<div style="font-size:16px;font-weight:700">빠른답안·해설지</div>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end"><button class="btn-cn" onclick="ansBulkOpen()">폴더째 올리기</button>' +
    '<button class="btn-sv" onclick="ansOpenForm()">+ 파일 올리기</button></div></div>' +
    '<div class="ans-hint">학생 \'숙제\' 탭에 제목과 공개 시각이 보이고, 공개 시각이 지나야 열기·받기가 돼요. 공개 전에는 서버가 파일을 내주지 않아요.<br>' +
    '저장 사용량 ' + ansSize(used) + ' / 약 1,000MB · 한 파일 24MB까지</div>';
  if (!arr.length) h += '<p class="etbl">아직 올린 파일이 없습니다</p>';
  arr.forEach(function (e) {
    var fid = e[0], f = e[1];
    var open = (f.openAt || 0) <= now;
    var meta = [f.cls ? '반: ' + ansEsc(f.cls) : '전체 학생',
      f.need ? '<span class="ans-open">' + ansEsc(ansNeedText(f.need)) + '</span>' : open ? '<span class="ans-open">공개됨</span> (' + ansWhen(f.openAt) + ')' : '<span class="ans-wait">' + ansWhen(f.openAt) + ' 공개</span>',
      ansEsc(f.name || '') + (f.size ? ' · ' + ansSize(f.size) : '')];
    h += '<div class="cl-card"><div class="cl-card-head"><span class="cl-card-title"><span class="ans-badge ans-b-' + (f.kind === 'sol' ? 'sol' : 'quick') + '">' +
      ANS_KINDS[f.kind === 'sol' ? 'sol' : 'quick'] + '</span>' + ansEsc(f.title) + '</span>' +
      '<div style="display:flex;gap:8px;align-items:center">' +
      '<button class="lnk le" onclick="ansView(\'' + fid + '\')">보기</button>' +
      '<button class="lnk le" onclick="ansOpenForm(\'' + fid + '\')">수정</button>' +
      '<button class="lnk ld" onclick="ansDelete(\'' + fid + '\')">삭제</button></div></div>' +
      '<div class="ans-meta">' + meta.join(' · ') + '</div></div>';
  });
  el.innerHTML = h;
}

function ansSetKind(k) {
  _ansKind = k;
  document.getElementById('ansKindChips').innerHTML = Object.entries(ANS_KINDS).map(function (c) {
    return '<button type="button" class="bm-class-chip' + (c[0] === k ? ' sel' : '') + '" onclick="ansSetKind(\'' + c[0] + '\')">' + c[1] + '</button>';
  }).join('');
}
// 여는 방법: 공개 시각 또는 숙제를 낸 학생에게만 (need: '단원|종류', 서버 새 코드에만 있는 기능이라 없으면 고르는 칸을 숨긴다)
var _ansHow = 'time';
function ansSetHow(k) {
  _ansHow = k;
  document.getElementById('ansHowChips').innerHTML = [['time', '정한 시각에'], ['need', '숙제를 낸 학생에게만']].map(function (c) {
    return '<button type="button" class="bm-class-chip' + (c[0] === k ? ' sel' : '') + '" aria-pressed="' + (c[0] === k) + '" onclick="ansSetHow(\'' + c[0] + '\')">' + c[1] + '</button>';
  }).join('');
  document.getElementById('ansHowBox').style.display = k === 'need' || (typeof _scHw !== 'undefined' && _scHw) ? '' : 'none';
  document.getElementById('ansNeedBox').style.display = k === 'need' ? '' : 'none';
  document.getElementById('ansTimeBox').style.display = k === 'need' ? 'none' : '';
}
function ansNeedText(n) { var p = String(n).split('|'); return p[0] + '단원 ' + (p[1] === '교재' ? '교재' : p[1] || '프린트') + ' 숙제를 낸 학생에게만'; }
function ansSetOpen(which) {
  var d = new Date();
  if (which === 0) { d.setSeconds(0, 0); }
  else { if (which === 2) d.setDate(d.getDate() + 1); d.setHours(22, 0, 0, 0); }
  document.getElementById('ansOpenAt').value = ansLocalInput(d.getTime());
}

function ansOpenForm(fid) {
  ansEnsureDom();
  _ansEditFid = fid || null;
  var f = (fid && ansFiles[fid]) || {};
  document.getElementById('ansFormTitle').textContent = fid ? '빠른답안·해설지 수정' : '빠른답안·해설지 올리기';
  ansSetKind(f.kind === 'sol' ? 'sol' : 'quick');
  document.getElementById('ansTitle').value = f.title || '';
  var sel = document.getElementById('ansCls');
  var cls = ansClasses();
  if (f.cls && cls.indexOf(f.cls) < 0) cls.push(f.cls);
  sel.innerHTML = '<option value="">전체 학생</option>' + cls.map(function (c) { return '<option value="' + ansEsc(c) + '">' + ansEsc(c) + '</option>'; }).join('');
  sel.value = f.cls || '';
  var nd = String(f.need || '').split('|'), us = '<option value="">단원</option>';
  for (var u = 1; u <= 15; u++) us += '<option value="' + ansPad(u) + '">' + ansPad(u) + '단원</option>';
  document.getElementById('ansUnit').innerHTML = us; document.getElementById('ansUnit').value = nd[0];
  document.getElementById('ansLv').value = f.need ? nd[1] || '' : 'Core';
  ansSetHow(f.need ? 'need' : 'time');
  if (f.openAt) document.getElementById('ansOpenAt').value = ansLocalInput(f.openAt); else ansSetOpen(1);
  document.getElementById('ansFile').value = '';
  document.getElementById('ansFileLabel').textContent = fid ? '파일 바꾸기 (그대로 두려면 비워 두세요)' : '파일 * (PDF·사진, 24MB까지)';
  var info = document.getElementById('ansFormInfo');
  if (fid && f.name) { info.style.display = ''; info.textContent = '지금 파일: ' + f.name + (f.size ? ' (' + ansSize(f.size) + ')' : ''); }
  else { info.style.display = 'none'; info.textContent = ''; }
  document.getElementById('ansSaveBtn').disabled = false;
  document.getElementById('ansSaveBtn').textContent = '저장';
  document.getElementById('ansModal').classList.add('open');
  setTimeout(function () { document.getElementById('ansTitle').focus(); }, 50);
}
function ansCloseForm() { if (_ansBusy) return; var m = document.getElementById('ansModal'); if (m) m.classList.remove('open'); }

async function ansSave() {
  if (_ansBusy) return;
  var title = document.getElementById('ansTitle').value.trim();
  var openRaw = document.getElementById('ansOpenAt').value;
  var openAt = openRaw ? new Date(openRaw).getTime() : NaN, need = null;
  if (_ansHow === 'need') { var un = document.getElementById('ansUnit').value; need = un ? un + '|' + document.getElementById('ansLv').value : ''; openAt = Date.now(); }
  var fileInp = document.getElementById('ansFile');
  var file = fileInp.files && fileInp.files[0];
  if (!title) { alert('제목을 입력하세요'); return; }
  if (need === '') { alert('몇 단원 숙제인지 골라 주세요'); return; }
  if (!(openAt > 0)) { alert('공개 시각을 정해 주세요'); return; }
  if (!_ansEditFid && !file) { alert('올릴 파일을 고르세요'); return; }
  if (file && file.size > ANS_MAX) { alert('파일이 너무 커요 (24MB까지). PDF를 나누거나 줄여서 올려 주세요.'); return; }
  if (file && !file.size) { alert('빈 파일이에요'); return; }
  var cls = document.getElementById('ansCls').value || null;
  var fid = _ansEditFid || db.ref('smAnsFiles').push().key;
  var meta = { title: title, kind: _ansKind, cls: cls, openAt: openAt, need: need, updAt: Date.now() };
  var btn = document.getElementById('ansSaveBtn');
  _ansBusy = true; btn.disabled = true; btn.textContent = file ? '올리는 중…' : '저장 중…';
  try {
    if (file) {
      var up = await smWorkerJson('/ans/put?fid=' + encodeURIComponent(fid), file, {
        'Content-Type': file.type || 'application/octet-stream',
        'X-File-Name': encodeURIComponent(file.name || 'file')
      });
      meta.name = file.name || 'file';
      meta.size = up.size || file.size;
      meta.type = file.type || '';
    }
    if (_ansEditFid) {
      await db.ref('smAnsFiles/' + fid).update(meta);
    } else {
      meta.createdAt = Date.now();
      try { await db.ref('smAnsFiles/' + fid).set(meta); }
      catch (e) { try { await smWorkerJson('/ans/del?fid=' + encodeURIComponent(fid)); } catch (e2) {} throw e; }
    }
    _ansBusy = false;
    ansCloseForm();
    if (typeof toast === 'function') toast(file ? '올렸습니다' : '저장했습니다');
  } catch (e) {
    alert('저장하지 못했어요: ' + (e && e.message || e));
  } finally {
    _ansBusy = false; btn.disabled = false; btn.textContent = '저장';
  }
}

async function ansDelete(fid) {
  var f = ansFiles[fid] || {};
  if (!confirm('"' + (f.title || '') + '" 파일을 지울까요? 학생 화면에서도 사라지고 되돌릴 수 없어요.')) return;
  try {
    await smWorkerJson('/ans/del?fid=' + encodeURIComponent(fid));
    await db.ref('smAnsFiles/' + fid).remove();
    if (typeof toast === 'function') toast('지웠습니다');
  } catch (e) {
    alert('지우지 못했어요: ' + (e && e.message || e));
  }
}

// 관리자는 공개 전에도 볼 수 있다
async function ansView(fid) {
  var w = window.open('', '_blank');
  try {
    var res = await smWorkerFetch('/ans/get?fid=' + encodeURIComponent(fid));
    if (!res.ok) { var d = null; try { d = await res.json(); } catch (e) {} throw new Error((d && d.error) || '파일을 받지 못했어요'); }
    var _b = await res.blob();
    if (!/^(application\/pdf|image\/(png|jpe?g|webp|gif))/.test(_b.type || '')) { if (w) { try { w.close(); } catch (e) {} } var _a = document.createElement('a'); _a.href = URL.createObjectURL(_b); _a.download = 'answer'; document.body.appendChild(_a); _a.click(); _a.remove(); return; }
    var url = URL.createObjectURL(_b);
    if (w) { try { w.opener = null; } catch (e) {} w.location.href = url; } else location.href = url;
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  } catch (e) {
    if (w) w.close();
    alert(e && e.message || e);
  }
}

/* ── 폴더째 올리기 ──
   폴더 안 '등록목록.json' = [{ fid, title, kind, file, openAt, need? }] 에 적힌 대로 제목·종류·공개 시각을 붙여 한 번에 올린다.
   fid 가 정해져 있어 같은 폴더를 다시 올리면 새로 늘지 않고 바뀐다. 이미 똑같이 올라간 것은 건너뛴다(중간에 끊겨도 이어서). */
var _ansBulk = null;
function ansBulkOpen() {
  ansEnsureDom();
  if (!document.getElementById('ansBulkModal')) {
    var ov = document.createElement('div');
    ov.className = 'ov'; ov.id = 'ansBulkModal';
    ov.innerHTML = '<div class="mb wide"><div class="mh"><h3>답지 폴더째 올리기</h3><button class="mc" aria-label="닫기" onclick="ansBulkClose()">✕</button></div><div class="mbd">' +
      '<div class="fg"><label class="fl" for="ansBulkDir">답지 폴더</label><input class="inp" id="ansBulkDir" type="file" webkitdirectory multiple onchange="ansBulkPick(this.files)"></div>' +
      '<div class="fg"><label class="fl" for="ansBulkCls">대상 반 *</label><select class="inp" id="ansBulkCls"></select></div>' +
      '<div class="ans-hint" id="ansBulkInfo" role="status"></div></div>' +
      '<div class="mf"><button class="btn-cn" onclick="ansBulkClose()">닫기</button><button class="btn-sv" id="ansBulkBtn" onclick="ansBulkRun()" disabled>올리기</button></div></div>';
    document.body.appendChild(ov);
  }
  _ansBulk = null;
  document.getElementById('ansBulkDir').value = '';
  document.getElementById('ansBulkCls').innerHTML = '<option value="">반을 골라 주세요</option>' + ansClasses().map(function (c) { return '<option value="' + ansEsc(c) + '">' + ansEsc(c) + '</option>'; }).join('');
  document.getElementById('ansBulkInfo').textContent = '폴더를 고르면 등록목록에 적힌 제목과 공개 시각대로 올려요. 공개 시각 전에는 학생이 열 수 없어요.';
  document.getElementById('ansBulkBtn').disabled = true;
  document.getElementById('ansBulkModal').classList.add('open');
}
function ansBulkClose() { if (_ansBusy) return; document.getElementById('ansBulkModal').classList.remove('open'); }
async function ansBulkPick(files) {
  var info = document.getElementById('ansBulkInfo'), btn = document.getElementById('ansBulkBtn'), by = {};
  _ansBulk = null; btn.disabled = true;
  Array.prototype.forEach.call(files || [], function (f) { by[f.name.normalize('NFC')] = f; });
  try {
    if (!by['등록목록.json']) throw new Error('이 폴더에 등록목록.json 이 없어요. 폴더를 다시 골라 주세요');
    var list = JSON.parse(await by['등록목록.json'].text()), bad = [], seen = {};
    list.forEach(function (x) {
      x.f = by[String(x.file).split('/').pop().normalize('NFC')];
      if (!x.f || !x.f.size || x.f.size > ANS_MAX || !/^[A-Za-z0-9_-]{1,64}$/.test(x.fid) || seen[x.fid] || !x.title || !ANS_KINDS[x.kind] || !(x.openAt > 0) || x.need && !/^\d{2}\|(Core|Plus|Max|교재)?$/.test(x.need)) bad.push(x.title || x.file);
      seen[x.fid] = 1;
    });
    if (!list.length || bad.length) throw new Error('올릴 수 없는 항목이 있어요: ' + bad.slice(0, 5).join(', '));
    var t = list.filter(function (x) { return !x.need; }).map(function (x) { return x.openAt; }), nd = list.length - t.length;
    info.textContent = list.length + '개 준비됐어요.' + (t.length ? ' 정한 시각에 여는 것 ' + t.length + '개 (' + ansWhen(Math.min.apply(null, t)) + '부터 ' + ansWhen(Math.max.apply(null, t)) + '까지).' : '') + (nd ? ' 그 숙제를 낸 학생에게만 여는 것 ' + nd + '개.' : '');
    _ansBulk = list; btn.disabled = false;
  } catch (e) { info.textContent = e && e.message || String(e); }
}
async function ansBulkRun() {
  if (_ansBusy || !_ansBulk) return;
  var cls = document.getElementById('ansBulkCls').value, info = document.getElementById('ansBulkInfo'), btn = document.getElementById('ansBulkBtn');
  if (!cls) { alert('대상 반을 골라 주세요'); return; }
  _ansBusy = true; btn.disabled = true;
  var list = _ansBulk, i = 0, ok = 0, skip = 0, fail = [];
  async function one(x) {
    var old = ansFiles[x.fid] || {};
    if (old.size === x.f.size && old.mod === x.f.lastModified && old.cls === cls && old.openAt === x.openAt && old.title === x.title && old.kind === x.kind && (old.need || '') === (x.need || '')) { skip++; return; }
    var up = await smWorkerJson('/ans/put?fid=' + encodeURIComponent(x.fid), x.f, { 'Content-Type': 'application/pdf', 'X-File-Name': encodeURIComponent(x.f.name) });
    await db.ref('smAnsFiles/' + x.fid).update({ title: x.title, kind: x.kind, cls: cls, openAt: x.openAt, need: x.need || null, name: x.f.name, size: up.size || x.f.size, mod: x.f.lastModified, type: 'application/pdf', createdAt: old.createdAt || Date.now(), updAt: Date.now() });
    ok++;
  }
  async function lane() {
    while (i < list.length) {
      var x = list[i++];
      try { await one(x); } catch (e) { fail.push(x.title + ' (' + (e && e.message || e) + ')'); }
      info.textContent = '올리는 중 ' + (ok + skip + fail.length) + ' / ' + list.length;
    }
  }
  await Promise.all([lane(), lane(), lane()]);
  _ansBusy = false; btn.disabled = false;
  info.textContent = ok + '개를 올렸어요.' + (skip ? ' 이미 올라간 ' + skip + '개는 건너뛰었어요.' : '') + (fail.length ? ' 못 올린 ' + fail.length + '개: ' + fail.slice(0, 5).join(', ') + '. 올리기를 다시 누르면 남은 것만 올려요.' : '');
}

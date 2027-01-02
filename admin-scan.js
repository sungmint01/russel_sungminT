/* admin-scan.js — '스캔 채점' 메뉴
   조교가 조교 화면에서 올린 스캔을 노트북이 채점해 올린 결과를 본다.
   채점 PDF와 업로드 엑셀(결과입력 양식)을 받을 수 있다. 엑셀은 관리자만 받을 수 있다.
   채점이 끝난 결과는 관리자 화면이 열려 있는 동안 저절로 수업 기록과 진단지에 들어간다(scAuto, 성민 결정 12/28).
   화면이 닫혀 있으면 채점 PC(scan_worker.py register)가 이 사이트의 admin-xlsx-import.js·sm-diag.js·sm-grades.js 사본으로 계산해 넣는다.
   그 세 파일을 고치면 채점 PC의 '기록넣기/site' 사본도 같이 바꾼다.
   O·X(정오)는 조교 화면처럼 여기서도 고친다('정오 고치기', scMk*). 저장하면 채점 PC가 다시 채점하고 기록도 새 점수로 바뀐다.
   정오 확인이 남은 채점은 넣지 않는다. 이미 넣은 채점은 '확인·고치기'로 열어 원인·피드백을 고쳐 다시 저장한다(xlsFromScan 창).
   넣은 채점은 smScanReg/{채점 번호} = { d: 채점 끝난 때, s: 'ok'|'hold', t } 에 적어 다른 기기에서 두 번 넣지 않는다.
   파일은 로그인 서버(Cloudflare Worker)의 KV에 있고 POST /scan/list, /scan/file/<id>/<pdf|xlsx|scan> 로 받는다.
   admin.html의 mode, uid_, smShowPanel, SM_PANELS, renderSidebar, closeSidebar,
   sm-auth.js의 smWorkerJson·smWorkerFetch를 그대로 쓴다. admin.html에는 이 파일을 불러오는 줄만 있다. */
var _scJobs = null, _scBusy = false, _scErr = '', _scKeep = 7, _scSrv = false;   // _scSrv: 서버와 채점 PC가 기록에 넣어 준다 (화면이 닫혀 있어도)

var SC_ST = { uploaded: '처리 기다림', grading: '채점 중', done: '채점완료', failed: '다시 필요', check: '정오 확인 전', regrade: '다시 채점 중' };

function scEsc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function scWhen(ms) { if (!ms) return ''; var d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

// 기록에 넣은 채점 { 채점 번호: 채점이 끝난 때 }. 다시 채점되면 끝난 때가 달라져 다시 '안 넣음'이 된다
function scRegMap() { try { return JSON.parse(localStorage.getItem('smScanReg') || '{}') || {}; } catch (e) { return {}; } }
var _scHold = {};   // 자동으로 못 넣어 사람이 봐야 하는 채점 { 채점 번호: 채점 끝난 때 }
function scRegDone(list, local) {
  var m = scRegMap(), lim = Date.now() - 30 * 86400000;
  Object.keys(m).forEach(function (k) { if (m[k] < lim) delete m[k]; });
  var up = {};
  list.forEach(function (x) { if (m[x.id] !== x.at && x.at) up[x.id] = { d: x.at, s: 'ok', t: Date.now() }; m[x.id] = x.at || Date.now(); delete _scHold[x.id]; });
  try { localStorage.setItem('smScanReg', JSON.stringify(m)); } catch (e) {}
  if (!local && Object.keys(up).length) db.ref('smScanReg').update(up).catch(function (e) { console.error('scan reg mark', e); });
}
// 지금 등록돼 있는 학생인지. 지워진 학생의 옛 결과는 넣을 곳이 없어 단추에서 뺀다
function scKnown(x) { return typeof students !== 'undefined' && !!students && !!students[x.sid]; }
function scReady(x) { return !x.whole && x.status === 'done' && !!x.hasXlsx && scKnown(x); }
function scIsReg(x, m) { return scReady(x) && !!x.doneAt && (m || scRegMap())[x.id] === x.doneAt; }

var _scRegBusy = '';

/* ── 채점이 끝나면 저절로 기록에 넣기 ── */
var _scTry = {};
// 같은 반에서 아직 채점 중인 것이 있으면 기다렸다가 한 번에 넣는다 (반 평균을 한 번만 계산하려고. 55명 반은 한 시간이 넘을 수 있어 세 시간까지 기다린다)
function scClsBusy(cls) {
  return (_scJobs || []).some(function (x) { return x.cls === cls && !x.photo && /^(uploaded|grading|regrade)$/.test(x.status) && Date.now() - x.upAt < 3 * 3600000; });
}
function scAutoList() {
  var m = scRegMap(), busy = {};
  return (_scJobs || []).filter(function (x) {
    if (!scReady(x) || !x.doneAt || scIsReg(x, m) || _scHold[x.id] === x.doneAt || (_scTry[x.id + x.doneAt] || 0) >= 3) return false;
    if (busy[x.cls] == null) busy[x.cls] = scClsBusy(x.cls);
    return !busy[x.cls];
  });
}
async function scAuto() {
  if (_scRegBusy || !window.xlsAutoScan || window.xlsSheetOpen() || mode === 'xls' || !scAutoList().length) return;
  var ref = db.ref('smScanReg'), me = Math.random().toString(36).slice(2), got = false, n = 0;
  var off = window.smDbOff && smDbOff();   // 화면을 숨겨 둬서 끊어 놓은 연결은 넣는 동안만 잇는다
  _scRegBusy = '채점이 끝난 결과를 기록에 넣고 있어요';
  if (mode === 'scan') scRender();
  try {
    if (off) db.goOnline();
    // 다른 기기·다른 탭과 동시에 넣지 않게 자리를 잡는다 (5분 지난 자리는 멈춘 것으로 본다)
    var tx = await ref.child('_lock').transaction(function (c) { return c && Date.now() - c.t < 300000 ? undefined : { t: Date.now(), id: me }; });
    if (!tx.committed) return;
    got = true;
    var led = (await ref.get()).val() || {}, seen = [], up = {};
    Object.keys(led).forEach(function (k) {
      var v = led[k];
      if (k === '_lock') return;
      if (Date.now() - v.t > 10 * 86400000) up[k] = null;
      else if (v.s === 'hold') _scHold[k] = v.d; else seen.push({ id: k, at: v.d });
    });
    if (seen.length) scRegDone(seen, true);
    var by = {};
    scAutoList().forEach(function (x) { (by[x.cls] = by[x.cls] || []).push(x); });
    for (var c in by) {
      var list = [], q = by[c].slice();
      var work = async function () {
        for (var x; (x = q.shift());) {
          var k = x.id + x.doneAt; _scTry[k] = (_scTry[k] || 0) + 1;
          try {
            var res = await smWorkerFetch('/scan/file/' + encodeURIComponent(x.id) + '/xlsx');
            if (!res.ok) throw new Error('HTTP ' + res.status);
            list.push({ id: x.id, sid: x.sid, stu: x.stu, at: x.doneAt, up: x.upAt, buf: await res.arrayBuffer() });
          } catch (e) { console.error('scan auto', x.id, e); }
        }
      };
      await Promise.all([work(), work(), work(), work()]);
      if (!list.length) continue;
      list.sort(function (a, b) { return b.up - a.up; });   // 같은 시험이 두 번 있으면 나중에 올린 것이 먼저
      var r = await window.xlsAutoScan(list);
      if (!r) break;
      var at = {}; list.forEach(function (x) { at[x.id] = x.at; });
      if (r.ok.length) scRegDone(r.ok.map(function (id) { return { id: id, at: at[id] }; }));
      r.hold.forEach(function (id) { _scHold[id] = at[id]; up[id] = { d: at[id], s: 'hold', t: Date.now() }; });
      n += r.n;
    }
    if (Object.keys(up).length) await ref.update(up);
  } catch (e) { console.error('scan auto', e); }
  finally {
    if (got) { try { await ref.child('_lock').remove(); } catch (e) {} }
    if (off && document.hidden && window.smDbOff()) db.goOffline();
    _scRegBusy = '';
    if (mode === 'scan') scRender();
    if (n && typeof toast === 'function') toast('스캔 채점 ' + n + '명을 수업 기록에 넣었어요');
  }
}
// 화면이 열려 있는 동안 새로 끝난 채점이 있는지 본다 (채점 중인 것이 있으면 1분, 없으면 2분마다)
var _scTimer = null;
function scPoll() {
  clearTimeout(_scTimer);
  var live = (_scJobs || []).some(function (x) { return /^(uploaded|grading|regrade)$/.test(x.status); });
  _scTimer = setTimeout(async function () { try { await scLoad(true); } catch (e) {} scPoll(); }, live ? 60000 : 120000);
}
// ids: 넣을 채점 번호들. 엑셀을 받아 불러오기 표에 띄운다
async function scRegister(ids, title, next) {
  if (_scRegBusy) return;
  var jobs = (_scJobs || []).filter(function (x) { return ids.indexOf(x.id) >= 0 && scReady(x); });
  if (!jobs.length) return;
  window.xlsSheetWait('불러오는 중…');
  var got = {}, bad = [], n = 0, q = jobs.slice();
  var step = function () { _scRegBusy = '불러오는 중… ' + n + '/' + jobs.length; if (window.xlsSheetOpen()) window.xlsSheetWait(_scRegBusy); if (mode === 'scan') scRender(); };
  step();
  var work = async function () {
    for (var x; (x = q.shift());) {
      try {
        var res = await smWorkerFetch('/scan/file/' + encodeURIComponent(x.id) + '/xlsx');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        got[x.id] = await res.arrayBuffer();
      } catch (e) { console.error('scan reg', x.id, e); bad.push(x.stu || '?'); }
      n++; step();
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  _scRegBusy = '';
  if (mode !== 'scan' || !window.xlsSheetOpen()) { if (mode === 'scan') scRender(); return; }   // 그사이 창을 닫았거나 다른 화면으로 갔으면 띄우지 않는다
  scRender();
  if (bad.length) alert('결과를 못 받은 학생이 있어요: ' + bad.join(', ') + '\n다시 눌러 주세요.');
  var list = jobs.filter(function (x) { return got[x.id]; }).map(function (x) { return { id: x.id, sid: x.sid, stu: x.stu, at: x.doneAt, up: x.upAt, buf: got[x.id] }; });
  if (list.length) await window.xlsFromScan(list, title, { next: next || null, done: function () { if (mode === 'scan') scRender(); } });
  else window.xlsSheetClose(true);
}
function scRegCls(i) { var g = scGroups()[i]; if (g) return scRegister(g.ids, g.cls + ' 스캔 채점 결과 ' + g.ids.length + '명'); }
function scRegOne(id) { var x = (_scJobs || []).filter(function (y) { return y.id === id; })[0]; if (x) return scRegister([id], x.stu + (x.cls ? ' · ' + x.cls : ''), scNext(x)); }
// 목록에서 이 학생 다음으로 아직 안 넣은 학생 (같은 반부터, 끝까지 가면 처음부터)
function scNext(x) {
  var m = scRegMap(), js = _scJobs || [], i = js.indexOf(x), q = js.slice(i + 1).concat(js.slice(0, i)).filter(function (y) { return scReady(y) && !scIsReg(y, m); });
  var n = q.filter(function (y) { return y.cls === x.cls; })[0] || q[0];
  return n ? { name: n.stu || '?', go: function () { scRegOne(n.id); } } : null;
}
// 아직 기록에 안 넣은 채점을 반별로 묶는다 (명수는 학생 기준)
function scGroups() {
  var m = scRegMap(), by = {}, out = [];
  (_scJobs || []).forEach(function (x) {
    if (!scReady(x) || scIsReg(x, m)) return;
    var c = x.cls || '미지정';
    if (!by[c]) out.push(by[c] = { cls: c, ids: [], stu: {} });
    by[c].ids.push(x.id); by[c].stu[x.sid || x.id] = 1;
  });
  return out;
}
// 같은 날 다시 올려서 필요 없어진 채점인지 (조교 화면 liveJobs 와 같은 기준)
function scKind(x) { var m = x.parent ? /_(전체|숙제|누테)_/.exec(x.name || '') : null; return !x.parent ? '' : m && m[1] !== '전체' ? m[1] : '전체'; }
function scOld(x) {
  var day = new Date(x.upAt).toDateString(), k = scKind(x);
  return (_scJobs || []).some(function (y) {
    if (x.photo || y.photo) return false;   // 학생이 숙제마다 따로 올린 사진은 서로 가리지 않는다
    if (y.whole || !x.sid || y.sid !== x.sid || y.upAt <= x.upAt || new Date(y.upAt).toDateString() !== day) return false;
    if (x.hasMarks && y.status === 'done') return false;   // 나중 것이 끝났는데도 남아 있으면 다른 시험지다 (Core·Plus·Max를 따로 올린 때)
    var q = scKind(y);
    return q === '' || q === '전체' || q === k;
  });
}
function scRegBox() {
  var gs = scGroups(), wait = {}, h = '';
  (_scJobs || []).forEach(function (x) { if (!x.whole && x.status === 'check' && scKnown(x) && !scOld(x)) wait[x.sid || x.id] = 1; });
  var w = Object.keys(wait).length, hold = (_scJobs || []).filter(function (x) { return scReady(x) && !scIsReg(x) && (_scHold[x.id] === x.doneAt || (_scTry[x.id + x.doneAt] || 0) >= 3); }).length;
  if (!gs.length && !w && !_scRegBusy) return '';
  h = '<div class="scv-reg"><div class="scv-rt">수업 기록에 넣기</div>';
  if (_scRegBusy) h += '<div class="scv-m">' + scEsc(_scRegBusy) + '</div>';
  else if (gs.length) h += '<div class="scv-m">' + (hold ? '자동으로 넣지 못한 학생이 ' + hold + '명 있어요. 눌러서 확인하고 저장해 주세요.' : '같은 반 채점이 모두 끝나면 자동으로 들어가요. 바로 넣으려면 눌러 주세요.') + '</div><div class="scv-rb">' +
    gs.map(function (g, i) { return '<button class="btn-sm bo" onclick="scRegCls(' + i + ')">' + scEsc(g.cls) + ' ' + Object.keys(g.stu).length + '명 넣기</button>'; }).join('') + '</div>';
  if (w) h += '<div class="scv-m">정오 확인이 남은 학생 ' + w + '명은 아래 \'정오 고치기\'나 조교 화면에서 O·X를 모두 정하면 다시 채점된 뒤 기록에 들어가요.</div>';
  return h + '</div>';
}

function scEnsureDom() {
  if (document.getElementById('scanView')) return;
  var st = document.createElement('style');
  st.textContent =
    '.scv-wrap{max-width:none}' +
    '.scv-top{display:flex;align-items:center;gap:8px;margin-bottom:12px}' +
    '.scv-top h2{font-size:26px;font-weight:800;letter-spacing:-.035em;color:#1D1C24;margin:0;flex:1}' +
    '.scv-lead{font-size:12px;color:#5F5B85;background:#F7F5FE;border-radius:12px;padding:9px 12px;line-height:1.6;margin-bottom:14px}' +
    '.scv-row{display:flex;align-items:center;gap:10px;background:#fff;border-radius:14px;box-shadow:var(--sh-card);padding:11px 14px;margin-bottom:8px}' +
    '.scv-main{flex:1;min-width:0}' +
    '.scv-t{font-size:13.5px;font-weight:700;color:#3D3860;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.scv-m{font-size:12px;color:#6E6C78;margin-top:2px}' +
    '.scv-pill{font-size:12px;font-weight:700;padding:4px 8px;border-radius:8px;background:#F1EFFA;color:#6B6690;flex:none}' +
    '.scv-pill.done{background:#E7F6EF;color:#127556}.scv-pill.failed{background:#FDEDF3;color:#C0346F}.scv-pill.grading,.scv-pill.regrade{background:#EAF3FC;color:#1F6CB0}.scv-pill.check{background:#FEF3E5;color:#9A5A12}' +
    '.scv-acts{display:flex;gap:6px;flex:none}' +
    '.scv-wrap .scv-del{color:#A8325F}' +
    '.scv-pill.reg{background:#F1EFFA;color:#5B4FA8}' +
    '.scv-reg{background:#fff;border-radius:14px;box-shadow:var(--sh-card);padding:13px 14px;margin-bottom:14px}.scv-reg .scv-m{line-height:1.6}' +
    '.scv-rt{font-size:14px;font-weight:800;color:#3D3860}.scv-rb{display:flex;flex-wrap:wrap;gap:6px;margin:9px 0 4px}' +
    '@media(max-width:768px){.scv-top{padding-left:44px;min-height:36px}}' +
    '@media(max-width:560px){.scv-row{flex-wrap:wrap}.scv-main{flex:1 1 60%}.scv-acts{flex:1 1 100%;flex-wrap:wrap}}' +
    '.scmk{position:fixed;inset:0;z-index:1050;display:flex;align-items:center;justify-content:center;background:rgba(29,28,36,.38);padding:20px}' +
    '.scmk-b{background:#fff;border-radius:20px;width:100%;max-width:760px;max-height:100%;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 60px -18px rgba(20,16,48,.35)}' +
    '.scmk-h{display:flex;align-items:center;gap:10px;padding:16px 18px 12px}.scmk-h b{flex:1;min-width:0;font-size:16px;font-weight:800;color:#1D1C24}.scmk-h small{display:block;font-size:12px;font-weight:500;color:#6E6C78;margin-top:2px}' +
    '.scmk-c{overflow:auto;padding:0 18px 6px;flex:1;-webkit-overflow-scrolling:touch}.scmk-f{display:flex;align-items:center;gap:8px;padding:12px 18px;border-top:1px solid #EFEDF7}.scmk-f .scv-m{flex:1;margin:0}' +
    '.scmk-t{font-size:13.5px;font-weight:800;color:#3D3860;margin:10px 0 8px}.scmk-t small{font-weight:600;color:#6E6C78;margin-left:6px}' +
    '.scmk-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:6px}' +
    '.scmk-i{background:#F7F6FB;border-radius:12px;padding:7px 6px 6px;text-align:center;min-width:0}.scmk-i>b{font-size:12.5px;color:#5F5B85}.scmk-i>i{display:block;font-style:normal;font-size:11px;color:#6E6C78;min-height:14px;margin:1px 0 4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.scmk-i.q{background:#FEF3E5}.scmk-i.ed{box-shadow:inset 0 0 0 2px #A89BEB}.scmk-ox{display:flex;gap:4px}' +
    '.scmk-ox button{flex:1;height:36px;border:1px solid #DDD9EE;border-radius:9px;background:#fff;color:#8A87A0;font:800 15px inherit;font-family:inherit;cursor:pointer}' +
    '.scmk-ox .o.on{background:#127556;border-color:#127556;color:#fff}.scmk-ox .x.on{background:#C0346F;border-color:#C0346F;color:#fff}' +
    '@media(max-width:560px){.scmk{padding:0;align-items:flex-end}.scmk-b{border-radius:20px 20px 0 0;max-height:92%}.scmk-f{flex-wrap:wrap;padding-bottom:calc(12px + env(safe-area-inset-bottom))}.scmk-f .scv-m{flex:1 1 100%}.scmk-f button{flex:1;min-height:44px}}' +
    '.scv-empty{font-size:12.5px;color:#6E6C78;background:#fff;border-radius:14px;padding:14px;text-align:center}';
  document.head.appendChild(st);

  var main = document.querySelector('.main');
  var panel = document.createElement('div');
  panel.id = 'scanView';
  panel.style.cssText = 'display:none;padding:22px';
  main.insertBefore(panel, main.firstChild);
  if (typeof SM_PANELS !== 'undefined' && SM_PANELS.indexOf('scanView') < 0) SM_PANELS.push('scanView');

  // 사이드바: '채점' 묶음 맨 위 ('숙제 채점 관리' 앞)
  var before = document.getElementById('sbHwMgr');
  var it = document.createElement('div');
  it.className = 'sb-consult'; it.id = 'sbScan';
  it.onclick = function () { showScanView(); };
  it.innerHTML = '<span class="sb-consult-label">스캔 채점</span><span class="rdot" id="scanCnt" style="display:none"></span>';
  if (before && before.parentNode) before.parentNode.insertBefore(it, before);
}

function showScanView() {
  if (typeof closeSidebar === 'function') closeSidebar();
  scEnsureDom();
  mode = 'scan'; uid_ = null;
  smShowPanel('scanView');
  renderSidebar();
  scRender();
  scLoad();
}

// 목록에서 한 줄 지우기. 수업 기록에 들어간 점수·진단지는 서버가 건드리지 않는다 (_scDel: 새 서버 코드에만 이 기능이 있다)
var _scTell = null;   // 채점이 멈추면 알림을 받을 관리자 기기 수 (0이면 '오늘 할 일'에 알린다)
var _scDel = false, _scHw = false;   // _scHw: 서버에 숙제 사진·첨삭 허용 기능이 있다 (admin-hwfb.js, admin-answers.js, admin-xlsx-import.js가 본다)
function scCanDel(x) { return _scDel && /^(done|check|failed)$/.test(x.status); }
async function scDel(id, btn) {
  var x = (_scJobs || []).filter(function (y) { return y.id === id; })[0];
  if (!x || _scRegBusy) return;
  var who = x.whole ? '반 전체' + (x.cls ? ' · ' + x.cls : '') : (x.stu || '') + (x.cls ? ' · ' + x.cls : ''), t;
  if (x.whole) t = '반 전체 줄만 지워지고, 나눠진 학생들의 채점은 그대로 남아요.' + (x.hasPdf ? '\n이름을 못 읽은 쪽 PDF도 함께 지워져요.' : '');
  else if (scIsReg(x)) t = '채점 결과 PDF와 엑셀이 지워져요. 수업 기록에 넣은 점수와 진단지는 그대로 남아요.';
  else if (scKnown(x)) t = '⚠ 이 채점은 아직 수업 기록에 들어가지 않았어요. 지우면 점수가 기록되지 않아요.';
  else t = '채점 결과 PDF와 엑셀이 지워져요.';
  if (!confirm(who + ' (올림 ' + scWhen(x.upAt) + ')\n이 채점을 목록에서 지울까요?\n\n' + t + '\n지운 것은 되돌릴 수 없어요.')) return;
  btn.disabled = true;
  try {
    await smWorkerJson('/scan/del/' + encodeURIComponent(id), '{}', { 'Content-Type': 'application/json' });
    _scJobs = (_scJobs || []).filter(function (y) { return y.id !== id; });
    scBadge();
    if (mode === 'scan') scRender();
    toast('목록에서 지웠어요');
  } catch (e) { btn.disabled = false; alert('지우지 못했어요: ' + (e && e.message || e)); }
}

// 전체 지우기: 끝난 줄을 모두 지운다. 등록된 학생의 점수가 아직 수업 기록에 안 들어간 줄은 남긴다 (필요하면 그 줄에서 하나씩)
function scKeepRow(x, m) { return !x.whole && scKnown(x) && (x.status === 'done' || x.status === 'check') && !scIsReg(x, m); }
function scDelAllList() { var m = scRegMap(); return (_scJobs || []).filter(function (x) { return scCanDel(x) && !scKeepRow(x, m); }); }
async function scDelAll() {
  if (_scRegBusy) return;
  if (typeof students === 'undefined' || !Object.keys(students || {}).length) { alert('학생 명단을 아직 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.'); return; }
  var list = scDelAllList(), all = (_scJobs || []).length, m = scRegMap();
  if (!list.length) return;
  var keep = (_scJobs || []).filter(function (x) { return scCanDel(x) && scKeepRow(x, m); }).length, run = all - list.length - keep;
  var fail = list.filter(function (x) { return x.status === 'failed' && scKnown(x); }).length, pg = list.some(function (x) { return x.whole && x.hasPdf; });
  if (!confirm('채점 목록 ' + list.length + '줄을 모두 지울까요?\n\n채점 결과 PDF와 엑셀이 지워져요. 수업 기록에 넣은 점수와 진단지는 그대로 남아요.' +
    (keep ? '\n아직 수업 기록에 들어가지 않은 ' + keep + '줄은 지우지 않고 남겨요.' : '') + (run ? '\n채점 중인 ' + run + '줄도 남겨요.' : '') +
    (fail ? '\n⚠ \'다시 필요\'인 학생 ' + fail + '줄도 지워져요.' : '') + (pg ? '\n⚠ 이름을 못 읽은 쪽 PDF도 지워져요.' : '') + '\n지운 것은 되돌릴 수 없어요.')) return;
  var q = list.slice(), gone = {}, bad = 0, n = 0;
  _scRegBusy = '지우는 중… 0/' + list.length; scRender();
  var work = async function () {
    for (var x; (x = q.shift());) {
      try { await smWorkerJson('/scan/del/' + encodeURIComponent(x.id), '{}', { 'Content-Type': 'application/json' }); gone[x.id] = 1; }
      catch (e) { bad++; console.error('scan del', x.id, e); }
      _scRegBusy = '지우는 중… ' + (++n) + '/' + list.length;
      if (mode === 'scan') scRender();
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  _scRegBusy = '';
  _scJobs = (_scJobs || []).filter(function (y) { return !gone[y.id]; });
  scBadge();
  if (mode === 'scan') scRender();
  if (bad) alert(bad + '줄은 지우지 못했어요. 다시 눌러 주세요.'); else toast(list.length + '줄을 지웠어요');
}

async function scLoad(quiet) {
  if (_scBusy) return;
  _scBusy = true;
  var was = JSON.stringify(_scJobs), errWas = _scErr;
  try {
    var d = await smWorkerJson('/scan/list', '{}', { 'Content-Type': 'application/json' });
    _scJobs = d.jobs || []; _scKeep = d.keepDays || 7; _scSrv = !!d.reg; _scDel = !!d.del; _scHw = !!d.hw; _scErr = '';
    if (_scTell !== d.tell) { _scTell = d.tell; if (mode === 'today' && typeof _tdLast !== 'undefined' && _tdLast) tdRender(_tdLast); }
  } catch (e) {
    _scErr = (e && (e.code === 404 || e.code === 500)) ?
      '로그인 서버에 스캔 채점 기능이 아직 없어요. 로그인 서버(Worker)를 새 코드로 바꾸면 보여요.' :
      '불러오지 못했어요: ' + (e && e.message || e);
  } finally {
    _scBusy = false;
    scBadge();
    if (mode === 'scan' && (!quiet || was !== JSON.stringify(_scJobs) || errWas !== _scErr)) scRender();   // 저절로 확인할 때는 바뀐 것이 있을 때만 다시 그린다
  }
  if (!_scErr) await scAuto();
  if (!_scErr && _scHw && window.hfLoad) hfLoad();   // 학생에게 보내기 전인 숙제 첨삭
}

// '다시 필요' 건수를 빨간 점으로 표시
function scBadge() {
  var el = document.getElementById('scanCnt');
  if (!el) return;
  var n = (_scJobs || []).filter(function (x) { return x.status === 'failed'; }).length;
  el.textContent = n; el.style.display = n ? '' : 'none';
}

// 반 전체 파일의 옛 글('3명 나눔, 이름 없는 시험 1개는 앞뒤를 보고 채움')을 알아듣기 쉬운 말로
function scMsg(x) {
  if (!x.whole || !x.msg) return x.msg || '';
  return x.msg.replace(/(, )?이름 못 읽은 쪽 \d+장/, '').replace(/^\d+명 나눔(, )?/, '').replace(/이름 없는 시험 (\d+)개는 앞뒤를 보고 채움/, '이름이 없던 시험 $1개는 앞뒤 시험을 보고 누구 것인지 정함');
}

function scRow(x) {
  var acts = [];
  if (x.hasPdf) acts.push('<button class="btn-sm bo" onclick="scGet(\'' + scEsc(x.id) + '\',\'pdf\',this)">' + (x.whole ? '못 읽은 쪽' : '채점 결과') + '</button>');
  var reg = scIsReg(x);
  if (scReady(x)) acts.push('<button class="btn-sm bo" onclick="scRegOne(\'' + scEsc(x.id) + '\')"' + (_scRegBusy ? ' disabled' : '') + '>' + (reg ? '확인·고치기' : '기록에 넣기') + '</button>');
  if (scMkOk(x)) acts.push('<button class="btn-sm bo" onclick="scMkOpen(\'' + scEsc(x.id) + '\')">정오 고치기</button>');
  if (x.hasXlsx) acts.push('<button class="btn-sm bo" onclick="scGet(\'' + scEsc(x.id) + '\',\'xlsx\',this)">엑셀</button>');
  if (x.hasScan) acts.push('<button class="btn-sm bo" onclick="scGet(\'' + scEsc(x.id) + '\',\'scan\',this)">스캔</button>');
  if (scCanDel(x)) acts.push('<button class="btn-sm bo scv-del" onclick="scDel(\'' + scEsc(x.id) + '\',this)"' + (_scRegBusy ? ' disabled' : '') + '>지우기</button>');
  return '<div class="scv-row"><div class="scv-main"><div class="scv-t">' + scEsc((x.whole ? '반 전체' : (x.stu || '')) + (x.cls ? ' · ' + x.cls : '')) + '</div>' +
    '<div class="scv-m">' + scEsc([x.photo ? '학생이 올린 사진' : '', x.pages ? x.pages + (x.photo ? '장' : '쪽') : '', '올림 ' + scWhen(x.upAt), x.doneAt ? '채점완료 ' + scWhen(x.doneAt) : '', !x.whole && Object.keys(typeof students !== 'undefined' && students || {}).length && !scKnown(x) ? '지금은 등록돼 있지 않은 학생' : '', x.origCount ? '시험지 원본 ' + x.origCount + '개' : '', x.whole && x.splitN ? '학생 ' + x.splitN + '명' : '', x.whole && x.unmatched ? '이름 못 읽은 쪽 ' + x.unmatched + '쪽' : '', x.parent ? '반 전체 파일로 올림' : '', x.status === 'check' && x.unsure ? '애매한 문항 ' + x.unsure + '개 (조교가 정하면 기록에 넣을 수 있어요)' : '', x.taEdit ? '정오를 고침' : '', x.guess && !x.taEdit ? '시험 이름 못 읽어 같은 반 시험으로 채점' : '', x.retry ? '같은 반 시험으로 다시 채점 중' : ''].filter(Boolean).join(' · ')) +
    (scMsg(x) ? ' · ' + scEsc(scMsg(x)) : '') + '</div></div>' +
    '<span class="scv-pill ' + (reg ? 'reg' : scEsc(x.status)) + '">' + (reg ? '기록에 넣음' : scEsc(SC_ST[x.status] || x.status)) + '</span>' +
    '<div class="scv-acts">' + acts.join('') + '</div></div>';
}

function scRender() {
  var el = document.getElementById('scanView');
  if (!el) return;
  var h = '<div class="scv-wrap"><div class="scv-top"><h2>스캔 채점</h2>' + (scDelAllList().length ? '<button class="btn-sm bo scv-del" id="scDelAll" onclick="scDelAll()"' + (_scRegBusy ? ' disabled' : '') + '>전체 지우기</button>' : '') + '<button class="btn-sm bo" onclick="scLoad()">새로고침</button></div>' +
    '<div class="scv-lead">조교가 올린 스캔과 학생이 올린 숙제 사진을 채점한 결과예요. 채점이 끝나면 점수와 진단지가 자동으로 수업 기록에 들어가요. ' + (_scSrv ? '이 화면이 닫혀 있어도 들어가요.' : '이 관리자 화면이 닫혀 있었다면 다음에 열 때 들어가요.') + ' 정오 확인이 남은 학생은 확인이 끝난 뒤에 들어가요. ' +
    '올린 파일은 채점이 시작되면 바로 지워지고, 채점 결과·엑셀은 ' + _scKeep + '일, 학생·학부모가 받는 시험지 원본은 3일 뒤 자동으로 지워져요. 수업 기록에 넣은 점수와 진단지는 계속 남아요.</div>' + scRegBox();
  if (_scErr) h += '<div class="scv-empty">' + scEsc(_scErr) + '</div>';
  else if (!_scJobs) h += '<div class="scv-empty">불러오는 중…</div>';
  else if (!_scJobs.length) h += '<div class="scv-empty">아직 올라온 스캔이 없어요</div>';
  else h += _scJobs.map(scRow).join('');
  el.innerHTML = h + '</div>';
}

/* ── 정오(O·X) 고치기: 조교 화면과 같은 서버 길(/scan/mget, /scan/marks)을 쓴다 ── */
var _scMk = null;   // { id, name, status, tests, busy, err }
function scMkOk(x) { return !x.whole && !!x.hasMarks && /^(done|check|failed|regrade)$/.test(x.status); }
function scMkDirty() { return !!_scMk && _scMk.tests.some(function (t) { return t.items.some(function (i) { return i.mark !== i.orig; }); }); }
async function scMkOpen(id) {
  var x = (_scJobs || []).filter(function (y) { return y.id === id; })[0];
  if (!x || _scMk) return;
  var m = _scMk = { id: id, name: (x.stu || '?') + (x.cls ? ' · ' + x.cls : ''), status: x.status, tests: [], busy: '불러오는 중…', err: '' };
  scMkRender();
  try {
    var j = await smWorkerJson('/scan/mget/' + encodeURIComponent(id), '{}', { 'Content-Type': 'application/json' });
    m.status = j.status;
    m.tests = (j.tests || []).map(function (t) { return { kind: t.kind, title: t.title, items: (t.items || []).map(function (i) { return { no: i.no, ans: i.ans, key: i.key, mark: i.mark, orig: i.mark }; }) }; });
  } catch (e) { m.err = e && e.message || '정오를 불러오지 못했어요'; }
  m.busy = '';
  if (_scMk === m) scMkRender();
}
function scMkClose() {
  if (!_scMk || _scMk.saving) return;
  if (scMkDirty() && !confirm('고친 정오를 저장하지 않았어요. 닫을까요?')) return;
  _scMk = null; scMkRender();
}
function scMkSet(ti, i, v) {
  var it = _scMk && !_scMk.saving && _scMk.tests[ti] && _scMk.tests[ti].items[i];
  if (!it || it.mark === v) return;
  it.mark = v; _scMk.err = ''; scMkRender();
}
async function scMkSave() {
  var m = _scMk;
  if (!m || m.saving) return;
  m.saving = true; m.err = ''; scMkRender();
  try {
    await smWorkerJson('/scan/marks/' + encodeURIComponent(m.id), JSON.stringify({ tests: m.tests.map(function (t) { return { items: t.items.map(function (i) { return { mark: i.mark }; }) }; }) }), { 'Content-Type': 'application/json' });
    var x = (_scJobs || []).filter(function (y) { return y.id === m.id; })[0];
    if (x) { x.status = 'regrade'; x.unsure = 0; x.msg = ''; }
    _scMk = null; scMkRender(); scBadge();
    if (mode === 'scan') scRender();
    toast('저장했어요. 다시 채점한 뒤 기록에 들어가요');
    scPoll();
  } catch (e) { m.saving = false; m.err = e && e.message || '저장하지 못했어요'; scMkRender(); }
}
function scMkRender() {
  var el = document.getElementById('scMk'), m = _scMk;
  if (!m) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('div'); el.id = 'scMk'; el.className = 'scmk';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '정오 고치기');
    el.addEventListener('click', function (e) { if (e.target === el) scMkClose(); });
    document.body.appendChild(el);
  }
  var c = el.querySelector('.scmk-c'), top = c ? c.scrollTop : 0, q = 0, ed = 0;
  var at = [].indexOf.call(el.querySelectorAll('button'), document.activeElement);   // 다시 그려도 누르던 자리를 지킨다 (키보드)
  m.tests.forEach(function (t) { t.items.forEach(function (i) { if (i.mark !== 'O' && i.mark !== 'X') q++; if (i.mark !== i.orig) ed++; }); });
  var h = m.busy ? '<div class="scv-empty">' + scEsc(m.busy) + '</div>' : m.tests.map(function (t, ti) {
    return '<div class="scmk-t">' + scEsc([t.kind, t.title].filter(Boolean).join(' · ') || '시험 ' + (ti + 1)) + '<small>' + t.items.filter(function (i) { return i.mark === 'O'; }).length + '/' + t.items.length + '</small></div><div class="scmk-g">' +
      t.items.map(function (i, k) {
        var no = scEsc(i.no || k + 1), tip = scEsc([i.ans !== '' && i.ans != null ? '답 ' + i.ans : '', i.key !== '' && i.key != null ? '정답 ' + i.key : ''].filter(Boolean).join(' / '));
        var b = function (v, cl) { return '<button class="' + cl + (i.mark === v ? ' on' : '') + '" onclick="scMkSet(' + ti + ',' + k + ',\'' + v + '\')" aria-label="' + no + '번 ' + v + '" aria-pressed="' + (i.mark === v) + '">' + v + '</button>'; };
        return '<div class="scmk-i' + (i.mark !== 'O' && i.mark !== 'X' ? ' q' : '') + (i.mark !== i.orig ? ' ed' : '') + '"><b>' + no + '번</b><i title="' + tip + '">' + tip + '</i><div class="scmk-ox">' + b('O', 'o') + b('X', 'x') + '</div></div>';
      }).join('') + '</div>';
  }).join('') || (m.err ? '' : '<div class="scv-empty">정오 정보가 없어요</div>');
  var can = !m.busy && !m.saving && m.tests.length && !q && (ed || m.status === 'check' || m.status === 'failed');
  el.innerHTML = '<div class="scmk-b"><div class="scmk-h"><b>' + scEsc(m.name) + '<small>틀리게 읽은 문항의 O·X를 고치면 다시 채점해서 기록까지 바꿔요</small></b></div><div class="scmk-c">' + h + '</div>' +
    '<div class="scmk-f"><div class="scv-m" role="status"' + (m.err ? ' style="color:#C0346F"' : '') + '>' + scEsc(m.err || (q ? '아직 안 정한 문항 ' + q + '개' : ed ? ed + '개 고침' : m.status === 'regrade' ? '다시 채점 중이에요. 그 전에 또 고쳐도 돼요' : '')) + '</div>' +
    '<button class="btn-sm bo" onclick="scMkClose()"' + (m.saving ? ' disabled' : '') + '>닫기</button><button class="btn-sv" onclick="scMkSave()"' + (can ? '' : ' disabled style="opacity:.45;cursor:default"') + '>' + (m.saving ? '저장하는 중…' : '저장하고 다시 채점') + '</button></div></div>';
  el.querySelector('.scmk-c').scrollTop = top;
  if (at >= 0 && el.querySelectorAll('button')[at]) el.querySelectorAll('button')[at].focus({ preventScroll: true });
}
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && _scMk) scMkClose(); });

async function scGet(id, which, btn) {
  var old = btn.textContent; btn.disabled = true; btn.textContent = '받는 중…';
  try {
    var res = await smWorkerFetch('/scan/file/' + encodeURIComponent(id) + '/' + which);
    if (!res.ok) { var d = null; try { d = await res.json(); } catch (e) {} throw new Error((d && d.error) || '파일을 받지 못했어요'); }
    var name = '';
    try { name = decodeURIComponent(res.headers.get('X-File-Name') || ''); } catch (e) {}
    var url = URL.createObjectURL(await res.blob());
    var a = document.createElement('a');
    a.href = url; a.download = name || (which === 'xlsx' ? '업로드.xlsx' : which + '.pdf');
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 60000);
  } catch (e) {
    alert(e && e.message || e);
  }
  btn.disabled = false; btn.textContent = old;
}

// 로그인하면 목록을 한 번 받아 온다. 사이드바 선택 표시도 맞춘다 (admin-claude.js와 같은 방식, 그 뒤에 불러야 'Claude 초안' 아래에 붙는다)
(function () {
  var _show = window.showApp;
  if (typeof _show === 'function') {
    window.showApp = function () {
      _show.apply(this, arguments);
      scEnsureDom();
      setTimeout(function () { scLoad(); scPoll(); }, 2000);
    };
  }
  var _rs = window.renderSidebar;
  if (typeof _rs === 'function') {
    window.renderSidebar = function () {
      _rs.apply(this, arguments);
      var it = document.getElementById('sbScan');
      if (it) it.className = 'sb-consult' + (mode === 'scan' ? ' on' : '');
      scBadge();
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scEnsureDom);
  else scEnsureDom();
})();

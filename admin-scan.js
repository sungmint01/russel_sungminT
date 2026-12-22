/* admin-scan.js — '스캔 채점' 메뉴
   조교가 조교 화면에서 올린 스캔을 노트북이 채점해 올린 결과를 본다.
   채점 PDF와 업로드 엑셀(결과입력 양식)을 받을 수 있다. 엑셀은 관리자만 받을 수 있고,
   받은 엑셀은 지금처럼 '엑셀 결과 불러오기'로 직접 등록한다(자동 등록 안 함).
   파일은 로그인 서버(Cloudflare Worker)의 KV에 있고 POST /scan/list, /scan/file/<id>/<pdf|xlsx|scan> 로 받는다.
   admin.html의 mode, uid_, smShowPanel, SM_PANELS, renderSidebar, closeSidebar,
   sm-auth.js의 smWorkerJson·smWorkerFetch를 그대로 쓴다. admin.html에는 이 파일을 불러오는 줄만 있다. */
var _scJobs = null, _scBusy = false, _scErr = '', _scKeep = 7;

var SC_ST = { uploaded: '처리 기다림', grading: '채점 중', done: '채점완료', failed: '다시 필요', check: '정오 확인 전', regrade: '다시 채점 중' };

function scEsc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function scWhen(ms) { if (!ms) return ''; var d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

function scEnsureDom() {
  if (document.getElementById('scanView')) return;
  var st = document.createElement('style');
  st.textContent =
    '.scv-wrap{max-width:860px}' +
    '.scv-top{display:flex;align-items:center;gap:8px;margin-bottom:6px}' +
    '.scv-top h2{font-size:17px;font-weight:800;color:#3D3860;margin:0;flex:1}' +
    '.scv-lead{font-size:12px;color:#7B76A8;background:#F7F5FE;border-radius:12px;padding:9px 12px;line-height:1.6;margin-bottom:14px}' +
    '.scv-row{display:flex;align-items:center;gap:10px;background:#fff;border-radius:14px;box-shadow:var(--sh-card);padding:11px 14px;margin-bottom:8px}' +
    '.scv-main{flex:1;min-width:0}' +
    '.scv-t{font-size:13.5px;font-weight:700;color:#3D3860;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.scv-m{font-size:11.5px;color:#8E89B3;margin-top:2px}' +
    '.scv-pill{font-size:11.5px;font-weight:700;padding:4px 8px;border-radius:8px;background:#F1EFFA;color:#6B6690;flex:none}' +
    '.scv-pill.done{background:#E7F6EF;color:#127556}.scv-pill.failed{background:#FDEDF3;color:#C0346F}.scv-pill.grading,.scv-pill.regrade{background:#EAF3FC;color:#1F6CB0}.scv-pill.check{background:#FEF3E5;color:#9A5A12}' +
    '.scv-acts{display:flex;gap:6px;flex:none}' +
    '.scv-empty{font-size:12.5px;color:#A8A4C0;background:#fff;border-radius:14px;padding:14px;text-align:center}';
  document.head.appendChild(st);

  var main = document.querySelector('.main');
  var panel = document.createElement('div');
  panel.id = 'scanView';
  panel.style.cssText = 'display:none;padding:22px';
  main.insertBefore(panel, main.firstChild);
  if (typeof SM_PANELS !== 'undefined' && SM_PANELS.indexOf('scanView') < 0) SM_PANELS.push('scanView');

  // 사이드바: 'Claude 초안' 아래 (없으면 '오늘 할 일' 아래)
  var after = document.getElementById('sbClaude') || document.getElementById('sbToday');
  var it = document.createElement('div');
  it.className = 'sb-consult'; it.id = 'sbScan';
  it.onclick = function () { showScanView(); };
  it.innerHTML = '<span class="sb-consult-label">스캔 채점</span><span class="rdot" id="scanCnt" style="display:none"></span>';
  if (after && after.parentNode) after.parentNode.insertBefore(it, after.nextSibling);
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

async function scLoad() {
  if (_scBusy) return;
  _scBusy = true;
  try {
    var d = await smWorkerJson('/scan/list', '{}', { 'Content-Type': 'application/json' });
    _scJobs = d.jobs || []; _scKeep = d.keepDays || 7; _scErr = '';
  } catch (e) {
    _scErr = (e && (e.code === 404 || e.code === 500)) ?
      '로그인 서버에 스캔 채점 기능이 아직 없어요. 로그인 서버(Worker)를 새 코드로 바꾸면 보여요.' :
      '불러오지 못했어요: ' + (e && e.message || e);
  } finally {
    _scBusy = false;
    scBadge();
    if (mode === 'scan') scRender();
  }
}

// '다시 필요' 건수를 빨간 점으로 표시
function scBadge() {
  var el = document.getElementById('scanCnt');
  if (!el) return;
  var n = (_scJobs || []).filter(function (x) { return x.status === 'failed'; }).length;
  el.textContent = n; el.style.display = n ? '' : 'none';
}

function scRow(x) {
  var acts = [];
  if (x.hasPdf) acts.push('<button class="btn-sm bo" onclick="scGet(\'' + scEsc(x.id) + '\',\'pdf\',this)">' + (x.whole ? '못 읽은 쪽' : '채점 결과') + '</button>');
  if (x.hasXlsx) acts.push('<button class="btn-sm bo" onclick="scGet(\'' + scEsc(x.id) + '\',\'xlsx\',this)">엑셀</button>');
  if (x.hasScan) acts.push('<button class="btn-sm bo" onclick="scGet(\'' + scEsc(x.id) + '\',\'scan\',this)">스캔</button>');
  return '<div class="scv-row"><div class="scv-main"><div class="scv-t">' + scEsc((x.whole ? '반 전체' : (x.stu || '')) + (x.cls ? ' · ' + x.cls : '')) + '</div>' +
    '<div class="scv-m">' + scEsc([x.pages ? x.pages + '쪽' : '', '올림 ' + scWhen(x.upAt), x.doneAt ? '채점완료 ' + scWhen(x.doneAt) : '', x.origCount ? '시험지 원본 ' + x.origCount + '개' : '', x.whole && x.splitN ? x.splitN + '명에게 나눔' : '', x.whole && x.unmatched ? '이름 못 읽은 쪽 ' + x.unmatched + '쪽' : '', x.parent ? '반 전체에서 나눔' : '', x.status === 'check' && x.unsure ? '애매한 문항 ' + x.unsure + '개 (조교 확인 후 엑셀 받기)' : '', x.taEdit ? '조교가 정오 고침' : '', x.guess && !x.taEdit ? '시험 이름 못 읽어 같은 반 시험으로 채점' : '', x.retry ? '같은 반 시험으로 다시 채점 중' : ''].filter(Boolean).join(' · ')) +
    (x.msg ? ' · ' + scEsc(x.msg) : '') + '</div></div>' +
    '<span class="scv-pill ' + scEsc(x.status) + '">' + scEsc(SC_ST[x.status] || x.status) + '</span>' +
    '<div class="scv-acts">' + acts.join('') + '</div></div>';
}

function scRender() {
  var el = document.getElementById('scanView');
  if (!el) return;
  var h = '<div class="scv-wrap"><div class="scv-top"><h2>스캔 채점</h2><button class="btn-sm bo" onclick="scLoad()">새로고침</button></div>' +
    '<div class="scv-lead">조교가 올린 스캔을 노트북이 채점한 결과예요. 엑셀은 받아서 \'엑셀 결과 불러오기\'로 직접 등록해 주세요. ' +
    '스캔은 노트북이 가져가면 바로 지워지고, 채점 결과·엑셀은 ' + _scKeep + '일, 학생·학부모가 받는 시험지 원본은 30일 뒤 자동으로 지워져요.</div>';
  if (_scErr) h += '<div class="scv-empty">' + scEsc(_scErr) + '</div>';
  else if (!_scJobs) h += '<div class="scv-empty">불러오는 중…</div>';
  else if (!_scJobs.length) h += '<div class="scv-empty">아직 올라온 스캔이 없어요</div>';
  else h += _scJobs.map(scRow).join('');
  el.innerHTML = h + '</div>';
}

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
      setTimeout(function () { scLoad(); }, 2000);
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

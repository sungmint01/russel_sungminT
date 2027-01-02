/* admin-claude.js — 'Claude 초안' 메뉴
   Claude Duet(선생님의 Claude 구독)이 정해진 시각에 써 둔 초안을 보여 준다. API 크레딧은 쓰지 않는다.
   초안은 로그인 서버(Cloudflare Worker)의 D1 표 claude_items에 있고, POST /claude/list 로 받아 온다.
   여기서는 아무것도 자동으로 보내지 않는다. 선생님이 고친 뒤 '답변으로 저장'·'코멘트로 저장'을 눌러야 학생·학부모 화면에 올라간다.
   admin.html의 db, students, mode, uid_, smShowPanel, SM_PANELS, renderSidebar, closeSidebar, selectStu, toast,
   sm-auth.js의 smWorkerJson을 그대로 쓴다. admin.html에는 이 파일을 불러오는 줄만 있다. */
var _clItems = null, _clBusy = false, _clErr = '', _clImages = false;
// 풀이 연결(선생님 노트북이 질문 사진을 받아 가서 Claude로 푼다): 서버에 있는지, 노트북이 마지막으로 다녀간 지 얼마나 됐는지, 서버 시계와의 차이
var _clNb = false, _clNbAgo = null, _clNbAt = 0, _clNbHost = '', _clSkew = 0;

var CL_KIND = {
  consult: { t: '상담 답장', d: '답이 없는 상담 요청에 대한 답장 초안이에요. 고친 뒤 저장하면 학생·학부모 화면에 답변으로 올라가요.' },
  student: { t: '살펴볼 학생', d: '플래너·결석·지각·숙제 완성도·시험 점수에서 평소와 다른 점이 보인 학생이에요.' },
  weekly: { t: '주간 요약 문장', d: '학부모님께 보낼 한 주 요약 문장이에요. 복사해서 카톡에 직접 보내 주세요.' },
  question: { t: '질문 손글씨 풀이', d: '학생이 사진으로 올린 질문의 풀이 초안이에요. 풀이지를 열어 확인하고 올리기를 눌러야 학생에게 가요.' },
  planner: { t: '플래너 코멘트', d: '어제·오늘 플래너 사진을 보고 쓴 코멘트 초안이에요. 저장하면 학생 화면에 코멘트로 올라가요.' }
};
var CL_ORDER = ['consult', 'student', 'weekly', 'question', 'planner'];

function clEsc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function clKey(id) { return 'cl_' + String(id).replace(/[^A-Za-z0-9_-]/g, '_'); }
function clIdOf(el) { var c = el && el.closest ? el.closest('.cdr-card') : null; return c ? c.getAttribute('data-id') : ''; }
function clFind(id) { return (_clItems || []).filter(function (x) { return x.id === id; })[0] || null; }
function clWhen(ms) { if (!ms) return ''; var d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

function clEnsureDom() {
  if (document.getElementById('claudeView')) return;
  var st = document.createElement('style');
  st.textContent =
    '.cdr-wrap{max-width:none}' +
    '.cdr-top{display:flex;align-items:center;gap:8px;margin-bottom:12px}' +
    '.cdr-top h2{font-size:26px;font-weight:800;letter-spacing:-.035em;color:#1D1C24;margin:0;flex:1}' +
    '.cdr-lead{font-size:12px;color:#5F5B85;background:#F7F5FE;border-radius:12px;padding:9px 12px;line-height:1.6;margin-bottom:14px}' +
    '.cdr-sec{margin:18px 0 8px;display:flex;align-items:baseline;gap:8px}' +
    '.cdr-sec b{font-size:14px;color:#3D3860}.cdr-sec span{font-size:12px;color:#6E6C78}' +
    '.cdr-card{background:#fff;border-radius:16px;box-shadow:var(--sh-card);padding:12px 14px;margin-bottom:10px}' +
    '.cdr-h{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;color:#3D3860}' +
    '.cdr-h small{font-weight:500;color:#6E6C78;font-size:12px;margin-left:auto}' +
    '.cdr-src{font-size:12.5px;color:#4A4570;background:#FBFAFF;border:1px solid #EFECF9;border-radius:10px;padding:8px 10px;margin:8px 0;white-space:pre-wrap;word-break:keep-all;line-height:1.55}' +
    '.cdr-src .cdr-k{font-size:12px;font-weight:700;color:#6E6C78;display:block;margin-bottom:2px}' +
    '.cdr-ta{width:100%;min-height:96px;border:1.5px solid #E4DFF6;border-radius:10px;padding:9px 11px;font-size:13px;line-height:1.6;font-family:inherit;resize:vertical;color:#3D3860;box-sizing:border-box}' +
    '.cdr-note{font-size:12px;color:#9A5F1F;background:#FDF6EC;border-radius:8px;padding:6px 9px;margin-top:6px}' +
    '.cdr-sol{font-size:13px;line-height:1.6;color:#3D3860;background:#F1F9F6;border-radius:10px;padding:9px 11px;margin-top:8px}' +
    '.cdr-sol small{display:block;font-size:12px;color:#23705A;margin-top:2px}' +
    '.cdr-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;justify-content:flex-end}' +
    '.cdr-pri{background:#5443D6;color:#fff}' +
    '.cdr-wait{font-size:12px;color:#6E6C78;padding:2px 2px 8px}' +
    '.cdr-empty{font-size:12.5px;color:#6E6C78;background:#fff;border-radius:14px;padding:14px;text-align:center}';
  document.head.appendChild(st);

  var main = document.querySelector('.main');
  var panel = document.createElement('div');
  panel.id = 'claudeView';
  panel.style.cssText = 'display:none;padding:22px';
  main.insertBefore(panel, main.firstChild);
  if (typeof SM_PANELS !== 'undefined' && SM_PANELS.indexOf('claudeView') < 0) SM_PANELS.push('claudeView');

  // 사이드바: '오늘 할 일' 바로 아래 (없으면 '플래너 현황' 위)
  var after = document.getElementById('sbToday'), before = document.getElementById('sbPlanner');
  var it = document.createElement('div');
  it.className = 'sb-consult'; it.id = 'sbClaude';
  it.onclick = function () { showClaudeView(); };
  it.innerHTML = '<span class="sb-consult-label">Claude 초안</span><span class="rdot" id="claudeCnt" style="display:none"></span>';
  if (after && after.parentNode) after.parentNode.insertBefore(it, after.nextSibling);
  else if (before && before.parentNode) before.parentNode.insertBefore(it, before);

  // 주간 요약 창에 'Claude 문장 넣기'
  var mf = document.querySelector('#wkModal .mf');
  if (mf && !document.getElementById('wkClaudeBtn')) {
    var b = document.createElement('button');
    b.className = 'btn-cn'; b.id = 'wkClaudeBtn'; b.textContent = 'Claude 문장 넣기';
    b.title = 'Claude가 써 둔 이 학생의 주간 요약 문장으로 바꿉니다 (보내지 않아요)';
    b.onclick = clWeeklyIntoModal;
    mf.insertBefore(b, mf.firstChild);
  }
}

function showClaudeView() {
  if (typeof closeSidebar === 'function') closeSidebar();
  clEnsureDom();
  mode = 'claude'; uid_ = null;
  smShowPanel('claudeView');
  renderSidebar();
  clRender();
  clLoad();
}

function clNbNote(d) {
  _clNb = !!(d && d.nb);
  var now = d && d.now ? d.now : Date.now();
  _clSkew = now - Date.now();
  _clNbAgo = _clNb && d.nbSeen ? Math.max(0, now - d.nbSeen) : null; _clNbAt = Date.now();
  _clNbHost = (d && d.nbHost) || '';
}
// 풀이 컴퓨터가 요즘 다녀갔는지 (1분마다 오므로 3분 넘게 소식이 없으면 꺼진 것으로 본다)
function clNbAlive() { return _clNb && _clNbAgo != null && _clNbAgo + (Date.now() - _clNbAt) < 180000; }
// 받아 온 목록을 적용한다 (풀이지 창이 초안을 기다리며 다시 받아 올 때도 쓴다)
function clTake(d) {
  _clItems = d.items || []; _clImages = !!d.images; _clErr = '';
  clNbNote(d);
  clBadge();
  if (mode === 'claude') clRender();
}
async function clLoad(force) {
  if (_clBusy) return;
  _clBusy = true;
  try {
    var d = await smWorkerJson('/claude/list', '{}', { 'Content-Type': 'application/json' });
    _clItems = d.items || []; _clImages = !!d.images; _clErr = '';
    clNbNote(d);
  } catch (e) {
    _clErr = (e && (e.code === 404 || e.code === 500)) ?
      '로그인 서버에 Claude 초안 기능이 아직 없어요. 로그인 서버(Worker)를 새 코드로 바꾸면 보여요.' :
      '불러오지 못했어요: ' + (e && e.message || e);
  } finally {
    _clBusy = false;
    clBadge();
    if (mode === 'claude') clRender();
    clConsultRefresh();
  }
}

/* ── 상담 요청 칸의 Claude 답장 초안 ──
   학생·학부모가 상담을 요청하면 서버가 바로 초안을 부탁해 둔다. 상담 요청 목록의 그 요청 아래에 초안을 보여 주고,
   누르면 답변 칸에 들어간다. 선생님이 '저장'을 눌러야 보내진다 (여기서는 아무것도 보내지 않는다) */
function clConsultId(sid, cid, node) { return 'consult:' + (node === 'smStuConsults' ? 's' : 'p') + ':' + sid + ':' + cid; }
function clConsultFill(t, sid) { return typeof aicFillName === 'function' ? aicFillName(t, sid) : String(t); }
function clConsultDrafts(sid, cid, node, pfx) {
  var x = clFind(clConsultId(sid, cid, node));
  if (!x) return '';
  if (x.status !== 'drafted' || !x.draft) {
    if (x.status !== 'open' || !_clNb) return '';
    return '<div class="ci-cl wait">' + (/^실패/.test(x.note || '') ? 'Claude가 답장 초안을 쓰지 못했어요' : 'Claude가 답장 초안을 쓰고 있어요. 오면 여기에 보여요') + '</div>';
  }
  var list = [x.draft].concat((x.input && Array.isArray(x.input.alts)) ? x.input.alts : []).slice(0, 3);
  return '<div class="ci-cl"><div class="ci-cl-h">Claude 답장 초안 <span>누르면 답변 칸에 들어가요. 저장을 눌러야 보내져요</span></div>' +
    list.map(function (t) {
      return '<button type="button" class="ci-cl-d" data-sid="' + clEsc(sid) + '" data-cid="' + clEsc(cid) + '" data-pfx="' + clEsc(pfx || '') + '" onclick="clConsultUse(this)">' + clEsc(clConsultFill(t, sid)) + '</button>';
    }).join('') + '</div>';
}
function clConsultUse(el) {
  var k = el.getAttribute('data-pfx') + el.getAttribute('data-sid') + '_' + el.getAttribute('data-cid');
  var ta = document.getElementById('rt_' + k), form = document.getElementById('rf_' + k);
  if (!ta) return;
  if (ta.value.trim() && ta.value.trim() !== el.textContent && !confirm('쓰던 답변을 이 초안으로 바꿀까요?')) return;
  ta.value = el.textContent;
  if (form) form.classList.add('open');
  ta.focus();
}
// 초안 목록이 새로 오면 상담 요청 화면을 다시 그린다 (답변을 쓰는 중이면 건드리지 않는다)
function clConsultRefresh() {
  if (document.querySelector('.ci-reply-form.open')) return;
  try {
    if (mode === 'consult' && typeof renderConsultView === 'function') renderConsultView();
    else if (mode === 'student' && typeof renderStuConsults === 'function') renderStuConsults(true);
  } catch (e) {}
}
// 선생님이 답변을 저장했다: 그 초안은 끝난 것으로 표시한다
function clConsultDone(sid, cid, node) {
  var id = clConsultId(sid, cid, node);
  if (!clFind(id)) return;
  _clItems = _clItems.filter(function (x) { return x.id !== id; });
  clBadge();
  smWorkerJson('/claude/mark', JSON.stringify({ id: id, status: 'done' }), { 'Content-Type': 'application/json' }).catch(function () {});
}

function clBadge() {
  var el = document.getElementById('claudeCnt');
  if (!el) return;
  var n = (_clItems || []).filter(function (x) { return x.status === 'drafted'; }).length;
  el.textContent = n; el.style.display = n ? '' : 'none';
}

function clSource(x) {
  var i = x.input || {};
  if (x.kind === 'consult') {
    return '<div class="cdr-src"><span class="cdr-k">' + clEsc(i.from || '') + ' 요청 · ' + clEsc(i.at || '') + '</span>' + clEsc(i.content || '') + '</div>';
  }
  if (x.kind === 'student') {
    return '<div class="cdr-src"><span class="cdr-k">서버가 고른 신호</span>' + (i.signals || []).map(function (s) { return '· ' + clEsc(s); }).join('\n') + '</div>';
  }
  if (x.kind === 'weekly') {
    return '<div class="cdr-src"><span class="cdr-k">기간</span>' + clEsc((i.start || '') + ' ~ ' + (i.end || '')) + ' · 수업 기록 ' + ((i.week && i.week.days) || []).length + '회</div>';
  }
  if (x.kind === 'question') {
    return '<div class="cdr-src"><span class="cdr-k">자유 질문 · ' + clEsc(i.at || '') + '</span>' + clEsc([i.book, i.page ? i.page + '쪽' : '', i.num ? i.num + '번' : ''].filter(Boolean).join(' ')) + '</div>';
  }
  if (x.kind === 'planner') {
    return '<div class="cdr-src"><span class="cdr-k">플래너</span>' + clEsc((i.date || '') + ' ' + (i.type || '')) + '</div>';
  }
  return '';
}

// 질문 풀이 초안(JSON)을 카드에서는 한두 줄로 줄여 보여 준다. JSON이 아니면(옛 풀이 메모) null
function clSolBrief(t) {
  var o;
  try { o = JSON.parse(String(t || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')); } catch (e) { return null; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  if (o.readable === false) return '사진을 읽지 못했어요' + (o.reason ? ' — ' + clEsc(String(o.reason).slice(0, 120)) : '');
  if (!Array.isArray(o.lines)) return null;
  var p = String(o.problem || '').replace(/\$/g, '').replace(/\s+/g, ' ').trim();
  return (p ? clEsc(p.slice(0, 90)) + (p.length > 90 ? '…' : '') : '문제 글 없음') +
    '<small>' + (o.answer ? '답 ' + clEsc(String(o.answer).slice(0, 40)) + ' · ' : '') + '풀이 ' + o.lines.length + '줄' + (o.figureNeeded ? ' · 그림 문제' : '') + '</small>';
}

function clCard(x) {
  var k = clKey(x.id);
  var brief = x.kind === 'question' ? clSolBrief(x.draft) : null;
  var acts = [];
  if (x.kind === 'consult') acts.push('<button class="btn-sm cdr-pri" onclick="clSave(clIdOf(this))">답변으로 저장</button>');
  if (x.kind === 'planner') acts.push('<button class="btn-sm cdr-pri" onclick="clSave(clIdOf(this))">코멘트로 저장</button>');
  if (x.kind === 'question') acts.push('<button class="btn-sm cdr-pri" onclick="clSolOpen(clIdOf(this))">풀이지 열기</button>');
  if (x.kind === 'weekly' || (x.kind === 'question' && !brief) || x.kind === 'student') acts.push('<button class="btn-sm bo" onclick="clCopy(clIdOf(this))">복사</button>');
  if (x.sid && students[x.sid]) acts.push('<button class="btn-sm bo" onclick="clOpenStu(clFind(clIdOf(this)).sid)">학생 보기</button>');
  acts.push('<button class="btn-sm bo" onclick="clMark(clIdOf(this),\'done\')">다 봤어요</button>');
  acts.push('<button class="btn-sm bo" onclick="clMark(clIdOf(this),\'skipped\')">안 씀</button>');
  return '<div class="cdr-card" id="' + k + '" data-id="' + clEsc(x.id) + '">' +
    '<div class="cdr-h">' + clEsc(x.who || '') + '<small>초안 ' + clEsc(clWhen(x.drafted_at)) + '</small></div>' +
    clSource(x) +
    (brief ? '<div class="cdr-sol">' + brief + '</div>' : '') +
    '<textarea class="cdr-ta" id="' + k + '_ta" spellcheck="false"' + (brief ? ' style="display:none"' : '') + '>' + clEsc(x.kind === 'consult' ? clConsultFill(x.draft || '', x.sid) : (x.draft || '')) + '</textarea>' +
    (x.kind === 'consult' && x.input && Array.isArray(x.input.alts) && x.input.alts.length ? '<div class="cdr-alts">' + x.input.alts.slice(0, 2).map(function (t) {
      return '<button type="button" class="cdr-alt" title="누르면 위 칸이 이 초안으로 바뀌어요" onclick="document.getElementById(\'' + k + '_ta\').value=this.textContent">' + clEsc(clConsultFill(t, x.sid)) + '</button>'; }).join('') + '</div>' : '') +
    (x.note ? '<div class="cdr-note">Claude 메모: ' + clEsc(x.note) + '</div>' : '') +
    '<div class="cdr-acts">' + acts.join('') + '</div></div>';
}

function clRender() {
  var el = document.getElementById('claudeView');
  if (!el) return;
  var h = '<div class="cdr-wrap"><div class="cdr-top"><h2>Claude 초안</h2>' +
    '<button class="btn-sm bo" onclick="clLoad(true)">새로고침</button>' +
    '<button class="btn-sm bo" onclick="clRunNow()" title="초안이 필요한 일을 지금 다시 모읍니다 (초안은 Claude가 정해진 시각에 써요)">지금 모으기</button></div>' +
    '<div class="cdr-lead">Claude가 정해진 시각에 초안을 써 둬요. 여기서는 아무것도 자동으로 보내지 않아요. ' +
    '고친 뒤 저장 버튼을 누를 때만 학생·학부모 화면에 올라가요.' +
    (_clImages ? '' : _clNb ? ' 질문 풀이는 질문 창에서 ‘Claude 풀이 받기’를 누르면 검산까지 하고 보통 1~2분 안에 와요. 플래너 코멘트는 아직 꺼져 있어요.' :
      ' 사진을 봐야 하는 질문 풀이·플래너 코멘트는 아직 꺼져 있어요.') + '</div>';
  if (_clErr) { el.innerHTML = h + '<div class="cdr-empty">' + clEsc(_clErr) + '</div></div>'; return; }
  if (!_clItems) { el.innerHTML = h + '<div class="cdr-empty">불러오는 중...</div></div>'; return; }
  CL_ORDER.forEach(function (kind) {
    if (kind === 'planner' && !_clImages) return;
    if (kind === 'question' && !_clImages && !_clNb) return;
    var list = _clItems.filter(function (x) { return x.kind === kind; });
    var ready = list.filter(function (x) { return x.status === 'drafted'; });
    var failed = list.filter(function (x) { return x.status === 'open' && /^실패:/.test(x.note || ''); }).length;   // 풀이 연결이 풀지 못한 질문
    var wait = list.length - ready.length - failed;
    h += '<div class="cdr-sec"><b>' + CL_KIND[kind].t + ' ' + ready.length + '</b><span>' + CL_KIND[kind].d + '</span></div>';
    if (wait) h += '<div class="cdr-wait">초안 기다리는 중 ' + wait + '개</div>';
    if (failed) h += '<div class="cdr-wait">풀지 못한 것 ' + failed + '개 — 질문 창에서 다시 부탁할 수 있어요</div>';
    if (ready.length) h += ready.map(clCard).join('');
    else if (!wait && !failed) h += '<div class="cdr-empty">없어요</div>';
  });
  el.innerHTML = h + '</div>';
}

function clText(id) { var ta = document.getElementById(clKey(id) + '_ta'); return ta ? ta.value.trim() : ''; }

async function clCopy(id) {
  var t = clText(id);
  try { await navigator.clipboard.writeText(t); }
  catch (e) { var ta = document.getElementById(clKey(id) + '_ta'); ta.select(); document.execCommand('copy'); }
  toast('복사했어요');
}

// 질문 손글씨 풀이: 풀이지 창(admin-sol.js)을 연다. 카드에서 고친 글이 있으면 그 글로 연다
function clSolOpen(id) {
  var x = clFind(id), m = x && /^smFreeQuestions\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)$/.exec(x.ref || '');
  if (!m || typeof solOpen !== 'function') { toast('풀이지를 열 수 없어요'); return; }
  solOpen(m[1], m[2], clText(id));
}

function clOpenStu(sid) { if (typeof selectStu === 'function') selectStu(sid); }

async function clMark(id, status) {
  try {
    await smWorkerJson('/claude/mark', JSON.stringify({ id: id, status: status }), { 'Content-Type': 'application/json' });
    _clItems = (_clItems || []).filter(function (x) { return x.id !== id; });
    clBadge(); clRender();
  } catch (e) { toast('표시하지 못했어요: ' + (e.message || e)); }
}

// 선생님이 누를 때만 Firebase에 올린다: 상담은 답변, 플래너는 코멘트
async function clSave(id) {
  var x = clFind(id);
  if (!x) return;
  var text = clText(id);
  if (!text) { toast('내용이 비어 있어요'); return; }
  try {
    if (x.kind === 'consult') {
      if (!/^(smConsultations|smStuConsults)\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(x.ref || '')) throw new Error('저장 위치가 올바르지 않아요');
      var cur = (await db.ref(x.ref).get()).val();
      if (!cur) { toast('이 상담 요청은 지워졌어요'); await clMark(id, 'skipped'); return; }
      if (cur.reply && String(cur.reply).trim() && !confirm('이미 답변이 있어요. 이 초안으로 바꿀까요?')) return;
      await db.ref(x.ref).update({ reply: text, replyAt: Date.now(), isRead: true });
      toast('답변을 저장했어요');
    } else if (x.kind === 'planner') {
      if (!/^smPlanners\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/comment$/.test(x.ref || '')) throw new Error('저장 위치가 올바르지 않아요');
      var p = (await db.ref(x.ref.replace(/\/comment$/, '')).get()).val();
      if (!p) { toast('이 플래너는 지워졌어요'); await clMark(id, 'skipped'); return; }
      if (p.comment && String(p.comment).trim() && !confirm('이미 코멘트가 있어요. 이 초안으로 바꿀까요?')) return;
      // 코멘트가 바뀌면 학생이 이전에 '확인'했어도 새 코멘트로 다시 보이게 한다
      await db.ref(x.ref.replace(/\/comment$/, '')).update(String(p.comment || '') !== text ? { comment: text, cRead: null } : { comment: text });
      toast('코멘트를 저장했어요');
    } else return;
    await clMark(id, 'done');
  } catch (e) { toast('저장하지 못했어요: ' + (e.message || e)); }
}

async function clRunNow() {
  try {
    toast('모으는 중...');
    var d = await smWorkerJson('/claude/run', '{}', { 'Content-Type': 'application/json' });
    var r = d.result || {};
    toast('새로 ' + (r.added || 0) + '개, 다시 연 것 ' + (r.reopened || 0) + '개. 초안은 Claude가 정해진 시각에 써요');
    clLoad(true);
  } catch (e) { toast('모으지 못했어요: ' + (e.message || e)); }
}

// 주간 요약 창: 이 학생의 가장 최근 Claude 주간 문장으로 바꾸기 (보내지 않음)
async function clWeeklyIntoModal() {
  var sid = (typeof _wkSid !== 'undefined') ? _wkSid : null;
  if (!sid) return;
  if (!_clItems) await clLoad(true);
  var list = (_clItems || []).filter(function (x) { return x.kind === 'weekly' && x.sid === sid && x.status === 'drafted' && x.draft; })
    .sort(function (a, b) { return (b.drafted_at || 0) - (a.drafted_at || 0); });
  if (!list.length) { toast(_clErr ? _clErr : '이 학생의 Claude 주간 문장이 아직 없어요'); return; }
  var ta = document.getElementById('wkText');
  var w = list[0].input || {};
  if (ta.value.trim() && !confirm('지금 글을 Claude 문장(' + (w.start || '') + '~' + (w.end || '') + ')으로 바꿀까요?')) return;
  ta.value = list[0].draft;
  toast('Claude 문장을 넣었어요. 고쳐서 복사해 주세요');
}

// 로그인하면 초안 개수를 한 번 받아 온다. 사이드바 선택 표시도 맞춘다
(function () {
  var _show = window.showApp;
  if (typeof _show === 'function') {
    window.showApp = function () {
      _show.apply(this, arguments);
      clEnsureDom();
      setTimeout(function () { clLoad(); }, 1500);
    };
  }
  var _rs = window.renderSidebar;
  if (typeof _rs === 'function') {
    window.renderSidebar = function () {
      _rs.apply(this, arguments);
      var it = document.getElementById('sbClaude');
      if (it) it.className = 'sb-consult' + (mode === 'claude' ? ' on' : '');
      clBadge();
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', clEnsureDom);
  else clEnsureDom();
})();

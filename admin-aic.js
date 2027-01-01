/* admin-aic.js — AI 초안 기록 · Claude 코멘트 초안
   1) 초안 창(코멘트 초안 만들기)에서 Gemini가 만든 초안을 그 학생·날짜의 '초안 기록'에 남기고,
      같은 창에서 Claude(선생님 노트북의 구독 로그인, API 아님)에게 초안을 부탁한다.
   2) 사이드바 'AI 초안' 화면: 날짜별 초안 기록을 한눈에 보고, 여러 학생을 골라 Claude에게 한꺼번에 부탁한다.
   여기서는 아무것도 자동으로 보내지 않는다. 초안은 로그인 서버(D1 표 aic_drafts)에만 남는다.
   선생님이 초안을 골라 '코멘트로 저장'(플래너) 또는 기록 창의 '저장'(숙제·클리닉·학부모 메모)을 눌러야 학생·학부모 화면에 올라간다.
   admin.html의 db, students, planners, sessions, uid_, mode, today, toast, csEsc, selectStu, openRM, smShowPanel, SM_PANELS,
   renderSidebar, closeSidebar, loadPlannerImg, openLightbox, collectAicKeywords, aicFillName, AIC_APPEND, _aicKind, _aicTone, _aicSpeech,
   _aicPhotos, _aicTarget, sm-auth.js의 smWorkerJson을 그대로 쓴다.
   플래너는 계획 플래너와 완료 플래너(타임테이블이 적히는 쪽)에 코멘트를 따로 쓴다: 부탁은 플래너 한 장(pid)마다 한다.
   Claude에게 다시 부탁하면 그 자리의 옛 Claude 초안은 지운다 (Gemini 초안은 둔다). */
var AIV_KIND = { planner: '플래너 코멘트', homework: '숙제 코멘트', clinic: '클리닉 내용', parent: '학부모 메모' };
var AIV_FIELD = { homework: 'rmComment', clinic: 'rmCli', parent: 'rmNote' };
var AIV_SRC = { c: 'Claude', g: 'Gemini' };
var _aicCtx = null, _aicLog = null, _aicLogNote = '', _aicPollT = null, _aicPollEnd = 0, _aicAuto = '';

function aicApi(p, b) { return smWorkerJson('/claude/aic/' + p, JSON.stringify(b || {}), { 'Content-Type': 'application/json' }); }
// 말투 본보기: 성민gram 의 말투_예시.md 에 적힌 선생님의 실제 코멘트 (Claude 초안과 같은 파일). 받지 못하면 빈 목록으로 그냥 만든다.
// 줄 앞의 [플래너]·[숙제]·[클리닉]·[학부모] 로 나눈다. 학생만 읽는 플래너와 숙제는 서로의 것도 뒤에 붙여 쓴다. 표시 없는 줄은 어디에나 쓴다
var _aicVo = null, AIC_VO_TAG = { planner: '플래너', homework: '숙제', clinic: '클리닉', parent: '학부모' };
async function aicVoice(kind) {
  if (!_aicVo || Date.now() - _aicVo.at > 60000) {
    try {
      var r = await Promise.race([aicApi('voice'), new Promise(function (_, no) { setTimeout(function () { no(new Error('시간 초과')); }, 5000); })]);
      _aicVo = { at: Date.now(), rows: Array.isArray(r.rows) ? r.rows : [] };
    } catch (e) { _aicVo = { at: Date.now(), rows: _aicVo ? _aicVo.rows : [] }; }
  }
  var mine = [], any = [], near = [], me = AIC_VO_TAG[kind], pal = kind === 'planner' ? '숙제' : kind === 'homework' ? '플래너' : '';
  _aicVo.rows.forEach(function (t) {
    var m = /^\[(플래너|숙제|클리닉|학부모)\]\s*(.*)$/.exec(String(t)), x = (m ? m[2] : String(t)).trim();
    if (x) (!m ? any : m[1] === me ? mine : m[1] === pal ? near : []).push(x);
  });
  return mine.concat(any, near).slice(0, 15);
}
function aivEsc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function aivTime(ms) { var d = new Date(ms || 0); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
function aivDayLabel(ds) { var p = String(ds).split('-').map(Number), d = new Date(p[0], p[1] - 1, p[2]); return p[1] + '월 ' + p[2] + '일 (' + '일월화수목금토'[d.getDay()] + ')'; }
function aivServerMsg(e) {
  return (e && (e.code === 404 || e.code === 500)) ? '로그인 서버(Worker)를 새 코드로 바꾸면 쓸 수 있어요' : ((e && e.message) || '처리하지 못했어요');
}
// 풀이 컴퓨터(성민gram)가 요즘 다녀갔는지 (1분마다 오므로 3분 넘게 소식이 없으면 꺼진 것으로 본다)
function aivNbAlive(d) { return !!(d && d.nb && d.nbSeen && d.now - d.nbSeen < 180000); }
// 초안 글을 화면에 보일 모양으로: 학부모 메모의 {이름} 자리를 그 학생 이름으로
function aivShow(d) { return d.kind === 'parent' && typeof aicFillName === 'function' ? aicFillName(d.text, d.sid) : d.text; }

function aivStyle() {
  if (document.getElementById('aivStyle')) return;
  var st = document.createElement('style');
  st.id = 'aivStyle';
  st.textContent =
    '.aic-go2{width:100%;margin-top:8px;border:1px solid rgba(84,67,214,.28);border-radius:15px;padding:12px;background:#fff;color:#5443D6;font-size:13.5px;font-weight:700;font-family:inherit;cursor:pointer}' +
    '.aic-go2:hover{background:#F7F5FE}.aic-go2:disabled{color:#6E6C78;border-color:#EFECF9;cursor:not-allowed;background:#fff}' +
    '.aic-go2 small{display:block;font-size:12px;font-weight:500;color:#6E6C78;margin-top:2px}' +
    '.aic-log{margin-top:18px;border-top:1px solid #EFECF9;padding-top:4px}' +
    '.aic-log .aic-lb span{font-weight:500;color:#6E6C78;letter-spacing:0}' +
    '.aic-wait{font-size:12.5px;color:#4A4570;background:#F7F5FE;border-radius:12px;padding:10px 12px;margin-bottom:9px;line-height:1.55}' +
    '.aic-wait.bad{color:#8A4A1C;background:#FDF6EC}' +
    '.aic-rec{display:flex;align-items:center;gap:7px;font-size:12px;color:#6E6C78;margin:10px 2px 4px}' +
    '.aic-src{font-size:12px;font-weight:700;border-radius:99px;padding:2px 9px;background:#EFECF9;color:#5F5B85}' +
    '.aic-src.c{background:#E9E5FB;color:#4534B8}' +
    '.aic-recx{margin-left:auto;border:none;background:none;color:#6E6C78;font-size:12px;font-family:inherit;cursor:pointer;padding:2px 4px}' +
    '.aic-recx:hover{color:#3D3860;text-decoration:underline}' +
    '.aic-recnote{font-size:12px;color:#6E6C78;margin:-4px 4px 8px}' +
    '.aic-none{font-size:12.5px;color:#6E6C78;padding:6px 2px 2px}' +
    '.aiv{max-width:none}' +
    '.aiv-top{display:flex;align-items:center;gap:8px;margin-bottom:12px}' +
    '.aiv-top h2{font-size:26px;font-weight:800;letter-spacing:-.035em;color:#1D1C24;margin:0;flex:1}' +
    '.aiv-lead{font-size:12px;color:#5F5B85;background:#F7F5FE;border-radius:12px;padding:9px 12px;line-height:1.6;margin-bottom:14px}' +
    '.aiv-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin-bottom:12px}' +
    '.aiv-date{display:flex;align-items:center;gap:4px;font-size:14px;font-weight:700;color:#3D3860}' +
    '.aiv-date button{border:none;background:#fff;color:#5443D6;border-radius:9px;width:30px;height:30px;font-size:15px;cursor:pointer;box-shadow:0 0 0 1px rgba(84,67,214,.2) inset;font-family:inherit}' +
    '.aiv-date b{min-width:108px;text-align:center;font-weight:700}' +
    '.aiv-seg{display:flex;background:#EFECF9;border-radius:11px;padding:3px;gap:2px}' +
    '.aiv-seg button{border:none;background:none;border-radius:9px;padding:6px 11px;font-size:12.5px;font-weight:600;color:#5F5B85;cursor:pointer;font-family:inherit}' +
    '.aiv-seg button.on{background:#fff;color:#3D3860;box-shadow:0 1px 3px rgba(61,56,96,.12)}' +
    '.aiv-sel{border:1px solid rgba(139,127,217,.25);border-radius:10px;padding:6px 9px;font-size:12.5px;font-family:inherit;color:#3D3860;background:#fff}' +
    '.aiv-ask{background:#fff;border-radius:16px;box-shadow:var(--sh-card,0 1px 3px rgba(61,56,96,.08));padding:12px 14px;margin-bottom:12px}' +
    '.aiv-ask-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}' +
    '.aiv-ask input[type=text]{flex:1;min-width:200px;border:1.5px solid rgba(139,127,217,.2);border-radius:11px;padding:8px 11px;font-size:13px;font-family:inherit;color:#3D3860;background:#FBFAFE;outline:none}' +
    '.aiv-ask input[type=text]:focus{border-color:#A89BEB}' +
    '.aiv-go{border:none;border-radius:11px;padding:9px 16px;background:#5443D6;color:#fff;font-size:13px;font-weight:700;font-family:inherit;cursor:pointer}' +
    '.aiv-go:disabled{background:#EFECF9;color:#6E6C78;cursor:not-allowed}' +
    '.aiv-hint{font-size:12px;color:#6E6C78;margin-top:8px;line-height:1.55}' +
    '.aiv-hint.bad{color:#8A4A1C}' +
    '.aiv-all{display:flex;align-items:center;gap:8px;font-size:12.5px;color:#5F5B85;margin:4px 4px 8px}' +
    '.aiv-row{background:#fff;border-radius:16px;box-shadow:var(--sh-card,0 1px 3px rgba(61,56,96,.08));padding:11px 14px;margin-bottom:8px}' +
    '.aiv-row-h{display:flex;align-items:center;gap:9px;flex-wrap:wrap}' +
    '.aiv-row-h input[type=checkbox],.aiv-all input{width:17px;height:17px;accent-color:#5443D6;cursor:pointer;flex-shrink:0}' +
    '.aiv-name{font-size:13.5px;font-weight:700;color:#3D3860}' +
    '.aiv-cls{font-size:12px;color:#6E6C78}' +
    '.aiv-pt{font-size:12px;font-weight:700;border-radius:99px;padding:2px 9px;background:#EFECF9;color:#5F5B85}' +
    '.aiv-pt.done{background:#E9E5FB;color:#4534B8}' +
    '.aiv-st{font-size:12px;color:#6E6C78}' +
    '.aiv-st.ok{color:#23705A}.aiv-st.bad{color:#8A4A1C}.aiv-st.run{color:#5443D6}' +
    '.aiv-row-h .btn-sm{margin-left:auto}' +
    '.aiv-row-h .btn-sm + .btn-sm{margin-left:0}' +
    '.aiv-drafts{margin-top:9px;display:grid;gap:7px}' +
    '.aiv-d{display:flex;gap:9px;align-items:flex-start;background:#FBFAFE;border:1px solid rgba(139,127,217,.14);border-radius:13px;padding:10px 12px;cursor:pointer;transition:.15s}' +
    '.aiv-d:hover{border-color:#A89BEB}' +
    '.aiv-d.on{border-color:#5443D6;background:#F4F1FE}' +
    '.aiv-d p{margin:0;flex:1;font-size:13.5px;line-height:1.7;color:#3D3860;word-break:keep-all}' +
    '.aiv-d small{display:block;font-size:12px;color:#6E6C78;margin-top:3px}' +
    '.aiv-edit{margin-top:9px}' +
    '.aiv-edit textarea{width:100%;min-height:70px;border:1.5px solid #E4DFF6;border-radius:11px;padding:9px 11px;font-size:13px;line-height:1.6;font-family:inherit;resize:vertical;color:#3D3860;box-sizing:border-box;outline:none}' +
    '.aiv-edit textarea:focus{border-color:#A89BEB}' +
    '.aiv-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px;justify-content:flex-end;align-items:center}' +
    '.aiv-acts span{font-size:12px;color:#6E6C78;margin-right:auto}' +
    '.aiv-pri{background:#5443D6 !important;color:#fff !important;box-shadow:none !important}' +
    '.aiv-empty{font-size:12.5px;color:#6E6C78;background:#fff;border-radius:14px;padding:16px;text-align:center;line-height:1.7}' +
    '.aiv-seg button{white-space:nowrap}' +
    '@media(max-width:768px){.aiv-top{padding-left:52px;min-height:40px}.aiv-top h2{font-size:22px}.aiv-row-h .btn-sm{margin-left:0}' +
    '.aiv-seg{max-width:100%;overflow-x:auto}.aiv-seg button{padding:6px 9px}.aiv-ask input[type=text]{min-width:0;flex-basis:100%}}';
  document.head.appendChild(st);
}

/* ══════════ 1. 초안 창: 초안 기록 + Claude에게 부탁 ══════════ */
// openAic 이 부른다. opt: {sid, date, pid} (없으면 고른 학생·기록 창의 날짜)
function aicLogOpen(opt) {
  aivStyle();
  var rm = document.getElementById('rm'), rd = document.getElementById('rmDate');
  _aicCtx = {
    sid: (opt && opt.sid) || uid_ || '',
    date: (opt && opt.date) || (rm && rm.classList.contains('open') && rd && rd.value) || today(),
    pid: (opt && opt.pid) || ''
  };
  _aicLog = null; _aicLogNote = ''; _aicAuto = '';
  aicLogDraw();
  aicLogLoad();
}
function aicLogClose() { if (_aicPollT) { clearTimeout(_aicPollT); _aicPollT = null; } _aicCtx = null; }
// 미리 넣어 둔 플래너 사진: Claude에게 부탁할 때는 서버가 그 사진을 직접 읽으므로 다시 보내지 않는다
function aicAutoPhoto(src) { _aicAuto = src || ''; }

function aicLogMine(list) {
  var c = _aicCtx;
  return (list || []).filter(function (x) { return x.kind === _aicKind && (_aicKind !== 'planner' || !c.pid || !x.pid || x.pid === c.pid); });
}
async function aicLogLoad() {
  var c = _aicCtx;
  if (!c || !c.sid) { aicLogDraw(); return; }
  try {
    var d = await aicApi('list', { date: c.date, sid: c.sid });
    if (_aicCtx !== c) return;
    var had = _aicLog ? aicLogMine(_aicLog.jobs).some(function (j) { return j.status === 'open'; }) : false;
    _aicLog = d; _aicLogNote = '';
    var open = aicLogMine(d.jobs).some(function (j) { return j.status === 'open'; });
    if (had && !open) toast(aicLogMine(d.jobs).some(function (j) { return j.status === 'failed'; }) ? 'Claude가 초안을 쓰지 못했어요' : 'Claude 초안이 왔어요');
    if (_aicPollT) { clearTimeout(_aicPollT); _aicPollT = null; }
    if (open && Date.now() < _aicPollEnd) _aicPollT = setTimeout(aicLogLoad, 8000);
  } catch (e) {
    if (_aicCtx !== c) return;
    _aicLog = null; _aicLogNote = aivServerMsg(e);
  }
  aicLogDraw();
}
function aicLogDraw() {
  var el = document.getElementById('aicLog'), btn = document.getElementById('aicClaudeBtn');
  if (!el || !_aicCtx) return;
  var c = _aicCtx, h = '<div class="aic-lb">초안 기록 <span>' + aivEsc(aivDayLabel(c.date)) + ' · 저장해야 학생에게 가요</span></div>';
  if (btn) btn.disabled = !c.sid;
  if (!c.sid) { el.innerHTML = h + '<div class="aic-none">학생을 고르면 초안 기록이 남아요.</div>'; return; }
  if (_aicLogNote) { el.innerHTML = h + '<div class="aic-none">초안 기록과 Claude 초안: ' + aivEsc(_aicLogNote) + '</div>'; return; }
  if (!_aicLog) { el.innerHTML = h + '<div class="aic-none">불러오는 중...</div>'; return; }
  var jobs = aicLogMine(_aicLog.jobs), list = aicLogMine(_aicLog.drafts);
  jobs.forEach(function (j) {
    if (j.status === 'open') h += '<div class="aic-wait">' + (aivNbAlive(_aicLog) ? 'Claude가 쓰는 중이에요. 보통 1~3분 걸려요. 이 창을 닫아도 초안은 여기에 남아요.' :
      'Claude에게 부탁해 두었어요. 풀이 컴퓨터(성민gram)가 꺼져 있어 켜지면 써요.') + '</div>';
    else h += '<div class="aic-wait bad">' + aivEsc(String(j.note || '실패').replace(/^실패:\s*/, 'Claude가 쓰지 못했어요: ')) + ' 아래 ‘Claude에게 부탁’을 다시 누를 수 있어요.</div>';
  });
  if (!list.length) h += jobs.length ? '' : '<div class="aic-none">아직 없어요. 초안을 만들면 여기에 남아요.</div>';
  var last = '';
  list.forEach(function (d) {
    var head = d.src + '|' + d.at;
    if (head !== last) {
      h += '<div class="aic-rec"><span class="aic-src ' + aivEsc(d.src) + '">' + (AIV_SRC[d.src] || 'AI') + '</span>' + aivTime(d.at) + '</div>';
      if (d.note) h += '<div class="aic-recnote">Claude 메모: ' + aivEsc(d.note) + '</div>';
      last = head;
    }
    h += '<div class="aic-card" onclick="useAicDraft(this)">' + aivEsc(aivShow(d)) + '</div>';
  });
  el.innerHTML = h;
}
// Gemini가 만든 초안을 기록에 남긴다 (runAic 이 부른다). 실패해도 초안 창은 그대로 쓴다
// ctx, kind: 초안을 부탁할 때의 학생과 종류 (만드는 사이 다른 학생 창을 열었을 때)
function aicLogSave(texts, ctx, kind) {
  var c = ctx || _aicCtx;
  if (!c || !c.sid || !texts || !texts.length) return;
  aicApi('log', { sid: c.sid, date: c.date, kind: kind || _aicKind, pid: c.pid, texts: texts, src: 'g' })
    .then(function () { if (_aicCtx === c) aicLogLoad(); })
    .catch(function (e) { if (_aicCtx === c && !_aicLog) { _aicLogNote = aivServerMsg(e); aicLogDraw(); } });
}
// 기록 창에 적어 둔(아직 저장하지 않은) 내용도 Claude가 보게 한다
function aicFormNow() {
  var rm = document.getElementById('rm'), c = _aicCtx;
  if (!rm || !rm.classList.contains('open') || !c || c.sid !== uid_ || document.getElementById('rmDate').value !== c.date) return null;
  var v = function (id) { var e = document.getElementById(id); return e ? String(e.value || '').trim() : ''; };
  var ev = parseInt(v('rmEval'), 10), sid = v('rmId'), saved = sid ? ((sessions[uid_] || {})[sid] || {}) : {};
  var f = { prog: v('rmProg'), prevHw: v('rmPrevHw'), hwC: v('rmHwC'), comment: v('rmComment'), cli: v('rmCli'), special: v('rmSpecial'), note: v('rmNote'),
    absent: document.getElementById('rmAbsent').checked ? 1 : 0, late: document.getElementById('rmLate').checked ? 1 : 0 };
  if (ev >= 0 && ev <= 5) f.eval = ev;
  if (saved.tests) f.tests = saved.tests;
  return f;
}
// 완료 플래너 코멘트를 쓸 때: 같은 날 계획 플래너에 달아 둔 코멘트 (없으면 빈 글)
function aicPlanComment(kind, c) {
  var ps = (c && planners[c.sid]) || {}, me = c && ps[c.pid];
  if (kind !== 'planner' || !me || me.type !== 'done') return '';
  var x = Object.keys(ps).map(function (k) { return ps[k]; }).filter(function (p) { return p && p.date === me.date && p.type !== 'done' && String(p.comment || '').trim(); })
    .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); })[0];
  return x ? String(x.comment).replace(/[<>"\s]+/g, ' ').trim().slice(0, 400) : '';
}
async function aicAskClaude() {
  var c = _aicCtx, btn = document.getElementById('aicClaudeBtn'), res = document.getElementById('aicRes');
  if (!c || !c.sid) { toast('학생을 먼저 골라 주세요'); return; }
  var notes = ((document.getElementById('aicPhotoNotes') || {}).value || '').trim();
  var photos = (_aicPhotos || []).filter(function (s) { return s !== _aicAuto; });
  btn.disabled = true;
  try {
    var d = await aicApi('ask', { jobs: [{ kind: _aicKind, sid: c.sid, date: c.date, pid: c.pid }], memo: collectAicKeywords(), notes: notes,
      tone: _aicTone, speech: aicCasual() ? 'ban' : 'jon', photos: photos, form: _aicKind === 'planner' ? null : aicFormNow() });
    if (!d.asked) res.innerHTML = '<div class="aic-err">' + aivEsc(((d.skipped || [])[0] || {}).why || '부탁하지 못했어요') + '</div>';
    else {
      res.innerHTML = '';
      var old = aicLogMine((_aicLog || {}).drafts).filter(function (x) { return x.src === 'c' && (_aicKind !== 'planner' || !c.pid || x.pid === c.pid); }).map(function (x) { return x.id; });
      await aivDropOld(old);   // 다시 부탁하면 전에 Claude가 쓴 초안은 지운다 (Gemini 초안은 둔다)
      toast(aivNbAlive(d) ? 'Claude에게 부탁했어요. 보통 1~3분 안에 아래 기록에 떠요' : 'Claude에게 부탁했어요. 풀이 컴퓨터가 켜지면 써요');
      _aicPollEnd = Date.now() + 15 * 60000;
      aicLogLoad();
      var lg = document.getElementById('aicLog'); if (lg && lg.scrollIntoView) lg.scrollIntoView({ block: 'nearest' });
    }
  } catch (e) { res.innerHTML = '<div class="aic-err">Claude 초안: ' + aivEsc(aivServerMsg(e)) + '</div>'; }
  btn.disabled = false;
}

/* ══════════ 2. 'AI 초안' 화면: 날짜별 기록 + 여러 명 한꺼번에 ══════════ */
// 줄(row) 하나 = 학생 한 명. 단, 플래너는 계획 플래너와 완료 플래너를 따로 다루므로 플래너 한 장이 한 줄이다
var _avDate = null, _avKind = 'planner', _avCls = '', _avSel = {}, _avData = null, _avErr = '', _avBusy = false, _avT = null, _avEnd = 0;
var _avMemo = '', _avTone = 'warm', _avSpeech = null, _avText = {}, _avPick = {}, _avSkip = {}, _avTouched = false, _avMap = {};

function aivEnsureDom() {
  if (document.getElementById('aicView')) return;
  aivStyle();
  var main = document.querySelector('.main');
  if (!main) return;
  var panel = document.createElement('div');
  panel.id = 'aicView';
  panel.style.cssText = 'display:none;padding:22px';
  main.insertBefore(panel, main.firstChild);
  if (typeof SM_PANELS !== 'undefined' && SM_PANELS.indexOf('aicView') < 0) SM_PANELS.push('aicView');
  var after = document.getElementById('sbClaude') || document.getElementById('sbToday'), before = document.getElementById('sbPlanner');
  var it = document.createElement('div');
  it.className = 'sb-consult'; it.id = 'sbAic';
  it.onclick = function () { showAicView(); };
  it.innerHTML = '<span class="sb-consult-label">AI 초안</span>';
  if (after && after.parentNode) after.parentNode.insertBefore(it, after.nextSibling);
  else if (before && before.parentNode) before.parentNode.insertBefore(it, before);
}
function showAicView() {
  if (typeof closeSidebar === 'function') closeSidebar();
  aivEnsureDom();
  mode = 'aic'; uid_ = null;
  smShowPanel('aicView');
  renderSidebar();
  if (!_avDate) _avDate = today();
  if (_avSpeech == null) _avSpeech = (typeof _aicSpeech !== 'undefined' && _aicSpeech === 'jon') ? 'jon' : 'ban';
  aivRender();
  aivLoad(true);
}
function aivSetDate(dir) {
  if (dir === 0) _avDate = today();
  else { var p = _avDate.split('-').map(Number), d = new Date(p[0], p[1] - 1, p[2] + dir); _avDate = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  aivReset(); aivLoad(true);
}
function aivSetKind(k) { _avKind = k; aivReset(); aivPreselect(); aivRender(); }
// 플래너: 코멘트도 초안도 아직 없는 플래너를 미리 고른다 (선생님이 손대기 전에만)
function aivPreselect() {
  if (_avKind !== 'planner' || _avTouched || !_avData) return;
  aivRows().forEach(function (r) {
    if (!String(r.p.comment || '').trim() && !aivOf(_avData.drafts, r).length && !aivOf(_avData.jobs, r).length) _avSel[r.key] = true;
  });
}
function aivSetCls(v) { _avCls = v; _avSel = {}; _avTouched = false; aivPreselect(); aivRender(); }
function aivReset() { _avSel = {}; _avText = {}; _avPick = {}; _avSkip = {}; _avTouched = false; }

// 그 날짜에 학생이 낸 플래너 (사진 있는 것): 계획 플래너와 완료 플래너에서 가장 나중 것 하나씩
function aivPlanner(sid) {
  var sp = planners[sid] || {}, list = [];
  Object.keys(sp).forEach(function (pid) {
    var p = sp[pid];
    if (p && p.date === _avDate && (p.hasImage || p.imageData || p.thumbData || p.imageUrl)) list.push({ pid: pid, p: p });
  });
  list.sort(function (a, b) { return (b.p.ts || 0) - (a.p.ts || 0); });
  return { plan: list.filter(function (x) { return x.p.type !== 'done'; })[0] || null, done: list.filter(function (x) { return x.p.type === 'done'; })[0] || null };
}
// 이 줄의 초안·부탁. 플래너는 그 플래너(pid) 것만
function aivOf(list, r) {
  return (list || []).filter(function (x) { return x.sid === r.sid && x.kind === _avKind && (_avKind !== 'planner' || x.pid === r.pid); });
}
// 화면에 보일 줄: 반 거름. 플래너는 그 날짜에 낸 계획·완료 플래너마다 한 줄
function aivRows() {
  var out = [];
  Object.keys(students).filter(function (sid) {
    var s = students[sid];
    return s && (!_avCls || (s.cls || '미지정') === _avCls);
  }).sort(function (a, b) {
    return (students[a].cls || '').localeCompare(students[b].cls || '', 'ko') || (students[a].name || '').localeCompare(students[b].name || '', 'ko');
  }).forEach(function (sid) {
    if (_avKind !== 'planner') { out.push({ key: sid, sid: sid, pid: '', type: '', p: null }); return; }
    var pl = aivPlanner(sid);
    if (pl.plan) out.push({ key: sid + '|' + pl.plan.pid, sid: sid, pid: pl.plan.pid, type: 'plan', p: pl.plan.p });
    if (pl.done) out.push({ key: sid + '|' + pl.done.pid, sid: sid, pid: pl.done.pid, type: 'done', p: pl.done.p });
  });
  return out;
}
async function aivLoad(fresh) {
  if (_avBusy) return;
  _avBusy = true;
  var date = _avDate;
  if (fresh) { _avData = null; _avErr = ''; aivRender(); }
  try {
    var jobs = [aicApi('list', { date: date })];
    if (fresh) jobs.push(db.ref('smPlanners').get().then(function (s) { planners = s.val() || {}; }));   // 플래너 현황과 같은 읽기 (사진은 들어 있지 않다)
    var r = await Promise.all(jobs);
    if (date !== _avDate) { _avBusy = false; return aivLoad(true); }
    var was = _avData ? JSON.stringify([_avData.drafts, _avData.jobs]) : '';
    _avData = r[0]; _avErr = '';
    if (fresh) aivPreselect();
    var typing = document.activeElement && document.activeElement.closest && document.activeElement.closest('#aicView') && /TEXTAREA|INPUT/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox';
    if (fresh || (was !== JSON.stringify([_avData.drafts, _avData.jobs]) && !typing)) aivRender();
  } catch (e) { _avErr = aivServerMsg(e); aivRender(); }
  _avBusy = false;
  if (_avT) { clearTimeout(_avT); _avT = null; }
  var open = _avData && (_avData.jobs || []).some(function (j) { return j.status === 'open'; });
  if (open && mode === 'aic' && Date.now() < _avEnd) _avT = setTimeout(function () { if (mode === 'aic') aivLoad(false); }, 10000);
}

function aivRowHtml(r) {
  var s = students[r.sid], d = _avData || {}, drafts = aivOf(d.drafts, r), jobs = aivOf(d.jobs, r);
  var st = [], cls = '';
  if (r.p) st.push(String(r.p.comment || '').trim() ? '코멘트 있음' : '코멘트 없음');
  var job = jobs[0];
  if (job && job.status === 'open') { st.push('Claude가 쓰는 중'); cls = 'run'; }
  else if (job && job.status === 'failed') { st.push(String(job.note || '실패').replace(/^실패:\s*/, '쓰지 못함: ')); cls = 'bad'; }
  else if (_avSkip[r.key]) { st.push(_avSkip[r.key]); cls = 'bad'; }
  if (drafts.length) st.push('초안 ' + drafts.length + '개');
  var kindName = r.type === 'done' ? '완료 플래너' : r.type === 'plan' ? '계획 플래너' : '';
  var h = '<div class="aiv-row" data-key="' + aivEsc(r.key) + '"><div class="aiv-row-h">' +
    '<input type="checkbox" aria-label="' + aivEsc((s.name || '') + ' ' + kindName) + ' 고르기"' + (_avSel[r.key] ? ' checked' : '') + ' onchange="aivCheck(this)">' +
    '<span class="aiv-name">' + aivEsc(s.name || '?') + '</span>' +
    (kindName ? '<span class="aiv-pt ' + r.type + '">' + (r.type === 'done' ? '완료' : '계획') + '</span>' : '') +
    '<span class="aiv-cls">' + aivEsc(s.cls || '미지정') + '</span>' +
    '<span class="aiv-st ' + cls + '">' + aivEsc(st.join(' · ')) + '</span>' +
    (r.p ? '<button class="btn-sm bo" onclick="aivPhoto(this)">사진 보기</button>' : '') +
    '</div>';
  if (drafts.length) {
    h += '<div class="aiv-drafts">' + drafts.map(function (x) {
      return '<div class="aiv-d' + (_avPick[r.key] === x.id ? ' on' : '') + '" data-id="' + x.id + '" onclick="aivUse(this)"><span class="aic-src ' + aivEsc(x.src) + '">' + (AIV_SRC[x.src] || 'AI') + '</span>' +
        '<p>' + aivEsc(aivShow(x)) + (x.note ? '<small>Claude 메모: ' + aivEsc(x.note) + '</small>' : '') + '</p></div>';
    }).join('') + '</div>';
    if (r.p) {
      var cur = _avText[r.key] != null ? _avText[r.key] : String(r.p.comment || '');
      h += '<div class="aiv-edit"><textarea aria-label="' + aivEsc((s.name || '') + ' ' + kindName) + ' 코멘트" placeholder="초안을 누르면 여기에 들어와요. 고친 뒤 저장하세요" oninput="aivType(this)">' + aivEsc(cur) + '</textarea>' +
        '<div class="aiv-acts"><span>' + kindName + '에 달려요</span><button class="btn-sm aiv-pri" onclick="aivSavePlanner(this)">코멘트로 저장</button></div></div>';
    }
  }
  return h + '</div>';
}
function aivRender() {
  var el = document.getElementById('aicView');
  if (!el) return;
  var clsList = Object.keys(Object.keys(students).reduce(function (a, sid) { a[(students[sid] || {}).cls || '미지정'] = 1; return a; }, {})).sort(function (a, b) { return a.localeCompare(b, 'ko'); });
  var h = '<div class="aiv"><div class="aiv-top"><h2>AI 초안</h2><button class="btn-sm bo" onclick="aivLoad(true)">새로고침</button></div>' +
    '<div class="aiv-lead">Gemini와 Claude가 쓴 초안이 날짜별로 여기에 남아요. 여기서는 아무것도 자동으로 보내지 않아요. ' +
    '초안을 골라 저장 버튼을 눌러야 학생·학부모 화면에 올라가요.</div>' +
    '<div class="aiv-bar"><div class="aiv-date"><button aria-label="하루 전" onclick="aivSetDate(-1)">‹</button><b>' + aivEsc(aivDayLabel(_avDate)) + '</b>' +
    '<button aria-label="하루 뒤" onclick="aivSetDate(1)">›</button>' + (_avDate !== today() ? '<button style="width:auto;padding:0 10px;font-size:12.5px;font-weight:600" onclick="aivSetDate(0)">오늘</button>' : '') + '</div>' +
    '<div class="aiv-seg">' + Object.keys(AIV_KIND).map(function (k) { return '<button class="' + (k === _avKind ? 'on' : '') + '" onclick="aivSetKind(\'' + k + '\')">' + AIV_KIND[k] + '</button>'; }).join('') + '</div>' +
    '<select class="aiv-sel" aria-label="반" onchange="aivSetCls(this.value)"><option value="">모든 반</option>' + clsList.map(function (c) { return '<option' + (c === _avCls ? ' selected' : '') + '>' + aivEsc(c) + '</option>'; }).join('') + '</select></div>';
  if (_avErr) { el.innerHTML = h + '<div class="aiv-empty">' + aivEsc(_avErr) + '</div></div>'; return; }
  if (!_avData) { el.innerHTML = h + '<div class="aiv-empty">불러오는 중...</div></div>'; return; }
  var rows = aivRows(), n = rows.filter(function (r) { return _avSel[r.key]; }).length, unit = _avKind === 'planner' ? '장' : '명';
  _avMap = {}; rows.forEach(function (r) { _avMap[r.key] = r; });
  var casual = _avKind === 'planner' || _avKind === 'homework';
  var chip = function (on, js, label) { return '<button class="aic-chip' + (on ? ' on' : '') + '" onclick="' + js + '">' + label + '</button>'; };
  h += '<div class="aiv-ask"><div class="aiv-ask-row"><input type="text" id="aivMemo" maxlength="300" aria-label="고른 학생 모두에게 줄 메모" placeholder="' +
    (_avKind === 'clinic' ? '클리닉에서 다룬 내용 (예: 수열의 합 유제 3번 유형 반복)' : '고른 학생 모두에게 줄 메모 (없어도 돼요)') + '" value="' + aivEsc(_avMemo) + '" oninput="_avMemo=this.value">' +
    '<button class="aiv-go" id="aivGo"' + (n ? '' : ' disabled') + ' onclick="aivAsk()">Claude에게 부탁' + (n ? ' (' + n + unit + ')' : '') + '</button></div>' +
    '<div class="aiv-ask-row" style="margin-top:8px">' + chip(_avTone === 'warm', "_avTone='warm';aivRender()", '따뜻하게') + chip(_avTone === 'plain', "_avTone='plain';aivRender()", '담백하게') + chip(_avTone === 'firm', "_avTone='firm';aivRender()", '단호하게') +
    (casual ? '<span style="width:6px"></span>' + chip(_avSpeech === 'ban', "_avSpeech='ban';aivRender()", '반말') + chip(_avSpeech !== 'ban', "_avSpeech='jon';aivRender()", '높임말') : '') + '</div>' +
    '<div class="aiv-hint' + (_avData.nb && !aivNbAlive(_avData) ? ' bad' : '') + '">' +
    (!_avData.nb ? 'Claude 연결이 서버에 설정되어 있지 않아요.' : !aivNbAlive(_avData) ? '풀이 컴퓨터(성민gram)가 꺼져 있어요. 부탁해 두면 켜졌을 때 써요.' :
      (_avKind === 'planner' ? '계획 플래너와 완료 플래너에 코멘트를 따로 써요. 계획은 세운 계획을, 완료는 타임테이블과 실제로 한 것을 보고 써요. ' : 'Claude가 그 날짜 수업 기록과 최근 3주 기록을 보고 써요. 그 날짜 기록이 없는 학생은 건너뛰어요. ') +
      '다시 부탁하면 전에 Claude가 쓴 초안은 지워지고 새로 써요. 6개에 2~4분쯤 걸려요.') + '</div></div>';
  if (!rows.length) h += '<div class="aiv-empty">' + (_avKind === 'planner' ? '이 날짜에 플래너 사진을 낸 학생이 없어요.' : '학생이 없어요.') + '</div>';
  else {
    h += '<label class="aiv-all"><input type="checkbox"' + (rows.every(function (r) { return _avSel[r.key]; }) ? ' checked' : '') + ' onchange="aivCheckAll(this.checked)">모두 고르기 · ' + rows.length + unit + '</label>' +
      rows.map(aivRowHtml).join('');
  }
  el.innerHTML = h + '</div>';
}
function aivRowOf(el) { var r = el && el.closest ? el.closest('.aiv-row') : null; return (r && _avMap[r.getAttribute('data-key')]) || null; }
function aivGoLabel() {
  var b = document.getElementById('aivGo'); if (!b) return;
  var n = aivRows().filter(function (r) { return _avSel[r.key]; }).length;
  b.disabled = !n; b.textContent = 'Claude에게 부탁' + (n ? ' (' + n + (_avKind === 'planner' ? '장' : '명') + ')' : '');
}
function aivCheck(el) { var r = aivRowOf(el); if (!r) return; _avTouched = true; if (el.checked) _avSel[r.key] = true; else delete _avSel[r.key]; aivGoLabel(); }
function aivCheckAll(on) {
  _avTouched = true; _avSel = {};
  if (on) aivRows().forEach(function (r) { _avSel[r.key] = true; });
  aivRender();
}
function aivType(el) { var r = aivRowOf(el); if (r) _avText[r.key] = el.value; }
async function aivPhoto(el) {
  var r = aivRowOf(el); if (!r || !r.p) return;
  var src = r.p.imageData || r.p.thumbData || r.p.imageUrl || await loadPlannerImg(r.pid);
  if (src) openLightbox(src); else toast('사진을 찾지 못했어요');
}
// 다시 부탁하면 전에 Claude가 쓴 초안은 지운다 (Gemini 초안은 그대로 둔다). ids: 지울 기록 번호들
async function aivDropOld(ids) {
  for (var i = 0; i < ids.length; i += 8) await Promise.all(ids.slice(i, i + 8).map(function (id) { return aicApi('del', { id: id }).catch(function () {}); }));
}
async function aivAsk() {
  var rows = aivRows().filter(function (r) { return _avSel[r.key]; });
  if (!rows.length) return;
  var jobs = rows.map(function (r) { return { kind: _avKind, sid: r.sid, date: _avDate, pid: r.pid }; });
  var btn = document.getElementById('aivGo'); btn.disabled = true; btn.textContent = '부탁하는 중...';
  var asked = 0, skipped = 0, last = null, skipSid = {};
  try {
    for (var i = 0; i < jobs.length; i += 50) {
      var d = await aicApi('ask', { jobs: jobs.slice(i, i + 50), memo: _avMemo, tone: _avTone, speech: _avSpeech === 'ban' ? 'ban' : 'jon' });
      asked += d.asked || 0; last = d;
      (d.skipped || []).forEach(function (x) { skipped++; skipSid[x.sid] = x.why; });
    }
    var old = [];
    rows.forEach(function (r) {
      if (skipSid[r.sid]) { _avSkip[r.key] = skipSid[r.sid]; return; }
      delete _avSel[r.key]; delete _avSkip[r.key]; delete _avPick[r.key];
      aivOf((_avData || {}).drafts, r).forEach(function (x) { if (x.src === 'c') old.push(x.id); });
    });
    await aivDropOld(old);
    toast(asked ? asked + (_avKind === 'planner' ? '장' : '명') + ' 부탁했어요' + (skipped ? ' · ' + skipped + '명은 건너뜀' : '') + (aivNbAlive(last) ? '. 초안이 오면 여기에 떠요' : '. 풀이 컴퓨터가 켜지면 써요') : '부탁할 수 있는 학생이 없었어요');
    _avEnd = Date.now() + 40 * 60000;
    _avBusy = false; await aivLoad(false); aivRender();
  } catch (e) { toast('부탁하지 못했어요: ' + aivServerMsg(e)); aivRender(); }
}
// 초안 고르기. 플래너는 아래 칸에 넣고(저장은 따로), 그 밖에는 그 학생의 기록 창을 열어 해당 칸에 넣는다
function aivUse(el) {
  var r = aivRowOf(el), id = Number(el.getAttribute('data-id'));
  var d = ((_avData || {}).drafts || []).filter(function (x) { return x.id === id; })[0];
  if (!r || !d) return;
  var text = aivShow(d);
  _avPick[r.key] = id;
  if (_avKind === 'planner') {
    _avText[r.key] = text;
    var row = el.closest('.aiv-row'), ta = row.querySelector('textarea');
    row.querySelectorAll('.aiv-d').forEach(function (x) { x.classList.toggle('on', x === el); });
    if (ta) { ta.value = text; ta.focus(); }
    return;
  }
  aivIntoRecord(r.sid, _avDate, _avKind, text);
}
async function aivSavePlanner(el) {
  var r = aivRowOf(el), ta = el.closest('.aiv-row').querySelector('textarea');
  var val = ta ? ta.value.trim() : '';
  if (!r || !r.pid) { toast('플래너를 찾지 못했어요'); return; }
  if (!val) { toast('내용이 비어 있어요'); return; }
  el.disabled = true;
  try {
    var ref = db.ref('smPlanners/' + r.sid + '/' + r.pid), cur = (await ref.get()).val();
    if (!cur) { toast('이 플래너는 지워졌어요'); el.disabled = false; return; }
    var old = String(cur.comment || '');
    if (old.trim() && old.trim() !== val && !confirm('이미 코멘트가 있어요. 이 글로 바꿀까요?')) { el.disabled = false; return; }
    // 코멘트가 바뀌면 학생이 이전에 '확인'했어도 새 코멘트로 다시 보이게 한다 (기록 창의 플래너 코멘트 저장과 같은 규칙)
    await ref.update(val !== old ? { comment: val, cRead: null } : { comment: val });
    if (window.plannerTouched) plannerTouched(r.sid, r.pid, { comment: val });
    if (val !== old && window.smPushTell) smPushTell('planner', [r.sid]);
    delete _avText[r.key];
    toast((students[r.sid] || {}).name + ' ' + (r.type === 'done' ? '완료' : '계획') + ' 플래너 코멘트를 저장했어요');
    aivRender();
  } catch (e) { toast('저장하지 못했어요: ' + (e.message || e)); el.disabled = false; }
}
// 숙제 코멘트·클리닉 내용·학부모 메모: 그 학생의 그 날짜 기록 창을 열고 칸에 넣는다. 선생님이 기록 창의 '저장'을 눌러야 학생에게 간다
async function aivIntoRecord(sid, date, kind, text) {
  var field = AIV_FIELD[kind];
  if (!field || !students[sid]) return;
  if (_avT) { clearTimeout(_avT); _avT = null; }
  delete sessions[sid];                       // 방금 받은 기록으로 보려고 비워 둔다 (selectStu 가 다시 받아 온다)
  selectStu(sid);
  for (var i = 0; i < 80 && !sessions[sid]; i++) await new Promise(function (r) { setTimeout(r, 100); });
  if (!sessions[sid] || uid_ !== sid) { toast('수업 기록을 불러오지 못했어요'); return; }
  var recs = Object.keys(sessions[sid]).map(function (k) { return [k, sessions[sid][k]]; }).filter(function (e) { return e[1] && e[1].date === date; })
    .sort(function (a, b) { return (b[1].upd || b[1].at || 0) - (a[1].upd || a[1].at || 0); });
  openRM(recs.length ? recs[0][0] : null, date);
  var ta = document.getElementById(field), prev = (ta.value || '').replace(/\s+$/, '');
  if (prev && prev !== text) {
    if (typeof AIC_APPEND !== 'undefined' && AIC_APPEND[kind]) ta.value = prev + '\n' + text;
    else if (confirm('이 칸에 이미 글이 있어요. 초안으로 바꿀까요?')) ta.value = text;
    else { toast('기록 창을 열었어요. 칸은 그대로 두었어요'); return; }
  } else ta.value = text;
  try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
  if (ta.scrollIntoView) ta.scrollIntoView({ block: 'center' });
  toast('기록 창에 넣었어요. 확인하고 저장을 눌러야 학생에게 가요');
}

(function () {
  var _show = window.showApp;
  if (typeof _show === 'function') window.showApp = function () { _show.apply(this, arguments); aivEnsureDom(); };
  var _rs = window.renderSidebar;
  if (typeof _rs === 'function') window.renderSidebar = function () {
    _rs.apply(this, arguments);
    var it = document.getElementById('sbAic');
    if (it) it.className = 'sb-consult' + (mode === 'aic' ? ' on' : '');
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', aivEnsureDom);
  else aivEnsureDom();
})();

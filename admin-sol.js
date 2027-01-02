/* admin-sol.js — 기타 질문 '손글씨 풀이' (관리자)
   Claude 초안(풀이 JSON)을 풀이지로 미리 보고, 고치고, '학생에게 올리기'를 눌러야만 학생에게 간다. 자동으로 올라가는 것은 없다.
   저장하는 곳 (update만 쓴다. 질문 노드 전체를 덮어쓰지 않는다)
     smFreeQSolutions/{학생}/{질문}        풀이 JSON (그림이 꼭 필요한 문제면 원본 사진 포함)
     smFreeQuestions/{학생}/{질문}/solAt   올린 시각 — 학생 화면은 이 값으로 '풀이 도착'을 띄운다
   글씨체·PDF 파일은 Firebase에 넣지 않는다. 풀이지는 sm-sol.js가 그린다(풀이 창을 열 때만 불러옴).
   풀이 연결: 'Claude에게 부탁'을 누르면 서버 대기열에 들어가고, 선생님 노트북(성민gram)의 sol_worker.py 가 사진을 받아 가서
     구독 로그인된 Claude로 초안을 써 올린다(API 아님). 이 창을 열어 두면 몇 초마다 확인해서 초안이 오는 대로 편집 칸에 넣는다.
   admin.html의 db, toast, loadTextbookData / admin-claude.js의 _clItems, _clNb, clLoad, clNbNote, clNbAlive, clRender, clBadge / sm-auth.js의 smWorkerJson 을 쓴다. */
var _sol = null, _solSeq = 0, _solTimer = null, _solDraw = 0, _solWatchT = null, _solTickT = null;
var SOL_TPL = '{\n "problem": "문제를 여기에 적어요. 수식은 $x^2$ 처럼 $ 사이에.",\n "choices": [],\n "answer": "",\n "lines": [\n  {"t":"첫 줄 (말)"},\n  {"t":"x^2 - 1 = 0","indent":1},\n  {"t":"∴ x = 1","marks":[{"type":"circle","target":"1"}]}\n ]\n}';

// Claude 앱(구독)에 사진과 함께 붙여 넣는 안내문. 풀이 컴퓨터가 꺼져 있을 때 손으로 초안을 받는 길이다
var SOL_PROMPT = [
  '첨부한 사진 속 수학 문제를 풀어 줘. 답은 아래 형식의 JSON 하나만 (설명 글·코드 울타리 없이).',
  '{"readable":true,"problem":"문제 글 그대로. 수식은 $x^2$ 처럼 $ 사이에 LaTeX","choices":["$1$","$2$"],"answer":"답","lines":[{"t":"지수로 바꾸기."},{"t":"5^{m/6} × 2^{-m/4} × n = 100","indent":1,"marks":[{"type":"underline","target":"5^{m/6}"}]},{"blank":true},{"t":"∴ m+n = 44","marks":[{"type":"circle","target":"44"}]}]}',
  '- choices는 객관식일 때만. 그림이 없으면 풀 수 없는 문제는 "figureNeeded":true 를 넣어 줘 (그림은 그리지 않아도 돼).',
  '- lines는 선생님 판서처럼 짧게: 말은 indent 0, 식은 indent 1, 경우는 줄을 나누고, 마지막 답에 circle. 한 줄에 식 하나.',
  '- lines의 식은 LaTeX가 아니라 쉬운 글로: 지수 x^2, x^{n+1} / 아래첨자 a_n / 분수 \\frac{a}{b} / 루트 \\sqrt{x} / 기호는 × ÷ ≤ ≥ ≠ ∴ ⇒ 그대로.',
  '- marks의 target은 그 줄 t에 들어 있는 글자 그대로. 화살표 메모는 {"type":"note","target":"n","text":"자연수"}.',
  '- 사진을 읽을 수 없거나 문제가 잘렸으면 {"readable":false,"reason":"이유"} 만.',
  '- 풀이가 맞는지 검산한 뒤에 답해 줘.'
].join('\n');

function solEsc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function solWhen(ms) { if (!ms) return ''; var d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
function solLib() {
  if (window.SmSol) return Promise.resolve();
  return new Promise(function (res, rej) {
    var s = document.createElement('script'); s.src = 'sm-sol.js?v=ca4327fa';
    s.onload = function () { res(); }; s.onerror = function () { rej(new Error('풀이지 프로그램(sm-sol.js)을 불러오지 못했어요')); };
    document.head.appendChild(s);
  });
}
// 풀이 JSON을 한 줄에 풀이 한 줄씩 보이게 (사진은 빼고)
function solPretty(t) {
  var o = t;
  if (typeof t === 'string') { try { o = JSON.parse(t.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')); } catch (e) { return t; } }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return typeof t === 'string' ? t : '';
  o = Object.assign({}, o); delete o.photo;
  var L = Array.isArray(o.lines) ? o.lines : []; delete o.lines;
  var rows = Object.keys(o).map(function (k) { return ' ' + JSON.stringify(k) + ': ' + JSON.stringify(o[k]); });
  rows.push(' "lines": [\n' + L.map(function (x) { return '  ' + JSON.stringify(x); }).join(',\n') + '\n ]');
  return '{\n' + rows.join(',\n') + '\n}';
}

function solDom() {
  if (document.getElementById('solModal')) return;
  var st = document.createElement('style');
  st.textContent =
    '.solm{display:none;position:fixed;inset:0;background:rgba(29,28,36,.45);z-index:1050;align-items:center;justify-content:center;padding:16px}' +
    '.solm.on{display:flex}' +
    'body.solm-open .toast{z-index:1100}' +   // 알림 글이 이 창 뒤에 가려지지 않게
    '.solm-box{background:#fff;border-radius:20px;width:1060px;max-width:100%;height:min(90vh,880px);display:flex;flex-direction:column;box-shadow:0 12px 40px rgba(0,0,0,.2);overflow:hidden}' +
    '.solm-hd{display:flex;align-items:center;gap:10px;padding:15px 18px 12px;border-bottom:1px solid #EFECF9}' +
    '.solm-hd b{font-size:15px;color:#1D1C24}.solm-hd small{font-size:12px;color:#6E6C78;margin-left:8px}' +
    '.solm-chip{margin-left:auto;font-size:12px;font-weight:700;border-radius:10px;padding:3px 9px;background:#F2EFFC;color:#5F5B85;white-space:nowrap}' +
    '.solm-chip.up{background:#E9F6F1;color:#23705A}.solm-chip.bad{background:#FBEFF4;color:#8A3A5C}' +
    '.solm-spin{display:inline-block;width:11px;height:11px;border:2px solid #D9D3F3;border-top-color:#6B5FD3;border-radius:50%;animation:solspin .8s linear infinite;vertical-align:-1px;margin-right:7px}' +
    '@keyframes solspin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.solm-spin{animation:none}}' +
    '.solm-wait{color:#6E6C78;white-space:nowrap}' +
    '.solm-x{border:none;background:#F2EFFC;color:#5F5B85;width:30px;height:30px;border-radius:10px;cursor:pointer;font-size:13px;font-family:inherit}' +
    '.solm-body{flex:1;display:flex;min-height:0}' +
    '.solm-left{flex:1.1;min-width:0;display:flex;flex-direction:column;background:#F7F5FE;padding:10px 14px 14px}' +
    '.solm-tabs{display:flex;gap:4px;margin-bottom:8px}' +
    '.solm-tabs button{border:none;background:transparent;color:#6E6C78;font-size:12px;font-weight:600;padding:5px 10px;border-radius:9px;cursor:pointer;font-family:inherit}' +
    '.solm-tabs button.on{background:#fff;color:#3D3860;box-shadow:0 1px 3px rgba(0,0,0,.08)}' +
    '.solm-prev{flex:1;overflow-x:hidden;overflow-y:auto;scrollbar-gutter:stable;border-radius:12px}' +
    '.solm-prev .ss-view{background:transparent;overflow:visible}.solm-prev .ss-page{box-shadow:0 1px 4px rgba(61,56,96,.12)}' +
    '.solm-hint{font-size:12.5px;color:#6E6C78;text-align:center;padding:60px 20px;line-height:1.7}' +
    '.solm-right{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px;padding:12px 16px 14px;overflow:auto}' +
    '.solm-msg{font-size:12.5px;line-height:1.6;color:#4A4570;background:#F7F5FE;border-radius:10px;padding:8px 11px}' +
    '.solm-msg button{margin-left:6px}' +
    '.solm-photo{display:block;max-width:100%;max-height:130px;border-radius:10px;cursor:zoom-in;border:1px solid #EFECF9}' +
    '.solm-photo.big{max-height:none;cursor:zoom-out}' +
    '.solm-lb{font-size:12px;color:#6E6C78}' +
    '.solm-link{border:none;background:none;padding:0;font:inherit;font-size:12px;color:#5F5B85;text-decoration:underline;cursor:pointer}' +
    '.solm-row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}' +
    '#solJson{flex:1;min-height:190px;border:1.5px solid #E4DFF6;border-radius:10px;padding:9px 11px;font:12px/1.6 ui-monospace,Consolas,monospace;color:#3D3860;resize:none;box-sizing:border-box;width:100%;white-space:pre;overflow:auto}' +
    '.solm-help{font-size:12px;color:#5F5B85;line-height:1.7}.solm-help summary{cursor:pointer;color:#6E6C78}' +
    '.solm-help code{background:#F2EFFC;border-radius:5px;padding:0 4px;font-size:11.5px}' +
    '.solm-w{font-size:12px;line-height:1.6;border-radius:10px;padding:7px 10px;color:#9A5F1F;background:#FDF6EC}' +
    '.solm-w.err{color:#8A3A5C;background:#FBEFF4}.solm-w.ok{color:#23705A;background:#E9F6F1}' +
    '.solm-redo{display:flex;gap:6px}.solm-redo .inp{flex:1;min-width:0}' +
    '.solm-acts{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end;align-items:center}' +
    '.solm-pri{background:#2F8F72;color:#fff}.solm-pri:disabled{opacity:.45;cursor:default}' +
    '@media(max-width:820px){.solm{padding:0}.solm-box{border-radius:0;height:100%}.solm-body{flex-direction:column;overflow:auto}' +
    '.solm-left,.solm-right{flex:none;overflow:visible}.solm-prev{overflow:visible}#solJson{min-height:260px}}';
  document.head.appendChild(st);
  var m = document.createElement('div');
  m.id = 'solModal'; m.className = 'solm';
  m.innerHTML =
    '<div class="solm-box" role="dialog" aria-modal="true" aria-label="손글씨 풀이">' +
      '<div class="solm-hd"><div><b id="solTitle"></b><small id="solSub"></small></div><span class="solm-chip" id="solChip"></span>' +
        '<button class="solm-x" onclick="solClose()" aria-label="닫기">✕</button></div>' +
      '<div class="solm-body">' +
        '<div class="solm-left"><div class="solm-tabs"><button id="solTabF" class="on" onclick="solMode(\'flow\')">학생 화면</button>' +
          '<button id="solTabA" onclick="solMode(\'a4\')">PDF 모양</button></div><div id="solPrev" class="solm-prev"></div></div>' +
        '<div class="solm-right">' +
          '<div class="solm-msg" id="solMsg"></div>' +
          '<div id="solPhotoBox"></div>' +
          '<label class="solm-lb" for="solJson">풀이 내용 — 고치면 왼쪽에 바로 보여요</label>' +
          '<textarea id="solJson" spellcheck="false" oninput="solInput()" style="font-family:ui-monospace,Consolas,monospace"></textarea>' +
          '<div class="solm-row"><button class="solm-link" onclick="solCopyPrompt()" title="풀이 컴퓨터가 꺼져 있을 때: Claude 앱에 문제 사진과 함께 붙여 넣으면 이 칸에 넣을 초안을 써 줘요">Claude 앱용 안내문 복사</button>' +
            '<a class="solm-link" id="solPhotoSave" download="질문사진.jpg" style="display:none">사진 저장</a></div>' +
          '<details class="solm-help"><summary>쓰는 법</summary>' +
            '<div>풀이 한 줄 = <code>{"t":"글"}</code> · 식은 한 칸 들여서 <code>"indent":1</code> · 빈 줄 <code>{"blank":true}</code><br>' +
            '지수 <code>x^2</code> <code>5^{m/6}</code> · 아래첨자 <code>a_{n+1}</code> · 분수 <code>\\\\frac{1}{2}</code> · 루트 <code>\\\\sqrt{x}</code><br>' +
            '밑줄 <code>"marks":[{"type":"underline","target":"m=12"}]</code> · 동그라미 <code>"type":"circle"</code><br>' +
            '화살표 메모 <code>{"type":"note","target":"n","text":"자연수"}</code> · 옆에 작게 <code>"aside":"(이유)"</code><br>' +
            '문제 칸(problem)의 수식은 <code>$x^2$</code> 처럼 $ 사이에. 그림이 꼭 필요하면 <code>"figureNeeded": true</code> (원본 사진이 문제 칸에 들어가요)</div></details>' +
          '<div id="solWarn"></div>' +
          '<div class="solm-redo" id="solRedoBox" style="display:none"><input id="solMemo" class="inp" maxlength="200" placeholder="Claude에게 남길 말 (예: 셋째 줄 계산이 틀렸어)">' +
            '<button class="btn-sm bo" onclick="solRedo()">부탁하기</button></div>' +
          '<div class="solm-acts">' +
            '<button class="btn-sm bo" id="solBtnDel" onclick="solUnpublish()">풀이 내리기</button>' +
            '<button class="btn-sm bo" id="solBtnRedo" onclick="solRedoToggle()">다시 만들기</button>' +
            '<button class="btn-sm bo" id="solBtnPdf" onclick="solPdf()">PDF로 저장</button>' +
            '<button class="btn-sm solm-pri" id="solBtnUp" onclick="solPublish()">학생에게 올리기</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  document.body.appendChild(m);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && _sol && document.getElementById('solModal').classList.contains('on')) solClose(); });
}

// 창을 보이거나 감춘다 (열려 있는 동안에는 알림 글이 창 위에 뜨게 body에 표시를 단다)
function solShow(on) {
  document.getElementById('solModal').classList.toggle('on', !!on);
  document.body.classList.toggle('solm-open', !!on);
}
function solItemId() { return 'question:' + _sol.sid + ':' + _sol.pid; }
function solMeta() { var q = _sol.q || {}; return { name: q.stuName || '', book: q.bookName || '', page: q.page || '', num: q.probNum || '', date: q.solAt || Date.now() }; }

// 풀이 창 열기. text를 주면(Claude 초안 카드에서 고친 글) 그 글로 시작한다.
// ask를 주면(질문 창의 'Claude 풀이 받기') 초안도 올린 풀이도 없을 때 곧바로 Claude에게 부탁한다
async function solOpen(sid, pid, text, ask) {
  if (!sid || !pid) return;
  solDom();
  solWatchStop();
  var seq = ++_solSeq;
  _sol = { sid: sid, pid: pid, q: null, photo: null, item: null, up: null, mode: 'flow', ok: null, orig: '', fresh: false, pending: false };
  var $ = function (id) { return document.getElementById(id); };
  solShow(true);
  $('solTitle').textContent = '불러오는 중...'; $('solSub').textContent = ''; $('solChip').textContent = ''; $('solChip').className = 'solm-chip';
  $('solMsg').textContent = ''; $('solWarn').innerHTML = ''; $('solPhotoBox').innerHTML = ''; $('solJson').value = '';
  $('solPrev').innerHTML = ''; $('solRedoBox').style.display = 'none'; $('solMemo').value = '';
  $('solTabF').className = 'on'; $('solTabA').className = '';
  try {
    var r = await Promise.all([db.ref('smFreeQuestions/' + sid + '/' + pid).get(), db.ref('smFreeQSolutions/' + sid + '/' + pid).get(), solLib()]);
    if (seq !== _solSeq) return;
    var q = r[0].val();
    if (!q) { toast('이 질문은 지워졌어요'); solGone(); return; }
    _sol.q = q; _sol.up = r[1].val();
    if (q.hasImage) { try { var ph = (await db.ref('smFreeQImages/' + sid + '/' + pid).get()).val(); if (typeof ph === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(ph)) _sol.photo = ph; } catch (e) {} }
    if (seq !== _solSeq) return;
    // 목록을 아직 안 받았거나, 'Claude 풀이 받기'로 열었거나, 기다리던 초안이 있으면 새로 받아 본다 (창을 닫은 사이 초안이 왔을 수 있다)
    var cached = solFindItem();
    if (typeof _clItems !== 'undefined' && (!_clItems || ask || (cached && cached.status === 'open')) && typeof clLoad === 'function') { try { await clLoad(); } catch (e) {} }
    if (seq !== _solSeq) return;
    _sol.item = ((typeof _clItems !== 'undefined' && _clItems) || []).filter(function (x) { return x.id === solItemId(); })[0] || null;
  } catch (e) { if (seq === _solSeq) { toast('불러오지 못했어요: ' + (e.message || e)); solShow(false); } return; }
  // 무엇으로 시작할지: 올린 풀이가 있어도, 그 뒤에 다시 부탁해서 받은 초안이 있으면 초안을 먼저 보여 준다
  var it = _sol.item, drafted = !!(it && it.status === 'drafted' && it.draft);
  var showDraft = drafted && (!_sol.up || !!text || !it.drafted_at || it.drafted_at > (_sol.q.solAt || 0));
  _sol.fresh = showDraft && !!_sol.up;
  var start = showDraft ? (text || it.draft) : (_sol.up || text || '');
  $('solJson').value = _sol.orig = solPretty(start);
  $('solTitle').textContent = (_sol.q.stuName || '') + ' · ' + (_sol.q.bookName || (_sol.q.hasImage ? '사진 질문' : '기타 질문'));
  $('solSub').textContent = [_sol.q.page ? _sol.q.page + 'p' : '', _sol.q.probNum ? _sol.q.probNum + '번' : '', '질문 ' + solWhen(_sol.q.createdAt)].filter(Boolean).join(' · ') + (_sol.q.ask ? ' · 학생 질문: “' + String(_sol.q.ask).slice(0, 300) + '”' : '');
  if (_sol.photo) {
    var im = document.createElement('img'); im.className = 'solm-photo'; im.alt = '학생이 올린 문제 사진'; im.title = '누르면 크게'; im.src = _sol.photo;
    im.onclick = function () { im.classList.toggle('big'); };
    $('solPhotoBox').appendChild(im);
  }
  var sv = $('solPhotoSave');
  if (_sol.photo) { sv.href = _sol.photo; sv.download = '질문사진.' + (/^data:image\/png/.test(_sol.photo) ? 'png' : /^data:image\/webp/.test(_sol.photo) ? 'webp' : 'jpg'); sv.style.display = ''; }
  else { sv.removeAttribute('href'); sv.style.display = 'none'; }
  solState(); solInput(true);
  if (ask && solCanAsk() && !_sol.item && !_sol.up && !$('solJson').value.trim()) solRedo(true);
  else solWatch();
}
function solNb() { return typeof _clNb !== 'undefined' && !!_clNb; }   // 풀이 연결(노트북)이 서버에 있는가
// 사진을 보는 초안을 부탁할 수 없는 상태인가 (서버에서 사진 스위치도 풀이 연결도 꺼져 있음)
function solImgOff() { return typeof _clImages !== 'undefined' && typeof _clItems !== 'undefined' && !!_clItems && !_clImages && !solNb(); }
function solCanAsk() { return !!(_sol && _sol.q && _sol.q.hasImage) && !solImgOff(); }
// 풀이 컴퓨터가 여러 번 검산했는데 답이 하나로 모이지 않은 초안: 메모가 '확인 필요:'로 시작한다
function solOpenNote(it) { var m = it && it.status === 'drafted' && /^확인 필요:\s*([\s\S]*)$/.exec(it.note || ''); return m ? m[1] : ''; }
function solFailed(it) { return !!(it && it.status === 'open' && /^실패:/.test(it.note || '')); }
function solFindItem() { return ((typeof _clItems !== 'undefined' && _clItems) || []).filter(function (x) { return x.id === solItemId(); })[0] || null; }
// 부탁한 지 몇 초 됐는지 (서버 시계 기준)
function solWaitText() {
  var it = _sol && _sol.item;
  if (!it || !it.updated_at) return '';
  var s = Math.max(0, Math.round((Date.now() + (typeof _clSkew === 'number' ? _clSkew : 0) - it.updated_at) / 1000));
  return '(' + (s < 60 ? s + '초' : Math.floor(s / 60) + '분 ' + (s % 60) + '초') + '째)';
}
function solWatchStop() { clearTimeout(_solWatchT); clearInterval(_solTickT); _solWatchT = _solTickT = null; }
// 풀이 연결로 부탁한 초안을 기다리는 동안: 몇 초마다 목록을 다시 보고, 초안이 오면 편집 칸에 넣는다. 창을 닫으면 멈춘다
function solWatch() {
  solWatchStop();
  if (!_sol || !solNb() || !_sol.item || _sol.item.status !== 'open' || solFailed(_sol.item)) return;
  var seq = _solSeq, started = Date.now();
  _solTickT = setInterval(function () { var el = document.getElementById('solWaitT'); if (el && _sol) el.textContent = solWaitText(); }, 1000);
  (function tick() {
    _solWatchT = setTimeout(async function () {
      if (!_sol || seq !== _solSeq) return;
      var loaded = false;
      try { var d = await smWorkerJson('/claude/list', '{}', { 'Content-Type': 'application/json' }); if (typeof clTake === 'function') { clTake(d); loaded = true; } } catch (e) {}
      if (!_sol || seq !== _solSeq) return;
      if (loaded) {
        var it = solFindItem();
        if (it && it.status === 'drafted' && it.draft) { solWatchStop(); solArrived(it); return; }
        _sol.item = it;                               // 없으면 닫힌 것 (질문이 지워졌거나 다른 창에서 처리함)
        solState();
        if (!it || it.status !== 'open' || solFailed(it)) { solWatchStop(); return; }
      }
      if (Date.now() - started > 20 * 60000) { solWatchStop(); return; }   // 20분이 넘으면 그만 본다 (창을 다시 열면 다시 본다)
      tick();
    }, Date.now() - started < 90000 ? 4000 : 10000);
  })();
}
// 기다리던 초안이 왔다. 선생님이 그 사이 칸에 쓴 글이 있으면 덮어쓰지 않는다
function solArrived(it) {
  var ta = document.getElementById('solJson'), dirty = ta.value !== _sol.orig && ta.value.trim() !== '';
  _sol.item = it;
  if (dirty) { _sol.pending = true; solState(); toast('Claude 풀이가 왔어요'); return; }
  ta.value = _sol.orig = solPretty(it.draft); _sol.fresh = !!_sol.up; _sol.pending = false;
  solState(); solInput(true);
  toast('Claude 풀이가 왔어요. 확인한 뒤 올려 주세요');
}
function solLoadDraft() {
  if (!_sol || !_sol.item || !_sol.item.draft) return;
  var ta = document.getElementById('solJson');
  if (ta.value !== _sol.orig && ta.value.trim() && !confirm('지금 쓰던 글이 사라져요. Claude 초안으로 바꿀까요?')) return;
  ta.value = _sol.orig = solPretty(_sol.item.draft); _sol.fresh = !!_sol.up; _sol.pending = false;
  solState(); solInput(true);
}
// 질문이 지워진 경우: 대기열에서도 뺀다
function solGone() {
  var id = solItemId();
  solWatchStop();
  solShow(false);
  smWorkerJson('/claude/mark', JSON.stringify({ id: id, status: 'skipped' }), { 'Content-Type': 'application/json' }).catch(function () {});
  solDropItem(id);
}
function solDropItem(id) {
  if (typeof _clItems === 'undefined' || !_clItems) return;
  _clItems = _clItems.filter(function (x) { return x.id !== id; });
  if (typeof clBadge === 'function') clBadge();
  if (typeof mode !== 'undefined' && mode === 'claude' && typeof clRender === 'function') clRender();
}

function solState() {
  var $ = function (id) { return document.getElementById(id); }, q = _sol.q, it = _sol.item, chip = $('solChip'), msg = $('solMsg');
  var imgOff = solImgOff();   // 사진을 보는 초안이 서버에서 꺼져 있음 (풀이 연결도 없음)
  var upNote = q.solAt ? ' 학생 화면에는 ' + solWhen(q.solAt) + '에 올린 풀이가 그대로 있어요.' : '';
  var open = solOpenNote(it), note = open ? '<br><b>검산이 끝나지 않은 초안이에요.</b> ' + solEsc(open) + ' 답을 직접 확인하기 전에는 올리지 마세요.' : it && it.note ? ' (Claude 메모: ' + solEsc(it.note) + ')' : '';
  var memo = it && it.input && it.input.memo ? ' 남긴 말: “' + solEsc(it.input.memo) + '”' : '';
  chip.className = 'solm-chip';
  if (_sol.pending && it && it.status === 'drafted') {
    chip.textContent = 'Claude 풀이 도착 · ' + solWhen(it.drafted_at);
    msg.innerHTML = 'Claude 풀이가 왔어요. 지금 쓰던 글은 그대로 뒀어요.' + note + ' <button class="btn-sm bo" onclick="solLoadDraft()">Claude 초안 불러오기</button>';
  } else if (_sol.fresh) {
    chip.textContent = 'Claude 새 초안' + (it && it.drafted_at ? ' · ' + solWhen(it.drafted_at) : '');
    msg.innerHTML = 'Claude가 다시 쓴 초안이에요.' + upNote + ' 확인한 뒤 다시 올려 주세요.' + note +
      ' <button class="btn-sm bo" onclick="solLoadUp()">올린 풀이 불러오기</button>';
  } else if (solFailed(it)) {
    chip.textContent = '풀지 못했어요'; chip.className = 'solm-chip bad';
    msg.innerHTML = solEsc(String(it.note).replace(/^실패:\s*/, '').replace(/[.\s]+$/, '')) + '.' + upNote +
      ' <button class="btn-sm bo" onclick="solRedo(true)">다시 부탁</button> <button class="btn-sm bo" onclick="solFillTpl()">빈 틀 넣기</button>';
  } else if (it && it.status === 'open' && solNb()) {
    var alive = typeof clNbAlive === 'function' && clNbAlive(), host = typeof _clNbHost === 'string' && _clNbHost ? '(' + solEsc(_clNbHost) + ')' : '';
    chip.textContent = alive ? 'Claude가 푸는 중' : '풀이 컴퓨터 기다리는 중';
    msg.innerHTML = (alive ? '<span class="solm-spin"></span>사진을 Claude에게 보냈어요. 검산까지 하고 보통 1~2분 안에 풀이가 와서 여기에 바로 떠요. <span class="solm-wait" id="solWaitT">' + solWaitText() + '</span>'
      : '풀이 컴퓨터' + host + '가 꺼져 있거나 인터넷이 끊겨 있어요. 켜지면 바로 풀어서 여기에 띄워요.' + (q.solAt ? '' : ' 급하면 아래 칸에 직접 써도 돼요.')) + memo + upNote;
  } else if (it && it.status === 'open') {
    chip.textContent = '초안 기다리는 중';
    msg.innerHTML = 'Claude에게 부탁해 두었어요. 정해진 시각에 초안을 써요.' + memo + upNote + (q.solAt ? '' : ' 급하면 아래 칸에 풀이를 직접 붙여 넣어도 돼요.');
  } else if (q.solAt && _sol.up) {
    chip.textContent = '학생에게 올림 · ' + solWhen(q.solAt); chip.className = 'solm-chip up';
    msg.textContent = '학생 화면에 올라가 있어요. 고친 뒤 다시 올리면 학생에게 새 풀이로 보여요.';
  } else if (it && it.status === 'drafted') {
    chip.textContent = 'Claude 초안 · ' + solWhen(it.drafted_at);
    if (open) { chip.textContent = '검산 필요 · ' + solWhen(it.drafted_at); chip.className = 'solm-chip bad'; }
    msg.innerHTML = 'Claude가 쓴 초안이에요. 문제를 제대로 옮겼는지, 풀이와 답이 맞는지 확인한 뒤 올려 주세요.' + note;
  } else {
    chip.textContent = '초안 없음';
    msg.innerHTML = (!q.hasImage ? '사진이 없는 질문이라 Claude가 풀 수 없어요.' : imgOff ? '사진을 보는 Claude 초안이 꺼져 있어요.' :
        solNb() ? '아직 풀이가 없어요. Claude에게 부탁하면 사진이 바로 가고, 검산까지 하고 보통 1~2분 안에 초안이 와요.' : '아직 Claude 대기열에 없어요.') +
      ' 아래 칸에 직접 써서 올릴 수도 있어요.' + (q.hasImage && !imgOff ? ' <button class="btn-sm solm-pri" onclick="solRedo(true)">Claude에게 부탁</button>' : '') +
      ' <button class="btn-sm bo" onclick="solFillTpl()">빈 틀 넣기</button>';
  }
  $('solBtnDel').style.display = q.solAt ? '' : 'none';
  $('solBtnRedo').style.display = q.hasImage && !imgOff && (it || _sol.up) ? '' : 'none';   // 올린 뒤에도 Claude에게 다시 부탁할 수 있다
  $('solBtnUp').textContent = q.solAt ? '고친 풀이 다시 올리기' : '학생에게 올리기';
  var fs = document.getElementById('freeQSolState');
  if (fs && typeof _freeQTarget !== 'undefined' && _freeQTarget && _freeQTarget.pid === _sol.pid) fs.textContent = q.solAt ? '학생에게 올림 · ' + solWhen(q.solAt) : '아직 올리지 않았어요';
}
// 새 초안을 보는 중에, 지금 학생 화면에 올라가 있는 풀이를 편집 칸으로 불러온다
function solLoadUp() {
  if (!_sol || !_sol.up) return;
  var ta = document.getElementById('solJson');
  if (ta.value !== _sol.orig && !confirm('고친 내용이 사라져요. 올린 풀이로 바꿀까요?')) return;
  ta.value = _sol.orig = solPretty(_sol.up); _sol.fresh = false;
  solState(); solInput(true);
}
// Claude 앱(구독)에 붙여 넣을 안내문을 복사한다. API를 쓰지 않는다: 선생님이 직접 Claude 앱에 사진과 함께 붙여 넣고, 받은 답을 편집 칸에 붙여 넣는다
async function solCopyPrompt() {
  var t = SOL_PROMPT + (window.SmSol && SmSol.han ? '\n- lines의 한글은 되도록 아래 글자만 써 줘 (선생님 글씨체에 있는 글자. 없는 글자는 다른 글씨로 보여):\n' + SmSol.han : '');
  try { await navigator.clipboard.writeText(t); }
  catch (e) { var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e2) {} ta.remove(); }
  toast('복사했어요. Claude 앱에 사진과 함께 붙여 넣고, 받은 답을 이 칸에 붙여 넣으세요');
}
function solFillTpl() { var ta = document.getElementById('solJson'); if (ta.value.trim() && !confirm('지금 글을 빈 틀로 바꿀까요?')) return; ta.value = SOL_TPL; solInput(true); }
function solMode(m) {
  if (!_sol) return;
  _sol.mode = m;
  document.getElementById('solTabF').className = m === 'flow' ? 'on' : '';
  document.getElementById('solTabA').className = m === 'a4' ? 'on' : '';
  solInput(true);
}
function solInput(now) { clearTimeout(_solTimer); _solTimer = setTimeout(solRender, now ? 0 : 450); }
function solRender() {
  if (!_sol || !window.SmSol) return;
  var ta = document.getElementById('solJson'), prev = document.getElementById('solPrev'), warn = document.getElementById('solWarn'), up = document.getElementById('solBtnUp');
  var text = ta.value, my = ++_solDraw;
  document.getElementById('solBtnPdf').disabled = true;
  if (!text.trim()) {
    _sol.ok = null; up.disabled = true; warn.innerHTML = '';
    prev.innerHTML = '<div class="solm-hint">풀이 내용이 아직 없어요.<br>Claude 초안이 오면 여기에 풀이지가 보여요.</div>';
    return;
  }
  var n = SmSol.norm(text);
  if (!n.ok) { _sol.ok = null; up.disabled = true; warn.innerHTML = '<div class="solm-w err">' + solEsc(n.err) + '</div>'; return; }
  var sol = n.sol, notes = [];
  delete sol.photo;
  // 그림 문제에 넣을 사진: 원본 사진, 없으면(30일이 지나 지워졌으면) 전에 올린 풀이에 들어 있던 사진
  var ph = _sol.photo || (_sol.up && typeof _sol.up.photo === 'string' ? _sol.up.photo : null);
  if (sol.figureNeeded) { if (ph) sol.photo = ph; else notes.push('그림이 필요한 문제인데 원본 사진이 없어요 (30일이 지나면 사진이 지워져요)'); }
  SmSol.render(prev, sol, solMeta(), { mode: _sol.mode }).then(function (r) {
    if (my !== _solDraw || !_sol) return;
    _sol.ok = sol; up.disabled = false; document.getElementById('solBtnPdf').disabled = false;
    var h = '';
    if (r.answer) h += '<div class="solm-w ok">Claude가 적은 답: ' + solEsc(r.answer) + '</div>';
    notes = notes.concat(r.warns || []);
    if (r.missing && r.missing.length) notes.push('선생님 글씨체에 없는 글자 ' + r.missing.length + '개: ' + r.missing.join(' ') + ' (다른 손글씨체로 보여요. 낱말을 바꾸면 없어져요)');
    if (notes.length) h += '<div class="solm-w">' + notes.map(solEsc).join('<br>') + '</div>';
    warn.innerHTML = h;
  }).catch(function (e) {
    if (my !== _solDraw || !_sol) return;
    _sol.ok = null; up.disabled = true; warn.innerHTML = '<div class="solm-w err">' + solEsc(e && e.message || e) + '</div>';
  });
}

// 선생님이 누를 때만 학생에게 간다
async function solPublish() {
  if (!_sol || !_sol.ok) { toast('풀이 내용을 먼저 확인해 주세요'); return; }
  var me = _sol, sid = me.sid, pid = me.pid, q = me.q, id = solItemId();
  if (!confirm((q.solAt ? '고친 풀이를 다시 올릴까요?' : '이 풀이를 ' + (q.stuName || '학생') + '에게 올릴까요?') + (me.item && !me.pending && solOpenNote(me.item) ? '\n\n※ 검산이 끝나지 않은 초안이에요. ' + solOpenNote(me.item) : '') + '\n\n문제를 제대로 옮겼는지, 풀이와 답이 맞는지 확인했나요?')) return;
  var btn = document.getElementById('solBtnUp'); btn.disabled = true;
  try {
    var alive = (await db.ref('smFreeQuestions/' + sid + '/' + pid + '/createdAt').get()).val();
    if (!alive) { toast('학생이 이 질문을 지웠어요'); solGone(); return; }
    var sol = JSON.parse(JSON.stringify(_sol.ok)), at = Date.now(), up = {};
    if (sol.photo && sol.photo.length > 300000) delete sol.photo;
    up['smFreeQSolutions/' + sid + '/' + pid] = sol;
    up['smFreeQuestions/' + sid + '/' + pid + '/solAt'] = at;
    await db.ref().update(up);
    q.solAt = at;
    toast('학생에게 올렸어요');
    if (window.smPushTell) smPushTell('answer', [sid]);
    smWorkerJson('/claude/mark', JSON.stringify({ id: id, status: 'done' }), { 'Content-Type': 'application/json' }).catch(function () {});
    solDropItem(id);
    // 올리면 끝: 풀이지 창과 그 뒤의 문제 상세 창까지 닫는다. 따로 저장을 누를 것이 없다
    if (_sol === me) solHide();
    if (typeof freeQPatch === 'function') freeQPatch(sid, pid, { solAt: at });   // 목록의 '대기'를 바로 '완료'로
    if (typeof freeQSolDone === 'function') await freeQSolDone(sid, pid);
    if (typeof loadTextbookData === 'function') loadTextbookData();
  } catch (e) { toast('올리지 못했어요: ' + (e.message || e)); }
  finally { btn.disabled = !_sol || !_sol.ok; }
}
async function solUnpublish() {
  if (!_sol || !_sol.q.solAt) return;
  if (!confirm('학생 화면에서 이 풀이를 내릴까요?\n(질문은 그대로 남고, 여기 적힌 내용도 그대로예요)')) return;
  try {
    var up = {};
    up['smFreeQSolutions/' + _sol.sid + '/' + _sol.pid] = null;
    up['smFreeQuestions/' + _sol.sid + '/' + _sol.pid + '/solAt'] = null;
    await db.ref().update(up);
    _sol.up = null; _sol.q.solAt = null; _sol.fresh = false;
    toast('풀이를 내렸어요'); solState();
    if (typeof freeQPatch === 'function') freeQPatch(_sol.sid, _sol.pid, { solAt: null });
    if (typeof loadTextbookData === 'function') loadTextbookData();
  } catch (e) { toast('내리지 못했어요: ' + (e.message || e)); }
}
function solRedoToggle() { var b = document.getElementById('solRedoBox'); b.style.display = b.style.display === 'none' ? 'flex' : 'none'; if (b.style.display !== 'none') document.getElementById('solMemo').focus(); }
// Claude에게 (다시) 부탁: 서버 대기열에 넣는다. 풀이 연결이 있으면 노트북이 1분 안에 받아 가서 쓰고, 없으면 정해진 시각에 쓴다
async function solRedo(first) {
  if (!_sol || _sol.asking) return;
  var memo = first ? '' : document.getElementById('solMemo').value.trim(), seq = _solSeq;
  _sol.asking = true;
  try {
    var d = await smWorkerJson('/claude/redo', JSON.stringify({ sid: _sol.sid, pid: _sol.pid, memo: memo }), { 'Content-Type': 'application/json' });
    if (!_sol || seq !== _solSeq) return;
    if (d && d.nb !== undefined && typeof clNbNote === 'function') clNbNote(d);
    toast(solNb() ? 'Claude에게 사진을 보냈어요. 풀이가 오면 바로 떠요' : 'Claude에게 부탁했어요. 정해진 시각에 초안을 써요');
    document.getElementById('solRedoBox').style.display = 'none';
    if (typeof clLoad === 'function') { try { await clLoad(true); } catch (e) {} }
    if (!_sol || seq !== _solSeq) return;
    _sol.item = solFindItem() || { id: solItemId(), status: 'open', input: memo ? { memo: memo } : {}, updated_at: d && d.now };
    if (_sol.item.status !== 'open') _sol.item = { id: solItemId(), status: 'open', input: memo ? { memo: memo } : {}, updated_at: d && d.now };   // 목록을 새로 받지 못했을 때
    _sol.fresh = false; _sol.pending = false; document.getElementById('solMemo').value = '';
    solState(); solWatch();
  } catch (e) {
    toast(e && e.code === 404 ? '로그인 서버(Worker)를 새 코드로 바꿔야 쓸 수 있어요' : '부탁하지 못했어요: ' + (e.message || e));
  } finally { if (_sol) _sol.asking = false; }
}
function solPdf() { if (_sol && _sol.ok && window.SmSol) SmSol.print(_sol.ok, solMeta()).catch(function (e) { toast('PDF를 만들지 못했어요: ' + (e.message || e)); }); }
function solClose() {
  if (!_sol) return;
  var ta = document.getElementById('solJson');
  if (ta && ta.value !== _sol.orig && !confirm('고친 내용을 올리지 않았어요. 그냥 닫을까요?')) return;
  solHide();
}
function solHide() {
  _solSeq++; clearTimeout(_solTimer); solWatchStop();
  solShow(false);
  document.getElementById('solPrev').innerHTML = '';
  _sol = null;
}

/* admin-hwfb.js — '숙제 첨삭' 메뉴: 채점 PC가 써 둔 숙제 첨삭 초안을 보고, 고치고, 학생에게 보낸다
   보내기를 누르기 전에는 학생·학부모 진단지에 첨삭이 보이지 않는다 (점수와 O·X는 바로 보인다).
   서버: POST /hw/fb(목록) /hw/fbok(보내기) /hw/fbno(치우기). 옛 서버에는 없으므로 admin-scan.js의 _scHw 가 켜질 때 메뉴를 붙인다.
   admin.html의 mode, uid_, students, smShowPanel, SM_PANELS, renderSidebar, closeSidebar, selectStu, toast 와
   sm-auth.js의 smWorkerJson, sm-diag.js의 SM_DIAG 를 쓴다. */
var _hf = null, _hfEd = {}, _hfBusy = false, _hfErr = '';   // _hfEd: 고치는 중인 글 { 번호: {fb, good, weak} }

function hfEsc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }

function hfDom() {
  if (document.getElementById('hwFbView')) return;
  var st = document.createElement('style');
  st.textContent =
    '.hf-top{display:flex;align-items:center;gap:8px;margin-bottom:12px}.hf-top h2{font-size:26px;font-weight:800;letter-spacing:-.035em;color:#1D1C24;margin:0;flex:1;white-space:nowrap}' +
    '.hf-lead{font-size:12px;color:#5F5B85;background:#F7F5FE;border-radius:12px;padding:9px 12px;line-height:1.6;margin-bottom:14px;word-break:keep-all}' +
    '.hf-g{display:grid;gap:14px;max-width:1080px}.hf-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:start;border-top:1px solid #EFEDF7;padding:14px 0}.hf-two .smd-pic .smo-fb{margin:0}.hf-two .smd-pic:empty::before{content:"문제와 풀이 사진이 없어요";display:block;font-size:12px;color:#6E6C78;background:#F7F6FB;border-radius:12px;padding:14px;text-align:center}@media(max-width:820px){.hf-two{grid-template-columns:minmax(0,1fr)}}' +
    '.hf-c{background:#fff;border-radius:18px;box-shadow:var(--sh-card);padding:16px}' +
    '.hf-n{display:flex;align-items:baseline;gap:8px}.hf-n button{border:0;background:none;padding:0;font-family:inherit;font-size:15px;font-weight:800;color:#3D3860;cursor:pointer}.hf-n button:hover{text-decoration:underline}.hf-n span{font-size:12px;color:#6E6C78}' +
    '.hf-s{font-size:12.5px;color:#5F5B85;margin:3px 0 12px}' +
    '.hf-q{margin-bottom:10px}.hf-q label{display:flex;gap:7px;align-items:center;font-size:12.5px;font-weight:700;color:#3D3860;margin-bottom:4px}' +
    '.hf-k{font-size:11.5px;font-weight:700;border-radius:6px;padding:2px 7px;background:#F1EFFA;color:#5B4FA8}.hf-k.g{background:#E7F6EF;color:#127556}.hf-k.y{background:#FEF3E5;color:#9A5A12}.hf-k.r{background:#FDEDF3;color:#C0346F}' +
    '.hf-q textarea{display:block;width:100%;box-sizing:border-box;min-height:62px;field-sizing:content;border:1px solid #E1DDF1;border-radius:10px;padding:8px 10px;font-family:inherit;font-size:13px;line-height:1.6;color:#3D3860;resize:vertical;background:#fff}' +
    '.hf-q textarea[maxlength="300"]{min-height:38px}' +
    '.hf-q textarea:focus-visible{outline:2px solid #6B5FB8;outline-offset:1px}' +
    '.hf-f{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}.hf-empty{font-size:12.5px;color:#6E6C78;background:#fff;border-radius:14px;padding:14px;text-align:center}' +
    '@media(max-width:768px){.hf-top{padding-left:44px;min-height:36px}.hf-f button{min-height:44px;flex:1}}';
  document.head.appendChild(st);
  var main = document.querySelector('.main'), p = document.createElement('div');
  p.id = 'hwFbView'; p.style.cssText = 'display:none;padding:22px';
  main.insertBefore(p, main.firstChild);
  p.addEventListener('input', function (e) {
    var t = e.target, id = t.getAttribute('data-id'), x = id && hfOf(id);
    if (!x) return;
    var d = _hfEd[id] = _hfEd[id] || { fb: JSON.parse(JSON.stringify(x.fb || {})), good: x.good || '', weak: x.weak || '' }, q = t.getAttribute('data-q');
    if (q === 'good' || q === 'weak') d[q] = t.value; else d.fb[q].t = t.value;
  });
  if (typeof SM_PANELS !== 'undefined' && SM_PANELS.indexOf('hwFbView') < 0) SM_PANELS.push('hwFbView');
  var before = document.getElementById('sbHwMgr'), it = document.createElement('div');
  it.className = 'sb-consult'; it.id = 'sbHwFb'; it.onclick = function () { showHfView(); };
  it.innerHTML = '<span class="sb-consult-label">숙제 첨삭</span><span class="rdot" id="hwFbCnt" style="display:none"></span>';
  if (before && before.parentNode) before.parentNode.insertBefore(it, before);
  if (typeof renderSidebar === 'function') {
    var rs = renderSidebar;
    window.renderSidebar = renderSidebar = function () {
      var r = rs.apply(this, arguments), el = document.getElementById('sbHwFb');
      if (el) el.className = 'sb-consult' + (mode === 'hwfb' ? ' on' : '');
      return r;
    };
  }
}
function hfOf(id) { return (_hf || []).filter(function (x) { return x.id === id; })[0]; }
function showHfView() {
  if (typeof closeSidebar === 'function') closeSidebar();
  hfDom(); mode = 'hwfb'; uid_ = null;
  smShowPanel('hwFbView'); renderSidebar(); hfRender(); hfLoad();
}
async function hfLoad() {
  if (_hfBusy) return;
  hfDom();
  var was = JSON.stringify(_hf), e0 = _hfErr;
  try { _hf = (await smWorkerJson('/hw/fb', '{}', { 'Content-Type': 'application/json' })).items || []; _hfErr = ''; }
  catch (e) { _hfErr = '불러오지 못했어요: ' + (e && e.message || e); }
  if (was === JSON.stringify(_hf) && e0 === _hfErr) return;
  hfCount();
  // 글을 고치고 있으면 다시 그리지 않는다
  if (mode === 'hwfb' && !(document.activeElement && document.activeElement.closest('#hwFbView textarea'))) hfRender();
}
function hfCount() {
  var el = document.getElementById('hwFbCnt'), n = (_hf || []).length;
  if (el) { el.textContent = n; el.style.display = n ? '' : 'none'; }
  if (mode === 'today' && typeof _tdLast !== 'undefined' && _tdLast) tdRender(_tdLast);
}
function hfCard(x) {
  var d = _hfEd[x.id] || x, F = window.SM_DIAG && SM_DIAG.FB || {}, id = hfEsc(x.id), dis = _hfBusy ? ' disabled' : '';
  var box = function (k, label, tag, v) {
    return '<div class="hf-q"><label for="hf_' + id + '_' + k + '">' + label + tag + '</label><textarea id="hf_' + id + '_' + k + '" data-id="' + id + '" data-q="' + k + '" maxlength="' + (/\d/.test(k) ? 600 : 300) + '"' + dis + '>' + hfEsc(v) + '</textarea></div>';
  };
  return '<div class="hf-c" data-c="' + id + '"><div class="hf-n"><button onclick="hfStu(\'' + hfEsc(x.sid) + '\')" title="학생 화면 열기">' + hfEsc(x.stu) + '</button><span>' + hfEsc(x.cls) + '</span></div>' +
    '<div class="hf-s">' + hfEsc([x.date ? x.date.slice(5).replace('-', '/') : '', x.title, x.wrong ? '틀린 문항 ' + x.wrong : '다 맞음'].filter(Boolean).join(' · ')) + '</div>' +
    Object.keys(d.fb || {}).sort(function (a, b) { return a - b; }).map(function (q) {
      var c = F[d.fb[q].c]; return '<div class="hf-two"><div class="smd-pic" data-q="' + hfEsc(q) + '"></div>' + box(q, q + '번', c ? '<span class="hf-k ' + c[1] + '">' + c[0] + '</span>' : '', d.fb[q].t) + '</div>';
    }).join('') + (x.good ? box('good', '잘한 점', '', d.good) : '') + (x.weak ? box('weak', '약한 점', '', d.weak) : '') +
    '<div class="hf-f"><button class="btn-cn"' + dis + ' onclick="hfDrop(\'' + id + '\')">안 보내기</button><button class="btn-sv"' + dis + ' onclick="hfSend([\'' + id + '\'])">보내기</button></div></div>';
}
function hfRender() {
  var el = document.getElementById('hwFbView');
  if (!el) return;
  var n = (_hf || []).length;
  el.innerHTML = '<div class="hf-top"><h2>숙제 첨삭</h2>' + (n > 1 ? '<button class="btn-sv" onclick="hfAll()"' + (_hfBusy ? ' disabled' : '') + '>' + '모두 보내기</button>' : '') + '<button class="btn-sm bo" onclick="hfLoad()">새로고침</button></div>' +
    '<div class="hf-lead">채점하면서 써 둔 초안이에요. 보내기를 눌러야 학생과 학부모 진단지에 보여요. 글을 비우면 그 문항은 빠져요. 30일 동안 보내지 않으면 지워져요.</div>' +
    (_hfErr ? '<div class="hf-empty">' + hfEsc(_hfErr) + '</div>' : !_hf ? '<div class="hf-empty">불러오는 중…</div>' : !n ? '<div class="hf-empty">기다리는 첨삭이 없어요</div>' : '<div class="hf-g">' + _hf.map(hfCard).join('') + '</div>');
  // 첨삭마다 문제와 학생 풀이 사진을 나란히 (sm-scan-orig.js). 화면에 보일 때 받는다
  [].forEach.call(el.querySelectorAll('.hf-c'), function (c) {
    var x = hfOf(c.getAttribute('data-c')), go = function () { if (x && window.smFbPics) smFbPics(c, x.sid, x.title); };
    if (!window.IntersectionObserver) return go();
    var ob = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { ob.disconnect(); go(); } }, { rootMargin: '400px' });
    ob.observe(c);
  });
}
function hfStu(sid) { if (students[sid]) selectStu(sid); else alert('지금은 등록돼 있지 않은 학생이에요'); }
function hfAll() {
  var n = (_hf || []).length;
  if (n && confirm('첨삭 ' + n + '개를 학생에게 모두 보낼까요?\n보내면 학생과 학부모에게 바로 보여요.')) hfSend(_hf.map(function (x) { return x.id; }));
}
async function hfSend(ids) {
  if (_hfBusy) return;
  _hfBusy = true; hfRender();
  var sent = 0, lost = 0, err = '';
  try {
    for (var i = 0; i < ids.length; i += 20) {
      var r = await smWorkerJson('/hw/fbok', JSON.stringify({ items: ids.slice(i, i + 20).map(function (id) { var e = _hfEd[id]; return e ? { id: id, fb: e.fb, good: e.good, weak: e.weak } : { id: id }; }) }), { 'Content-Type': 'application/json' });
      var gone = (r.sent || []).concat(r.lost || []);
      sent += (r.sent || []).length; lost += (r.lost || []).length;
      _hf = _hf.filter(function (x) { return gone.indexOf(x.id) < 0; });
      gone.forEach(function (id) { delete _hfEd[id]; });
    }
  } catch (e) { err = e && e.message || '보내지 못했어요'; }
  _hfBusy = false; hfCount(); if (mode === 'hwfb') hfRender();
  if (sent) toast('첨삭 ' + sent + '개를 보냈어요');
  if (err) alert(err + '\n남은 첨삭은 그대로 있어요. 다시 눌러 주세요.');
  else if (lost) alert(lost + '개는 진단지가 지워졌거나 다시 채점돼서 보내지 않았어요.');
}
async function hfDrop(id) {
  var x = hfOf(id);
  if (_hfBusy || !x || !confirm(x.stu + ' · ' + x.title + '\n이 첨삭을 보내지 않고 지울까요? 되돌릴 수 없어요.\n점수와 진단지는 그대로 남아요.')) return;
  _hfBusy = true; hfRender();
  try { await smWorkerJson('/hw/fbno', JSON.stringify({ ids: [id] }), { 'Content-Type': 'application/json' }); _hf = _hf.filter(function (y) { return y.id !== id; }); delete _hfEd[id]; }
  catch (e) { alert('지우지 못했어요: ' + (e && e.message || e)); }
  _hfBusy = false; hfCount(); if (mode === 'hwfb') hfRender();
}

/* admin-hwfb.js — '숙제 첨삭' 메뉴: 채점 PC가 써 둔 숙제 첨삭 초안을 보고, 고치고, 학생에게 보낸다
   보내기를 누르기 전에는 학생·학부모 진단지에 첨삭이 보이지 않는다 (점수와 O·X는 바로 보인다).
   서버: POST /hw/fb(목록) /hw/fbok(보내기) /hw/fbno(치우기). 옛 서버에는 없으므로 admin-scan.js의 _scHw 가 켜질 때 메뉴를 붙인다.
   admin.html의 mode, uid_, students, smShowPanel, SM_PANELS, renderSidebar, closeSidebar, selectStu, toast 와
   sm-auth.js의 smWorkerJson, sm-diag.js의 SM_DIAG 를 쓴다. */
var _hfOpen = null;   // 펼친 학생 {번호: true}. 처음에는 맨 위 학생만
var _hf = null, _hfEd = {}, _hfBusy = false, _hfErr = '';   // _hfEd: 고치는 중인 글 { 번호: {fb, good, weak, on} }  on: 학생에게 보낼 문항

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
    '.hf-o{margin-left:auto;font-size:12.5px!important;font-weight:700!important;color:#5443D6!important;min-height:32px}.hf-p{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:10px}.hf-p span{font-size:12.5px;font-weight:700;color:#5443D6;margin-right:4px}.hf-p button{border:1px solid #DDD7F2;background:#fff;color:#5B4FA8;border-radius:999px;font-family:inherit;font-size:12px;font-weight:700;padding:6px 12px;cursor:pointer}.hf-q input[type=checkbox]{width:20px;height:20px;margin:0;accent-color:#5443D6;flex:none}.hf-q label{min-height:32px;cursor:pointer}.hf-two.off .smd-pic,.hf-two.off textarea,.hf-q.off textarea{opacity:.45}' +
    '.hf-f{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}.hf-empty{font-size:12.5px;color:#6E6C78;background:#fff;border-radius:14px;padding:14px;text-align:center}' +
    '@media(max-width:768px){.hf-top{padding-left:44px;min-height:36px}.hf-f button{min-height:44px;flex:1}}';
  document.head.appendChild(st);
  var main = document.querySelector('.main'), p = document.createElement('div');
  p.id = 'hwFbView'; p.style.cssText = 'display:none;padding:22px';
  main.insertBefore(p, main.firstChild);
  p.addEventListener('input', function (e) {
    var t = e.target, id = t.getAttribute('data-id'), x = id && hfOf(id);
    if (!x) return;
    var d = hfEd(x), q = t.getAttribute('data-q');
    if (t.type === 'checkbox') { d.on[q] = t.checked; hfMark(x); return; }
    if (q === 'good' || q === 'weak') d[q] = t.value; else d.fb[q].t = t.value;
    if (!d.on[q]) d.on[q] = true;      // 고쳐 쓴 글은 보내려는 것
    hfMark(x);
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
// 고치는 중인 사본. 처음에는 틀렸거나 풀이에 고칠 데가 있는 문항과 총평만 골라 둔다
function hfEd(x) {
  if (_hfEd[x.id]) return _hfEd[x.id];
  var on = { good: true, weak: true }, w = String(x.wrong || '').split(/[^\d]+/);
  Object.keys(x.fb || {}).forEach(function (q) { on[q] = w.indexOf(q) >= 0 || /^(gap|wrong|other)$/.test(x.fb[q].c); });
  return _hfEd[x.id] = { fb: JSON.parse(JSON.stringify(x.fb || {})), good: x.good || '', weak: x.weak || '', on: on };
}
function hfN(x) { var d = hfEd(x); return Object.keys(d.fb).filter(function (q) { return d.on[q] && d.fb[q].t.trim(); }).length; }
// 체크를 바꾸면 그 학생 칸의 모양과 단추 글만 고친다 (다시 그리면 쓰던 글의 자리를 잃음)
function hfMark(x) {
  var c = document.querySelector('.hf-c[data-c="' + x.id + '"]'), d = hfEd(x);
  if (!c) return;
  [].forEach.call(c.querySelectorAll('input[type=checkbox]'), function (i) { var q = i.getAttribute('data-q'); i.checked = !!d.on[q]; (i.closest('.hf-two') || i.closest('.hf-q')).classList.toggle('off', !d.on[q]); });
  c.querySelector('.hf-go').textContent = hfN(x) + '문항 보내기';
  c.querySelector('.hf-cnt').textContent = Object.keys(d.fb).length + '문항 중 ' + hfN(x) + '문항 선택';
}
function hfPick(id, how) {
  var x = hfOf(id), d = x && hfEd(x); if (!d) return;
  var w = String(x.wrong || '').split(/[^\d]+/);
  Object.keys(d.fb).forEach(function (q) { d.on[q] = how === 'all' || how === 'wrong' && w.indexOf(q) >= 0; });
  hfMark(x);
}
function hfTog(id) { _hfOpen = _hfOpen || {}; _hfOpen[id] = !_hfOpen[id]; hfRender(); }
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
  var d = hfEd(x), F = window.SM_DIAG && SM_DIAG.FB || {}, id = hfEsc(x.id), dis = _hfBusy ? ' disabled' : '';
  var box = function (k, label, tag, v) {
    return '<div class="hf-q' + (d.on[k] || /\d/.test(k) ? '' : ' off') + '"><label><input type="checkbox" data-id="' + id + '" data-q="' + k + '"' + (d.on[k] ? ' checked' : '') + dis + '>' + label + tag + '</label><textarea aria-label="' + label + ' 첨삭" id="hf_' + id + '_' + k + '" data-id="' + id + '" data-q="' + k + '" maxlength="' + (/\d/.test(k) ? 600 : 300) + '"' + dis + '>' + hfEsc(v) + '</textarea></div>';
  };
  var open = !!(_hfOpen || {})[x.id], qs = Object.keys(d.fb || {}), miss = [];
  if (qs.length > x.n / 2) for (var i = 1; i <= x.n; i++) if (!d.fb[i]) miss.push(i);
  return '<div class="hf-c" data-c="' + id + '"><div class="hf-n"><button onclick="hfStu(\'' + hfEsc(x.sid) + '\')" title="학생 화면 열기">' + hfEsc(x.stu) + '</button><span>' + hfEsc(x.cls) + '</span><button class="hf-o" aria-expanded="' + open + '" onclick="hfTog(\'' + id + '\')">' + (open ? '접기' : '펼치기') + '</button></div>' +
    '<div class="hf-s">' + hfEsc([x.date ? x.date.slice(5).replace('-', '/') : '', x.title, x.wrong ? '틀린 문항 ' + x.wrong : '다 맞음'].filter(Boolean).join(' · ')) + '</div>' +
    '<div class="hf-p"><span class="hf-cnt">' + qs.length + '문항 중 ' + hfN(x) + '문항 선택</span>' + (open ? ['all:모두 선택', 'wrong:틀린 문항만', 'no:모두 해제'].map(function (b) { b = b.split(':'); return '<button' + dis + ' onclick="hfPick(\'' + id + '\',\'' + b[0] + '\')">' + b[1] + '</button>'; }).join('') : '') + '</div>' +
    (miss.length && open ? '<div class="hf-s">첨삭을 확신하지 못해 뺀 문항: ' + miss.join(', ') + '번. 직접 확인해 주세요</div>' : '') +
    (!open ? '' : Object.keys(d.fb || {}).sort(function (a, b) { return a - b; }).map(function (q) {
      var c = F[d.fb[q].c]; return '<div class="hf-two' + (d.on[q] ? '' : ' off') + '"><div class="smd-pic" data-q="' + hfEsc(q) + '"></div>' + box(q, q + '번', c ? '<span class="hf-k ' + c[1] + '">' + c[0] + '</span>' : '', d.fb[q].t) + '</div>';
    }).join('') + (x.good ? box('good', '잘한 점', '', d.good) : '') + (x.weak ? box('weak', '약한 점', '', d.weak) : '')) +
    '<div class="hf-f"><button class="btn-cn"' + dis + ' onclick="hfDrop(\'' + id + '\')">안 보내기</button><button class="btn-sv hf-go"' + dis + ' onclick="hfOne(\'' + id + '\')">' + hfN(x) + '문항 보내기</button></div></div>';
}
function hfRender() {
  var el = document.getElementById('hwFbView');
  if (!el) return;
  var n = (_hf || []).length;
  if (!_hfOpen && n) { _hfOpen = {}; _hfOpen[_hf[0].id] = true; }
  el.innerHTML = '<div class="hf-top"><h2>숙제 첨삭</h2>' + (n > 1 ? '<button class="btn-sv" onclick="hfAll()"' + (_hfBusy ? ' disabled' : '') + '>' + '모두 보내기</button>' : '') + '<button class="btn-sm bo" onclick="hfLoad()">새로고침</button></div>' +
    '<div class="hf-lead">채점하면서 써 둔 초안이에요. 체크한 문항만 학생과 학부모 진단지에 보내요. 처음에는 틀렸거나 풀이를 고쳐야 할 문항이 체크돼 있어요. 보내고 나면 체크하지 않은 첨삭은 지워져요. 30일 동안 보내지 않아도 지워져요.</div>' +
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
function hfOne(id) {
  var x = hfOf(id), d = x && hfEd(x); if (!x) return;
  if (!hfN(x) && !(d.on.good && d.good.trim()) && !(d.on.weak && d.weak.trim())) { alert('보낼 문항을 하나 이상 체크해 주세요'); return; }
  hfSend([id]);
}
function hfAll() {
  var n = (_hf || []).length;
  if (n && confirm('학생 ' + n + '명 것을 모두 보낼까요?\n학생마다 체크된 문항만 가고, 보내면 학생과 학부모에게 바로 보여요.')) hfSend(_hf.map(function (x) { return x.id; }));
}
async function hfSend(ids) {
  if (_hfBusy) return;
  _hfBusy = true; hfRender();
  var sent = 0, lost = 0, err = '';
  try {
    for (var q = ids.slice(); q.length;) {      // 서버가 한 번에 12개까지 보낸다. 남은 것은 이어서
      var r = await smWorkerJson('/hw/fbok', JSON.stringify({ items: q.slice(0, 12).map(function (id) { var e = hfEd(hfOf(id)), fb = {}; Object.keys(e.fb).forEach(function (q) { if (e.on[q]) fb[q] = e.fb[q]; }); return { id: id, fb: fb, good: e.on.good ? e.good : '', weak: e.on.weak ? e.weak : '' }; }) }), { 'Content-Type': 'application/json' });
      var gone = (r.sent || []).concat(r.lost || []);
      if (!gone.length) throw new Error('보내지 못했어요');
      q = q.filter(function (id) { return gone.indexOf(id) < 0; });
      sent += (r.sent || []).length; lost += (r.lost || []).length;
      _hf = _hf.filter(function (x) { return gone.indexOf(x.id) < 0; });
      gone.forEach(function (id) { delete _hfEd[id]; });
      if (gone.length) _hfOpen = null;
    }
  } catch (e) {
    err = e && e.message || '보내지 못했어요';
    try { _hf = (await smWorkerJson('/hw/fb', '{}', { 'Content-Type': 'application/json' })).items || []; } catch (x) {}      // 답만 못 받고 보내진 것이 있을 수 있어 목록을 다시 받는다
  }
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

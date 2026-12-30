/* admin-hwrec.js — '숙제 추천' 메뉴: 반마다 학생별 추천 숙제프린트(Core·Plus·Max·전부)를 한눈에 본다 (2026-12-30)
   추천은 admin-level.js 의 SM_LEVEL.recommend 와 같은 계산이고 어디에도 저장하지 않는다.
   '전부' 체크만 smStudents/{학생 id}/hwAll = true 로 저장한다 (학생 정보는 관리자만 읽는다).
   admin.html의 db, students, mode, uid_, today, csEsc, toast, smShowPanel, SM_PANELS, renderSidebar, closeSidebar, selectStu 를 쓴다. */
(function () {
  'use strict';
  var LV = ['Core', 'Plus', 'Max'], _ses = null, _err = '', _fold = {}, _busy = false;
  function el(id) { return document.getElementById(id); }
  function groups() {
    var g = {};
    Object.keys(students).forEach(function (id) { var s = students[id]; if (s) (g[s.cls || '미지정'] = g[s.cls || '미지정'] || []).push(id); });
    return Object.keys(g).sort(function (a, b) { return a.localeCompare(b, 'ko'); }).map(function (c) {
      return { cls: c, ids: g[c].sort(function (a, b) { return String(students[a].name || '').localeCompare(String(students[b].name || ''), 'ko'); }) };
    });
  }
  function md(d) { var p = String(d).split('-'); return +p[1] + '/' + +p[2]; }

  // '전부' 체크: 학생 화면의 추천 카드와 이 화면이 같이 쓴다
  window.smHwAll = async function (id, on, box) {
    if (!students[id]) return;
    if (box) box.disabled = true;
    try { await db.ref('smStudents/' + id).update({ hwAll: on ? true : null }); }
    catch (e) { if (box) box.checked = !on; toast('저장하지 못했어요: ' + (e.message || e)); }
    if (box) box.disabled = false;
  };

  function ensureDom() {
    if (el('hwrecView')) return;
    var st = document.createElement('style');
    st.textContent =
      '.hwr h2{font-size:26px;font-weight:800;letter-spacing:-.035em;color:#1D1C24;margin:0}.hwr-top{display:flex;align-items:center;gap:10px;margin-bottom:4px}.hwr-top h2{flex:1}@media(max-width:768px){.hwr-top{padding-left:44px;min-height:36px}}' +
      '.hwr-note{font-size:13px;color:#6E6C78;line-height:1.6;margin:0 0 14px;word-break:keep-all}' +
      '.hwr-c{background:#fff;border-radius:18px;padding:16px 18px;margin-bottom:14px}' +
      '.hwr-h{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap;width:100%;border:none;background:none;padding:0;font:inherit;text-align:left;cursor:pointer;color:#1D1C24}.hwr-h b{font-size:15px}.hwr-h small{font-size:12.5px;color:#6E6C78}' +
      '.hwr-sum{display:flex;gap:6px;flex-wrap:wrap;margin-left:auto}.hwr-sum span{font-size:12.5px;color:#5F5B85;background:#F4F2FB;border-radius:9px;padding:4px 9px}.hwr-sum span b{font-size:12.5px;color:#3D3860;margin-left:3px}' +
      '.hwr-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:0 28px;margin-top:10px}@media(max-width:480px){.hwr-g{grid-template-columns:minmax(0,1fr)}.hwr-n i{display:none}.hwr-sum{margin-left:0}}' +
      '.hwr-r{display:flex;align-items:center;gap:8px;border-top:1px solid #EEECF7;padding:8px 0;min-height:52px}' +
      '.hwr-n{flex:1;min-width:0;border:none;background:none;padding:0;font:inherit;text-align:left;cursor:pointer;color:#1D1C24}.hwr-n b{display:block;font-size:13.5px;font-weight:600}.hwr-n i{font-style:normal}.hwr-n small{display:block;font-size:12px;color:#6E6C78;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.hwr-p{display:flex;gap:4px}.hwr-p span{width:42px;text-align:center;padding:4px 0;border-radius:9px;font-size:12.5px;font-weight:600;color:#75727F;background:#F6F5FA}.hwr-p span.on{background:#5B4FA8;color:#fff;font-weight:700}.hwr-p span.all{width:134px;background:#5B4FA8;color:#fff;font-weight:700}.hwr-p span.no{width:134px;background:none;font-weight:500;color:#6E6C78}' +
      '.hwr-a{display:flex;align-items:center;gap:4px;font-size:12.5px;color:#5F5B85;cursor:pointer;padding:8px 0 8px 4px;white-space:nowrap}.hwr-a input{width:16px;height:16px;accent-color:#5B4FA8;margin:0}';
    document.head.appendChild(st);
    var main = document.querySelector('.main'), p = document.createElement('div');
    p.id = 'hwrecView'; p.style.cssText = 'display:none;padding:22px';
    p.innerHTML = '<div class="hwr"><div class="hwr-top"><h2>숙제 추천</h2><button type="button" class="btn-sm bo" onclick="hwrLoad()">새로 고침</button></div>' +
      '<p class="hwr-note">시험·숙제 결과로 정한 다음 숙제프린트예요. 세 가지를 다 원하는 학생은 \'전부\'에 체크하세요. 선생님에게만 보여요.</p><div id="hwrList"></div></div>';
    main.insertBefore(p, main.firstChild);
    if (typeof SM_PANELS !== 'undefined' && SM_PANELS.indexOf('hwrecView') < 0) SM_PANELS.push('hwrecView');
    var before = el('sbClinic'), it = document.createElement('div');
    it.className = 'sb-consult'; it.id = 'sbHwrec';
    it.onclick = function () { showHwRecView(); };
    it.innerHTML = '<span class="sb-consult-label">숙제 추천</span>';
    if (before && before.parentNode) before.parentNode.insertBefore(it, before);
  }

  function draw() {
    var box = el('hwrList'); if (!box) return;
    if (_err) { box.innerHTML = '<div class="hwr-c">' + csEsc(_err) + '</div>'; return; }
    if (!_ses) { box.innerHTML = '<div class="hwr-c hwr-note" style="margin:0">불러오는 중…</div>'; return; }
    var g = groups(), day = today();
    box.innerHTML = g.map(function (x, i) {
      var cnt = { Core: 0, Plus: 0, Max: 0 }, none = 0;
      var rows = x.ids.map(function (id) {
        var s = students[id], r = SM_LEVEL.recommend(_ses[id] || {}, day), last = r.rows[0], pill, sub;
        if (s.hwAll) { LV.forEach(function (k) { cnt[k]++; }); pill = '<span class="all">전부</span>'; }
        else if (r.level) { cnt[r.level]++; pill = LV.map(function (k) { return '<span class="' + (k === r.level ? 'on' : '') + '">' + k + '</span>'; }).join(''); }
        else { none++; pill = '<span class="no">결과 없음</span>'; }
        sub = last ? [md(last.date), last.title || (window.SM_GRADE_TYPES || {})[last.type] || '', last.score + '/' + last.total] : null;   // 폰에서는 시험 이름을 뺀다
        var k = csEsc(id), say = s.hwAll ? '전부' : r.level || '결과 없음';
        return '<div class="hwr-r"><button type="button" class="hwr-n" data-s="' + k + '" title="' + csEsc(sub ? sub.join(' ') : '') + '"><b>' + csEsc(s.name || '?') + '</b>' + (sub ? '<small>' + csEsc(sub[0]) + ' <i>' + csEsc(sub[1]) + ' </i>' + csEsc(sub[2]) + '</small>' : '') + '</button>' +
          '<div class="hwr-p" role="img" aria-label="추천 ' + say + '">' + pill + '</div>' +
          '<label class="hwr-a"><input type="checkbox" data-a="' + k + '"' + (s.hwAll ? ' checked' : '') + ' aria-label="' + csEsc(s.name || '') + ' 전부 원함">전부</label></div>';
      }).join('');
      var shut = !!_fold[x.cls];
      return '<div class="hwr-c"><button type="button" class="hwr-h" aria-expanded="' + !shut + '" data-f="' + i + '"><b>' + csEsc(x.cls) + '</b><small>' + x.ids.length + '명 ' + (shut ? '펼치기' : '접기') + '</small>' +
        '<span class="hwr-sum">' + LV.map(function (k) { return '<span>' + k + '<b>' + cnt[k] + '장</b></span>'; }).join('') + (none ? '<span>결과 없음<b>' + none + '명</b></span>' : '') + '</span></button>' +
        (shut ? '' : '<div class="hwr-g">' + rows + '</div>') + '</div>';
    }).join('') || '<div class="hwr-c hwr-note" style="margin:0">등록된 학생이 없어요</div>';
    box.querySelectorAll('[data-s]').forEach(function (b) { b.onclick = function () { selectStu(b.dataset.s); }; });
    box.querySelectorAll('[data-a]').forEach(function (c) { c.onchange = function () { smHwAll(c.dataset.a, c.checked, c); }; });
    box.querySelectorAll('[data-f]').forEach(function (b) { b.onclick = function () { var c = g[+b.dataset.f].cls; _fold[c] = !_fold[c]; draw(); }; });
  }

  window.hwrLoad = async function () {
    if (_busy) return;
    _busy = true; _err = '';
    try { _ses = (await db.ref('smSessions').get()).val() || {}; }
    catch (e) { _err = '불러오지 못했어요: ' + (e.message || e); }
    _busy = false;
    if (mode === 'hwrec') draw();
  };
  window.showHwRecView = function () {
    if (typeof closeSidebar === 'function') closeSidebar();
    ensureDom();
    mode = 'hwrec'; uid_ = null;
    smShowPanel('hwrecView');
    renderSidebar();
    draw(); hwrLoad();
  };
  function init() {
    ensureDom();
    var rs = renderSidebar;
    // 학생 정보가 바뀌면('전부' 체크 포함) renderSidebar 가 불리므로 여기서 같이 다시 그린다
    window.renderSidebar = renderSidebar = function () {
      var r = rs.apply(this, arguments), s = el('sbHwrec');
      if (s) s.className = 'sb-consult' + (mode === 'hwrec' ? ' on' : '');
      if (mode === 'hwrec' && _ses) draw();
      return r;
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

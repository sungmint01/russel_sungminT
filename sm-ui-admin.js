/* sm-ui-admin.js · 관리자 화면 사용 편의 (2026-12 UI 개선)
   데이터·저장은 건드리지 않는다.
   - 왼쪽 메뉴: 키보드(Tab·Enter)로도 고를 수 있게
   - 사이드바 학생 찾기: 이름·반·초성(ㄱㅎㄴ)으로 거르기, '/' 키로 바로 찾기, Enter로 첫 학생 열기, Esc로 지우기 */
(function () {
  var CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  function cho(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i) - 0xAC00;
      out += (c >= 0 && c < 11172) ? CHO.charAt(Math.floor(c / 588)) : s.charAt(i);
    }
    return out;
  }
  function norm(s) { return (s || '').replace(/\s+/g, '').toLowerCase(); }

  var box, inp, list, nores, hadQ = false;

  function apply() {
    if (!list || !inp) return;
    var q = norm(inp.value);
    // 접어 둔 반의 학생도 찾을 수 있게: 찾는 동안에는 모두 펴서 그리고, 지우면 다시 접는다 (admin.html의 renderSidebar)
    if (!!q !== hadQ) {
      hadQ = !!q;
      if (typeof sbFoldAny === 'function' && sbFoldAny() && typeof renderSidebar === 'function') renderSidebar();
    }
    var isCho = q && /^[ㄱ-ㅎ]+$/.test(q);
    var heads = list.querySelectorAll('.sb-class-head');
    var shown = 0, first = null;
    [].forEach.call(list.children, function (el) { el.classList.remove('smui-hit'); });
    var curHead = null, headHas = new Map();
    [].forEach.call(list.children, function (el) {
      if (el.classList.contains('sb-class-head')) { curHead = el; headHas.set(el, false); return; }
      if (!el.classList.contains('si')) return;
      var name = norm((el.querySelector('.si-name') || {}).textContent);
      var cls = curHead ? norm((curHead.querySelector('.sb-class-name') || {}).textContent) : '';
      var hit = !q || (isCho ? cho(name).indexOf(q) >= 0 : (name.indexOf(q) >= 0 || cls.indexOf(q) >= 0));
      el.style.display = hit ? '' : 'none';
      if (hit) { shown++; if (curHead) headHas.set(curHead, true); if (!first) first = el; }
    });
    [].forEach.call(heads, function (h) { h.style.display = (!q || headHas.get(h)) ? '' : 'none'; });
    if (q && first) first.classList.add('smui-hit');
    nores.style.display = (q && !shown) ? '' : 'none';
    return first;
  }

  function mount() {
    list = document.getElementById('sList');
    if (!list || document.querySelector('.smui-find')) return;
    box = document.createElement('div');
    box.className = 'smui-find';
    box.innerHTML = '<input type="search" placeholder="학생 찾기" aria-label="학생 찾기 (이름·반·초성)" autocomplete="off" spellcheck="false"><kbd>/</kbd>';
    inp = box.querySelector('input');
    nores = document.createElement('div');
    nores.className = 'smui-nores'; nores.textContent = '맞는 학생이 없어요'; nores.style.display = 'none';
    list.parentNode.insertBefore(box, list);
    list.parentNode.insertBefore(nores, list.nextSibling);
    inp.addEventListener('input', apply);
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { var f = apply(); if (f && inp.value) { f.click(); } }
      else if (e.key === 'Escape') { inp.value = ''; apply(); inp.blur(); }
    });
    // 목록이 다시 그려지면(저장·새 상담 등) 거르기를 다시 적용
    new MutationObserver(function () { if (inp.value) apply(); }).observe(list, { childList: true });
    document.addEventListener('keydown', function (e) {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      var t = e.target, tag = (t && t.tagName) || '';
      if (/INPUT|TEXTAREA|SELECT/.test(tag) || (t && t.isContentEditable)) return;
      if (document.querySelector('.ov.open')) return;
      var app = document.getElementById('app');
      if (!app || getComputedStyle(app).display === 'none') return;
      e.preventDefault(); inp.focus(); inp.select();
    });
  }

  // 메뉴 항목은 div라서 키보드로 못 갔다. 다른 파일이 나중에 붙이는 항목까지 모두 붙은 뒤에 한 번 손본다
  function keys() {
    [].forEach.call(document.querySelectorAll('.sidebar .sb-consult'), function (e) { e.setAttribute('role', 'button'); e.tabIndex = 0; });
    var s = document.querySelector('.sidebar');
    if (s) s.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.sb-consult,.si')) { e.preventDefault(); e.target.click(); }
    });
  }
  window.addEventListener('load', keys);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();

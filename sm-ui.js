/* sm-ui.js · 학생·학부모 화면의 작은 사용 편의 (2026-12 UI 개선)
   데이터·저장 경로는 건드리지 않는다. 화면 모양과 누르는 횟수만 다룬다.
   1) 계정 메뉴: '비밀번호 변경'·'로그아웃' 단추를 오른쪽 위 동그라미 하나로 묶는다 (단추 자체·onclick은 그대로 옮김)
   2) 이름 위에 오늘 날짜
   3) 비밀번호 칸 '보기' 단추
   4) 스크롤하면 위 막대에 얇은 선
   5) 학부모 상담: 보내는 분 이름을 이 기기에 기억
   7) 새 버전 안내: 쓰던 내용이 사라지지 않게 바로 새로 열지 않고 물어본다 */
(function () {
  var page = (location.pathname.split('/').pop() || 'main.html').replace(/\.html?$/, '') || 'main';
  document.documentElement.setAttribute('data-smp', page);

  // 6) 시각 표기: '2026. 12. 16. 오후 1:05:00' → '12월 16일(수) 오후 1:05' (올해가 아니면 연도 붙임)
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  function kParts(ts) {
    var d = new Date(Number(ts) + 9 * 3600000); // 한국 시각
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), w: d.getUTCDay(), h: d.getUTCHours(), mi: d.getUTCMinutes() };
  }
  window.smTime = function (ts) {
    var p = kParts(ts); return (p.h < 10 ? '0' : '') + p.h + ':' + (p.mi < 10 ? '0' : '') + p.mi;
  };
  window.smWhen = function (ts) {
    if (!ts) return '';
    var p = kParts(ts), now = kParts(Date.now());
    var h12 = p.h % 12 || 12;
    return (p.y !== now.y ? p.y + '년 ' : '') + p.m + '월 ' + p.d + '일(' + DOW[p.w] + ') ' +
      (p.h < 12 ? '오전 ' : '오후 ') + h12 + ':' + (p.mi < 10 ? '0' : '') + p.mi;
  };

  var ICON = {
    user: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.6"/><path d="M4.8 19.5c1.3-3.2 4-4.8 7.2-4.8s5.9 1.6 7.2 4.8"/></svg>',
    key: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="14" r="3.6"/><path d="M10.6 11.4 19 3m-3 3 2.5 2.5M14 8l2 2"/></svg>',
    out: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h3.5A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5H14"/><path d="M10 8l-4 4 4 4M6 12h10"/></svg>',
    eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l16 16M9.9 6A9.8 9.8 0 0 1 12 5.5C18 5.5 21.5 12 21.5 12a17 17 0 0 1-3 3.7M14.1 14.2A3 3 0 0 1 9.8 9.9M6.1 7.6A16.6 16.6 0 0 0 2.5 12S6 18.5 12 18.5c1.5 0 2.8-.4 4-1"/></svg>'
  };

  function kstToday() {
    var d = new Date(Date.now() + 9 * 3600000);
    var w = '일월화수목금토'.charAt(d.getUTCDay());
    return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일 ' + w + '요일';
  }

  function acctMenu() {
    var bar = document.querySelector('.app-bar');
    if (!bar || bar.querySelector('.smui-acct')) return;
    var btns = [].slice.call(bar.querySelectorAll('.sm-acct-btn,.logout-btn'));
    if (!btns.length) return;
    var wrap = document.createElement('div');
    wrap.className = 'smui-acct';
    wrap.innerHTML = '<button type="button" class="smui-acct-btn" aria-haspopup="menu" aria-expanded="false" aria-label="계정">' + ICON.user + '</button>' +
      '<div class="smui-menu" role="menu"><div class="smui-menu-who"><b class="smui-who-name"></b><span class="smui-who-role"></span></div></div>';
    var menu = wrap.querySelector('.smui-menu');
    btns.forEach(function (b) {
      b.style.marginLeft = '';
      b.setAttribute('role', 'menuitem');
      b.insertAdjacentHTML('afterbegin', b.classList.contains('logout-btn') ? ICON.out : ICON.key);
      menu.appendChild(b);
    });
    bar.appendChild(wrap);
    var role = (bar.querySelector('.app-name span') || {}).textContent || '';
    wrap.querySelector('.smui-who-role').textContent = role ? '성민T ' + role.trim() : '';
    var tog = wrap.querySelector('.smui-acct-btn');
    function setOpen(on) {
      wrap.classList.toggle('open', on);
      tog.setAttribute('aria-expanded', on ? 'true' : 'false');
      if (on) {
        var n = document.getElementById('stuName') || document.querySelector('.hdr-name');
        wrap.querySelector('.smui-who-name').textContent = (n && n.textContent.trim()) || '내 계정';
      }
    }
    tog.addEventListener('click', function (e) { e.stopPropagation(); setOpen(!wrap.classList.contains('open')); });
    menu.addEventListener('click', function () { setOpen(false); });
    document.addEventListener('click', function (e) { if (!wrap.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
  }

  function dateLine() {
    var name = document.querySelector('.hdr-name');
    if (!name || document.querySelector('.smui-date')) return;
    var d = document.createElement('div');
    d.className = 'smui-date';
    d.textContent = kstToday();
    name.parentNode.insertBefore(d, name);
  }

  function pwEye() {
    [].forEach.call(document.querySelectorAll('#loginPage input[type=password]'), function (inp) {
      if (inp.parentNode.classList.contains('smui-pw')) return;
      var w = document.createElement('div');
      w.className = 'smui-pw';
      inp.parentNode.insertBefore(w, inp);
      w.appendChild(inp);
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'smui-eye'; b.setAttribute('aria-label', '비밀번호 보기');
      b.innerHTML = ICON.eye;
      b.addEventListener('click', function () {
        var show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        b.innerHTML = show ? ICON.eyeOff : ICON.eye;
        b.setAttribute('aria-label', show ? '비밀번호 숨기기' : '비밀번호 보기');
        inp.focus();
      });
      w.appendChild(b);
    });
  }

  function scrolled() {
    var on = false;
    function chk() {
      var s = window.scrollY > 4;
      if (s !== on) { on = s; document.documentElement.classList.toggle('smui-scrolled', s); }
    }
    window.addEventListener('scroll', chk, { passive: true });
    chk();
  }

  function rememberName() {
    var el = document.getElementById('cName');
    if (!el) return;
    var KEY = 'smui.consultName';
    try { if (!el.value) el.value = localStorage.getItem(KEY) || ''; } catch (e) {}
    el.addEventListener('change', function () {
      try { if (el.value.trim()) localStorage.setItem(KEY, el.value.trim()); } catch (e) {}
    });
  }

  // 7) 새 버전(배포 완료) — 화면을 아직 안 건드렸으면 바로 새로 열고, 쓰던 중이면 안내만 띄운다
  var touched = false;
  ['pointerdown', 'keydown', 'input', 'change'].forEach(function (t) {
    window.addEventListener(t, function () { touched = true; }, { capture: true, passive: true });
  });
  function openVersion(sv) {
    var u = new URL(location.href);
    u.searchParams.set('_v', sv);      // 학부모 링크의 token 등은 그대로 둔다
    location.replace(u.toString());
  }
  window.smNewVersion = function (sv) {
    if (!touched) { openVersion(sv); return; }
    var bar = document.getElementById('smuiNewVer');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'smuiNewVer';
      bar.className = 'smui-newver' + (document.querySelector('.tabbar') ? ' up' : '');   // 아래 탭이 있으면 그 위에
      bar.setAttribute('role', 'status');
      bar.innerHTML = '<div class="smui-newver-t"><b>새 버전이 있어요</b><span>쓰던 내용을 저장하거나 보낸 뒤 새로고침해 주세요</span></div>' +
        '<div class="smui-newver-b"><button type="button" class="later">나중에</button><button type="button" class="go">새로고침</button></div>';
      bar.querySelector('.later').addEventListener('click', function () { bar.remove(); });
      document.body.appendChild(bar);
    }
    bar.querySelector('.go').onclick = function () { openVersion(sv); };
  };

  function init() {
    acctMenu(); dateLine(); pwEye(); scrolled(); rememberName();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

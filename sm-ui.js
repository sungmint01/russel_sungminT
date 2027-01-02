/* sm-ui.js · 학생·학부모 화면의 작은 사용 편의 (2026-12 UI 개선)
   데이터·저장 경로는 건드리지 않는다. 화면 모양과 누르는 횟수만 다룬다.
   1) 계정 메뉴: '비밀번호 변경'·'로그아웃' 단추를 오른쪽 위 동그라미 하나로 묶는다 (단추 자체·onclick은 그대로 옮김)
   2) 이름 위에 오늘 날짜
   3) 비밀번호 칸 '보기' 단추
   4) 스크롤하면 위 막대에 얇은 선
   5) 학부모 상담: 보내는 분 이름을 이 기기에 기억
   7) 새 버전 안내: 쓰던 내용이 사라지지 않게 바로 새로 열지 않고 물어본다
   8) 큰 제목: 학생 홈·학부모 화면에서 이름을 카드 밖으로 내고 나머지를 흰 카드 하나로 묶는다 (모양만)
   9) 날씨: 눈·비가 오는 시간에 화면 위쪽에 잠깐 눈송이·빗줄기 (재미 요소, 자료와 무관) */
/* 다른 사이트가 이 화면을 틀(iframe) 안에 넣어, 보이지 않게 덮어 놓고 누르게 하는 것을 막는다.
   틀 안에서 열렸고 바깥이 우리 사이트가 아니면 화면을 숨기고 바깥 창을 우리 주소로 바꾸려 해 본다. (같은 사이트 안의 틀은 그대로 둔다) */
(function () {
  try {
    if (window.top === window.self) return;
    var same = false;
    try { same = window.top.location.origin === window.location.origin; } catch (e) {}
    if (same) return;
    document.documentElement.style.display = 'none';
    try { window.top.location = window.location.href; } catch (e) {}
  } catch (e) {}
})();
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
    bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0"/></svg>',
    home: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M12 8.5v7M8.5 12h7"/></svg>',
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
    // 알림 단추는 메뉴에 넣지 않고 계정 단추 옆에 종 모양으로 따로 둔다 (한 번에 누를 수 있게)
    var isPush = function (b) { return /smPushOpen/.test(b.getAttribute('onclick') || ''); };
    var pushBtn = btns.filter(isPush)[0];
    btns = btns.filter(function (b) { return !isPush(b); });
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
    // 홈 화면 아이콘 만들기 (sm-icon.js). 이미 아이콘으로 연 화면에는 넣지 않는다
    if (window.smIconOpen && !window.smIconHere()) {
      var ic = document.createElement('button');
      ic.type = 'button'; ic.className = 'sm-acct-btn'; ic.setAttribute('role', 'menuitem');
      ic.innerHTML = ICON.home + '아이콘 만들기'; ic.onclick = function () { window.smIconOpen(); };
      menu.insertBefore(ic, menu.querySelector('.logout-btn'));
    }
    if (pushBtn) {
      var bell = document.createElement('button');
      bell.type = 'button'; bell.className = 'smui-acct-btn smui-bell'; bell.innerHTML = ICON.bell;
      bell.setAttribute('aria-label', '알림'); bell.setAttribute('onclick', pushBtn.getAttribute('onclick'));
      pushBtn.remove(); bar.appendChild(bell);
      wrap.style.marginLeft = '8px';
      if (window.smPushMark) window.smPushMark();
    }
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
    // 진단지 창도 Esc 로 닫는다
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && document.getElementById('smdOv') && window.smDiagClose && !document.querySelector('.lightbox.open')) window.smDiagClose(); });
  }

  function dateLine() {
    var name = document.querySelector('.hdr-name');
    if (!name || document.querySelector('.smui-date')) return;
    var d = document.createElement('div');
    d.className = 'smui-date';
    d.textContent = kstToday();
    name.parentNode.insertBefore(d, name);
  }

  // 8) 큰 제목: 이름 칸은 그대로 두고, 그 뒤의 것(진행 막대·숫자·이번 달 점)을 상자 하나로 묶는다.
  //    요소와 id는 그대로 옮기기만 한다. 모양은 sm-ui.css 5차가 정한다.
  function largeTitle() {
    if (page !== 'student' && page !== 'view') return;
    var hdr = document.querySelector('.hdr');
    if (!hdr || hdr.querySelector('.smui-sum')) return;
    var first = hdr.firstElementChild;
    if (!first || !first.nextElementSibling) return;
    var box = document.createElement('div');
    box.className = 'smui-sum';
    var top = document.getElementById('topBox');   // 전달사항·숙제 올리기: 이름과 요약 상자 사이에 둔다
    while (first.nextSibling) box.appendChild(first.nextSibling);
    if (top) hdr.appendChild(top);
    hdr.appendChild(box);
    hdr.classList.add('smui-lt');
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
    // 주소만 바꿔 다시 열면 화면(html)만 새것이고, 같이 쓰는 파일(js·css)은 브라우저에 남은 옛것(최대 10분)이 쓰인다.
    // 그래서 이 화면이 쓰는 우리 사이트 파일을 먼저 새로 받아 둔 다음에 연다. 못 받아도 4초 뒤에는 그냥 연다.
    var done = false;
    function go() { if (done) return; done = true; location.replace(u.toString()); }
    try {
      var seen = {}, list = [];
      var add = function (h) {
        try {
          var x = new URL(h, location.href);
          if (x.origin !== location.origin || !/\.(js|css)$/.test(x.pathname)) return;
          x.search = ''; x.hash = '';
          if (!seen[x.href]) { seen[x.href] = 1; list.push(x.href); }
        } catch (e) {}
      };
      document.querySelectorAll('script[src],link[rel~="stylesheet"][href]').forEach(function (e) { add(e.src || e.href); });
      if (window.performance && performance.getEntriesByType) performance.getEntriesByType('resource').forEach(function (e) { add(e.name); });
      if (!window.fetch || !list.length) { go(); return; }
      setTimeout(go, 4000);
      Promise.all(list.slice(0, 40).map(function (h) { return fetch(h, { cache: 'reload' }).catch(function () {}); })).then(go, go);
    } catch (e) { go(); }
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

  // 8) 첫 화면은 '배포 완료' 알림을 듣지 못한다(로그인 전이라 DB를 쓰지 않는다). 그래서 스스로 확인한다:
  //    이 화면이 쓰는 파일(html·js·css)을 '브라우저에 남은 것'과 '서버에 지금 있는 것'으로 견줘, 다르면 한 번 다시 연다.
  //    서버 확인은 '바뀌었으면 주세요' 방식이라 바뀐 게 없으면 받는 것이 거의 없고, 확인하면서 남은 것도 새것으로 바뀐다.
  //    입력하던 중이면 다시 열지 않는다. 같은 판을 두 번 다시 열지 않는다(되풀이 방지).
  var SELF_KEY = 'smui-selfver', selfAt = 0, selfBusy = false;
  function selfTag(r) { return r && r.ok ? (r.headers.get('ETag') || r.headers.get('Last-Modified') || '') : ''; }
  function selfCheck() {
    if (page !== 'main' || !window.fetch || selfBusy || touched || Date.now() - selfAt < 60000) return;
    selfAt = Date.now(); selfBusy = true;
    var seen = {}, list = [];
    var add = function (h) {
      try {
        var x = new URL(h, location.href);
        if (x.origin !== location.origin || !/\.(js|css|html)$/.test(x.pathname)) return;
        x.search = ''; x.hash = '';
        if (!seen[x.href]) { seen[x.href] = 1; list.push(x.href); }
      } catch (e) {}
    };
    add(location.pathname.replace(/\/$/, '/main.html'));
    document.querySelectorAll('script[src],link[rel~="stylesheet"][href]').forEach(function (e) { add(e.src || e.href); });
    Promise.all(list.slice(0, 20).map(function (h) {
      return fetch(h, { cache: 'force-cache' }).then(selfTag, function () { return ''; }).then(function (old) {
        return fetch(h, { cache: 'no-cache' }).then(selfTag, function () { return ''; }).then(function (now) {
          return { changed: !!(old && now && old !== now), now: now };
        });
      });
    })).then(function (rs) {
      selfBusy = false;
      if (!rs.some(function (r) { return r.changed; }) || touched) return;
      var sig = rs.map(function (r) { return r.now; }).join('|'), last = '';
      try { last = sessionStorage.getItem(SELF_KEY) || ''; } catch (e) { return; }   // 적어 둘 수 없으면 되풀이를 막을 수 없으니 다시 열지 않는다
      if (last === sig) return;
      try { sessionStorage.setItem(SELF_KEY, sig); } catch (e) { return; }
      location.reload();
    }, function () { selfBusy = false; });
  }
  if (page === 'main') {
    setTimeout(selfCheck, 1200);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') selfCheck(); });
    window.addEventListener('pageshow', function (e) { if (e.persisted) selfCheck(); });
  }

  // 9) 날씨: 학원 근처에 지금 눈·비가 오면 눈송이(화면 가득 약 45초)·빗줄기(화면 위쪽 약 25초)를 잠깐 흘리고, 날짜 옆에 한마디를 붙인다.
  //    눈 오는 날에는 첫 화면 로고(sungminT)의 T 옆에 작은 눈사람도 선다(그림과 자리는 sm-ui.css 의 '날씨 표현').
  //    재미 요소일 뿐이고 자료·저장과는 무관하다. 끄려면 WX_ON 을 false 로 바꾼다.
  //    날씨는 서울공항(성남, 대치동에서 약 7km)의 실제 관측만 쓴다. 한 시간마다 새로 나온다. 아이오와 주립대(IEM)가 모아서 무료로 내준다(공공 자료).
  //    화면에 출처 글은 띄우지 않는다. 예보(MET Norway)는 출처 표시가 쓰는 조건이라 쓰지 않는다.
  //    기기마다 15분에 한 번만 받아 적어 둔다. 관측을 못 받거나 2시간 넘게 낡았으면 아무것도 하지 않고 10분 뒤에 다시 본다.
  //    미리 보기: 주소 끝에 ?wx=snow 또는 ?wx=rain (주소에 이미 ? 가 있으면 &wx=snow)
  var WX_ON = true, WX_KEY = 'smui-wx';
  // 2027-01-02: 옛 주소(mesonet.agron.iastate.edu)가 새 주소로 넘기기만 해서 브라우저가 막았다. 새 주소를 먼저 쓰고, 안 되면 옛 주소를 본다
  var WX_OBS = 'https://iem.weather.im/json/current.py?network=KR__ASOS&station=RKSM';
  var WX_OBS2 = 'https://mesonet.agron.iastate.edu/json/current.py?network=KR__ASOS&station=RKSM';
  function wxObs(j) { // 관측(공항 기상 보고의 현재 날씨 기호: -SN, RA, SHSN …) → snow | rain | none. 믿을 수 없으면 null
    var o = j && (j.last_ob || j), t = o && Date.parse(o.utc_valid), w = o && o.presentwx, now = Date.now(), snow = false, rain = false, i, c;
    if (!t || !w || typeof w.length !== 'number' || typeof w === 'string') return null;
    if (now - t > 130 * 60000 || t - now > 20 * 60000) return null; // 낡았거나 시각이 이상함
    for (i = 0; i < w.length; i++) {
      c = String(w[i] || '').toUpperCase().replace(/^[-+]/, '');
      if (/^(VC|BL|DR)/.test(c)) continue; // 근처에만 있음, 바람에 날리는 눈: 내리는 것이 아니다
      if (/SN|SG|PL|GS|IC/.test(c)) snow = true;
      else if (/RA|DZ|GR|UP/.test(c)) rain = true;
    }
    return snow ? 'snow' : rain ? 'rain' : 'none';
  }
  function wxShow(kind) {
    if ((kind !== 'snow' && kind !== 'rain') || document.querySelector('.smui-wx')) return;
    var snow = kind === 'snow', box = document.createElement('div'), sky = null, seed = 20261227, i, el, v, s;
    var n = snow ? Math.min(90, Math.max(56, Math.round((window.innerWidth || 390) / 7))) : 28; // 눈은 화면 너비에 맞춰 56~90송이
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    box.className = 'smui-wx smui-wx-' + kind;
    box.setAttribute('aria-hidden', 'true');
    for (i = 0; i < n; i++) {
      el = document.createElement('i');
      el.style.left = (2 + rnd() * 96).toFixed(1) + '%';
      if (snow) { // s: 0 = 먼 눈(작고 느리고 옅다) … 1 = 가까운 눈(크고 빠르고 또렷하다)
        s = rnd();
        v = (4 + s * 6.5).toFixed(1) + 'px'; el.style.width = v; el.style.height = v;
        el.style.opacity = (0.72 + s * 0.28).toFixed(2);
        v = 16 - s * 7 + rnd() * 2;
      } else {
        el.style.opacity = (0.5 + rnd() * 0.5).toFixed(2);
        v = 0.8 + rnd() * 0.6;
      }
      el.style.animationDuration = v.toFixed(2) + 's';
      el.style.animationDelay = (-rnd() * v).toFixed(2) + 's'; // 처음부터 떨어지는 중인 것처럼
      box.appendChild(el);
    }
    if (snow) { // 흰 눈이 밝은 바탕에서도 보이게 옅은 하늘빛을 깔고, 첫 화면 로고 옆 눈사람을 켠다(html.smui-snowing)
      sky = document.createElement('div');
      sky.className = 'smui-wx-sky';
      sky.setAttribute('aria-hidden', 'true');
      document.body.appendChild(sky);
      document.documentElement.classList.add('smui-snowing');
    }
    document.body.appendChild(box);
    setTimeout(function () {
      if (box.parentNode) box.parentNode.removeChild(box);
      if (sky && sky.parentNode) sky.parentNode.removeChild(sky);
    }, snow ? 49000 : 28000);
    var d = document.querySelector('.smui-date'), t;
    if (d && !d.querySelector('.smui-wx-tag')) {
      t = document.createElement('span');
      t.className = 'smui-wx-tag';
      t.textContent = kind === 'snow' ? ' · 눈 오는 날' : ' · 비 오는 날';
      d.appendChild(t);
    }
  }
  function weather() {
    if (!WX_ON || !/^(main|student|view|textbook_q|grades|clinic)$/.test(page)) return;
    var m = /[?&]wx=(snow|rain)\b/.exec(location.search), c = null, now = Date.now();
    if (m) return wxShow(m[1]);
    try { c = JSON.parse(localStorage.getItem(WX_KEY) || 'null'); } catch (e) {}
    if (c && c.k && c.s !== 'fc' && now >= c.t && now < c.x) return wxShow(c.k);   // 예전에 예보로 적어 둔 것은 쓰지 않는다
    if (!window.fetch) return;
    function keep(k, s, min) { try { localStorage.setItem(WX_KEY, JSON.stringify({ t: Date.now(), x: Date.now() + min * 60000, k: k, s: s })); } catch (e) {} }
    function get(url) { // 6초 안에 답이 없으면 그만둔다. 실패는 모두 null
      var ctl = window.AbortController ? new AbortController() : null;
      var tm = ctl ? setTimeout(function () { ctl.abort(); }, 6000) : 0;
      return fetch(url, ctl ? { signal: ctl.signal } : undefined)
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { clearTimeout(tm); return j; }, function () { clearTimeout(tm); return null; });
    }
    get(WX_OBS).then(function (j) { return wxObs(j) ? j : get(WX_OBS2); }).then(function (j) {
      var k = wxObs(j);
      if (k) { keep(k, 'obs', 15); wxShow(k); }
      else keep('none', '', 10);
    });
  }

  function init() {
    acctMenu(); dateLine(); largeTitle(); pwEye(); scrolled(); rememberName(); weather();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

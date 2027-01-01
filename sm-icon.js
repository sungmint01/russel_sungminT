/* 홈 화면 아이콘 만들기 — 학생·학부모·관리자 화면이 같이 쓴다 (2027-01-01). 관리자에게는 묻지 않고 '가끔 쓰는 도구'의 단추로만 연다
   - 폰·태블릿에서 처음 로그인했을 때 한 번만 묻는다: 허용 / 거절. 그다음에 알림을 묻는다 (sm-push.js 가 smIconBusy 를 보고 기다린다)
   - 오른쪽 위 계정 메뉴의 '아이콘 만들기'로 언제든 다시 연다 (sm-ui.js 가 단추를 넣는다)
   - 안드로이드는 브라우저의 설치 창을 바로 띄우고, 아이폰은 사이트가 대신할 수 없어 순서를 보여 준다
   - 아이콘 그림은 app-icon.png(s 로고), 이름과 여는 화면은 app-student·app-parent·app-admin.webmanifest */
(function () {
  'use strict';
  var LS = 'smIconAsked', ev = null, asked = false, ready = false, ua = navigator.userAgent || '';
  function get() { try { return localStorage.getItem(LS) === '1'; } catch (e) { return asked; } }
  function put() { asked = true; try { localStorage.setItem(LS, '1'); } catch (e) {} }
  function $(id) { return document.getElementById(id); }
  var iph = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var kakao = /KAKAOTALK/i.test(ua), phone = iph || /Android/i.test(ua), sam = /SamsungBrowser/i.test(ua);
  function alone() { return navigator.standalone === true || !!(window.matchMedia && matchMedia('(display-mode: standalone)').matches); }
  window.smIconHere = alone;      // 이미 아이콘으로 열었으면 메뉴에 단추를 넣지 않는다

  // 브라우저가 설치 창을 띄울 수 있다고 알려 주면 받아 두었다가 단추를 눌렀을 때 쓴다
  window.addEventListener('beforeinstallprompt', function (e) { if (iph) return; e.preventDefault(); ev = e; if ($('iconHow')) how(); });
  window.addEventListener('appinstalled', function () { ev = null; put(); if ($('iconOv')) end('홈 화면에 아이콘을 만들었어요'); });

  var BTN = 'width:100%;margin-bottom:8px;border:none;border-radius:12px;padding:12px;font-size:14px;font-weight:700;font-family:inherit;cursor:pointer;text-align:center;';
  var B1 = BTN + 'background:#5443D6;color:#fff;', B2 = BTN + 'background:#F2EFFC;color:#453D78;';
  var LOGO = '<img src="app-icon.png" alt="" width="56" height="56" style="display:block;width:56px;height:56px;border-radius:13px;margin-bottom:12px">';
  var SHARE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" style="vertical-align:-4px;fill:none;stroke:#5443D6;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round"><path d="M12 15V3.5M8.5 7 12 3.5 15.5 7M8 10.5H6v10h12v-10h-2"/></svg>';
  function close() { var o = $('iconOv'); if (o) o.remove(); }
  function box(t, html) {
    close();
    var o = document.createElement('div'); o.id = 'iconOv';
    o.style.cssText = 'position:fixed;inset:0;z-index:4950;background:rgba(61,56,96,.42);display:flex;align-items:center;justify-content:center;padding:16px';
    o.innerHTML = '<div role="dialog" aria-modal="true" aria-label="' + t + '" style="width:100%;max-width:400px;max-height:calc(100vh - 32px);overflow:auto;background:#fff;color:#3D3860;border-radius:20px;padding:22px 20px 16px;box-shadow:0 20px 50px rgba(61,56,96,.22);word-break:keep-all">' + LOGO +
      '<div style="font-size:18px;font-weight:700;letter-spacing:-.3px;margin-bottom:8px">' + t + '</div>' + html + '</div>';
    document.body.appendChild(o);
    var b = o.querySelector('button'); if (b) b.focus();
  }
  function p(t) { return '<div style="font-size:13.5px;line-height:1.7;color:#5F5B85;margin-bottom:14px">' + t + '</div>'; }
  // 갤럭시는 설치할 때 폰이 앱을 검사하겠다고 물을 수 있다 (2027-01-01 성민 폰에서 확인)
  var SCAN = phone && !iph ? p('<b>검사</b>하라는 창이 나오면 검사를 누르고, 끝난 뒤 <b>설치</b>를 눌러 주세요.') : '';
  function end(t, more) {
    box(t, p('이제 홈 화면의 S 아이콘을 누르면 바로 열려요.') + (more || '') + '<button type="button" id="iconEnd" style="' + B1 + 'margin-bottom:0">확인</button>');
    $('iconEnd').onclick = close;
  }
  async function install() {
    var e = ev; ev = null;
    try {
      await e.prompt();
      var r = await e.userChoice;
      if (r && r.outcome === 'accepted') end('홈 화면에 아이콘을 만들고 있어요', SCAN); else close();
    } catch (x) { how(); }
  }
  function steps(a) {
    return '<ol id="iconHow" style="list-style:none;margin:0 0 14px;padding:0">' + a.map(function (s, i) {
      return '<li style="display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid #EEECF7;font-size:14px;line-height:1.6"><b style="flex:none;width:22px;height:22px;border-radius:50%;background:#F2EFFC;color:#5443D6;font-size:12.5px;line-height:22px;text-align:center">' + (i + 1) + '</b><span>' + s + '</span></li>';
    }).join('') + '</ol>';
  }
  // 만드는 방법: 설치 창을 띄울 수 있으면 단추, 아니면 그 브라우저에서 하는 순서
  function how() {
    var fin = '<button type="button" id="iconEnd" style="' + B2 + 'margin-bottom:0">닫기</button>';
    if (kakao) {
      box('카카오톡 밖에서 열어 주세요', p('카카오톡 안에서는 아이콘을 만들 수 없어요. 아래 단추로 ' + (iph ? '사파리' : '폰의 인터넷 앱') + '에서 연 다음 로그인하면 다시 안내해 드려요.') +
        '<button type="button" id="iconOut" style="' + B1 + '">밖에서 열기</button>' + fin);
      $('iconOut').onclick = function () { location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.origin + location.pathname + location.search); };
    } else if (ev) {
      box('홈 화면에 아이콘 만들기', p('아래 단추를 누르고, 이어서 나오는 창에서 한 번 더 눌러 주세요.') + SCAN + '<button type="button" id="iconGo" style="' + B1 + '">만들기</button>' + fin);
      $('iconGo').onclick = install;
    } else {
      box('이렇게 만들어요', steps(
        iph ? ['화면 아래나 주소창 옆의 공유 단추 ' + SHARE + ' 를 눌러요. 안 보이면 점 세 개(···)를 누르고 <b>공유</b>를 눌러요.', '목록을 내려 <b>홈 화면에 추가</b>를 눌러요.', '<b>웹 앱으로 열기</b>가 보이면 켜고, <b>추가</b>를 누르면 끝나요.']
          : sam ? ['화면 아래 메뉴(줄 세 개)를 눌러요.', '<b>현재 페이지 추가</b>를 눌러요.', '<b>홈 화면</b>을 고르고 <b>추가</b>를 눌러요.']
            : phone ? ['오른쪽 위 점 세 개를 눌러요.', '<b>홈 화면에 추가</b>를 눌러요.', '<b>설치</b>나 <b>추가</b>를 누르면 끝나요.']
              : ['주소창 오른쪽의 설치 단추나, 브라우저 메뉴의 <b>앱 설치</b>를 눌러요.', '안 보이면 <b>Ctrl + D</b>로 즐겨찾기에 넣을 수 있어요.']) +
        (iph ? p('알림도 이 아이콘으로 열어야 받을 수 있어요. 처음 열 때는 한 번 더 로그인해요.') : SCAN) + fin);
    }
    $('iconEnd').onclick = close;
  }
  window.smIconOpen = function () { if (!$('iconOv')) how(); };

  function whoOk() { return !!document.querySelector('[onclick*="smPushOpen(\'student\')"],[onclick*="smPushOpen(\'parent\')"]'); }
  function need() { return phone && !alone() && !get(); }
  // 알림을 묻는 창은 아이콘 창이 끝난 뒤에 뜬다
  window.smIconBusy = function () { return !!$('iconOv') || (!ready && need()); };
  function ask() {
    box('홈 화면에 아이콘을 만들까요?', p('다음부터 주소를 찾지 않고 아이콘만 눌러 바로 들어올 수 있어요.') +
      '<button type="button" id="iconYes" style="' + B1 + '">허용</button><button type="button" id="iconNo" style="' + B2 + 'margin-bottom:0">거절</button>' +
      '<div style="font-size:12px;line-height:1.6;color:#6B6690;margin-top:10px;text-align:center">나중에 오른쪽 위 계정 메뉴에서도 만들 수 있어요</div>');
    $('iconNo').onclick = function () { put(); close(); };
    $('iconYes').onclick = function () { put(); if (ev && !kakao) install(); else how(); };
  }
  function signedIn() { try { return !!(window.firebase && firebase.auth && firebase.auth().currentUser); } catch (e) { return false; } }
  function start() {
    if (alone()) [].forEach.call(document.querySelectorAll('[data-icon-make]'), function (b) { b.style.display = 'none'; });
    if (!whoOk() || !need()) { ready = true; return; }
    var n = 0, t = setInterval(function () {
      if (++n > 1200) { clearInterval(t); ready = true; return; }
      if (!signedIn() || document.querySelector('.sm-ov') || $('pushAsk')) return;      // 로그인하고, 동의 창 같은 다른 창이 닫힌 뒤에
      clearInterval(t);
      if (need()) ask();
      ready = true;
    }, 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

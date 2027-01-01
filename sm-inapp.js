/* 카카오톡 안에서는 열지 않는다 (2027-01-01) — 모든 화면의 맨 처음에 부른다
   카카오톡 안의 창에서는 알림·아이콘·파일 저장이 안 되거나 로그인이 따로 놀아서, 폰의 인터넷 앱(삼성 인터넷·크롬·사파리)으로 넘긴다.
   화면의 나머지를 읽기 전에 멈추므로 로그인도 되지 않는다. 주소는 그대로 넘긴다(학부모 링크 포함) */
(function () {
  if (!/KAKAOTALK/i.test(navigator.userAgent || '')) return;
  window.SM_INAPP = true;
  // 뒤에 오는 화면을 모두 글자로만 읽게 해 아무것도 실행되지 않게 한다 (window.stop 은 사파리에서 '불러오는 중'이 끝나지 않는다)
  document.write('<plaintext style="display:none">');
  var iph = /iPhone|iPad|iPod/.test(navigator.userAgent), here = location.href, B = 'display:block;width:100%;border:none;border-radius:14px;padding:15px;font:inherit;font-size:16px;font-weight:700;cursor:pointer;';
  document.documentElement.innerHTML = '<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>성민T</title></head>' +
    '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px 16px;box-sizing:border-box;background:#F4F4F8;color:#3D3860;font-family:-apple-system,BlinkMacSystemFont,\'Apple SD Gothic Neo\',\'Noto Sans KR\',sans-serif;word-break:keep-all">' +
    '<main style="width:100%;max-width:380px;box-sizing:border-box;background:#fff;border-radius:28px;padding:32px 24px 24px;text-align:center;box-shadow:0 20px 50px -20px rgba(61,56,96,.3)">' +
    '<img src="app-icon.png" alt="" width="64" height="64" style="border-radius:15px;margin-bottom:18px">' +
    '<h1 style="font-size:20px;margin:0 0 10px;letter-spacing:-.3px">지원하지 않는 브라우저예요</h1>' +
    '<p style="font-size:15px;line-height:1.7;margin:0 0 20px;color:#5F5B85">카카오톡 안에서는 열 수 없어요.<br>' + (iph ? '사파리' : '폰의 인터넷 앱') + '에서 열어 주세요.</p>' +
    '<button type="button" id="inOpen" style="' + B + 'background:#5443D6;color:#fff;margin-bottom:8px">' + (iph ? '사파리로 열기' : '인터넷 앱으로 열기') + '</button>' +
    '<button type="button" id="inCopy" style="' + B + 'background:#F2EFFC;color:#453D78">주소 복사하기</button>' +
    '<p id="inMsg" role="status" style="font-size:13px;line-height:1.7;margin:16px 0 0;color:#6B6690">안 열리면 주소를 복사해 ' + (iph ? '사파리' : '삼성 인터넷이나 크롬') + ' 주소창에 붙여 넣어 주세요.</p></main></body>';
  function open() { (window.__smGo || function (u) { location.href = u; })('kakaotalk://web/openExternal?url=' + encodeURIComponent(here)); }
  document.getElementById('inOpen').onclick = open;
  document.getElementById('inCopy').onclick = async function () {
    var ok = false;
    try { await navigator.clipboard.writeText(here); ok = true; } catch (e) {
      var t = document.createElement('textarea'); t.value = here; t.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(t); t.select();
      try { ok = document.execCommand('copy'); } catch (x) {} t.remove();
    }
    document.getElementById('inMsg').textContent = ok ? '주소를 복사했어요. ' + (iph ? '사파리' : '삼성 인터넷이나 크롬') + ' 주소창에 붙여 넣어 주세요.' : '복사하지 못했어요. 위의 단추로 열어 주세요.';
  };
  setTimeout(open, 300);      // 누르지 않아도 한 번은 저절로 넘겨 본다
})();

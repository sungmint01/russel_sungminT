/* sm-notice.js — 학생 화면 맨 위에 보이는 선생님 전달사항 (2026-12-28)
   smNotices/{학생 id}/{전달 id} = { text, at, until:'YYYY-MM-DD'(없으면 계속), seen:확인한 때 }
   - 관리자 화면(admin-notice.js)에서 보낸다. 반으로 보내도 학생마다 한 벌씩 저장되므로 학생은 자기 것만 읽는다.
   - 확인 전: 진한 카드로 맨 위에. '확인했어요'를 누르면 옅은 한 줄로 접히고, 기간이 끝날 때까지 다시 펼쳐 볼 수 있다.
   학생 화면들(student·textbook_q·grades)이 로그인한 뒤 smNoticeStart(db, 학생 id) 를 부른다. */
(function () {
  'use strict';
  var _db = null, _sid = null, _data = {}, _open = false;
  function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  // 글 속 주소는 눌러 열 수 있게
  function body(t) {
    return esc(t).replace(/https?:\/\/[^\s<]+/g, function (u) {
      var m = /^(.*?)((?:[.,!?)\]]|&quot;|&gt;)*)$/.exec(u);
      return '<a href="' + m[1] + '" target="_blank" rel="noopener noreferrer">' + m[1] + '</a>' + m[2];
    });
  }
  function kst(ms) { return new Date(ms + 9 * 36e5); }
  function day(ms) { return kst(ms).toISOString().slice(0, 10); }
  function when(ms) {
    if (!ms) return '';
    var d = kst(ms), same = day(ms) === day(Date.now());
    return (same ? '오늘' : (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일') + ' ' + d.getUTCHours() + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  }
  function style() {
    if (document.getElementById('smNoticeCss')) return;
    var s = document.createElement('style');
    s.id = 'smNoticeCss';
    s.textContent =
      '#smNotice{margin:0 0 14px}#smNotice:empty{display:none}' +
      '.smn-c{background:#5443D6;color:#fff;border-radius:20px;padding:18px 18px 16px;margin-bottom:10px}' +
      '.smn-h{display:flex;align-items:baseline;gap:8px;font-size:12.5px;color:#E6E2FF;margin-bottom:8px}.smn-h b{font-size:14px;font-weight:700;color:#fff}.smn-h span{margin-left:auto;font-variant-numeric:tabular-nums}' +
      '.smn-t{font-size:15px;line-height:1.7;white-space:pre-wrap;word-break:keep-all;overflow-wrap:anywhere}.smn-c a{color:#fff;text-decoration:underline;text-underline-offset:3px}' +
      '.smn-ok{display:block;width:100%;height:44px;margin-top:14px;border:none;border-radius:14px;background:#fff;color:#5443D6;font-family:inherit;font-size:14px;font-weight:700;cursor:pointer}' +
      '.smn-ok:focus-visible{outline:2px solid #fff;outline-offset:2px}.smn-ok:active{transform:scale(.98)}.smn-ok:disabled{opacity:.6}' +
      '.smn-old{background:#F4F2FC;border-radius:14px;color:#3D3860}' +
      '.smn-old>button{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;padding:0 16px;border:none;background:none;font-family:inherit;font-size:13px;font-weight:700;color:#5443D6;cursor:pointer;text-align:left}' +
      '.smn-old>button span{margin-left:auto;font-weight:500;color:#6B6690}.smn-old>button:focus-visible{outline:2px solid #6B5FB8;outline-offset:2px;border-radius:14px}' +
      '.smn-i{border-top:1px solid #E2DDF3;margin:0 16px;padding:12px 0}.smn-i .smn-t{font-size:14px}.smn-i small{display:block;font-size:12px;color:#6B6690;margin-bottom:4px}.smn-i a{color:#5443D6}';
    document.head.appendChild(s);
  }
  function draw() {
    var app = document.getElementById('app'), bar = app && app.querySelector('.app-bar');
    if (!bar) return;
    var box = document.getElementById('smNotice');
    style();
    if (!box) { box = document.createElement('div'); box.id = 'smNotice'; box.setAttribute('aria-live', 'polite'); bar.parentNode.insertBefore(box, bar.nextSibling); }
    var t = day(Date.now());
    var list = Object.keys(_data).map(function (k) { return { k: k, v: _data[k] }; })
      .filter(function (x) { return x.v && typeof x.v.text === 'string' && x.v.text && (!x.v.until || x.v.until >= t); })
      .sort(function (a, b) { return (b.v.at || 0) - (a.v.at || 0); });
    var nu = list.filter(function (x) { return !x.v.seen; }), old = list.filter(function (x) { return x.v.seen; });
    box.innerHTML = nu.map(function (x) {
      return '<div class="smn-c"><div class="smn-h"><b>선생님 전달사항</b><span>' + when(x.v.at) + '</span></div><div class="smn-t">' + body(x.v.text) + '</div>' +
        '<button type="button" class="smn-ok" data-k="' + esc(x.k) + '">확인했어요</button></div>';
    }).join('') + (old.length ? '<div class="smn-old"><button type="button" class="smn-more" aria-expanded="' + _open + '">확인한 전달사항 ' + old.length + '개<span>' + (_open ? '접기' : '다시 보기') + '</span></button>' +
      (_open ? old.map(function (x) { return '<div class="smn-i"><small>' + when(x.v.at) + '</small><div class="smn-t">' + body(x.v.text) + '</div></div>'; }).join('') : '') + '</div>' : '');
    [].forEach.call(box.querySelectorAll('.smn-ok'), function (b) { b.onclick = function () { ok(b); }; });
    var m = box.querySelector('.smn-more');
    if (m) m.onclick = function () { _open = !_open; draw(); };
  }
  async function ok(b) {
    b.disabled = true;
    try { await _db.ref('smNotices/' + _sid + '/' + b.getAttribute('data-k')).update({ seen: firebase.database.ServerValue.TIMESTAMP }); }
    catch (e) { b.disabled = false; b.textContent = '저장하지 못했어요. 다시 눌러 주세요'; }
  }
  window.smNoticeStart = function (db, sid) {
    if (!db || !sid || _sid === sid) return;
    _db = db; _sid = sid;
    // 읽지 못하면(규칙을 아직 게시하지 않았을 때 등) 아무것도 보이지 않는다
    db.ref('smNotices/' + sid).on('value', function (s) { _data = s.val() || {}; draw(); }, function () {});
  };
})();

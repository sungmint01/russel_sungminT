/* 시험지 원본 받기 (2026-12 더함) — student.html, view.html, admin.html
   조교가 올린 학생 시험지를 노트북이 시험별로 나눠 올려 두면(3일 보관),
   학생·학부모가 시험 결과 줄의 '진단지 보기' 옆 '시험지 원본'으로 받는다.
   sm-diag.js 다음에 불러온다. smDiagBtn을 감싸 단추 하나를 더한다.
   서버: 로그인 서버 /scan/orig/find {date} → 그날 원본 목록 (자기 것만), /scan/orig/get/<fid> */
(function () {
  if (window.__smOrigLoaded) return;
  window.__smOrigLoaded = true;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function say(m) { if (typeof toast === 'function') toast(m); else alert(m); }
  function sid() {
    if (window.SM_DIAG_SID) return window.SM_DIAG_SID;
    try { if (typeof stuId !== 'undefined' && stuId) return stuId; } catch (e) {}
    try { if (typeof sid_ !== 'undefined' && sid_) return sid_; } catch (e) {}
    return null;
  }
  function style() {
    if (document.getElementById('smoStyle')) return;
    var st = document.createElement('style'); st.id = 'smoStyle';
    st.textContent =
      '.smo-btn{display:inline-flex;align-items:center;gap:4px;margin:6px 0 0 6px;border:1.5px solid #CDE9DD;background:#F1FAF5;color:#127556;border-radius:9px;padding:5px 10px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit}' +
      '.smo-btn:disabled{opacity:.55}' +
      '.smo-ov{position:fixed;inset:0;background:rgba(20,16,40,.4);z-index:9999;display:flex;align-items:flex-end;justify-content:center}' +
      '.smo-pg{background:#fff;border-radius:22px 22px 0 0;width:100%;max-width:480px;padding:20px 18px calc(22px + env(safe-area-inset-bottom));font-family:inherit}' +
      '@media(min-width:600px){.smo-ov{align-items:center}.smo-pg{border-radius:22px}}' +
      '.smo-t{font-size:17px;font-weight:800;margin-bottom:4px}.smo-s{font-size:12.5px;color:#6B6976;margin-bottom:12px}' +
      '.smo-i{display:flex;align-items:center;gap:10px;width:100%;text-align:left;border:none;background:#F3F2F8;border-radius:12px;padding:12px 14px;margin-top:8px;font:inherit;font-size:14.5px;font-weight:700;color:#1D1C24;cursor:pointer}' +
      '.smo-i span{margin-left:auto;font-size:12px;color:#127556;font-weight:800}' +
      '.smo-x{display:block;width:100%;margin-top:14px;border:none;background:none;font:inherit;font-size:14px;color:#6B6976;cursor:pointer}';
    document.head.appendChild(st);
  }

  async function download(fid, btn) {
    var t = btn && btn.textContent;
    if (btn) { btn.disabled = true; btn.textContent = '받는 중…'; }
    try {
      var res = await window.smWorkerFetch('/scan/orig/get/' + encodeURIComponent(fid));
      if (!res.ok) { var j = null; try { j = await res.json(); } catch (e) {} throw new Error((j && j.error) || '받지 못했어요'); }
      var name = '시험지.pdf';
      try { name = decodeURIComponent(res.headers.get('X-File-Name') || name); } catch (e) {}
      var url = URL.createObjectURL(await res.blob());
      var a = document.createElement('a'); a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    } catch (e) { say(e.message || '받지 못했어요'); }
    if (btn) { btn.disabled = false; btn.textContent = t; }
  }
  window.smOrigClose = function () { var o = document.getElementById('smoOv'); if (o) o.remove(); };
  function chooser(files, d) {
    style(); window.smOrigClose();
    var ov = document.createElement('div'); ov.className = 'smo-ov'; ov.id = 'smoOv';
    ov.onclick = function (ev) { if (ev.target === ov) window.smOrigClose(); };
    ov.innerHTML = '<div class="smo-pg"><div class="smo-t">시험지 원본</div><div class="smo-s">' + esc(d.date) + ' · 받을 시험지를 눌러 주세요</div>' +
      files.map(function (f) { return '<button class="smo-i" data-f="' + esc(f.fid) + '">' + esc(f.title || f.kind || '시험지') + '<span>받기</span></button>'; }).join('') +
      '<button class="smo-x" onclick="smOrigClose()">닫기</button></div>';
    ov.querySelectorAll('.smo-i').forEach(function (b) { b.onclick = function () { download(b.getAttribute('data-f'), b); }; });
    document.body.appendChild(ov);
  }

  // 같은 시험지를 다시 올렸으면 마지막에 올린 것만 (서버가 올린 순서대로 준다)
  function lastOnly(files) {
    var last = {};
    files.forEach(function (f, i) { last[(f.kind || '') + '|' + String(f.code || f.title || i).replace(/\s+/g, '')] = i; });
    return files.filter(function (f, i) { return last[(f.kind || '') + '|' + String(f.code || f.title || i).replace(/\s+/g, '')] === i; });
  }
  window.smOrigOpen = async function (dk, btn) {
    var s = sid();
    if (!s || !dk || typeof db === 'undefined' || !window.smWorkerJson) return;
    if (btn) btn.disabled = true;
    try {
      var d = typeof dk === 'object' ? dk : (await db.ref('smDiag/' + s + '/' + dk).get()).val();
      if (!d || !d.date) throw new Error('시험 날짜를 찾지 못했어요');
      var r = await window.smWorkerJson('/scan/orig/find', JSON.stringify({ date: d.date, sid: s })   /* sid는 관리자일 때만 서버가 쓴다. 학생·학부모는 로그인한 자기 것만 */, { 'Content-Type': 'application/json' });
      var files = lastOnly(r.files || []);
      if (!files.length) { say('이 시험의 원본이 아직 없어요 (올린 뒤 ' + (r.keepDays || 3) + '일 보관)'); return; }
      // 같은 시험(코드·이름)이 있으면 그것만, 없으면 그날 것을 모두 보여 준다
      var same = files.filter(function (f) { return (d.code && f.code && f.code === d.code) || (d.title && f.title && f.title === d.title); });
      var pick = same.length ? same : files;
      if (pick.length === 1) await download(pick[0].fid, btn);
      else chooser(pick, d);
    } catch (e) {
      say(e.code === 404 ? '시험지 원본은 준비 중이에요' : (e.message || '불러오지 못했어요'));
    } finally { if (btn) btn.disabled = false; }
  };

  var base = window.smDiagBtn;
  if (typeof base !== 'function') return;
  window.smDiagBtn = function (dk) {
    style();
    var k = String(dk).replace(/[^A-Za-z0-9_-]/g, '');
    return base(dk) + '<button type="button" class="smo-btn" onclick="smOrigOpen(\'' + k + '\',this)">시험지 원본</button>';
  };
  // 교재 숙제 줄 (sm-book.js). 채점 프로그램에서 온 결과(시험 코드 있음)에만
  var bookBtn = window.smBookBtn;
  if (typeof bookBtn === 'function') window.smBookBtn = function (g, date) {
    var h = bookBtn(g, date);
    if (!h || !g.code) return h;
    style();
    var i = /smBookOpen\((\d+)\)/.exec(h)[1];
    return h + '<button type="button" class="smo-btn" onclick="smOrigBook(' + i + ',this)">답안지 원본</button>';
  };
  window.smOrigBook = function (i, btn) {
    var k = window.smBookKept(i);
    if (k) window.smOrigOpen({ date: k.date, code: k.g.code, title: k.g.title }, btn);
  };
})();

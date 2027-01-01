/* 시험지 원본 보기 (2026-12 더함. 12/28부터 바로 받지 않고 창에서 사진으로 보고, 원하면 PDF로 저장) — student.html, view.html, admin.html
   조교가 올린 학생 시험지를 노트북이 시험별로 나눠 올려 두면(3일 보관),
   학생·학부모가 시험 결과 줄의 '진단지 보기' 옆 '시험지 원본'으로 본다.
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
      '.smo-fb{display:block;width:100%;margin:8px 0 0;padding:0;border:1px solid #E5E0F7;border-radius:12px;background:#fff;overflow:hidden;cursor:zoom-in}.smo-fb img{display:block;width:100%;max-width:520px;margin:0 auto}.smo-fb:focus-visible{outline:2px solid #6B5FB8;outline-offset:2px}' +
      '.smo-ov{position:fixed;inset:0;background:rgba(20,16,40,.4);z-index:9999;display:flex;align-items:flex-end;justify-content:center}' +
      '.smo-pg{background:#fff;border-radius:22px 22px 0 0;width:100%;max-width:480px;padding:20px 18px calc(22px + env(safe-area-inset-bottom));font-family:inherit}' +
      '@media(min-width:600px){.smo-ov{align-items:center}.smo-pg{border-radius:22px}}' +
      '.smo-t{font-size:17px;font-weight:800;margin-bottom:4px}.smo-s{font-size:12.5px;color:#6B6976;margin-bottom:12px}' +
      '.smo-i{display:flex;align-items:center;gap:10px;width:100%;text-align:left;border:none;background:#F3F2F8;border-radius:12px;padding:12px 14px;margin-top:8px;font:inherit;font-size:14.5px;font-weight:700;color:#1D1C24;cursor:pointer}' +
      '.smo-i span{margin-left:auto;font-size:12px;color:#127556;font-weight:800}' +
      '.smo-v{position:fixed;inset:0;z-index:10000;display:flex;flex-direction:column;background:#1C1C1E;font-family:inherit}' +
      '.smo-vh{display:flex;align-items:center;gap:8px;padding:calc(10px + env(safe-area-inset-top)) 14px 10px;background:#fff;color:#1D1C24}' +
      '.smo-vh b{flex:1;min-width:0;font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.smo-vh button{flex-shrink:0;height:40px;border:none;border-radius:20px;padding:0 14px;background:#F2F2F7;color:#5443D6;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer}' +
      '.smo-vh button:disabled{opacity:.5}.smo-vh .smo-vx{width:40px;padding:0;font-size:20px;color:#3A3A3C}' +
      '.smo-vb{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:12px 12px calc(20px + env(safe-area-inset-bottom))}' +
      '.smo-vb img{display:block;width:100%;max-width:900px;margin:0 auto 12px;border-radius:6px;background:#fff;cursor:zoom-in}' +
      '.smo-vb.big img{width:220%;max-width:none;cursor:zoom-out}' +
      '.smo-vm{padding:28px 12px;text-align:center;color:#EBEBF0;font-size:14px;line-height:1.7;word-break:keep-all}' +
      '@media print{.smo-v{display:none}}' +
      '.smo-x{display:block;width:100%;margin-top:14px;border:none;background:none;font:inherit;font-size:14px;color:#6B6976;cursor:pointer}';
    document.head.appendChild(st);
  }

  // PDF를 그림으로 바꾸는 도구 (조교 화면과 같은 파일). 변조 확인 값이 다르면 브라우저가 실행하지 않는다
  var LIB = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/', _lib = null;
  var SRI = { pdf: 'sha512-q+4liFwdPC/bNdhUpZx6aXDx/h77yEQtn4I1slHydcbZK34nLaR3cAeYSJshoxIOq3mjEf7xJE8YWIUHMn+oCQ==', worker: 'sha512-BbrZ76UNZq5BhH7LL7pn9A4TKQpQeNCHOo65/akfelcIBbcVvYWOFQKPXIrykE3qZxYjmDX573oa4Ywsc7rpTw==' };
  function lib() {
    if (!_lib) _lib = (async function () {
      if (!window.pdfjsLib) await new Promise(function (ok, no) {
        var s = document.createElement('script');
        s.integrity = SRI.pdf; s.crossOrigin = 'anonymous'; s.src = LIB + 'pdf.min.js'; s.onload = ok; s.onerror = no;
        document.head.appendChild(s);
      });
      var r = await fetch(LIB + 'pdf.worker.min.js', { integrity: SRI.worker });
      if (!r.ok) throw new Error('worker');
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([await r.blob()], { type: 'text/javascript' }));
    })().catch(function (e) { _lib = null; throw e; });
    return _lib;
  }
  var _view = null;   // { el, urls }
  window.smOrigViewClose = function () {
    if (!_view) return;
    _view.el.remove(); _view.urls.forEach(function (u) { URL.revokeObjectURL(u); });
    if (_view.back && _view.back.focus) _view.back.focus();
    _view = null;
  };
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && _view) { e.stopPropagation(); window.smOrigViewClose(); } }, true);
  // 원본을 창에서 사진으로 보여 준다. 그림으로 못 바꾸면 PDF 저장은 할 수 있게 둔다
  async function view(f, btn) {
    var t = btn && btn.textContent, blob, name = '시험지.pdf';
    if (btn) { btn.disabled = true; btn.textContent = '여는 중…'; }
    try {
      var res = await window.smWorkerFetch('/scan/orig/get/' + encodeURIComponent(f.fid));
      if (!res.ok) { var j = null; try { j = await res.json(); } catch (e) {} throw new Error((j && j.error) || '불러오지 못했어요'); }
      try { name = decodeURIComponent(res.headers.get('X-File-Name') || name); } catch (e) {}
      blob = await res.blob();
    } catch (e) { say(e.message || '불러오지 못했어요'); return; }
    finally { if (btn) { btn.disabled = false; btn.textContent = t; } }
    return window.smPdfView(blob, name, f.title || f.kind || '시험지 원본', btn);
  }
  // PDF나 그림을 받지 않고 이 화면의 창에서 보여 준다 (시험지 원본과 빠답·해설지가 같이 쓴다)
  window.smPdfView = async function (blob, name, title, btn) {
    style(); window.smOrigClose(); window.smOrigViewClose();
    var el = document.createElement('div'), me = _view = { el: el, urls: [], back: btn };
    el.className = 'smo-v'; el.id = 'smoView'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', title);
    el.innerHTML = '<div class="smo-vh"><b>' + esc(title) + '</b><button type="button" class="smo-vs">' + (/^image\//.test(blob.type) ? '저장' : 'PDF 저장') + '</button><button type="button" class="smo-vx" aria-label="닫기">×</button></div>' +
      '<div class="smo-vb"><div class="smo-vm">불러오는 중이에요</div></div>';
    document.body.appendChild(el);
    var box = el.querySelector('.smo-vb'), msg = el.querySelector('.smo-vm');
    el.querySelector('.smo-vx').onclick = window.smOrigViewClose;
    el.querySelector('.smo-vs').onclick = function () { save(blob, name); };
    el.querySelector('.smo-vx').focus();
    box.onclick = function (e) {   // 사진을 누르면 누른 자리를 크게, 다시 누르면 원래대로
      if (e.target.tagName !== 'IMG') return;
      var r = e.target.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
      box.classList.toggle('big');
      var q = e.target.getBoundingClientRect(), b = box.getBoundingClientRect();
      box.scrollLeft += q.left + q.width * fx - b.left - b.width / 2; box.scrollTop += q.top + q.height * fy - b.top - b.height / 2;
    };
    var doc = null;
    if (/^image\//.test(blob.type)) {
      var one = document.createElement('img'), ou = URL.createObjectURL(blob);
      me.urls.push(ou); one.src = ou; one.alt = title; box.replaceChild(one, msg);
      return;
    }
    try {
      await lib();
      doc = await window.pdfjsLib.getDocument({ data: await blob.arrayBuffer(), isEvalSupported: false }).promise;
      for (var i = 1; i <= doc.numPages && _view === me; i++) {
        var pg = await doc.getPage(i), v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 1500 / v1.width });
        var cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
        await pg.render({ canvasContext: cv.getContext('2d', { alpha: false }), viewport: vp }).promise;
        var im = await new Promise(function (ok) { cv.toBlob(ok, 'image/jpeg', 0.85); });
        cv.width = cv.height = 0;
        if (_view !== me) break;
        var img = document.createElement('img'), u = URL.createObjectURL(im);
        me.urls.push(u); img.src = u; img.alt = i + '쪽';
        box.insertBefore(img, msg);
        msg.textContent = i < doc.numPages ? i + ' / ' + doc.numPages + '쪽 불러왔어요' : '';
      }
      msg.remove();
    } catch (e) {
      console.error('orig view', e);
      msg.textContent = '화면에 보여 주지 못했어요. 위의 PDF 저장을 눌러 받아 주세요.';
    } finally { if (doc) doc.destroy(); }
  };
  function save(blob, name) {
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  // 첨삭한 문항의 사진(인쇄된 문제와 학생 풀이). root 안의 .smd-pic[data-q] 자리에 넣는다. 사진이 없으면(옛 채점, 40일 지남) 빈 채로 둔다
  var _pics = {};
  window.smFbPics = async function (root, s, title) {
    var at = root.querySelectorAll('.smd-pic[data-q]');
    if (!at.length || !s || !title || !window.smWorkerJson) return;
    var k = s + '|' + title, p = _pics[k];
    try {
      if (!p || Date.now() - p.t > 300000) p = { t: Date.now(), v: (await window.smWorkerJson('/hw/img', JSON.stringify({ sid: s, title: title }), { 'Content-Type': 'application/json' })).pics || {} };
      _pics[k] = p;
    } catch (e) { return; }
    style();
    [].forEach.call(at, function (box) {
      var q = box.getAttribute('data-q'), b = p.v[q];
      if (!b || !/^[A-Za-z0-9+\/=]+$/.test(b)) return;
      box.innerHTML = '<button type="button" class="smo-fb" aria-label="' + esc(q) + '번 문제와 풀이 크게 보기"><img alt="' + esc(q) + '번 문제와 풀이" src="data:image/' + (b.slice(0, 4) === 'UklG' ? 'webp' : 'jpeg') + ';base64,' + b + '"></button>';
      box.firstChild.onclick = function () { big(q + '번 문제와 풀이', box.querySelector('img').src, this); };
    });
  };
  function big(t, src, btn) {
    window.smOrigViewClose();
    var el = document.createElement('div');
    _view = { el: el, urls: [], back: btn };
    el.className = 'smo-v'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', t);
    el.innerHTML = '<div class="smo-vh"><b>' + esc(t) + '</b><button type="button" class="smo-vx" aria-label="닫기">×</button></div><div class="smo-vb"><img alt="' + esc(t) + '" src="' + src + '"></div>';
    document.body.appendChild(el);
    var box = el.querySelector('.smo-vb');
    box.onclick = function (e) { if (e.target.tagName === 'IMG') box.classList.toggle('big'); else window.smOrigViewClose(); };
    el.querySelector('.smo-vx').onclick = window.smOrigViewClose; el.querySelector('.smo-vx').focus();
  }
  window.smOrigClose = function () { var o = document.getElementById('smoOv'); if (o) o.remove(); };
  function chooser(files, d) {
    style(); window.smOrigClose();
    var ov = document.createElement('div'); ov.className = 'smo-ov'; ov.id = 'smoOv';
    ov.onclick = function (ev) { if (ev.target === ov) window.smOrigClose(); };
    ov.innerHTML = '<div class="smo-pg"><div class="smo-t">시험지 원본</div><div class="smo-s">' + esc(d.date) + ' · 볼 시험지를 눌러 주세요</div>' +
      files.map(function (f) { return '<button class="smo-i" data-f="' + esc(f.fid) + '">' + esc(f.title || f.kind || '시험지') + '<span>보기</span></button>'; }).join('') +
      '<button class="smo-x" onclick="smOrigClose()">닫기</button></div>';
    ov.querySelectorAll('.smo-i').forEach(function (b) { b.onclick = function () { view(files.filter(function (f) { return f.fid === b.getAttribute('data-f'); })[0], b); }; });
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
      if (pick.length === 1) await view(pick[0], btn);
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

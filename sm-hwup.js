/* sm-hwup.js — 학생: 숙제 사진 올리기와 채점 상태
   사진 여러 장을 휴대폰에서 PDF 한 개로 묶어 로그인 서버(POST /hw/up)로 보낸다. 노트북이 쪽을 알아보고 채점한다.
   상태는 POST /hw/my 로 받는다. 서버에 이 기능이 없으면(옛 코드) 아무것도 그리지 않는다.
   sm-auth.js(smWorkerJson) 뒤에 불러야 한다.
     smHwStart(넣을 자리, 채점이 새로 끝났을 때 부를 함수)  올리기 칸. 멈추는 함수를 돌려준다
     smHwLink(넣을 자리)                                 학습 현황에 놓는 한 줄 바로 가기 */
(function () {
  var MAX_N = 30, SIDE = 3000, MAX_B = 44 * 1048576;
  function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function when(ms) { var d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  var ST = {
    uploaded: ['채점을 기다리고 있어요', ''], grading: ['채점하고 있어요', ''], regrade: ['선생님이 확인하고 있어요', ''],
    check: ['선생님이 확인하고 있어요', ''], done: ['채점이 끝났어요', 'ok'], failed: ['확인해 주세요', 'no']
  };
  function live(j) { return /^(uploaded|grading|regrade|check)$/.test(j.status); }

  function css() {
    if (document.getElementById('smHwCss')) return;
    var s = document.createElement('style');
    s.id = 'smHwCss';
    s.textContent =
      '.hwu-lead{font-size:13px;color:#5C5680;line-height:1.6;margin:6px 0 14px;word-break:keep-all}' +
      '.hwu-two{display:flex;gap:8px}' +
      '.hwu-b{flex:1;min-height:48px;border:1px solid #D9D3F0;border-radius:14px;background:#fff;color:#5443D6;font-family:inherit;font-size:14px;font-weight:700;line-height:1.3;cursor:pointer;padding:6px 10px}' +
      '.hwu-b.pri{background:#5443D6;border-color:#5443D6;color:#fff}.hwu-b:disabled{opacity:.55;cursor:default}.hwu-b:active{transform:scale(.98)}' +
      '.hwu-b:focus-visible,.hwu-th:focus-visible,.hwu-x:focus-visible,.hwc button:focus-visible{outline:2px solid #6B5FB8;outline-offset:2px}' +
      '.hwu-g{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:14px 0}' +
      '.hwu-p{position:relative;aspect-ratio:3/4;border-radius:12px;background:#F4F2FC;overflow:hidden}' +
      '.hwu-th{display:block;width:100%;height:100%;border:0;padding:0;background:none;cursor:pointer;color:#5443D6;font-family:inherit;font-size:13px;font-weight:700;overflow:hidden}.hwu-th img{width:100%;height:100%;object-fit:cover;display:block}' +
      '.hwu-x{position:absolute;top:0;right:0;width:36px;height:36px;border:0;background:none;padding:0;cursor:pointer}.hwu-x i{display:block;width:22px;height:22px;margin:4px 4px 0 auto;border-radius:50%;background:rgba(30,26,54,.72);color:#fff;font:700 12px/22px sans-serif}' +
      '.hwu-err{font-size:13px;color:#B0497A;line-height:1.6;margin:10px 0 0;word-break:keep-all}' +
      '.hwu-tip{font-size:12px;color:#6B6690;line-height:1.7;margin:12px 0 0;padding:0 0 0 16px;word-break:keep-all}' +
      '.hwu-l{margin-top:16px;border-top:1px solid #EFECF9}.hwu-i{padding:12px 0;border-bottom:1px solid #EFECF9}.hwu-i:last-child{border-bottom:0;padding-bottom:0}' +
      '.hwu-i b{display:flex;align-items:baseline;gap:8px;font-size:14px;font-weight:700}.hwu-i b span{margin-left:auto;font-size:12px;font-weight:500;color:#6B6690;white-space:nowrap}' +
      '.hwu-i.ok b{color:#2A6352}.hwu-i.no b{color:#B0497A}.hwu-i b span,.hwu-i.ok b span,.hwu-i.no b span{color:#6B6690}.hwu-i p{font-size:13px;color:#5C5680;line-height:1.6;margin:3px 0 0;word-break:keep-all}' +
      '.hwu-more{width:100%;min-height:44px;border:0;background:none;color:#5443D6;font-family:inherit;font-size:13px;font-weight:700;cursor:pointer}' +
      '.hwu-go{display:flex;align-items:center;gap:10px;background:#fff;border:1px solid #E9E5F6;border-radius:16px;padding:13px 16px;margin-bottom:14px;min-height:48px;text-decoration:none;color:#3D3860;font-size:14px;font-weight:700}.hwu-go span{margin-left:auto;font-size:13px;font-weight:500;color:#5C5680}' +
      '.hwc{position:fixed;inset:0;z-index:9800;background:#14121F;color:#fff;display:flex;flex-direction:column;font-family:inherit}' +
      '.hwc video,.hwc .hwc-v{flex:1;min-height:0;width:100%;object-fit:contain;background:#14121F}' +
      '.hwc-t{padding:calc(12px + env(safe-area-inset-top)) 16px 10px;text-align:center;font-size:13px;color:#DDD9F2}' +
      '.hwc-f{display:flex;align-items:center;padding:14px 20px calc(18px + env(safe-area-inset-bottom))}.hwc-f>*{flex:1}' +
      '.hwc-s{flex:0 0 68px!important;height:68px;border-radius:50%;border:4px solid #fff;background:#fff;box-shadow:inset 0 0 0 3px #14121F;cursor:pointer;padding:0}.hwc-s:disabled{opacity:.5}' +
      '.hwc-k{min-height:48px;border:0;background:none;color:#fff;font-family:inherit;font-size:15px;font-weight:700;cursor:pointer}' +
      '@media(prefers-reduced-motion:reduce){.hwu-b:active{transform:none}}';
    document.head.appendChild(s);
  }

  // 사진 -> 긴 쪽 3000점까지 줄인 JPEG. 찍은 곳·기기 정보는 이때 빠진다
  function toJpeg(src, w, h) {
    var k = Math.min(1, SIDE / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    var g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, c.width, c.height);
    return new Promise(function (ok, no) {
      c.toBlob(function (b) { var r = { blob: b, w: c.width, h: c.height }; c.width = c.height = 0; if (b) ok(r); else no(new Error('x')); }, 'image/jpeg', .84);
    });
  }
  async function readImg(file) {
    var u = URL.createObjectURL(file), im = new Image();
    try {
      await new Promise(function (ok, no) { im.onload = ok; im.onerror = no; im.src = u; });
      return await toJpeg(im, im.naturalWidth, im.naturalHeight);
    } finally { URL.revokeObjectURL(u); }
  }
  // JPEG 여러 장 -> PDF 한 개 (한 쪽에 한 장)
  async function toPdf(list) {
    var enc = new TextEncoder(), out = [], pos = 0, off = [];
    var put = function (x) { var b = typeof x === 'string' ? enc.encode(x) : x; out.push(b); pos += b.byteLength == null ? b.size : b.byteLength; };
    var obj = function (n, t) { off[n] = pos; put(n + ' 0 obj\n' + t); };
    put('%PDF-1.4\n');
    obj(1, '<</Type/Catalog/Pages 2 0 R>>\nendobj\n');
    obj(2, '<</Type/Pages/Count ' + list.length + '/Kids[' + list.map(function (_, i) { return (3 + i * 3) + ' 0 R'; }).join(' ') + ']>>\nendobj\n');
    list.forEach(function (p, i) {
      var n = 3 + i * 3, k = 842 / Math.max(p.w, p.h), W = (p.w * k).toFixed(2), H = (p.h * k).toFixed(2), d = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /I Do Q';
      obj(n, '<</Type/Page/Parent 2 0 R/MediaBox[0 0 ' + W + ' ' + H + ']/Resources<</XObject<</I ' + (n + 2) + ' 0 R>>>>/Contents ' + (n + 1) + ' 0 R>>\nendobj\n');
      obj(n + 1, '<</Length ' + d.length + '>>\nstream\n' + d + '\nendstream\nendobj\n');
      obj(n + 2, '<</Type/XObject/Subtype/Image/Width ' + p.w + '/Height ' + p.h + '/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ' + p.blob.size + '>>\nstream\n');
      put(p.blob); put('\nendstream\nendobj\n');
    });
    var x = pos, N = off.length;
    put('xref\n0 ' + N + '\n0000000000 65535 f \n' + off.slice(1).map(function (o) { return String(o).padStart(10, '0') + ' 00000 n \n'; }).join('') +
      'trailer\n<</Size ' + N + '/Root 1 0 R>>\nstartxref\n' + x + '\n%%EOF');
    return new Blob(out, { type: 'application/pdf' });
  }

  // 사이트 안 카메라: 닫지 않고 이어서 찍는다. 못 켜거나 화질이 낮으면 false (휴대폰 기본 카메라로 넘어감)
  async function camera(add, left) {
    var md = navigator.mediaDevices, st;
    if (!md || !md.getUserMedia) return false;
    try { st = await md.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 4032 }, height: { ideal: 3024 } } }); } catch (e) { return false; }
    var tr = st.getVideoTracks()[0], shot = null;
    var off = function () { st.getTracks().forEach(function (t) { t.stop(); }); };
    try { if (window.ImageCapture) shot = new ImageCapture(tr); } catch (e) {}
    var box = document.createElement('div');
    box.className = 'hwc'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', '숙제 찍기');
    box.innerHTML = '<div class="hwc-t" aria-live="polite">한 장에 한 쪽씩, 답 칸이 다 보이게 찍어 주세요</div><video autoplay playsinline muted></video>' +
      '<div class="hwc-f"><span></span><button type="button" class="hwc-s" aria-label="찍기"></button><button type="button" class="hwc-k">다 찍었어요</button></div>';
    var v = box.querySelector('video'), t = box.querySelector('.hwc-t'), b = box.querySelector('.hwc-s');
    v.srcObject = st; document.body.appendChild(box);
    try { await v.play(); } catch (e) {}
    for (var i = 0; i < 30 && !v.videoWidth; i++) await new Promise(function (r) { setTimeout(r, 100); });
    if (!v.videoWidth || (!shot && Math.min(v.videoWidth, v.videoHeight) < 1500)) { off(); box.remove(); return false; }
    return new Promise(function (done) {
      var n = 0, busy = false;
      var end = function () { if (busy) return; off(); document.removeEventListener('keydown', key); box.remove(); done(true); };
      var key = function (e) { if (e.key === 'Escape') end(); };
      document.addEventListener('keydown', key);
      box.querySelector('.hwc-k').onclick = end;
      b.onclick = async function () {
        if (busy) return;
        busy = true; b.disabled = true;
        try {
          var p = null;
          if (shot) { try { p = await readImg(await shot.takePhoto()); } catch (e) {} }
          if (!p || Math.min(p.w, p.h) < Math.min(v.videoWidth, v.videoHeight)) p = await toJpeg(v, v.videoWidth, v.videoHeight);
          add(p); n++;
          t.textContent = n + '장 찍었어요. 다음 쪽을 찍어 주세요';
        } catch (e) { t.textContent = '못 찍었어요. 다시 눌러 주세요'; }
        busy = false; b.disabled = false;
        if (n >= left) end();
      };
      b.focus();
    });
  }

  function zoom(p) {
    var box = document.createElement('div'), u = URL.createObjectURL(p.blob);
    box.className = 'hwc'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', '사진 크게 보기');
    box.innerHTML = '<div class="hwc-t">글씨가 또렷하게 보이나요?</div><img class="hwc-v" alt="올릴 숙제 사진"><div class="hwc-f"><button type="button" class="hwc-k">닫기</button></div>';
    box.querySelector('img').src = u;
    var end = function () { URL.revokeObjectURL(u); document.removeEventListener('keydown', key); box.remove(); }, key = function (e) { if (e.key === 'Escape') end(); };
    document.addEventListener('keydown', key);
    box.querySelector('button').onclick = end; document.body.appendChild(box); box.querySelector('button').focus();
  }

  window.smHwStart = function (el, onDone) {
    var pics = [], jobs = null, was = null, busy = '', err = '', all = false, stopped = false, tm = null;

    function draw() {
      if (stopped || !jobs) return;
      css();
      var list = all ? jobs : jobs.slice(0, 3), n = pics.length;
      el.innerHTML = '<section class="card hwu" aria-label="숙제 올리기"><h2 class="card-title" style="margin-bottom:0">숙제 올리기</h2>' +
        '<p class="hwu-lead">푼 숙제를 찍어 올리면 채점해 줘요. 숙제를 내면 그 숙제의 빠른답안·해설지가 열려요.</p>' +
        (n ? '<div class="hwu-g">' + pics.map(function (p, i) {
          return '<div class="hwu-p"><button type="button" class="hwu-th" data-z="' + i + '" aria-label="' + (i + 1) + '번째 ' + (p.pdf ? '파일' : '사진 크게 보기') + '">' + (p.pdf ? 'PDF' : '<img alt="" src="' + p.url + '">') + '</button>' +
            (busy ? '' : '<button type="button" class="hwu-x" data-x="' + i + '" aria-label="' + (i + 1) + '번째 빼기"><i>✕</i></button>') + '</div>';
        }).join('') + '</div>' : '') +
        '<div class="hwu-two"><button type="button" class="hwu-b' + (n ? '' : ' pri') + '" data-a="cam"' + (busy ? ' disabled' : '') + '>' + (n ? '더 찍기' : '사진 찍기') + '</button>' +
        '<button type="button" class="hwu-b" data-a="pick"' + (busy ? ' disabled' : '') + '>앨범·PDF에서 고르기</button></div>' +
        (n ? '<div class="hwu-two" style="margin-top:8px"><button type="button" class="hwu-b pri" data-a="send"' + (busy ? ' disabled' : '') + '>' + esc(busy || (pics.some(function (p) { return p.pdf; }) ? n + '개 올리기' : n + '장 올리기')) + '</button></div>' : busy ? '<p class="hwu-lead" style="margin:10px 0 0">' + esc(busy) + '</p>' : '') +
        '<div role="alert">' + (err ? '<p class="hwu-err">' + esc(err) + '</p>' : '') + '</div>' +
        '<ul class="hwu-tip"><li>한 숙제는 모든 쪽을 한 번에 올려 주세요. 순서는 상관없어요.</li><li>답 칸이 다 보이게, 밝은 곳에서 찍어 주세요.</li><li>풀이는 숙제 종이에 쓴 것만 볼 수 있어요.</li></ul>' +
        (list.length ? '<div class="hwu-l">' + list.map(function (j) {
          var s = ST[j.status] || ST.uploaded, p = [];
          if (j.tests && j.tests.length) p.push(j.tests.join(', '));
          if (j.msg && /^(done|failed)$/.test(j.status)) p.push(j.msg);
          if (j.status === 'uploaded') p.push('보통 몇 분이면 끝나요. 늦은 밤에 올리면 다음 날 채점될 수 있어요.');
          if (j.status === 'done') p.push('결과는 학습 현황에서 볼 수 있어요.');
          return '<div class="hwu-i ' + s[1] + '"><b>' + s[0] + '<span>' + when(j.upAt) + '</span></b>' + p.map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('') + '</div>';
        }).join('') + (jobs.length > list.length ? '<button type="button" class="hwu-more" data-a="more">전에 올린 숙제 ' + (jobs.length - list.length) + '개 더 보기</button>' : '') + '</div>' : '') + '</section>';
    }
    function push(p) { if (pics.length < MAX_N) { p.url = p.pdf ? '' : URL.createObjectURL(p.blob); pics.push(p); draw(); } }
    function drop(i) { var p = pics.splice(i, 1)[0]; if (p && p.url) URL.revokeObjectURL(p.url); err = ''; draw(); }

    function pick(cam) {
      var i = document.createElement('input');
      i.type = 'file'; i.accept = cam ? 'image/*' : 'image/*,application/pdf,.pdf';
      if (cam) i.setAttribute('capture', 'environment'); else i.multiple = true;
      i.style.display = 'none'; document.body.appendChild(i);
      i.onchange = async function () {
        var fs = [].slice.call(i.files || []), bad = 0, over = 0;
        i.remove(); err = '';
        for (var k = 0; k < fs.length; k++) {
          if (pics.length >= MAX_N) { over = fs.length - k; break; }
          busy = '사진을 준비하고 있어요 ' + (k + 1) + '/' + fs.length; draw();
          try {
            if (fs[k].type === 'application/pdf' || /\.pdf$/i.test(fs[k].name)) push({ pdf: fs[k] });
            else push(await readImg(fs[k]));
          } catch (e) { bad++; }
        }
        busy = '';
        if (bad) err = '열지 못한 사진이 ' + bad + '장 있어요. 그 사진은 다시 찍어 주세요.';
        else if (over) err = '한 번에 ' + MAX_N + '장까지 올릴 수 있어요. ' + over + '장은 담지 못했어요.';
        draw();
      };
      i.click();
    }
    async function cam() {
      if (pics.length >= MAX_N) { err = '한 번에 ' + MAX_N + '장까지 올릴 수 있어요.'; draw(); return; }
      err = '';
      // 손가락을 쓰는 기기에서만 사이트 안 카메라. 못 켜면 기본 카메라로 한 장씩
      var ok = matchMedia('(pointer:coarse)').matches && !cam.no && await camera(push, MAX_N - pics.length);
      if (!ok) {
        var first = !cam.no && matchMedia('(pointer:coarse)').matches;
        cam.no = true;
        try { pick(true); } catch (e) {}
        if (first) { err = '카메라가 안 열리면 \'사진 찍기\'를 한 번 더 누르거나 앨범에서 골라 주세요.'; draw(); }
      }
    }
    async function send() {
      if (busy || !pics.length) return;
      var im = pics.filter(function (p) { return !p.pdf; }), pdf = pics.filter(function (p) { return p.pdf; });
      err = ''; busy = '올리는 중…'; draw();
      try {
        var q = pdf.map(function (p) { return { body: p.pdf.type === 'application/pdf' ? p.pdf : new Blob([p.pdf], { type: 'application/pdf' }), n: 0, src: [p] }; });
        if (im.length) q.unshift({ body: await toPdf(im), n: im.length, src: im });
        if (q.some(function (x) { return x.body.size > MAX_B; })) throw new Error('사진이 너무 커요. 몇 장씩 나누되, 한 숙제는 함께 올려 주세요.');
        for (var i = 0; i < q.length; i++) {
          if (q.length > 1) { busy = '올리는 중… ' + (i + 1) + '/' + q.length; draw(); }
          await smWorkerJson('/hw/up?pages=' + q[i].n, q[i].body, { 'Content-Type': 'application/pdf' });
          q[i].src.forEach(function (p) { if (p.url) URL.revokeObjectURL(p.url); });
          pics = pics.filter(function (p) { return q[i].src.indexOf(p) < 0; });   // 올린 것만 뺀다. 중간에 끊겨도 남은 것은 그대로
        }
      } catch (e) { err = (e && e.message || '올리지 못했어요') + (pics.length ? ' 고른 사진은 그대로 있어요.' : ''); }
      busy = ''; draw(); load();
    }

    async function load() {
      if (stopped) return;
      clearTimeout(tm);
      try {
        var d = await smWorkerJson('/hw/my', '{}', { 'Content-Type': 'application/json' });
        if (stopped) return;
        var now = {}, fresh = false, old = JSON.stringify(jobs);
        jobs = d.jobs || [];
        jobs.forEach(function (j) { now[j.id] = j.status; if (was && j.status === 'done' && was[j.id] !== 'done') fresh = true; });
        was = now;
        if (old !== JSON.stringify(jobs)) draw();
        if (fresh && onDone) onDone();
      } catch (e) { if (!jobs) { if (e && e.code && e.code !== 401 && e.code < 500) return; } }   // 옛 서버: 그리지 않는다
      if (!jobs || jobs.some(live)) tm = setTimeout(function () { if (document.visibilityState === 'visible') load(); }, 30000);
    }
    el.onclick = function (ev) {
      var t = ev.target.closest('button'); if (!t || t.disabled) return;
      var a = t.getAttribute('data-a'), x = t.getAttribute('data-x'), z = t.getAttribute('data-z');
      if (x != null) drop(+x);
      else if (z != null) { if (pics[+z] && !pics[+z].pdf) zoom(pics[+z]); }
      else if (a === 'cam') cam();
      else if (a === 'pick') pick(false);
      else if (a === 'send') send();
      else if (a === 'more') { all = true; draw(); }
    };
    function vis() { if (document.visibilityState === 'visible') load(); }
    function leave(e) { if (busy || pics.length) { e.preventDefault(); e.returnValue = ''; } }
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('beforeunload', leave);
    load();
    return function () {
      stopped = true; clearTimeout(tm); el.onclick = null; el.innerHTML = '';
      pics.forEach(function (p) { if (p.url) URL.revokeObjectURL(p.url); }); pics = [];
      document.removeEventListener('visibilitychange', vis); window.removeEventListener('beforeunload', leave);
    };
  };

  window.smHwLink = async function (bar) {
    if (!bar) return;
    try {
      var d = await smWorkerJson('/hw/my', '{}', { 'Content-Type': 'application/json' }), j = (d.jobs || [])[0];
      var o = document.getElementById('smHwGo'); if (o) o.remove();   // 다른 학생으로 다시 로그인한 때
      css();
      var a = document.createElement('a');
      a.id = 'smHwGo'; a.className = 'hwu-go'; a.href = './grades.html';
      a.innerHTML = '숙제 사진 올리기<span>' + (j && (live(j) || j.status === 'failed') ? ST[j.status][0] : '찍어서 채점받기') + '</span>';
      var n = document.getElementById('smNotice');
      (n || bar).parentNode.insertBefore(a, (n || bar).nextSibling);
    } catch (e) {}
  };
  window.__smHw = { toPdf: toPdf, readImg: readImg };   // 시험용
})();

/* sm-hwup.js — 학생: 숙제 사진 올리기와 채점 상태
   사진 여러 장을 휴대폰에서 PDF 한 개로 묶어 로그인 서버(POST /hw/up)로 보낸다. 노트북이 쪽을 알아보고 채점한다.
   상태는 POST /hw/my 로 받는다. 서버에 이 기능이 없으면(옛 코드) 아무것도 그리지 않는다.
   sm-auth.js(smWorkerJson) 뒤에 불러야 한다.
     smHwStart(넣을 자리, 그날 수업 기록의 숙제 글을 주는 함수, 숙제 채점 결과 [{t, date}] 를 주는 함수, 그린 뒤 부를 함수)   학생 '숙제' 화면의 숙제 칸. 숙제마다 올리기 단추가 하나씩 있다. 멈추는 함수를 돌려준다
       다섯째는 숙제 결과 하나를 받아 빠답·해설지 단추를 주는 함수(sm-answers.js)
     smHwStat(넣을 자리, 숙제 글을 주는 함수)   학습 현황의 '지난 수업 숙제 몇 개 냄' 줄. 누르면 숙제 화면으로 간다
   어느 수업의 숙제인지는 서버가 정한다: 수업한 날 오후 6시부터 다음 수업 날 오후 6시까지 그 수업의 숙제 (성민 결정 1/1).
   누적테스트는 교실에서 보므로 올리는 칸이 없다. */
(function () {
  var MAX_N = 30, SIDE = 3000, MAX_B = 44 * 1048576;
  function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function when(ms) { var d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  var W = ['일', '월', '화', '수', '목', '금', '토'];
  function dow(ds) { return W[new Date(ds + 'T12:00:00Z').getUTCDay()]; }
  function md(ds) { return +ds.slice(5, 7) + '/' + +ds.slice(8, 10); }
  var KIND = {
    '교재': ['교재 숙제', '교재 숙제 답안지를 찍어요'], '프린트': ['숙제프린트', '푼 프린트를 모든 쪽 찍어요'],
    Core: ['숙제프린트 Core', '푼 프린트를 모든 쪽 찍어요'], Plus: ['숙제프린트 Plus', '푼 프린트를 모든 쪽 찍어요'], Max: ['숙제프린트 Max', '푼 프린트를 모든 쪽 찍어요'], '': ['숙제', '']
  };
  var ST = {
    uploaded: ['냈어요. 채점을 기다리고 있어요', 'wait'], grading: ['냈어요. 채점하고 있어요', 'wait'], regrade: ['냈어요. 선생님이 확인하고 있어요', 'wait'],
    check: ['냈어요. 선생님이 확인하고 있어요', 'wait'], done: ['채점이 끝났어요', 'ok'], failed: ['다시 올려 주세요', 'no']
  };
  function live(j) { return /^(uploaded|grading|regrade|check)$/.test(j.status); }
  var CAM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.500a2 2 0 0 1 2-2h1.800l1.400-2h5.600l1.400 2H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.700" r="3.300"/></svg>';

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
      '.hwh.card{margin:12px 0 16px;padding:18px 20px}.hwh-top{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 10px}.hwh .card-title{margin:0}.hwh-due{font-size:13px;font-weight:700;color:#5443D6}' +
      '.hwh-note{font-size:13px;color:#5C5680;line-height:1.6;margin:6px 0 0;white-space:pre-line;word-break:keep-all;overflow-wrap:anywhere}' +
      '.hwh-r{display:flex;align-items:center;gap:12px;padding:14px 0;border-top:1px solid #EFECF9}.hwh-r:first-child{border-top:0}.hwh-rs{margin-top:8px}.hwh-rs .hwh-r:last-child{padding-bottom:0}' +
      '.hwh-m{flex:1;min-width:0}.hwh-m b{display:block;font-size:15px;font-weight:700;color:#3D3860}.hwh-m p{font-size:13px;color:#5C5680;line-height:1.55;margin:2px 0 0;word-break:keep-all}.hwh-m .ok{color:#2A6352;font-weight:700}.hwh-m .no{color:#B0497A;font-weight:700}.hwh-m .wait{color:#5443D6;font-weight:700}' +
      '.hwh-r{flex-wrap:wrap}.hwh-t{flex:0 0 100%;min-width:0;display:flex;flex-direction:column;gap:6px;margin-top:-2px}.hwh-t .smt-top{min-height:36px;cursor:pointer}.hwh-t .smt-i:has(.smd-btn) .smt-ti{color:#5443D6;text-decoration:underline;text-underline-offset:3px}' +
      '.hwh-4{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}.hwh-4>button{justify-content:center;min-height:44px;margin:0;border-radius:12px;font-size:13px;padding:0 8px}@media(min-width:900px){.hwh-4{grid-template-columns:repeat(4,1fr)}}' +
      '.hwst .hdr-prog-txt{display:block}.hwst{display:block;margin-top:14px;padding-top:14px;border-top:.5px solid var(--rule,#EFECF9);text-decoration:none}.hwst .hdr-prog{margin-top:0!important}.hwst:focus-visible{outline:2px solid #6B5FB8;outline-offset:4px;border-radius:8px}.hdr-prog-txt small{float:right;font-size:12.5px;font-weight:700;color:#5443D6}.hwst-due{display:block;font-size:12px;color:#6B6690;margin-top:2px}' +
      '.hwh-old{border-top:1px solid #EFECF9;margin-top:14px;padding-top:14px}.hwh-old h3{font-size:13px;font-weight:700;color:#5C5680;margin:0}.hwh-old .hwh-r:last-child{padding-bottom:0}' +
      '.hwh-b{display:flex;align-items:center;justify-content:center;gap:6px;flex:none;min-width:104px;min-height:48px;padding:0 16px;border:1px solid #5443D6;border-radius:24px;background:#5443D6;color:#fff;font-family:inherit;font-size:15px;font-weight:700;cursor:pointer}' +
      '.hwh-b.sub{background:#fff;border-color:#D9D3F0;color:#5443D6;font-size:13px}.hwh-b svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round}.hwh-b:active{transform:scale(.97)}.hwh-b:focus-visible,.hwu-more:focus-visible{outline:2px solid #6B5FB8;outline-offset:2px}' +
      '.hwu-more{width:100%;min-height:44px;margin-top:8px;border:0;background:none;color:#5C5680;font-family:inherit;font-size:13px;font-weight:700;cursor:pointer}' +
      '.hws{position:fixed;inset:0;z-index:9700;display:flex;align-items:flex-end;justify-content:center;background:rgba(20,16,40,.42)}' +
      '.hws-b{background:#fff;color:#3D3860;border-radius:24px 24px 0 0;width:100%;max-width:520px;max-height:92%;overflow:auto;padding:20px 20px calc(22px + env(safe-area-inset-bottom));font-family:inherit}@media(min-width:600px){.hws{align-items:center}.hws-b{border-radius:24px}}' +
      '.hws-h{display:flex;align-items:center;gap:8px}.hws-h b{flex:1;font-size:18px;font-weight:700}.hws-h button{width:44px;height:44px;margin:-8px -10px -8px 0;border:0;background:none;color:#5C5680;font-size:22px;cursor:pointer}' +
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

  // 지금 낼 숙제의 종류 (수업 기록의 숙제 글에 난이도가 있으면 난이도마다)
  function kindsOf(d, jobs, text) {
    var t = d.cur && text && text(d.cur.day) || '', lv = ['Core', 'Plus', 'Max'].filter(function (k) { return d.all || new RegExp(k, 'i').test(t); });
    var ks = ['교재'].concat(lv.length ? lv : ['프린트']), day = d.cur ? d.cur.day : '';
    jobs.forEach(function (j) { if (j.day === day && KIND[j.kind] && j.kind && ks.indexOf(j.kind) < 0) ks.push(j.kind); });   // 올린 뒤에 숙제 글이 바뀌어도 낸 것은 보인다
    return ks;
  }
  window.smHwStat = function (el, text) {
    var d = null, stopped = false, tm = null;
    function draw() {
      if (stopped || !d) return;
      if (!d.cur) { el.innerHTML = ''; return; }
      css();
      var day = d.cur.day, jobs = d.jobs || [], e = new Date(d.cur.due + 9 * 3600000).toISOString().slice(0, 10);
      var ks = kindsOf(d, jobs, text).map(function (k) {
        var j = jobs.filter(function (j) { return j.day === day && j.kind === k; })[0];
        return { n: KIND[k][0], st: !j ? '' : j.status, ok: !!j && j.status !== 'failed' };
      });
      var n = ks.filter(function (k) { return k.ok; }).length, bad = ks.filter(function (k) { return k.st === 'failed'; }), left = ks.filter(function (k) { return !k.st; });
      var say = bad.length ? bad[0].n + ' 다시 올리기' : left.length ? left.map(function (k) { return k.n; }).join(', ') + ' 올리기' : ks.every(function (k) { return k.st === 'done'; }) ? '채점 결과 보기' : '채점하고 있어요';
      el.innerHTML = '<a class="hwst" href="./grades.html"><span class="hdr-prog">' + ks.map(function (k) { return '<i class="hdr-prog-seg' + (k.ok ? ' on' : '') + '"></i>'; }).join('') + '</span>' +
        '<span class="hdr-prog-txt">지난 수업(' + dow(day) + ') 숙제 ' + n + ' / ' + ks.length + ' 제출<small>' + esc(say) + ' ›</small></span>' + (n < ks.length ? '<span class="hwst-due">' + md(e) + '(' + dow(e) + ') 오후 6시까지</span>' : '') + '</a>';
    }
    async function load() {
      clearTimeout(tm);
      try { d = await smWorkerJson('/hw/my', '{}', { 'Content-Type': 'application/json' }); draw(); } catch (e) {}
      if (!stopped) tm = setTimeout(function () { if (!document.hidden) load(); }, 300000);
    }
    function vis() { if (!document.hidden) load(); }
    document.addEventListener('visibilitychange', vis);
    load();
    var stop = function () { stopped = true; clearTimeout(tm); el.innerHTML = ''; document.removeEventListener('visibilitychange', vis); };
    stop.draw = draw;
    return stop;
  };

  window.smHwStart = function (el, text, results, drawn, ans) {
    var pics = [], d = null, jobs = null, busy = '', err = '', all = false, stopped = false, tm = null, to = null, sheet = null;   // to: 지금 올리는 숙제 {day, kind}

    function kinds() { return kindsOf(d, jobs, text); }
    function state(j, got) {
      var s = ST[j.status] || ST.uploaded, p = '<p class="' + s[1] + '">' + s[0] + '</p>';
      (j.tests || []).forEach(function (t) { if (!(got || []).some(function (x) { return x.t.title === t || x.t.code === t; })) p += '<p>' + esc(t) + '</p>'; });
      if (j.msg && /^(done|failed)$/.test(j.status)) p += '<p>' + esc(j.msg) + '</p>';
      return p;
    }
    // 채점 결과: 이 작업들로 낸 시험지의 수업 기록. 같은 시험지를 다시 냈으면 마지막 것 하나
    function found(js, all) {
      var out = [];
      js.forEach(function (j) {
        if (j.status === 'done') (j.tests || []).forEach(function (t) {
          var x = all.filter(function (x) { return x.t.title === t || x.t.code === t; })[0];
          if (x && out.indexOf(x) < 0) out.push(x);
        });
      });
      return out;
    }
    function res(got) {
      return got.length && window.smTestsHtml ? '<div class="hwh-t">' + got.map(function (x) {
        var h = smTestsHtml({ a: x.t }, x.date).replace('>시험지 원본<', '>답안지 원본<');
        return ans ? h.replace(/((?:<button type="button" class="sm[do]-btn"[\s\S]*)?)(<\/div><\/div>)$/, function (a, b, e) { return '<div class="hwh-4">' + b + ans(x.t) + '</div>' + e; }) : h;
      }).join('') + '</div>' : '';
    }
    function btn(day, kind, label, sub) {
      return '<button type="button" class="hwh-b' + (sub ? ' sub' : '') + '" data-day="' + esc(day) + '" data-kind="' + esc(kind) + '" aria-label="' + esc(KIND[kind][0] + ' ' + label) + '">' + (sub ? '' : CAM) + label + '</button>';
    }
    // 프린트를 두 버전 이상 냈으면 Core·Plus·Max 칸을 따로 둔다 (칸마다 그 버전의 결과와 답지)
    function lvOf(x) { var m = /(Core|Plus|Max)\s*\)?$/i.exec(String(x.t.title || '')); return m ? m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase() : ''; }
    function vers(got) {
      var o = ['Core', 'Plus', 'Max'];
      return got.slice().sort(function (a, b) { return (o.indexOf(lvOf(a)) + 4) % 4 - (o.indexOf(lvOf(b)) + 4) % 4; });
    }
    function head(k, got) { return KIND[k === '프린트' && got.length === 1 && lvOf(got[0]) || k][0]; }
    function rest(got, pre) {     // 둘 이상일 때의 버전 칸들
      return got.length < 2 ? '' : vers(got).map(function (x) { return '<div class="hwh-r ver"><div class="hwh-m"><b>' + (pre || '') + KIND[lvOf(x) || '프린트'][0] + '</b></div>' + res([x]) + '</div>'; }).join('');
    }
    function home() {
      if (stopped || !jobs) return;
      // 새 결과부터. 누적테스트는 교실에서 보는 것이라 여기에 넣지 않는다
      var graded = (results ? results() : []).slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)) || (b.t.at || 0) - (a.t.at || 0); })
        .filter(function (x, i, all) { return all.findIndex(function (y) { return y.t.title === x.t.title; }) === i; });      // 같은 시험지를 다시 냈으면 마지막 결과만
      if (d.days && !d.cur && !jobs.length && !graded.length) { el.innerHTML = ''; if (drawn) drawn(); return; }   // 개강 전
      css();
      var day = d.cur ? d.cur.day : '', h = '', t = d.cur && text && text(day) || '', used = [], on = !!(d.cur || !d.days);
      if (on) {
        h = '<div class="hwh-top"><h2 class="card-title">' + (day ? dow(day) + '요일 숙제 올리기' : '숙제 올리기') + '</h2>';
        if (day) { var e = new Date(d.cur.due + 9 * 3600000).toISOString().slice(0, 10); h += '<span class="hwh-due">' + md(e) + '(' + dow(e) + ') 오후 6시까지</span>'; }
        h += '</div>' + (t ? '<p class="hwh-note">' + esc(t) + '</p>' : '') + '<div class="hwh-rs">' + kinds().map(function (k) {
          var mine = jobs.filter(function (j) { return j.day === day && j.kind === k; }), j = mine[0], got = found(mine, graded);
          used = used.concat(got);
          // 한 숙제를 여러 번 나눠 냈으면 끝난 것도 함께 보인다 (결과가 기록에 들어갔으면 아래 결과로 보인다)
          var more = mine.slice(1).filter(function (x) { return x.status === 'done' && (x.tests || []).join() !== (j.tests || []).join() && !found([x], graded).length; });
          return '<div class="hwh-r"><div class="hwh-m"><b>' + head(k, got) + '</b>' + (j ? state(j, got) + more.map(function (x) { return state(x); }).join('') : '<p>' + KIND[k][1] + '</p>') + '</div>' +
            (!j ? btn(day, k, '올리기') : j.status === 'failed' ? btn(day, k, '다시 올리기') : k === '프린트' ? btn(day, k, '더 올리기', 1) : '') + (got.length < 2 ? res(got) : '') + '</div>' + rest(got);
        }).join('') + '</div>';
      } else h = '<div class="hwh-top"><h2 class="card-title">숙제</h2></div>';
      // 지난 숙제: 올린 것과, 조교가 걷어서 채점한 것(올린 기록 없이 결과만 있음)
      var old = jobs.filter(function (j) { return !on || j.day !== day; }).map(function (j) {
        var got = found([j], graded).filter(function (x) { return used.indexOf(x) < 0; });
        used = used.concat(got);
        return { at: j.day || new Date(j.upAt + 9 * 3600000).toISOString().slice(0, 10), day: j.day, kind: j.kind, j: j, got: got };
      });
      graded.filter(function (x) { return used.indexOf(x) < 0; }).slice(0, 12).forEach(function (x) { old.push({ at: String(x.date), day: String(x.date), kind: x.t.type === 'book' ? '교재' : '프린트', got: [x] }); });
      old.sort(function (a, b) { return b.at.localeCompare(a.at); });
      if (old.length) h += '<div class="hwh-old"><h3>지난 숙제</h3>' + old.slice(0, all ? old.length : 1).map(function (o) {
        var dt = o.day ? md(o.day) + '(' + dow(o.day) + ') ' : '';
        return '<div class="hwh-r"><div class="hwh-m"><b>' + dt + (KIND[o.kind] ? head(o.kind, o.got) : KIND[''][0]) + '</b>' + (o.j ? state(o.j, o.got) : '') + '</div>' +
          (o.j && o.j.status === 'failed' && KIND[o.kind] ? btn(o.day, o.kind, '다시 올리기', 1) : '') + (o.got.length < 2 ? res(o.got) : '') + '</div>' + rest(o.got, dt);
      }).join('') + (old.length > 1 ? '<button type="button" class="hwu-more" data-a="more" aria-expanded="' + all + '">' + (all ? '접기' : '지난 숙제 ' + (old.length - 1) + '개 더 보기') + '</button>' : '') + '</div>';
      el.innerHTML = '<section class="card hwh" aria-label="숙제 올리기">' + h + '</section>';
      if (drawn) drawn();
    }
    // 올리기 창
    function draw() {
      if (!sheet) return;
      var n = pics.length, dis = busy ? ' disabled' : '';
      sheet.querySelector('.hws-b').innerHTML = '<div class="hws-h"><b>' + (to.day ? dow(to.day) + '요일 ' : '') + KIND[to.kind][0] + '</b><button type="button" data-a="shut" aria-label="닫기"' + dis + '>×</button></div>' +
        '<p class="hwu-lead">' + (to.kind === '교재' ? '답안지의 답 칸이 다 보이게 찍어 주세요.' : '프린트의 모든 쪽을 한 번에 올려 주세요. 순서는 상관없어요.') + ' 밝은 곳에서 찍으면 잘 읽혀요.</p>' +
        (n ? '<div class="hwu-g">' + pics.map(function (p, i) {
          return '<div class="hwu-p"><button type="button" class="hwu-th" data-z="' + i + '" aria-label="' + (i + 1) + '번째 ' + (p.pdf ? '파일' : '사진 크게 보기') + '">' + (p.pdf ? 'PDF' : '<img alt="" src="' + p.url + '">') + '</button>' +
            (busy ? '' : '<button type="button" class="hwu-x" data-x="' + i + '" aria-label="' + (i + 1) + '번째 빼기"><i>✕</i></button>') + '</div>';
        }).join('') + '</div>' : '') +
        '<div class="hwu-two"><button type="button" class="hwu-b' + (n ? '' : ' pri') + '" data-a="cam"' + dis + '>' + (n ? '더 찍기' : '사진 찍기') + '</button>' +
        '<button type="button" class="hwu-b" data-a="pick"' + dis + '>앨범·PDF에서 고르기</button></div>' +
        (n ? '<div class="hwu-two" style="margin-top:8px"><button type="button" class="hwu-b pri" data-a="send"' + dis + '>' + esc(busy || (pics.some(function (p) { return p.pdf; }) ? n + '개 올리기' : n + '장 올리기')) + '</button></div>' : busy ? '<p class="hwu-lead" style="margin:10px 0 0">' + esc(busy) + '</p>' : '') +
        '<div role="alert">' + (err ? '<p class="hwu-err">' + esc(err) + '</p>' : '') + '</div>';
    }
    function open(day, kind) {
      to = { day: day, kind: kind }; err = ''; css();
      sheet = document.createElement('div');
      sheet.className = 'hws'; sheet.innerHTML = '<div class="hws-b" role="dialog" aria-modal="true" aria-label="숙제 올리기"></div>';
      sheet.onclick = function (ev) { if (ev.target === sheet) shut(); else click(ev); };
      document.body.appendChild(sheet); document.body.style.overflow = 'hidden';
      document.addEventListener('keydown', esck);
      draw(); var b = sheet.querySelector('[data-a=cam]'); if (b) b.focus();
    }
    function esck(e) { if (e.key === 'Escape' && !document.querySelector('.hwc')) shut(); }
    function shut(ok) {
      if (!sheet || busy || (!ok && pics.length && !confirm('아직 올리지 않았어요. 고른 사진을 버리고 닫을까요?'))) return;
      pics.forEach(function (p) { if (p.url) URL.revokeObjectURL(p.url); }); pics = [];
      sheet.remove(); sheet = null; document.body.style.overflow = ''; document.removeEventListener('keydown', esck);
      var b = [].filter.call(el.querySelectorAll('.hwh-b'), function (x) { return x.getAttribute('data-kind') === to.kind; })[0]; if (b) b.focus();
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
          busy = '올리는 중…' + (q.length > 1 ? ' ' + (i + 1) + '/' + q.length : ''); draw();
          await (window.smUpload || smWorkerJson)('/hw/up?pages=' + q[i].n + '&day=' + encodeURIComponent(to.day) + '&kind=' + encodeURIComponent(to.kind), q[i].body, { 'Content-Type': 'application/pdf' },
            function () { busy = '인터넷이 끊겨 다시 보내는 중…'; draw(); });
          q[i].src.forEach(function (p) { if (p.url) URL.revokeObjectURL(p.url); });
          pics = pics.filter(function (p) { return q[i].src.indexOf(p) < 0; });   // 올린 것만 뺀다. 중간에 끊겨도 남은 것은 그대로
        }
      } catch (e) { err = (e && e.message || '올리지 못했어요') + (pics.length ? ' 고른 사진은 그대로 있어요.' : ''); }
      busy = '';
      if (pics.length || err) draw(); else shut(true);
      load();
    }

    async function load() {
      if (stopped) return;
      clearTimeout(tm);
      try {
        var x = await smWorkerJson('/hw/my', '{}', { 'Content-Type': 'application/json' });
        if (stopped) return;
        d = x; jobs = x.jobs || []; home();
      } catch (e) { if (!jobs) { if (e && e.code && e.code !== 401 && e.code < 500) return; } }   // 옛 서버: 그리지 않는다
      var wait = !jobs || jobs.some(live) ? 30000 : 0, due = d && d.cur ? d.cur.due - Date.now() + 2000 : 0;   // 오후 6시가 되면 다음 숙제로 바뀐다
      if (due > 0 && due < 43200000) wait = Math.min(wait || due, due);
      if (wait) tm = setTimeout(function () { if (document.visibilityState === 'visible') load(); }, Math.max(wait, 2000));
    }
    function click(ev) {
      var t = ev.target.closest('button'), top = !t && ev.target.closest('.hwh .smt-top');
      if (top) { var go = top.parentNode.querySelector('.smd-btn'); if (go) go.click(); return; }      // 숙제 제목을 누르면 채점 결과
      if (!t || t.disabled) return;
      var a = t.getAttribute('data-a'), x = t.getAttribute('data-x'), z = t.getAttribute('data-z'), k = t.getAttribute('data-kind');
      if (k != null) open(t.getAttribute('data-day'), k);
      else if (x != null) drop(+x);
      else if (z != null) { if (pics[+z] && !pics[+z].pdf) zoom(pics[+z]); }
      else if (a === 'cam') cam();
      else if (a === 'pick') pick(false);
      else if (a === 'send') send();
      else if (a === 'shut') shut();
      else if (a === 'more') { all = !all; home(); }
    }
    el.onclick = click;
    function vis() { if (document.visibilityState === 'visible') load(); }
    function leave(e) { if (busy || pics.length) { e.preventDefault(); e.returnValue = ''; } }
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('beforeunload', leave);
    load();
    var stop = function () {
      stopped = true; busy = ''; shut(true); clearTimeout(tm); el.onclick = null; el.innerHTML = '';
      document.removeEventListener('visibilitychange', vis); window.removeEventListener('beforeunload', leave);
    };
    stop.draw = home;   // 수업 기록이 늦게 오면 다시 그린다
    return stop;
  };
  window.__smHw = { toPdf: toPdf, readImg: readImg };   // 시험용
})();

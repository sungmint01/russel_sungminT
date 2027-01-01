/* sm-answers.js — 학생: 빠른답안·해설지 목록과 열기·받기
   목록과 파일은 로그인 서버(Cloudflare Worker)에서 받는다. 공개 시각 전 파일은 서버가 내주지 않는다.
   sm-auth.js(smWorkerJson, smWorkerFetch) 뒤에 불러야 한다. */
(function () {
  var KINDS = { quick: '빠른답안', sol: '해설지' };
  var W = ['일', '월', '화', '수', '목', '금', '토'];
  function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function when(ms) { var d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate() + ' (' + W[d.getDay()] + ') ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function left(ms) {
    var m = Math.max(1, Math.ceil(ms / 60000));
    if (m < 60) return m + '분 남음';
    var h = Math.floor(m / 60);
    if (h < 48) return h + '시간 ' + (m % 60 ? (m % 60) + '분 ' : '') + '남음';
    return Math.floor(h / 24) + '일 남음';
  }

  function ensureStyle() {
    if (document.getElementById('smaStyle')) return;
    var st = document.createElement('style');
    st.id = 'smaStyle';
    st.textContent =
      '.sma-row{border:1px solid #EFECF9;border-radius:14px;padding:12px 14px;margin-bottom:8px;background:#fff}' +
      '.sma-row.lock{background:#FAF9FE}' +
      '.sma-top{display:flex;align-items:center;gap:8px}' +
      '.sma-kind{flex-shrink:0;font-size:11px;font-weight:700;border-radius:6px;padding:2px 7px}' +
      '.sma-k-quick{background:#EAF6F1;color:#2A6352}.sma-k-sol{background:#EEEBFA;color:#5B4FA8}' +
      '.sma-title{flex:1;min-width:0;font-size:14px;font-weight:700;color:#3D3860;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.sma-sub{font-size:12px;color:#6B6690;margin-top:4px}' +
      '.sma-wait{color:#9A5F1F;font-weight:700}' +
      '.sma-btns{display:flex;gap:6px;margin-top:9px}' +
      '.sma-btn{flex:1;border:1px solid #D9D3F0;background:#fff;color:#5B4FA8;border-radius:10px;padding:8px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit}' +
      '.sma-btn.pri{background:#5B4FA8;border-color:#5B4FA8;color:#fff}' +
      '.sma-btn:disabled{opacity:.5;cursor:default}' +
      '.sma-in{display:inline-flex;align-items:center;gap:5px;min-height:36px;margin:8px 6px 0 0;padding:0 14px;border:1px solid #D9D3F0;border-radius:99px;background:#fff;color:#5B4FA8;font-family:inherit;font-size:13px;font-weight:700;cursor:pointer}.sma-in:disabled{background:#F7F6FB;border-color:#EFECF9;color:#6B6690;cursor:default}.sma-in small{font-size:11.5px;font-weight:500}.sma-in:focus-visible{outline:2px solid #6B5FB8;outline-offset:2px}' +
      '.sma-empty{text-align:center;color:#6B6690;font-size:13px;padding:18px 8px}' +
      '.sma-more{width:100%;border:1px dashed #D9D3F0;background:#fff;color:#5B4FA8;border-radius:12px;padding:9px;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit}';
    document.head.appendChild(st);
  }

  // 서버가 열어 준 것인지 (숙제를 낸 학생에게만 여는 파일은 공개 시각과 상관없다)
  function isOpen(f, now) { return f.need ? f.open : f.openAt <= now; }
  function needText(n) {
    var p = String(n).split('|'), u = p[0] + '단원 ';
    return p[1] === '교재' ? u + '교재 숙제' : p[1] ? u + p[1] + ' 숙제' : u + '프린트 숙제';
  }

  async function getBlob(fid) {
    var res = await smWorkerFetch('/ans/get?fid=' + encodeURIComponent(fid));
    if (!res.ok) {
      var d = null; try { d = await res.json(); } catch (e) {}
      throw new Error((d && d.error) || '파일을 받지 못했어요');
    }
    return res.blob();
  }

  // 숙제 결과와 답지를 짝짓는다. 답지에 정해 둔 숙제(need)가 있으면 그것으로, 시각으로 여는 답지는 제목에 적힌 단원과 난이도로
  function codeOf(t) {
    var s = String(t && (t.title || t.code) || '').replace(/\s+/g, ''), m = /^단원숙제(\d{2}).*?(Core|Plus|Max)$/.exec(s);
    return m ? m[1] + '|' + m[2] : t && t.type === 'book' && /^\d{2}/.test(s) ? s.slice(0, 2) + '|교재' : '';
  }
  function fits(f, code) {
    if (!code) return false;
    var c = code.split('|'), n = f.need ? String(f.need).split('|') : null;
    if (n) return n[0] === c[0] && (n[1] ? n[1] === c[1] : c[1] !== '교재');
    var m = /(?:^|\D)(\d{1,2})\s*단원/.exec(f.title) || /^\s*(?:단원\s*숙제\s*)?(\d{2})(?!\d)/.exec(f.title);
    return !!m && ('0' + m[1]).slice(-2) === c[0] && new RegExp(c[1], 'i').test(f.title);
  }
  var _now = [], _off = 0;      // 마지막으로 받은 목록
  // 숙제 결과 하나에 붙는 단추 둘. 아직 없거나 안 열렸으면 눌리지 않는다
  window.smAnsBtns = function (t) {
    ensureStyle();
    var code = codeOf(t), now = Date.now() + _off;
    return [['quick', '빠답'], ['sol', '해설지']].map(function (k) {
      var fs = _now.filter(function (f) { return f.kind === k[0] && fits(f, code); }), f = fs.filter(function (f) { return isOpen(f, now); }).sort(function (a, b) { return b.openAt - a.openAt; })[0];
      return f ? '<button type="button" class="sma-in" data-fid="' + esc(f.fid) + '" onclick="smAnsOpen(this)">' + k[1] + '</button>'
        : '<button type="button" class="sma-in" disabled>' + k[1] + '<small>' + (fs.length ? (fs[0].need ? '잠김' : when(fs[0].openAt)) : '아직 없음') + '</small></button>';
    }).join('');
  };
  async function openFile(f, act, t) {
      var here = act === 'open' && !!window.smPdfView;      // 이 화면의 창에서 바로 본다 (sm-scan-orig.js). 새 창은 그 파일이 없을 때만
      var win = act === 'open' && !here ? window.open('', '_blank') : null;
      var label = t.innerHTML;
      t.disabled = true; t.textContent = act === 'open' ? '여는 중…' : '받는 중…';
      try {
        var blob = await getBlob(f.fid);
        var okType = /^(application\/pdf|image\/(png|jpe?g|webp|gif))/.test(blob.type || '');
        if (here && okType) { window.smPdfView(blob, f.name || '답지.pdf', f.title + (f.title.indexOf(KINDS[f.kind]) < 0 ? ' ' + KINDS[f.kind] : ''), t); return true; }
        var url = URL.createObjectURL(blob);
        if (act === 'open' && okType) {
          if (win) { try { win.opener = null; } catch (e) {} win.location.href = url; } else location.href = url;
        } else {
          if (win) { try { win.close(); } catch (e) {} }
          var a = document.createElement('a');
          a.href = url; a.download = f.name || 'file';
          document.body.appendChild(a); a.click(); a.remove();
        }
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        return true;
      } catch (e) {
        if (win) win.close();
        alert(e && e.message || e);
        return false;
      } finally {
        t.disabled = false; t.innerHTML = label;
      }
  }
  window.smAnsOpen = function (b) {
    var f = _now.filter(function (x) { return x.fid === b.getAttribute('data-fid'); })[0];
    if (f && !b.disabled) openFile(f, 'open', b);
  };

  // 반환: 멈추는 함수. got: 목록을 새로 받을 때마다 부를 함수, tests: 숙제 결과들을 주는 함수 (그 숙제에 단추로 붙은 답지는 목록에서 뺀다)
  window.smWatchAnswers = function (el, got, tests) {
    ensureStyle();
    var files = [], offset = 0, showAll = false, stopped = false, tRefresh = null, tTick = null;

    function serverNow() { return Date.now() + offset; }

    function render() {
      if (stopped) return;
      var now = serverNow(), codes = tests ? tests().map(function (x) { return codeOf(x.t); }) : [], all = files;
      var rest = all.filter(function (f) { return !codes.some(function (c) { return fits(f, c); }); });
      el.setAttribute('data-n', rest.length);      // 0이면 숙제 화면이 이 칸을 감춘다
      var lock = rest.filter(function (f) { return !isOpen(f, now); }).sort(function (a, b) { return a.openAt - b.openAt; });
      var open = rest.filter(function (f) { return isOpen(f, now); }).sort(function (a, b) { return b.openAt - a.openAt; });
      // 미리 예약해 둔 답지가 많을 수 있다: 시각으로 여는 것은 바로 다음에 열리는 날의 것만 보인다
      var nx = (lock.filter(function (f) { return !f.need; })[0] || {}).openAt;
      // 숙제를 낸 학생에게만 여는 답지는 내기 전에는 줄로 늘어놓지 않는다 (내면 그 숙제 칸에 단추로 나온다)
      lock = lock.filter(function (f) { return !f.need && f.openAt === nx; });
      if (!lock.length && !open.length) { el.innerHTML = '<div class="sma-empty">' + (all.length ? '숙제를 내고 채점이 끝나면, 낸 버전의 빠답·해설지가 그 숙제 칸에 열려요' : '아직 올라온 빠른답안·해설지가 없어요') + '</div>'; return; }
      var h = '';
      lock.forEach(function (f) {
        h += '<div class="sma-row lock"><div class="sma-top"><span class="sma-kind sma-k-' + f.kind + '">' + KINDS[f.kind] + '</span>' +
          '<span class="sma-title">' + esc(f.title) + '</span></div>' +
          '<div class="sma-sub">' + (f.need ? '<span class="sma-wait">' + esc(needText(f.need)) + '를 내면 열려요</span>' :
            '<span class="sma-wait">' + when(f.openAt) + ' 공개</span> · ' + left(f.openAt - now)) + '</div></div>';
      });
      var shown = showAll ? open : open.slice(0, 10);
      shown.forEach(function (f) {
        h += '<div class="sma-row"><div class="sma-top"><span class="sma-kind sma-k-' + f.kind + '">' + KINDS[f.kind] + '</span>' +
          '<span class="sma-title">' + esc(f.title) + '</span></div>' +
          '<div class="sma-sub">' + (f.need ? esc(needText(f.need)) + '를 내서 열렸어요' : when(f.openAt) + ' 공개') + '</div>' +
          '<div class="sma-btns"><button type="button" class="sma-btn pri" data-act="open" data-fid="' + esc(f.fid) + '">열기</button>' +
          '<button type="button" class="sma-btn" data-act="down" data-fid="' + esc(f.fid) + '">내려받기</button></div></div>';
      });
      if (open.length > shown.length) h += '<button type="button" class="sma-more">' + (open.length - shown.length) + '개 더 보기</button>';
      el.innerHTML = h;
    }

    async function load() {
      if (stopped) return;
      clearTimeout(tRefresh);
      try {
        var d = await smWorkerJson('/ans/list');
        if (stopped) return;
        offset = (Number(d.now) || Date.now()) - Date.now();
        files = (d.files || []).map(function (f) { return { fid: f.fid, title: f.title, kind: f.kind === 'sol' ? 'sol' : 'quick', openAt: Number(f.openAt) || 0, open: !!f.open, need: String(f.need || ''), name: f.name || 'file' }; });
        _now = files; _off = offset;
        if (got) got();
        render();
        // 가장 가까운 공개 시각이 지나면 목록을 다시 받는다
        var now = serverNow(), next = Infinity;
        files.forEach(function (f) { if (!f.need && f.openAt > now && f.openAt < next) next = f.openAt; });
        if (next < Infinity) tRefresh = setTimeout(load, Math.min(next - now + 1500, 6 * 3600e3));
      } catch (e) {
        if (!stopped) el.innerHTML = '<div class="sma-empty">목록을 불러오지 못했어요</div>';
      }
    }

    el.onclick = async function (ev) {
      var t = ev.target;
      if (t.classList.contains('sma-more')) { showAll = true; render(); return; }
      var act = t.getAttribute('data-act'), fid = t.getAttribute('data-fid');
      if (!act || !fid || t.disabled) return;
      var f = files.filter(function (x) { return x.fid === fid; })[0] || {};
      if (!await openFile(f, act, t)) load();
    };

    function onVis() { if (document.visibilityState === 'visible') load(); }
    document.addEventListener('visibilitychange', onVis);
    tTick = setInterval(render, 60000);
    el.innerHTML = '<div class="sma-empty">불러오는 중...</div>';
    load();

    var stop = function () {
      stopped = true;
      clearTimeout(tRefresh); clearInterval(tTick);
      document.removeEventListener('visibilitychange', onVis);
      el.onclick = null;
    };
    stop.draw = render;
    return stop;
  };
})();

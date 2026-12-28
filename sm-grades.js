/* sm-grades.js — 수업 기록(smSessions)에 같이 저장한 시험·숙제 결과를 보여 주는 공용 함수.
   데이터: smSessions/{학생 id}/{기록 id}/tests/{결과 id} = { type, title, total, score, wrong, absent, at, code, n, dk }
   dk가 있으면 smDiag/{학생 id}/{dk}에 진단지가 있다 (sm-diag.js)
   type: cumul(누적테스트) · print(숙제프린트) · book(교재 숙제)
   admin.html(입력), student.html(학습 현황), view.html(학부모 그날 기록)에서 쓴다. */
(function () {
  var TYPES = { cumul: '누적테스트', print: '숙제프린트', book: '교재 숙제' };
  window.SM_GRADE_TYPES = TYPES;

  function esc(t) {
    return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function num(v) { return (v === null || v === undefined || v === '' || isNaN(+v)) ? null : +v; }

  function ensureStyle() {
    if (document.getElementById('smtStyle')) return;
    var s = document.createElement('style');
    s.id = 'smtStyle';
    s.textContent =
      '.smt-list{display:flex;flex-direction:column;gap:6px;min-width:0;flex:1}' +
      '.smt-i{border:1px solid #EFECF9;border-radius:12px;padding:8px 10px;background:#fff}' +
      '.smt-top{display:flex;align-items:center;gap:6px}' +
      '.smt-ty{flex-shrink:0;font-size:10.5px;font-weight:700;border-radius:6px;padding:2px 6px}' +
      '.smt-t-cumul{background:#EEEBFA;color:#5B4FA8}.smt-t-print{background:#EAF6F1;color:#2A6352}.smt-t-book{background:#FDF2E6;color:#9A5F1F}' +
      '.smt-ti{flex:1;min-width:0;font-size:13px;font-weight:600;color:#3D3860;word-break:keep-all}' +
      '.smt-sc{flex-shrink:0;font-size:14px;font-weight:800;color:#3D3860}.smt-sc small{font-size:11.5px;font-weight:600;color:#6B6690}' +
      '.smt-sc.abs{font-size:12px;color:#B0497A}' +
      '.smt-w{font-size:12px;color:#B0497A;margin-top:4px;word-break:keep-all}';
    document.head.appendChild(s);
  }

  // 결과 목록 (입력 순서)
  function list(tests) {
    if (!tests || typeof tests !== 'object') return [];
    return Object.keys(tests).map(function (k) { return tests[k]; })
      .filter(function (t) { return t && typeof t === 'object'; })
      .sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
  }
  window.smTestsList = list;
  window.smHasTests = function (r) { return !!(r && list(r.tests).length); };

  // 결과 묶음 HTML. 결과가 없으면 ''.
  // date: 그 수업 기록의 날짜 (교재 숙제의 진단지·시험지 원본 단추에 쓴다)
  window.smTestsHtml = function (tests, date) {
    var arr = list(tests);
    if (!arr.length) return '';
    ensureStyle();
    return '<div class="smt-list">' + arr.map(function (g) {
      var type = TYPES[g.type] ? g.type : 'cumul';
      var score = num(g.score), total = num(g.total);
      var sc = g.absent ? '<span class="smt-sc abs">미응시</span>'
        : score !== null ? '<span class="smt-sc">' + esc(score) + (total ? '<small> / ' + esc(total) + '</small>' : '') + '</span>' : '';
      var wrong = (!g.absent && g.wrong && String(g.wrong).trim()) ? '<div class="smt-w">틀린 문제: ' + esc(String(g.wrong).trim()) + '</div>' : '';
      // 진단지가 있는 결과(엑셀로 원인까지 불러온 쪽지시험)는 '진단지 보기' 단추 (sm-diag.js)
      var diag = g.absent ? '' : (g.dk && window.smDiagBtn) ? window.smDiagBtn(g.dk) : (type === 'book' && date && window.smBookBtn) ? window.smBookBtn(g, date) : '';
      return '<div class="smt-i"><div class="smt-top"><span class="smt-ty smt-t-' + type + '">' + TYPES[type] + '</span>' +
        '<span class="smt-ti">' + esc(g.title || '') + '</span>' + sc + '</div>' + wrong + diag + '</div>';
    }).join('') + '</div>';
  };

  /* ── 누적테스트 점수 흐름 (2026-12-28) ── student.html · view.html의 #trendCard
     recs: smSessions/{학생 id} 전체. 만점이 달라도 견줄 수 있게 100점 기준으로 그린다. 두 번 이상 봤을 때만 보인다.
     반 평균은 그리지 않는다. 숙제프린트는 난이도가 회차마다 달라 넣지 않는다. */
  var KEEP = 8, _pts = [], _on = 0, _ro = null, _w = 0;
  window.smTrendPoints = function (recs) {
    var by = {};
    Object.keys(recs || {}).forEach(function (k) {
      var r = recs[k];
      if (!r || !r.date) return;
      list(r.tests).forEach(function (g) {
        var s = num(g.score), t = num(g.total);
        if ((TYPES[g.type] ? g.type : 'cumul') !== 'cumul' || g.absent || s === null || !t || t <= 0) return;
        by[r.date + '|' + (g.title || '')] = { date: r.date, at: g.at || 0, title: g.title || '누적테스트', score: s, total: t, pct: Math.max(0, Math.min(100, s / t * 100)) };
      });
    });
    return Object.keys(by).map(function (k) { return by[k]; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.at - b.at; }).slice(-KEEP);
  };
  function md(d) { var p = String(d).split('-'); return +p[1] + '/' + +p[2]; }
  function pick(i) {
    var c = document.getElementById('trendCard'), p = _pts[i];
    if (!c || !p) return;
    _on = i;
    c.querySelector('.smg-v').innerHTML = esc(p.score) + '<small> / ' + esc(p.total) + '</small>';
    c.querySelector('.smg-n').textContent = md(p.date) + ' · ' + p.title;
    c.querySelectorAll('.smg-p').forEach(function (g, k) { g.classList.toggle('on', k === i); });
  }
  function plot() {
    var c = document.getElementById('trendCard'), box = c && c.querySelector('.smg-c');
    if (!box) return;
    var W = _w = box.clientWidth, H = 136, L = 30, R = 14, T = 10, B = 24;
    if (!W) return;
    var step = (W - L - R - 16) / Math.max(1, _pts.length - 1), all = step >= 36;
    var x = function (i) { return L + 8 + step * i; }, y = function (v) { return T + (H - T - B) * (1 - v / 100); };
    var h = '<svg width="' + W + '" height="' + H + '" role="group" aria-label="누적테스트 점수 흐름, 100점 기준">';
    [0, 50, 100].forEach(function (v) {
      h += '<line class="smg-g" x1="' + L + '" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="smg-t" x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + '</text>';
    });
    h += '<polyline class="smg-l" points="' + _pts.map(function (p, i) { return x(i).toFixed(1) + ',' + y(p.pct).toFixed(1); }).join(' ') + '"/>';
    _pts.forEach(function (p, i) {
      var X = x(i).toFixed(1), last = i === _pts.length - 1;
      h += '<g class="smg-p" tabindex="0" role="button" data-i="' + i + '" aria-label="' + esc(md(p.date) + ' ' + p.title + ' ' + p.score + '점, ' + p.total + '점 만점') + '">' +
        '<rect x="' + (x(i) - step / 2).toFixed(1) + '" y="0" width="' + step.toFixed(1) + '" height="' + H + '" fill="transparent"/>' +
        '<circle cx="' + X + '" cy="' + y(p.pct).toFixed(1) + '" r="4"/>' +
        (all || !i || last ? '<text class="smg-t" x="' + X + '" y="' + (H - 6) + '" text-anchor="' + (all || (i && !last) ? 'middle' : i ? 'end' : 'start') + '">' + md(p.date) + '</text>' : '') + '</g>';
    });
    box.innerHTML = h + '</svg>';
    box.querySelectorAll('.smg-p').forEach(function (g) {
      var f = function () { pick(+g.dataset.i); };
      g.addEventListener('click', f); g.addEventListener('focus', f);
      g.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') f(); });
    });
    pick(_on);
  }
  window.smTrendDraw = function (recs) {
    var c = document.getElementById('trendCard');
    if (!c) return;
    _pts = window.smTrendPoints(recs);
    c.hidden = _pts.length < 2;
    if (c.hidden) return;
    _on = _pts.length - 1;
    var b = c.querySelector('.smg');
    b.innerHTML = '<div class="smg-v"></div><div class="smg-n" aria-live="polite"></div><div class="smg-c"></div><div class="smg-h">최근 ' + _pts.length + '번' +
      (_pts.some(function (p) { return p.total !== 100; }) ? ' · 그래프는 100점 기준' : '') + ' · 점을 누르면 그 시험의 점수가 보여요</div>';
    plot();
    if (!_ro && window.ResizeObserver) { _ro = new ResizeObserver(function () { var e = c.querySelector('.smg-c'); if (e && e.clientWidth && e.clientWidth !== _w) plot(); }); _ro.observe(c); }
  };

  // 틀린 번호 문자열 정리 → { text: "3, 7, 12", count: 3 }. "3~5"는 3개로 센다.
  window.smParseWrong = function (s) {
    var parts = String(s || '').split(/[,\s·/]+/).map(function (x) { return x.replace(/번$/, '').trim(); }).filter(Boolean);
    var n = 0;
    parts.forEach(function (p) {
      var m = /^(\d+)[~-](\d+)$/.exec(p);
      n += (m && +m[2] >= +m[1] && +m[2] - +m[1] < 500) ? (+m[2] - +m[1] + 1) : 1;
    });
    return { text: parts.join(', '), count: n };
  };
})();

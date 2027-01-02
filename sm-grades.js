/* sm-grades.js — 수업 기록(smSessions)에 같이 저장한 시험·숙제 결과를 보여 주는 공용 함수.
   데이터: smSessions/{학생 id}/{기록 id}/tests/{결과 id} = { type, title, total, score, wrong, absent, at, code, n, dk, pt, pf, ok }
   score/total 은 누적테스트면 점수, 숙제면 맞은 개수. 채점 프로그램이 넣은 결과에는 배점 점수(pt)·만점(pf)·맞은 개수(ok)도 있다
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

  // 점수와 맞은 개수. 둘 다 알면 { pt, pf, ok, n }, 모르면(손으로 적은 결과·교재 숙제) 적힌 점수 그대로
  window.smScore = function (g) {
    var s = num(g && g.score), t = num(g && g.total), cu = !!g && g.type === 'cumul', pt = num(g && g.pt), pf = num(g && g.pf), ok = num(g && g.ok), n = cu ? num(g && g.n) : t;
    if (s === null) return { main: '', sub: '', text: '' };
    if (pt !== null && pf && ok !== null && n) return { both: true, pt: pt, pf: pf, ok: ok, n: n, main: pt + '점', sub: ok + '/' + n + '개', text: pt + '점 (' + ok + '/' + n + '개)' };
    return { main: String(s), sub: t ? '/ ' + t : '', text: s + (t ? ' / ' + t : '') };
  };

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
      var sv = window.smScore(g);
      var sc = g.absent ? '<span class="smt-sc abs">미응시</span>'
        : sv.main ? '<span class="smt-sc">' + esc(sv.main) + (sv.sub ? '<small> ' + esc(sv.sub) + '</small>' : '') + '</span>' : '';
      var wrong = (!g.absent && g.wrong && String(g.wrong).trim()) ? '<div class="smt-w">틀린 문제: ' + esc(String(g.wrong).trim()) + '</div>' : '';
      // 진단지가 있는 결과(엑셀로 원인까지 불러온 쪽지시험)는 '진단지 보기' 단추 (sm-diag.js)
      var diag = g.absent ? '' : (g.dk && window.smDiagBtn) ? window.smDiagBtn(g.dk) : (type === 'book' && date && window.smBookBtn) ? window.smBookBtn(g, date) : '';
      return '<div class="smt-i"><div class="smt-top"><span class="smt-ty smt-t-' + type + '">' + TYPES[type] + '</span>' +
        '<span class="smt-ti">' + esc(g.title || '') + '</span>' + sc + '</div>' + wrong + diag + '</div>';
    }).join('') + '</div>';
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

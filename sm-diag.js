/* sm-diag.js — 쪽지시험(누적테스트·숙제프린트 등) 학생별 진단지.
   데이터: smDiag/{학생 id}/{진단 id} — 진단 id는 수업 기록 시험 결과의 id와 같다(tests/{id}.dk).
     { date, type, title, code, cls, name, n, score, total, wrong, causes:{문항:요소}, good, weak,
       fb:{문항:{c:풀이 판정(ok·gap·wrong·other·none), t:글}},
       six:{con,rea,str,cal,fin,hw}, stat:{k, avg, rate:"90,60,…", six:{…}}, prev:{score,total,title,date}, at }
   - 결과지에는 반 평균·반 정답률을 보여 주지 않는다(계산에만 씀). 위쪽은 이전 회차 점수와 이번 회차 점수.
   - 입력·계산: admin-xlsx-import.js가 엑셀을 불러올 때 여기 함수로 6요소와 반 평균을 계산해 저장한다.
   - 보기: student.html(학습 현황)·view.html(학부모 그날 기록)의 시험 결과에 '진단지' 단추가 붙고, 누르면 한 장 결과지가 열린다.
   6요소: 개념·읽기·전략·연산·완주는 틀린 문항의 원인에서, 숙제는 숙제완성도 최근 4번 평균에서 나온다. */
(function () {
  var EL = [
    { k: 'con', s: '개념', f: '개념 이해', d: '공식·정의·성질을 정확히 알고 쓰는 힘' },
    { k: 'rea', s: '읽기', f: '조건 읽기', d: '조건과 묻는 것을 빠짐없이 읽는 힘' },
    { k: 'str', s: '전략', f: '풀이 전략', d: '풀이 방향을 바르게 잡는 힘' },
    { k: 'cal', s: '연산', f: '연산 정확', d: '계산·부호·전개를 실수 없이 하는 힘' },
    { k: 'fin', s: '완주', f: '끝까지 풀기', d: '빈칸 없이 끝까지 풀어내는 힘' },
    { k: 'hw', s: '숙제', f: '숙제 성실', d: '숙제완성도 최근 4번 평균' }
  ];
  var CAUSE_KEYS = ['con', 'rea', 'str', 'cal', 'fin'];
  var ALIAS = {
    '개념': 'con', '개념이해': 'con', '공식': 'con', '정의': 'con', '성질': 'con',
    '읽기': 'rea', '조건': 'rea', '조건읽기': 'rea', '해석': 'rea', '독해': 'rea', '문제이해': 'rea',
    '전략': 'str', '풀이전략': 'str', '방향': 'str', '접근': 'str',
    '연산': 'cal', '계산': 'cal', '연산정확': 'cal', '실수': 'cal', '부호': 'cal', '전개': 'cal',
    '완주': 'fin', '빈칸': 'fin', '끝까지풀기': 'fin', '멈춤': 'fin', '미완성': 'fin', '무응답': 'fin', '시간부족': 'fin'
  };
  // 풀이 피드백의 판정: [화면에 보일 말, 색]
  var FB = { ok: ['맞는 풀이', 'g'], gap: ['빠진 과정', 'y'], wrong: ['잘못된 풀이', 'r'], other: ['문제와 다른 풀이', 'r'], none: ['풀이 없음', 'n'] };
  var ELK = {}; EL.forEach(function (e) { ELK[e.k] = e; });

  // 감점·가점 기준 (성민 결정 12/23 + 난이도 보정)
  var BASE = 300;          // 한 문항 기본 감점 = BASE ÷ 문항 수
  var MIN_K = 5;           // 응시 인원이 이보다 적으면 반 정답률을 '보통(60%)'과 섞어 쓴다
  var MID_P = 0.6;
  var DIFF_P = { '상': 0.3, '중': 0.6, '하': 0.85 };
  var HARD_P = 0.4;        // 이 정답률보다 어려운 문항을 맞히면 개념·전략에 가점

  function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function nospace(s) { return String(s == null ? '' : s).replace(/\s+/g, ''); }
  // 피드백 속 3^x, 3^(a+1), log_2 x 를 위·아래 첨자로
  function mathText(t) {
    return esc(t).replace(/\^(-?(?:\d+|[A-Za-z]))/g, '<sup>$1</sup>').replace(/_(\d+|[A-Za-z])(?![A-Za-z])/g, '<sub>$1</sub>')
      .replace(/\^(?:\(([^()]*)\)|\{([^{}]*)\})/g, function (m, a, b) { return '<sup>' + (a == null ? b : a) + '</sup>'; })
      .replace(/_(?:\(([^()]*)\)|\{([^{}]*)\})/g, function (m, a, b) { return '<sub>' + (a == null ? b : a) + '</sub>'; });
  }
  // "3 (잘못된 풀이) 글" 줄들 → { 3:{c:'wrong', t:'글'} }
  function parseFb(s) {
    var map = {}, last = null;
    String(s || '').split(/\r?\n/).forEach(function (ln) {
      var m = /^\s*(\d+)\s*번?\s*\(([^)]*)\)\s*(.*)$/.exec(ln), k = m && Object.keys(FB).filter(function (x) { return nospace(FB[x][0]) === nospace(m[2]); })[0];
      if (k) { last = map[+m[1]] = { c: k, t: m[3].trim() }; }
      else if (last && ln.trim()) last.t += ' ' + ln.trim();
    });
    return map;
  }
  function clamp(v) { return Math.max(0, Math.min(100, v)); }

  // "4, 11, 15~17" → [4, 11, 15, 16, 17]
  function expandNums(s) {
    var out = [], seen = {};
    String(s || '').split(/[,\s·/]+/).forEach(function (p) {
      p = p.replace(/번$/, '').trim();
      if (!p) return;
      var m = /^(\d+)[~-](\d+)$/.exec(p), a, b;
      if (m) { a = +m[1]; b = +m[2]; } else if (/^\d+$/.test(p)) { a = b = +p; } else return;
      if (b < a || b - a > 500) return;
      for (var i = a; i <= b; i++) if (!seen[i]) { seen[i] = 1; out.push(i); }
    });
    return out.sort(function (x, y) { return x - y; });
  }

  // "7:연산, 12:읽기" (또는 "7 연산 / 12번 읽기") → { map:{7:'cal',12:'rea'}, bad:['5:졸림'] }
  function parseCauses(s) {
    var map = {}, bad = [];
    String(s || '').split(/[,;\n\r/]+/).forEach(function (tok) {
      var t = tok.trim();
      if (!t) return;
      var m = /^(\d+)\s*번?\s*[:：=\-]?\s*(.+)$/.exec(t);
      if (!m) { bad.push(t); return; }
      var k = ALIAS[nospace(m[2])];
      if (!k) { bad.push(t); return; }
      map[+m[1]] = k;
    });
    return { map: map, bad: bad };
  }
  function causesText(map) {
    return Object.keys(map || {}).map(Number).sort(function (a, b) { return a - b; })
      .map(function (q) { return q + ':' + (ELK[map[q]] ? ELK[map[q]].s : map[q]); }).join(', ');
  }
  // "3:상, 7:하" 또는 "1-5:하, 18:상" → { 3:'상', 7:'하', … }
  function parseDiff(s) {
    var map = {};
    String(s || '').split(/[,;\n\r]+/).forEach(function (tok) {
      var m = /^\s*(\d+)(?:\s*[~-]\s*(\d+))?\s*번?\s*[:：=]?\s*(상|중|하)\s*$/.exec(tok);
      if (!m) return;
      var a = +m[1], b = m[2] ? +m[2] : a;
      for (var i = a; i <= b && i - a <= 500; i++) map[i] = m[3];
    });
    return map;
  }

  // 숙제: 시험 날짜까지의 수업 기록 중 숙제완성도(eval 0~5)가 있는 최근 4번 평균. A=100 … E=20, F(안함)=0
  function hwScore(sessions, date) {
    var arr = Object.values(sessions || {}).filter(function (r) {
      return r && r.date && (!date || r.date <= date) && r.eval != null && r.eval >= 0 && r.eval <= 5;
    }).sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).slice(0, 4);
    if (!arr.length) return null;
    return Math.round(arr.reduce(function (s, r) { return s + r.eval * 20; }, 0) / arr.length);
  }

  /* 한 시험(같은 날·종류·시험·반) 묶음 계산
     members: [{ id, n, wrong:[번호], causes:{번호:요소}, diff:{번호:상중하}, score, hw }]
     → { k, n, rate:[1..n 정답률 0~1], avg, six:{반 평균}, per:{id: six} } */
  function computeGroup(members) {
    var list = (members || []).filter(function (m) { return m && m.n > 0; });
    var n = list.reduce(function (mx, m) { return Math.max(mx, m.n); }, 0);
    var k = list.length, rate = [];
    for (var q = 1; q <= n; q++) {
      var ok = 0, cnt = 0;
      list.forEach(function (m) { if (q <= m.n) { cnt++; if (m.wrong.indexOf(q) < 0) ok++; } });
      rate[q] = cnt ? ok / cnt : MID_P;
    }
    var per = {};
    list.forEach(function (m) { per[m.id] = sixOf(m, rate, k); });
    var six = {};
    EL.forEach(function (e) {
      var vals = list.map(function (m) { return per[m.id][e.k]; }).filter(function (v) { return v != null; });
      six[e.k] = vals.length ? Math.round(vals.reduce(function (s, v) { return s + v; }, 0) / vals.length) : null;
    });
    var sc = list.map(function (m) { return m.score; }).filter(function (v) { return typeof v === 'number'; });
    var avg = sc.length ? Math.round(sc.reduce(function (s, v) { return s + v; }, 0) / sc.length * 10) / 10 : null;
    return { k: k, n: n, rate: rate, avg: avg, six: six, per: per };
  }
  // 문항 난이도(맞힐 확률). 정답 파일 난이도(상·중·하)가 있으면 그것, 없으면 반 정답률(인원이 적으면 60%와 섞음)
  function pEff(q, m, rate, k) {
    if (m.diff && DIFF_P[m.diff[q]] != null) return DIFF_P[m.diff[q]];
    var r = rate[q] == null ? MID_P : rate[q];
    if (k >= MIN_K) return r;
    return (k * r + (MIN_K - k) * MID_P) / MIN_K;
  }
  function noCause(wrong, causes, n) {
    var w = (wrong || []).filter(function (q) { return !n || q <= n; });
    return w.length > 0 && !w.some(function (q) { return causes && ELK[causes[q]]; });
  }
  function sixOf(m, rate, k) {
    var unit = BASE / m.n, s = { con: 100, rea: 100, str: 100, cal: 100, fin: 100 };
    for (var q = 1; q <= m.n; q++) {
      var p = pEff(q, m, rate, k);
      if (m.wrong.indexOf(q) >= 0) {
        var c = m.causes && m.causes[q];
        if (c && s[c] != null) s[c] -= unit * (0.5 + p); // 많이 맞힌(쉬운) 문항을 틀릴수록 더 깎임
      } else if (p < HARD_P) {
        var b = unit * (HARD_P - p);                     // 어려운 문항을 맞히면 개념·전략에 되돌려 줌
        s.con += b; s.str += b;
      }
    }
    var out = {};
    // 틀렸는데 원인을 하나도 모르면 깎을 곳이 없어 모두 100점이 된다 → 점수를 내지 않는다
    var none = noCause(m.wrong, m.causes, m.n);
    CAUSE_KEYS.forEach(function (key) { out[key] = none ? null : Math.round(clamp(s[key])); });
    out.hw = m.hw == null ? null : Math.round(clamp(m.hw));
    return out;
  }

  /* ── 결과지 ── */
  function ensureStyle() {
    if (document.getElementById('smdStyle')) return;
    var st = document.createElement('style');
    st.id = 'smdStyle';
    st.textContent =
      '.smd-btn{display:inline-flex;align-items:center;gap:4px;margin-top:6px;border:1.5px solid #D9D3F0;background:#F7F5FE;color:#5B4FA8;border-radius:9px;padding:5px 10px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit}' +
      '.smd-ov{position:fixed;inset:0;background:rgba(40,34,70,.45);z-index:9000;display:flex;align-items:flex-start;justify-content:center;overflow-y:auto;padding:24px 12px}' +
      '.smd-pg{background:#fff;border-radius:20px;max-width:720px;width:100%;padding:22px 22px 18px;box-shadow:0 18px 50px rgba(40,34,70,.25);color:#3D3860;font-size:13.5px;line-height:1.55}' +
      '.smd-top{display:flex;align-items:flex-start;gap:10px;margin-bottom:14px}' +
      '.smd-ttl{flex:1;min-width:0}.smd-ttl b{display:block;font-size:17px;word-break:keep-all}.smd-ttl span{font-size:12px;color:#7B76A8}' +
      '.smd-x{border:none;background:#F2F0F7;color:#6B6690;border-radius:10px;width:34px;height:34px;font-size:18px;cursor:pointer;flex-shrink:0}' +
      '.smd-pr{border:1.5px solid #D9D3F0;background:#fff;color:#5B4FA8;border-radius:10px;padding:0 10px;height:34px;font-size:12.5px;font-weight:700;cursor:pointer;flex-shrink:0;font-family:inherit}' +
      '.smd-sum{display:flex;gap:8px;margin-bottom:14px}' +
      '.smd-box{flex:1;background:#F7F5FE;border-radius:14px;padding:10px 12px}' +
      '.smd-box .l{font-size:11.5px;color:#7B76A8;font-weight:700}.smd-box .v{font-size:22px;font-weight:800;color:#3D3860}.smd-box .v small{font-size:13px;color:#7B76A8;font-weight:600}.smd-box .s{font-size:11px;color:#9C97BC;margin-top:1px;word-break:keep-all}' +
      '.smd-sec{font-size:13px;font-weight:800;color:#5B4FA8;margin:14px 0 8px}' +
      '.smd-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(52px,1fr));gap:5px}' +
      '.smd-q{border-radius:10px;padding:5px 2px;text-align:center;border:1px solid #EFECF9}' +
      '.smd-q .n{font-size:11px;color:#7B76A8}.smd-q .m{font-size:16px;font-weight:800;line-height:1.2}.smd-q .c{font-size:10.5px;font-weight:700;min-height:14px}.smd-q .p{font-size:9.5px;color:#A09BC0}' +
      '.smd-q.o .m{color:#2A6352}.smd-q.x{background:#FDF0F5;border-color:#F5D3E2}.smd-q.x .m,.smd-q.x .c{color:#B0497A}' +
      '.smd-mid{display:flex;gap:14px;align-items:center;flex-wrap:wrap}' +
      '.smd-hex{flex:0 0 260px;max-width:100%}' +
      '.smd-els{flex:1;min-width:220px;display:flex;flex-direction:column;gap:5px}' +
      '.smd-el{display:flex;align-items:center;gap:8px;font-size:12.5px}' +
      '.smd-el .nm{width:64px;font-weight:700}.smd-el .bar{flex:1;height:8px;background:#F0EEF8;border-radius:5px;position:relative;overflow:hidden}' +
      '.smd-el .bar i{position:absolute;left:0;top:0;bottom:0;background:#7C6FD0;border-radius:5px}' +
      '.smd-el .smd-v{width:58px;text-align:right;font-weight:800;white-space:nowrap}.smd-el .smd-v small{font-weight:600;color:#A09BC0}' +
      '.smd-cz{display:flex;flex-direction:column;gap:4px}' +
      '.smd-cz div{font-size:12.5px}.smd-cz b{display:inline-block;min-width:44px;color:#B0497A}' +
      '.smd-two{display:flex;gap:8px;flex-wrap:wrap}' +
      '.smd-two>div{flex:1;min-width:220px;border-radius:14px;padding:10px 12px;font-size:13px}' +
      '.smd-good{background:#EAF6F1}.smd-good .l{color:#2A6352}.smd-weak{background:#FDF2E6}.smd-weak .l{color:#9A5F1F}' +
      '.smd-two .l{font-size:11.5px;font-weight:800;margin-bottom:3px}' +
      '.smd-none{background:#F7F5FE;border-radius:14px;padding:10px 12px;font-size:12.5px;color:#6B6690;word-break:keep-all;margin-top:6px}' +
      '.smd-fb{border:1px solid #EFECF9;border-radius:14px;padding:10px 12px;margin-bottom:7px;break-inside:avoid}' +
      '.smd-fb .h{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;font-size:12.5px;font-weight:800}' +
      '.smd-fb .h i{font-style:normal;font-size:11px;font-weight:700;border-radius:20px;padding:1px 8px}' +
      '.smd-fb .t{font-size:13px;line-height:1.7;word-break:keep-all;overflow-wrap:anywhere}.smd-fb sup,.smd-fb sub{font-size:.72em;line-height:0}' +
      '.smd-fb .smf-g{background:#EAF6F1;color:#2A6352}.smd-fb .smf-y{background:#FDF2E6;color:#8A5418}.smd-fb .smf-r{background:#FDF0F5;color:#A03F6C}.smd-fb .smf-n{background:#F2F0F7;color:#6B6690}.smd-fb .smf-c{background:#F7F5FE;color:#5B4FA8}' +
      '.smd-foot{margin-top:14px;font-size:11px;color:#9C97BC;line-height:1.6}' +
      '@media print{body>*:not(.smd-ov){display:none!important}.smd-ov{position:static;background:none;padding:0;display:block}.smd-pg{box-shadow:none;max-width:none;padding:0}.smd-x,.smd-pr{display:none}.smd-q.x,.smd-box,.smd-two>div,.smd-fb i{-webkit-print-color-adjust:exact;print-color-adjust:exact}}';
    document.head.appendChild(st);
  }

  function hexSvg(six, avg) {
    var cx = 130, cy = 118, R = 84, pts = function (vals) {
      return EL.map(function (e, i) {
        var v = vals && vals[e.k] != null ? vals[e.k] : 0, a = -Math.PI / 2 + i * Math.PI / 3, r = R * v / 100;
        return (cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1);
      }).join(' ');
    };
    var h = '<svg viewBox="0 0 260 240" width="100%" role="img" aria-label="6요소 그래프">';
    [25, 50, 75, 100].forEach(function (lv) {
      h += '<polygon points="' + pts({ con: lv, rea: lv, str: lv, cal: lv, fin: lv, hw: lv }) + '" fill="none" stroke="#E7E3F5" stroke-width="1"/>';
    });
    EL.forEach(function (e, i) {
      var a = -Math.PI / 2 + i * Math.PI / 3;
      h += '<line x1="' + cx + '" y1="' + cy + '" x2="' + (cx + R * Math.cos(a)).toFixed(1) + '" y2="' + (cy + R * Math.sin(a)).toFixed(1) + '" stroke="#E7E3F5"/>';
      var lx = cx + (R + 18) * Math.cos(a), ly = cy + (R + 18) * Math.sin(a) + 4;
      var v = six && six[e.k] != null && isFinite(Number(six[e.k])) ? Number(six[e.k]) : '–';
      h += '<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="middle" font-size="12" font-weight="700" fill="#3D3860">' + e.s +
        '<tspan font-size="11" fill="#7C6FD0"> ' + v + '</tspan></text>';
    });
    if (avg) h += '<polygon points="' + pts(avg) + '" fill="none" stroke="#A09BC0" stroke-width="1.5" stroke-dasharray="4 3"/>';
    h += '<polygon points="' + pts(six) + '" fill="rgba(124,111,208,.28)" stroke="#6B5FB8" stroke-width="2"/>';
    return h + '</svg>';
  }

  function sheetHtml(d) {
    var T = window.SM_GRADE_TYPES || {};
    var n = +d.n || 0, wrong = expandNums(d.wrong), causes = d.causes || {};
    var dp = String(d.date || '').split('-');
    var h = '<div class="smd-top"><div class="smd-ttl"><b>' + esc(d.title || '쪽지시험') + ' 진단지</b><span>' +
      (dp.length === 3 ? +dp[1] + '월 ' + +dp[2] + '일 · ' : '') + esc(T[d.type] || '') + (d.name ? ' · ' + esc(d.name) : '') + '</span></div>' +
      '<button class="smd-pr" onclick="window.print()">인쇄</button><button class="smd-x" onclick="smDiagClose()" aria-label="닫기">×</button></div>';
    var pv = d.prev, pdp = pv ? String(pv.date || '').split('-') : [];
    h += '<div class="smd-sum"><div class="smd-box"><div class="l">이전 회차</div><div class="v">' +
      (pv && pv.score != null ? esc(pv.score) + (pv.total != null ? '<small> / ' + esc(pv.total) + '</small>' : '') : '–') + '</div>' +
      '<div class="s">' + (pv ? esc(pv.title || '') + (pdp.length === 3 ? ' · ' + +pdp[1] + '/' + +pdp[2] : '') : '이전 기록 없음') + '</div></div>' +
      '<div class="smd-box"><div class="l">이번 회차</div><div class="v">' + esc(d.score) + (d.total != null ? '<small> / ' + esc(d.total) + '</small>' : '') + '</div>' +
      '<div class="s">' + esc(d.title || '') + (dp.length === 3 ? ' · ' + +dp[1] + '/' + +dp[2] : '') + '</div></div></div>';
    // 결론부터: 선생님 한 줄이 점수 바로 아래 (2026-12-28)
    if (d.good || d.weak) {
      h += '<div class="smd-sec">선생님 한 줄</div><div class="smd-two">' +
        (d.good ? '<div class="smd-good"><div class="l">잘한 점</div>' + mathText(d.good) + '</div>' : '') +
        (d.weak ? '<div class="smd-weak"><div class="l">보완할 점</div>' + mathText(d.weak) + '</div>' : '') + '</div>';
    }
    if (n) {
      h += '<div class="smd-sec">문항별 결과</div><div class="smd-grid">';
      for (var q = 1; q <= n; q++) {
        var x = wrong.indexOf(q) >= 0, c = causes[q];
        h += '<div class="smd-q ' + (x ? 'x' : 'o') + '"><div class="n">' + q + '번</div><div class="m">' + (x ? '✕' : '○') + '</div>' +
          '<div class="c">' + (x && c && ELK[c] ? ELK[c].s : '') + '</div>' +
          '</div>';
      }
      h += '</div>';
    }
    // 원인을 하나도 모르는 시험은 6요소를 그리지 않는다 (예전에 저장된 '모두 100'도 여기서 걸러진다)
    var none = noCause(wrong, causes, n), lost = wrong.filter(function (q) { return (!n || q <= n) && !ELK[causes[q]]; });
    if (none) h += '<div class="smd-sec">6요소</div><div class="smd-none">시험지에 남은 풀이로는 틀린 원인을 알 수 없어 6요소를 내지 않았어요. 풀이 과정을 적으면 어디서 틀렸는지 볼 수 있어요.</div>';
    else h += '<div class="smd-sec">6요소</div><div class="smd-mid"><div class="smd-hex">' + hexSvg(d.six || {}) + '</div><div class="smd-els">';
    if (!none) EL.forEach(function (e) {
      var v = d.six && d.six[e.k] != null && isFinite(Number(d.six[e.k])) ? Number(d.six[e.k]) : null;
      h += '<div class="smd-el" title="' + esc(e.d) + '"><span class="nm">' + e.f + '</span><span class="bar"><i style="width:' + (v || 0) + '%"></i></span>' +
        '<span class="smd-v">' + (v == null ? '–' : v) + '</span></div>';
    });
    if (!none) h += '</div></div>' + (lost.length ? '<div class="smd-none">원인을 알 수 없는 ' + lost.length + '문항은 6요소에 넣지 않았어요.</div>' : '');
    var byC = {};
    wrong.forEach(function (q) { if (q <= n || !n) { var c = causes[q] || '_'; (byC[c] = byC[c] || []).push(q); } });
    if (wrong.length) {
      h += '<div class="smd-sec">틀린 문항 원인</div><div class="smd-cz">';
      CAUSE_KEYS.concat(['_']).forEach(function (c) {
        if (!byC[c]) return;
        h += '<div><b>' + (c === '_' ? '알 수 없음' : ELK[c].s) + '</b>' + byC[c].map(function (q) { return q + '번'; }).join(', ') +
          (c === '_' ? '' : ' <span style="color:#9C97BC">— ' + esc(ELK[c].d) + '</span>') + '</div>';
      });
      h += '</div>';
    }
    var fb = d.fb || {}, fq = Object.keys(fb).filter(function (q) { return fb[q] && fb[q].t; }).sort(function (a, b) { return a - b; });
    if (fq.length) {
      h += '<div class="smd-sec">풀이 피드백</div>';
      fq.forEach(function (q) {
        var f = fb[q], v = FB[f.c] || FB.none, x = wrong.indexOf(+q) >= 0, c = causes[q];
        h += '<div class="smd-fb"><div class="h"><span>' + esc(q) + '번 ' + (x ? '✕' : '○') + '</span><i class="smf-' + v[1] + '">' + v[0] + '</i>' +
          (x && ELK[c] ? '<i class="smf-c">' + ELK[c].s + '</i>' : '') + '</div><div class="t">' + mathText(f.t) + '</div></div>';
      });
    }
    if (!none) h += '<div class="smd-foot">개념·읽기·전략·연산·완주는 100점에서 시작해 틀린 문항의 원인 요소에서 깎여요. 반 대부분이 맞힌 문항을 틀릴수록 더 많이 깎이고, 어려운 문항을 맞히면 개념·전략 점수를 되돌려 받아요. 숙제는 숙제완성도 최근 4번 평균이에요(A 100 · B 80 · C 60 · D 40 · E 20).</div>';
    return h;
  }

  function show(d) { showHtml(sheetHtml(d)); }
  function showHtml(html) {
    ensureStyle();
    smDiagClose();
    var ov = document.createElement('div');
    ov.className = 'smd-ov'; ov.id = 'smdOv';
    ov.onclick = function (ev) { if (ev.target === ov) smDiagClose(); };
    ov.innerHTML = '<div class="smd-pg">' + html + '</div>';
    document.body.appendChild(ov);
  }
  window.smDiagClose = function () { var o = document.getElementById('smdOv'); if (o) o.remove(); };

  var _cache = {};
  function curSid() {
    if (window.SM_DIAG_SID) return window.SM_DIAG_SID;
    try { if (typeof stuId !== 'undefined' && stuId) return stuId; } catch (e) {}
    try { if (typeof sid_ !== 'undefined' && sid_) return sid_; } catch (e) {}
    return null;
  }
  window.smDiagOpen = async function (dk, sid) {
    sid = sid || curSid();
    if (!sid || !dk || typeof db === 'undefined') return;
    var ck = sid + '/' + dk;
    try {
      if (!_cache[ck] || window.SM_DIAG_SID) {   // 관리자는 고친 뒤 바로 다시 볼 수 있어 늘 새로 읽는다
        var snap = await db.ref('smDiag/' + sid + '/' + dk).get();
        if (!snap.exists()) { if (typeof toast === 'function') toast('진단지를 찾지 못했어요'); else alert('진단지를 찾지 못했어요'); return; }
        _cache[ck] = snap.val();
      }
      show(_cache[ck]);
    } catch (e) {
      console.error('diag', e);
      if (typeof toast === 'function') toast('진단지를 불러오지 못했어요'); else alert('진단지를 불러오지 못했어요');
    }
  };
  // 시험 결과 줄 아래 단추 (sm-grades.js가 부른다)
  window.smDiagBtn = function (dk) {
    ensureStyle();
    return '<button type="button" class="smd-btn" onclick="smDiagOpen(\'' + esc(String(dk).replace(/[^A-Za-z0-9_-]/g, '')) + '\')">진단지 보기</button>';
  };

  window.SM_DIAG = {
    EL: EL, CAUSE_KEYS: CAUSE_KEYS, ALIAS: ALIAS, BASE: BASE,
    expandNums: expandNums, parseCauses: parseCauses, causesText: causesText, parseDiff: parseDiff, FB: FB, parseFb: parseFb,
    hwScore: hwScore, computeGroup: computeGroup, sheetHtml: sheetHtml, show: show, showHtml: showHtml, style: ensureStyle, noCause: noCause
  };
})();

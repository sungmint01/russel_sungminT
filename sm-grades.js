/* sm-grades.js — 채점 결과(누적테스트·숙제프린트·교재 숙제) 보기. 학생(grades.html)·학부모(view.html) 공용.
   데이터: smGrades/{학생 id}/{시험 id} = { type, title, date, score, total, wrong, memo, range, absent, at }
   관리자 화면(admin.html)의 '채점 결과 입력'에서만 쓴다. 학생·학부모는 읽기만. */
(function () {
  var TYPES = { cumul: '누적테스트', print: '숙제프린트', book: '교재 숙제' };
  window.SM_GRADE_TYPES = TYPES;

  function esc(t) {
    return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmtDate(d) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || '');
    if (!m) return esc(d || '');
    var w = '일월화수목금토'[new Date(+m[1], +m[2] - 1, +m[3]).getDay()];
    return (+m[2]) + '/' + (+m[3]) + ' (' + w + ')';
  }
  function num(v) { return (v === null || v === undefined || v === '' || isNaN(+v)) ? null : +v; }

  function ensureStyle() {
    if (document.getElementById('smgStyle')) return;
    var s = document.createElement('style');
    s.id = 'smgStyle';
    s.textContent =
      '.smg-chips{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}' +
      '.smg-chip{border:1px solid #E9E5F6;background:#fff;color:#5C5680;border-radius:99px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit}' +
      '.smg-chip.on{background:#5B4FA8;border-color:#5B4FA8;color:#fff}' +
      '.smg-row{border:1px solid #EFECF9;border-radius:14px;padding:12px 14px;margin-bottom:8px;background:#fff}' +
      '.smg-top{display:flex;align-items:center;gap:8px}' +
      '.smg-type{flex-shrink:0;font-size:11px;font-weight:700;border-radius:6px;padding:2px 7px}' +
      '.smg-t-cumul{background:#EEEBFA;color:#5B4FA8}.smg-t-print{background:#EAF6F1;color:#2A6352}.smg-t-book{background:#FDF2E6;color:#9A5F1F}' +
      '.smg-title{flex:1;min-width:0;font-size:14px;font-weight:700;color:#3D3860;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.smg-score{flex-shrink:0;font-size:16px;font-weight:800;color:#3D3860}.smg-score small{font-size:12px;font-weight:600;color:#6B6690}' +
      '.smg-score.abs{font-size:13px;color:#B0497A}' +
      '.smg-sub{font-size:12px;color:#6B6690;margin-top:4px}' +
      '.smg-bar{height:5px;border-radius:99px;background:#F4F2FC;margin-top:8px;overflow:hidden}.smg-bar i{display:block;height:100%;border-radius:99px;background:#A89BEB}' +
      '.smg-wrong{font-size:12.5px;color:#B0497A;margin-top:6px;word-break:keep-all}' +
      '.smg-memo{font-size:12.5px;color:#3D3860;background:#F4F2FC;border-radius:10px;padding:7px 10px;margin-top:6px;white-space:pre-wrap;word-break:break-all}' +
      '.smg-empty{text-align:center;color:#6B6690;font-size:13px;padding:18px 8px}' +
      '.smg-more{width:100%;border:1px dashed #D9D3F0;background:#fff;color:#5B4FA8;border-radius:12px;padding:9px;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit}';
    document.head.appendChild(s);
  }

  function rowHtml(g) {
    var type = TYPES[g.type] ? g.type : 'cumul';
    var sc = num(g.score), tot = num(g.total);
    var right;
    if (g.absent) right = '<span class="smg-score abs">미응시</span>';
    else if (sc !== null) right = '<span class="smg-score">' + sc + (tot !== null ? ' <small>/ ' + tot + '</small>' : '') + '</span>';
    else right = '<span class="smg-score abs" style="color:#6B6690">확인 중</span>';
    var sub = [fmtDate(g.date)];
    if (g.range) sub.push(esc(g.range));
    var h = '<div class="smg-row"><div class="smg-top"><span class="smg-type smg-t-' + type + '">' + TYPES[type] + '</span>' +
      '<span class="smg-title">' + esc(g.title || '') + '</span>' + right + '</div>' +
      '<div class="smg-sub">' + sub.join(' · ') + '</div>';
    if (!g.absent && sc !== null && tot) {
      var pct = Math.max(0, Math.min(100, Math.round(sc / tot * 100)));
      h += '<div class="smg-bar"><i style="width:' + pct + '%"></i></div>';
    }
    if (!g.absent && g.wrong) h += '<div class="smg-wrong">틀린 문제: ' + esc(g.wrong) + '</div>';
    if (g.memo) h += '<div class="smg-memo">' + esc(g.memo) + '</div>';
    return h + '</div>';
  }

  // el 안에 종류 버튼 + 결과 목록을 그린다. data = smGrades/{sid} 값
  window.smRenderGrades = function (el, data, opts) {
    if (!el) return;
    ensureStyle();
    opts = opts || {};
    var state = el._smg || (el._smg = { type: 'all', limit: opts.limit || 10 });
    var arr = Object.keys(data || {}).map(function (k) { var g = data[k] || {}; g._id = k; return g; })
      .filter(function (g) { return g && g.title; })
      .sort(function (a, b) { return (b.date || '').localeCompare(a.date || '') || (b.at || 0) - (a.at || 0); });
    el._smgData = data;
    if (!arr.length) { el.innerHTML = '<div class="smg-empty">아직 올라온 채점 결과가 없어요</div>'; return; }
    var has = {};
    arr.forEach(function (g) { has[g.type] = 1; });
    var list = state.type === 'all' ? arr : arr.filter(function (g) { return g.type === state.type; });
    var h = '<div class="smg-chips">';
    [['all', '전체']].concat(Object.keys(TYPES).filter(function (t) { return has[t]; }).map(function (t) { return [t, TYPES[t]]; }))
      .forEach(function (c) { h += '<button type="button" class="smg-chip' + (state.type === c[0] ? ' on' : '') + '" data-t="' + c[0] + '">' + c[1] + '</button>'; });
    h += '</div>';
    h += list.slice(0, state.limit).map(rowHtml).join('') || '<div class="smg-empty">이 종류의 결과가 없어요</div>';
    if (list.length > state.limit) h += '<button type="button" class="smg-more">' + (list.length - state.limit) + '개 더 보기</button>';
    el.innerHTML = h;
    Array.prototype.forEach.call(el.querySelectorAll('.smg-chip'), function (b) {
      b.onclick = function () { state.type = b.getAttribute('data-t'); state.limit = opts.limit || 10; window.smRenderGrades(el, el._smgData, opts); };
    });
    var more = el.querySelector('.smg-more');
    if (more) more.onclick = function () { state.limit += 20; window.smRenderGrades(el, el._smgData, opts); };
  };

  // 학생 한 명의 결과를 실시간으로 받아 el에 그린다. 끊을 때 쓰는 함수를 돌려준다
  window.smWatchGrades = function (db, sid, el, opts) {
    if (!db || !sid || !el) return function () {};
    var ref = db.ref('smGrades/' + sid);
    var cb = ref.on('value', function (s) { window.smRenderGrades(el, s.val() || {}, opts); },
      function () { el.innerHTML = '<div class="smg-empty">채점 결과를 불러오지 못했어요</div>'; });
    return function () { ref.off('value', cb); };
  };
})();

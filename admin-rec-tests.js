/* admin-rec-tests.js — 관리자: 수업 기록(진도 적는 창)과 반 일괄 등록 창에 시험·숙제 결과 칸을 붙인다.
   저장 위치: smSessions/{학생 id}/{기록 id}/tests/{결과 id} = { type, title, total, score, wrong, absent, at }
   학생(학습 현황)·학부모(그날 기록)는 수업 기록을 이미 읽으므로 Firebase 규칙은 바꾸지 않는다.
   admin.html의 students, sessions, uid_와 sm-grades.js(SM_GRADE_TYPES, smParseWrong)를 쓴다. */
(function () {
  function T() { return window.SM_GRADE_TYPES || { cumul: '누적테스트', print: '숙제프린트', book: '교재 숙제' }; }
  function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function newKey() { return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function typeOpts(sel) {
    var t = T();
    return Object.keys(t).map(function (k) { return '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + t[k] + '</option>'; }).join('');
  }
  function numOrNull(s) { s = String(s == null ? '' : s).trim(); if (s === '') return null; var v = parseFloat(s); return isNaN(v) ? NaN : v; }

  // 한 줄(결과 1개)을 검사해 저장할 값으로. 빈 줄이면 null.
  function makeEntry(o, label) {
    var title = (o.title || '').trim();
    var w = window.smParseWrong(o.wrong);
    var score = numOrNull(o.score), total = numOrNull(o.total);
    if (!title && score === null && !w.text && !o.absent) return { entry: null };
    if (total !== null && (isNaN(total) || total <= 0)) return { err: label + '만점을 숫자로 적어 주세요' };
    if (score !== null && isNaN(score)) return { err: label + '점수를 숫자로 적어 주세요' };
    if (!o.absent && score === null && w.text && total) score = Math.max(0, total - w.count);
    if (!o.absent && score === null) return { err: label + '점수를 적거나, 만점과 틀린 번호를 적어 주세요' };
    if (!o.absent && total !== null && score > total) return { err: label + '점수가 만점보다 커요' };
    var e = { type: T()[o.type] ? o.type : 'cumul', title: title || T()[o.type] || '', at: o.at || Date.now() };
    if (total !== null) e.total = total;
    if (o.absent) e.absent = true; else { e.score = score; if (w.text) e.wrong = w.text; }
    return { entry: e };
  }

  function ensureStyle() {
    if (document.getElementById('rtStyle')) return;
    var s = document.createElement('style');
    s.id = 'rtStyle';
    s.textContent =
      '.rt-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;border:1.5px solid #EAE6F5;border-radius:12px;padding:8px;margin-bottom:6px}' +
      '.rt-row .inp{margin:0;padding:7px 8px;font-size:13px;border-radius:9px}' +
      '.rt-row select.inp{width:auto;flex:0 0 auto}' +
      '.rt-row .rt-title{flex:1 1 140px;min-width:120px}' +
      '.rt-row .rt-num{width:64px;flex:0 0 64px}' +
      '.rt-row .rt-wrong{flex:1 1 120px;min-width:100px}' +
      '.rt-view{flex:1 0 100%}.rt-view button{margin-top:0}' +
      '.rt-slash{color:#6E6C78;font-size:13px}' +
      '.rt-abs{display:flex;align-items:center;gap:4px;font-size:12px;color:#3D3860;font-weight:600;cursor:pointer}' +
      '.rt-abs input{width:15px;height:15px;accent-color:#C85F8A}' +
      '.rt-del{border:none;background:none;color:#B03468;font-size:15px;cursor:pointer;padding:2px 6px}' +
      '.rt-add{border:1.5px dashed #D9D3F0;background:#fff;color:#5B4FA8;border-radius:10px;padding:7px 12px;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit}' +
      '.rt-hint{font-size:12px;color:#5F5B85;margin:2px 0 8px;line-height:1.5}' +
      '.rt-tbl{width:100%;border-collapse:collapse;font-size:13px;margin-top:6px}' +
      '.rt-tbl th{font-size:12px;color:#5F5B85;font-weight:700;text-align:left;padding:5px 4px;border-bottom:1px solid #F2EFFC;white-space:nowrap}' +
      '.rt-tbl td{padding:4px;border-bottom:1px solid #F7F5FE;vertical-align:middle}' +
      '.rt-tbl .inp{margin:0;padding:6px 8px;font-size:13px;border-radius:9px}' +
      '.rt-tbl .rt-nm{font-weight:700;color:#3D3860;white-space:nowrap}' +
      '.rt-tbl tr.rt-off .rt-in{opacity:.35}' +
      '.rt-head{display:grid;grid-template-columns:auto 1fr 80px;gap:6px}' +
      '.rt-head .inp{margin:0}';
    document.head.appendChild(s);
  }

  /* ── 수업 기록 창 ── */
  function ensureRecSection() {
    if (document.getElementById('rtRows')) return;
    ensureStyle();
    var prog = document.getElementById('rmProg');
    if (!prog) return;
    var fg = document.createElement('div');
    fg.className = 'fg rt-fg';
    fg.innerHTML = '<label class="fl">시험·숙제 결과</label>' +
      '<div class="rt-hint">점수를 비우고 만점과 틀린 번호만 적으면 만점에서 틀린 개수를 빼서 저장해요. 학생 학습 현황과 학부모 화면의 그날 기록에 보여요.</div>' +
      '<div id="rtRows"></div>' +
      '<button type="button" class="rt-add" onclick="rtAddRow()">＋ 결과 추가</button>';
    prog.closest('.fg').insertAdjacentElement('afterend', fg);
  }

  window.rtAddRow = function (g, key) {
    ensureRecSection();
    g = g || {};
    var box = document.getElementById('rtRows');
    var row = document.createElement('div');
    row.className = 'rt-row';
    row.dataset.key = key || newKey();
    row.dataset.at = g.at || '';
    row._g = g;   // 창에 안 보이는 값(시험 코드·문항 수·진단지 연결)을 저장할 때 되살리려고
    row.innerHTML =
      '<select class="inp rt-type">' + typeOpts(g.type || 'cumul') + '</select>' +
      '<input class="inp rt-title" type="text" placeholder="이름·범위 (예: 누적 3회, 빅뱅 001~040)" value="' + esc(g.title || '') + '">' +
      '<input class="inp rt-num rt-score" type="number" min="0" step="any" placeholder="점수" value="' + esc(g.score != null ? g.score : '') + '">' +
      '<span class="rt-slash">/</span>' +
      '<input class="inp rt-num rt-total" type="number" min="1" step="any" placeholder="만점" value="' + esc(g.total != null ? g.total : '') + '">' +
      '<input class="inp rt-wrong" type="text" placeholder="틀린 번호 (예: 3, 7, 12)" value="' + esc(g.wrong || '') + '">' +
      '<label class="rt-abs"><input type="checkbox" class="rt-absent"' + (g.absent ? ' checked' : '') + '>미응시</label>' +
      '<button type="button" class="rt-del" title="이 결과 빼기">✕</button>';
    // 저장된 결과면 진단지·원본 단추 (sm-diag.js, sm-book.js, sm-scan-orig.js)
    var view = !key || g.absent ? '' : g.dk && window.smDiagBtn ? smDiagBtn(g.dk) : g.type === 'book' && window.smBookBtn ? smBookBtn(g, document.getElementById('rmDate').value) : '';
    if (view) { var v = document.createElement('div'); v.className = 'rt-view'; v.innerHTML = view; row.appendChild(v); }
    row.querySelector('.rt-del').onclick = function () { row.remove(); };
    box.appendChild(row);
    if (!g.type && !g.title) row.querySelector('.rt-title').focus();
  };

  // 수업 기록 창을 열 때 호출: 그 기록의 결과로 채운다
  window.rtFill = function (tests) {
    ensureRecSection();
    var box = document.getElementById('rtRows');
    if (!box) return;
    box.innerHTML = '';
    Object.keys(tests && typeof tests === 'object' ? tests : {})
      .map(function (k) { return [k, tests[k]]; })
      .filter(function (e) { return e[1] && typeof e[1] === 'object'; })
      .sort(function (a, b) { return (a[1].at || 0) - (b[1].at || 0); })
      .forEach(function (e) { window.rtAddRow(e[1], e[0]); });
  };

  // 저장할 때 호출: { tests: {...} | null } 또는 { err }
  window.rtCollect = function () {
    var rows = document.querySelectorAll('#rtRows .rt-row');
    var out = {}, n = 0;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var res = makeEntry({
        type: r.querySelector('.rt-type').value,
        title: r.querySelector('.rt-title').value,
        score: r.querySelector('.rt-score').value,
        total: r.querySelector('.rt-total').value,
        wrong: r.querySelector('.rt-wrong').value,
        absent: r.querySelector('.rt-absent').checked,
        at: +r.dataset.at || (Date.now() + i)
      }, '시험·숙제 결과 ' + (i + 1) + '번째 줄: ');
      if (res.err) return { err: res.err };
      if (res.entry) {
        ['code', 'n', 'dk', 'su', 'sa'].forEach(function (k) { if (r._g && r._g[k] != null) res.entry[k] = r._g[k]; });
        // 배점 점수·맞은 개수는 이 창에서 점수나 틀린 번호를 고치지 않았을 때만 그대로 둔다
        if (r._g && ['type', 'score', 'total', 'wrong'].every(function (k) { return String(res.entry[k] == null ? '' : res.entry[k]) === String(r._g[k] == null ? '' : r._g[k]); }))
          ['pt', 'pf', 'ok'].forEach(function (k) { if (r._g[k] != null) res.entry[k] = r._g[k]; });
        out[r.dataset.key] = res.entry; n++;
      }
    }
    return { tests: n ? out : null };
  };

  /* ── 반 일괄 등록 창 ── */
  function ensureBulkSection() {
    if (document.getElementById('bmTestBox')) return;
    ensureStyle();
    var prog = document.getElementById('bmProg');
    if (!prog) return;
    var fg = document.createElement('div');
    fg.className = 'fg';
    fg.innerHTML = '<label class="fl">시험·숙제 결과 (선택)</label>' +
      '<button type="button" class="rt-add" id="bmTestOpen" onclick="bmTestToggle(true)">＋ 반 전체 결과 같이 넣기</button>' +
      '<div id="bmTestBox" style="display:none">' +
      '<div class="rt-head"><select class="inp" id="bmTType">' + typeOpts('cumul') + '</select>' +
      '<input class="inp" id="bmTTitle" type="text" placeholder="이름·범위 (예: 누적 3회)">' +
      '<input class="inp" id="bmTTotal" type="number" min="1" step="any" placeholder="만점"></div>' +
      '<div class="rt-hint">점수를 비우고 틀린 번호만 적으면 만점에서 틀린 개수를 빼요. 빈 줄은 저장하지 않아요. Enter는 아래 칸으로 갑니다.</div>' +
      '<div id="bmTTbl"></div>' +
      '<button type="button" class="rt-add" style="margin-top:6px" onclick="bmTestToggle(false)">결과 넣지 않기</button></div>';
    prog.closest('.fg').insertAdjacentElement('afterend', fg);
  }
  window.bmTestToggle = function (on) {
    ensureBulkSection();
    document.getElementById('bmTestBox').style.display = on ? '' : 'none';
    document.getElementById('bmTestOpen').style.display = on ? 'none' : '';
    if (on) { var t = document.getElementById('bmTTitle'); if (t) t.focus(); }
  };
  // 반을 고를 때마다 학생 표를 다시 그린다 (적던 값은 같은 학생이면 유지)
  window.bmTestRender = function (cls) {
    ensureBulkSection();
    var box = document.getElementById('bmTTbl');
    if (!box) return;
    var keep = {};
    box.querySelectorAll('tr[data-sid]').forEach(function (tr) {
      keep[tr.dataset.sid] = [tr.querySelector('.rt-s').value, tr.querySelector('.rt-w').value, tr.querySelector('.rt-a').checked];
    });
    var ids = Object.keys(students || {}).filter(function (id) { return students[id] && (students[id].cls || '미지정') === cls; })
      .sort(function (a, b) { return (students[a].name || '').localeCompare(students[b].name || '', 'ko'); });
    if (!ids.length) { box.innerHTML = '<div class="rt-hint">이 반에 학생이 없어요</div>'; return; }
    box.innerHTML = '<table class="rt-tbl"><thead><tr><th>학생</th><th>점수</th><th>틀린 번호</th><th>미응시</th></tr></thead><tbody>' +
      ids.map(function (id, i) {
        var k = keep[id] || ['', '', false];
        return '<tr data-sid="' + esc(id) + '"' + (k[2] ? ' class="rt-off"' : '') + '><td class="rt-nm">' + esc(students[id].name || '?') + '</td>' +
          '<td><input class="inp rt-in rt-s" data-c="0" data-r="' + i + '" type="number" min="0" step="any" style="width:70px" value="' + esc(k[0]) + '"></td>' +
          '<td><input class="inp rt-in rt-w" data-c="1" data-r="' + i + '" type="text" placeholder="예: 3, 7" value="' + esc(k[1]) + '"></td>' +
          '<td><input type="checkbox" class="rt-a"' + (k[2] ? ' checked' : '') + ' style="width:16px;height:16px;accent-color:#C85F8A"></td></tr>';
      }).join('') + '</tbody></table>';
    box.querySelectorAll('input.rt-in').forEach(function (inp) {
      inp.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' || e.isComposing) return;
        e.preventDefault();
        var nx = box.querySelector('input[data-c="' + inp.dataset.c + '"][data-r="' + (+inp.dataset.r + 1) + '"]');
        if (nx) nx.focus();
      });
    });
    box.querySelectorAll('.rt-a').forEach(function (c) {
      c.addEventListener('change', function () { c.closest('tr').classList.toggle('rt-off', c.checked); });
    });
  };
  window.bmTestReset = function () {
    ensureBulkSection();
    ['bmTTitle', 'bmTTotal'].forEach(function (id) { document.getElementById(id).value = ''; });
    document.getElementById('bmTType').value = 'cumul';
    document.getElementById('bmTTbl').innerHTML = '';
    window.bmTestToggle(false);
  };
  // 저장할 때 호출: { key, map: {학생 id: 결과} } 또는 { err }. 결과를 안 넣으면 map이 비어 있다.
  window.bmTestCollect = function () {
    var box = document.getElementById('bmTestBox');
    if (!box || box.style.display === 'none') return { key: null, map: {} };
    var type = document.getElementById('bmTType').value;
    var title = document.getElementById('bmTTitle').value;
    var total = document.getElementById('bmTTotal').value;
    var map = {}, at = Date.now(), n = 0;
    var rows = box.querySelectorAll('tr[data-sid]');
    for (var i = 0; i < rows.length; i++) {
      var tr = rows[i], sid = tr.dataset.sid;
      var s = tr.querySelector('.rt-s').value, w = tr.querySelector('.rt-w').value, a = tr.querySelector('.rt-a').checked;
      if (!String(s).trim() && !String(w).trim() && !a) continue;
      var res = makeEntry({ type: type, title: title, score: s, total: total, wrong: w, absent: a, at: at },
        ((students[sid] || {}).name || '?') + ': ');
      if (res.err) return { err: res.err };
      if (res.entry) { map[sid] = res.entry; n++; }
    }
    if (n && !String(title).trim()) return { err: '시험·숙제 결과의 이름을 적어 주세요' };
    return { key: n ? newKey() : null, map: map };
  };
})();

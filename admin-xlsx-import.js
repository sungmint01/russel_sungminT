/* admin-xlsx-import.js — 관리자: 채점 결과 엑셀(.xlsx)·CSV를 불러와 수업 기록의 시험·숙제 결과로 넣는다.
   저장 위치는 수업 기록 창과 같다: smSessions/{학생 id}/{기록 id}/tests/{결과 id} = { type, title, total, score, wrong, absent, at }
   - 파일은 브라우저에서만 읽고 어디에도 올리지 않는다 (외부 라이브러리 없이 압축만 풀어 읽음).
   - 학생 이름(+반)이 딱 한 명과 맞는 줄만 바로 저장 대상. 아니면 '확인 필요'로 두고 직접 고르게 한다.
   - 같은 날짜·같은 종류·같은 이름의 결과가 이미 있으면 덮어쓰기를 체크한 줄만 바꾼다.
   admin.html의 db, students, mode, uid_, SM_PANELS, smShowPanel, renderSidebar, closeSidebar, toast와
   sm-grades.js(SM_GRADE_TYPES, smParseWrong)를 쓴다. 양식 파일: result_template.xlsx
   진단지: '문항 수' 칸이 있는 줄은 원인·잘한 점·약한 점과 함께 smDiag/{학생 id}/{결과 id}에 진단지로도 저장한다.
     5요소·반 평균은 sm-diag.js(SM_DIAG.computeGroup)로 같은 날·종류·시험·반끼리 묶어 계산한다.
     시험 결과에는 code(시험 코드)·n(문항 수)·dk(진단지 id)가 더 붙는다. */
(function () {
  var TYPE_ALIAS = {
    '교재숙제': 'book', '교재': 'book', 'book': 'book',
    '누적테스트': 'cumul', '누테': 'cumul', '누적': 'cumul', 'cumul': 'cumul',
    '숙제프린트': 'print', '프린트': 'print', 'print': 'print'
  };
  var HEAD_ALIAS = {
    '날짜': 'date', '일자': 'date',
    '반': 'cls',
    '학생이름': 'name', '이름': 'name', '학생': 'name', '학생명': 'name',
    '종류': 'type', '구분': 'type',
    '이름범위': 'title', '시험이름': 'title', '제목': 'title', '범위': 'title', '시험숙제이름': 'title',
    '점수': 'score',
    '만점': 'total', '총점': 'total',
    '틀린번호': 'wrong', '틀린문제': 'wrong', '오답': 'wrong', '오답번호': 'wrong',
    '미응시': 'absent', '결시': 'absent',
    // 진단지용 (있으면 학생별 진단지를 만든다. sm-diag.js)
    '시험코드': 'code', '코드': 'code',
    '문항수': 'n', '문항': 'n', '문제수': 'n',
    '원인': 'causes', '틀린원인': 'causes', '오답원인': 'causes', '원인분류': 'causes',
    '잘한점': 'good', '강점': 'good',
    '약한점': 'weak', '보완할점': 'weak', '보완점': 'weak', '약점': 'weak',
    '난이도': 'diff',
    '문항피드백': 'fb', '풀이피드백': 'fb', '피드백': 'fb',
    '배점점수': 'pt', '배점만점': 'pf', '맞은개수': 'ok', '부분점수': 'part'   // 점수와 맞은 개수를 함께 보이게 (sm-grades.js 의 smScore)
  };
  var ABSENT_YES = ['.', 'o', '○', '●', 'v', '✓', '✔', 'y', 'yes', '예', '미응시', '결시', 'true', '1'];

  function T() { return window.SM_GRADE_TYPES || { cumul: '누적테스트', print: '숙제프린트', book: '교재 숙제' }; }
  function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function squash(s) { return String(s == null ? '' : s).replace(/[\s·.\/_\-()]+/g, ''); }
  function nospace(s) { return String(s == null ? '' : s).replace(/\s+/g, ''); }
  function newKey(i) { return 't' + Date.now().toString(36) + (i || 0).toString(36) + Math.random().toString(36).slice(2, 6); }
  function pad(n) { return String(n).padStart(2, '0'); }

  /* ── 파일 읽기: .xlsx (zip) ── */
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  async function inflateRaw(u8) {
    if (typeof DecompressionStream === 'undefined') throw new Error('이 브라우저는 엑셀 파일을 못 읽어요. 크롬·엣지 최신 버전에서 열어 주세요');
    var s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function unzip(buf) {
    var b = new Uint8Array(buf), eo = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) { if (u32(b, i) === 0x06054b50) { eo = i; break; } }
    if (eo < 0) throw new Error('엑셀(.xlsx) 파일이 아니에요');
    var n = u16(b, eo + 10), p = u32(b, eo + 16), files = {}, dec = new TextDecoder();
    for (var k = 0; k < n; k++) {
      if (u32(b, p) !== 0x02014b50) throw new Error('엑셀 파일이 깨져 있어요');
      var method = u16(b, p + 10), csize = u32(b, p + 20), nl = u16(b, p + 28), el = u16(b, p + 30), cl = u16(b, p + 32), lo = u32(b, p + 42);
      var name = dec.decode(b.subarray(p + 46, p + 46 + nl));
      files[name] = { method: method, csize: csize, lo: lo };
      p += 46 + nl + el + cl;
    }
    return {
      has: function (nm) { return !!files[nm]; },
      read: async function (nm) {
        var f = files[nm];
        if (!f) return null;
        var start = f.lo + 30 + u16(b, f.lo + 26) + u16(b, f.lo + 28);
        var data = b.subarray(start, start + f.csize);
        if (f.method === 0) return dec.decode(data);
        if (f.method === 8) return dec.decode(await inflateRaw(data));
        throw new Error('지원하지 않는 압축 방식이에요');
      }
    };
  }
  function xml(s) { return new DOMParser().parseFromString(s, 'application/xml'); }
  function tags(node, name) { return Array.prototype.slice.call(node.getElementsByTagNameNS('*', name)); }
  function attr(el, name) { return el.getAttribute(name); }
  function relAttr(el) {
    for (var i = 0; i < el.attributes.length; i++) { var a = el.attributes[i]; if (a.localName === 'id' && a.prefix) return a.value; }
    return el.getAttribute('r:id');
  }
  function siText(si) {
    // 일본어·한자 읽기(rPh) 안의 글자는 빼고 <t>만 이어 붙인다
    return tags(si, 't').filter(function (t) { var p = t.parentNode; return !(p && p.localName === 'rPh'); })
      .map(function (t) { return t.textContent; }).join('');
  }
  function colIndex(ref) {
    var m = /^([A-Z]+)/.exec(ref || ''), n = 0;
    if (!m) return -1;
    for (var i = 0; i < m[1].length; i++) n = n * 26 + (m[1].charCodeAt(i) - 64);
    return n - 1;
  }
  async function readXlsx(buf) {
    var z = await unzip(buf);
    var wb = xml(await z.read('xl/workbook.xml') || '');
    var sheets = tags(wb, 'sheet');
    if (!sheets.length) throw new Error('엑셀 파일에 시트가 없어요');
    var pick = sheets.filter(function (s) { return nospace(attr(s, 'name')) === '결과입력'; })[0] || sheets[0];
    var rid = relAttr(pick), target = 'xl/worksheets/sheet1.xml';
    var rels = await z.read('xl/_rels/workbook.xml.rels');
    if (rels && rid) {
      tags(xml(rels), 'Relationship').forEach(function (r) {
        if (attr(r, 'Id') === rid) {
          var t = attr(r, 'Target') || '';
          target = t.charAt(0) === '/' ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
        }
      });
    }
    var ss = [], sst = await z.read('xl/sharedStrings.xml');
    if (sst) ss = tags(xml(sst), 'si').map(siText);
    var sx = await z.read(target);
    if (!sx) throw new Error('결과 시트를 못 찾았어요');
    var rows = [];
    tags(xml(sx), 'row').forEach(function (r) {
      var ri = parseInt(attr(r, 'r'), 10) - 1;
      if (isNaN(ri)) ri = rows.length;
      var arr = [], ci = 0;
      tags(r, 'c').forEach(function (c) {
        var idx = colIndex(attr(c, 'r'));
        if (idx < 0) idx = ci;
        ci = idx + 1;
        var t = attr(c, 't'), v = tags(c, 'v')[0], val = '';
        if (t === 's') val = v ? (ss[parseInt(v.textContent, 10)] || '') : '';
        else if (t === 'inlineStr') { var is = tags(c, 'is')[0]; val = is ? siText(is) : ''; }
        else if (t === 'b') val = v ? v.textContent === '1' : '';
        else if (t === 'str' || t === 'e') val = v ? v.textContent : '';
        else val = v ? (v.textContent === '' ? '' : +v.textContent) : '';
        arr[idx] = val;
      });
      for (var j = 0; j < arr.length; j++) if (arr[j] === undefined) arr[j] = '';
      rows[ri] = arr;
    });
    for (var k = 0; k < rows.length; k++) if (!rows[k]) rows[k] = [];
    return rows;
  }

  /* ── 파일 읽기: .csv ── */
  function decodeText(buf) {
    var b = new Uint8Array(buf);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^﻿/, ''); }
    catch (e) { return new TextDecoder('euc-kr').decode(b); } // 엑셀에서 'CSV(쉼표로 분리)'로 저장한 한글
  }
  function readCsv(text) {
    var rows = [], row = [], cur = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cur); rows.push(row); row = []; cur = '';
      } else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }

  /* ── 한 줄 해석 ── */
  function parseDate(v) {
    var y, m, d;
    if (typeof v === 'number') {
      if (v < 20000 || v > 80000) return null;
      var dt = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
      y = dt.getUTCFullYear(); m = dt.getUTCMonth() + 1; d = dt.getUTCDate();
    } else {
      var s = String(v || '').trim(), mm;
      if (!s) return null;
      if ((mm = /^(\d{4})\s*[-.\/년]\s*(\d{1,2})\s*[-.\/월]\s*(\d{1,2})\s*일?/.exec(s))) { y = +mm[1]; m = +mm[2]; d = +mm[3]; }
      else if ((mm = /^(\d{2})[-.\/](\d{1,2})[-.\/](\d{1,2})$/.exec(s))) { y = 2000 + +mm[1]; m = +mm[2]; d = +mm[3]; }
      else if ((mm = /^(\d{1,2})\s*[-.\/월]\s*(\d{1,2})\s*일?$/.exec(s))) {
        var now = new Date(Date.now() + 9 * 3600000); // 한국 시간 기준 올해
        y = now.getUTCFullYear(); m = +mm[1]; d = +mm[2];
      } else return null;
    }
    var chk = new Date(Date.UTC(y, m - 1, d));
    if (chk.getUTCFullYear() !== y || chk.getUTCMonth() !== m - 1 || chk.getUTCDate() !== d) return null;
    return y + '-' + pad(m) + '-' + pad(d);
  }
  function parseNum(v) {
    if (v === '' || v == null) return null;
    if (typeof v === 'number') return v;
    var s = String(v).replace(/점$/, '').replace(/,/g, '').trim();
    if (s === '') return null;
    var n = Number(s);
    return isNaN(n) ? NaN : n;
  }
  function isAbsent(v) {
    if (v === true) return true;
    var s = String(v == null ? '' : v).trim().toLowerCase();
    return !!s && ABSENT_YES.indexOf(s) >= 0;
  }

  // 표의 줄들 → 항목 목록 { line, date, cls, name, type, title, entry, err }
  function parseRows(rows) {
    var hi = -1, map = {};
    for (var i = 0; i < Math.min(rows.length, 15); i++) {
      var m = {};
      (rows[i] || []).forEach(function (c, j) { var k = HEAD_ALIAS[squash(c)]; if (k && m[k] == null) m[k] = j; });
      if (m.name != null && (m.type != null || m.score != null || m.wrong != null)) { hi = i; map = m; break; }
    }
    if (hi < 0) throw new Error('첫 줄에서 "학생 이름"·"종류" 같은 제목 칸을 못 찾았어요. 양식 파일을 써 주세요');
    var out = [];
    for (var r = hi + 1; r < rows.length; r++) {
      var row = rows[r] || [];
      var g = function (k) { return map[k] == null ? '' : row[map[k]]; };
      var cells = ['date', 'cls', 'name', 'type', 'title', 'score', 'total', 'wrong', 'absent', 'code', 'n', 'causes', 'good', 'weak'].map(g);
      if (!cells.some(function (c) { return c !== '' && c != null && String(c).trim() !== ''; })) continue;
      var it = { line: r + 1, rawDate: g('date'), cls: String(g('cls') || '').trim(), name: String(g('name') || '').trim(), sid: null };
      var errs = [];
      it.date = parseDate(g('date'));
      if (!it.date) errs.push('날짜');
      if (!it.name) errs.push('학생 이름');
      var tRaw = nospace(g('type'));
      it.type = TYPE_ALIAS[tRaw] || TYPE_ALIAS[tRaw.toLowerCase()] || null;
      if (!it.type) errs.push('종류');
      var title = String(g('title') == null ? '' : g('title')).trim();
      it.title = title || (it.type ? T()[it.type] : '');
      // 점수 칸(또는 미응시 칸)에 "." 하나만 적으면 미응시
      var dotScore = String(g('score') == null ? '' : g('score')).trim() === '.';
      var absent = dotScore || isAbsent(g('absent'));
      var score = dotScore ? null : parseNum(g('score')), total = parseNum(g('total'));
      var w = window.smParseWrong(g('wrong') === '' ? '' : String(g('wrong')));
      if (total !== null && (isNaN(total) || total <= 0)) errs.push('만점');
      if (score !== null && isNaN(score)) errs.push('점수');
      if (errs.length) { it.err = errs.join('·') + ' 칸을 확인해 주세요'; out.push(it); continue; }
      if (!absent && score === null && w.text && total) score = Math.max(0, total - w.count);
      if (!absent && score === null) { it.err = '점수, 또는 만점과 틀린 번호를 적어 주세요'; out.push(it); continue; }
      if (!absent && total !== null && score > total) { it.err = '점수가 만점보다 커요'; out.push(it); continue; }
      var e = { type: it.type, title: it.title };
      if (total !== null) e.total = total;
      if (absent) e.absent = true; else { e.score = score; if (w.text) e.wrong = w.text; }
      var code = String(g('code') == null ? '' : g('code')).trim().slice(0, 60);
      if (code) e.code = code;
      if (!absent) ['pt', 'pf', 'ok'].forEach(function (k) { var v = parseNum(g(k)); if (v !== null && v >= 0) e[k] = v; });
      // 진단지: 문항 수가 있으면 만든다
      var nRaw = parseNum(g('n'));
      if (nRaw !== null) {
        if (isNaN(nRaw) || nRaw < 1 || nRaw > 200 || Math.round(nRaw) !== nRaw) { it.err = '문항 수 칸을 확인해 주세요 (1~200)'; out.push(it); continue; }
        e.n = nRaw;
        var wl = window.SM_DIAG ? SM_DIAG.expandNums(w.text) : [];
        var over = wl.filter(function (q) { return q > nRaw; });
        if (!absent && over.length) { it.err = '틀린 번호 ' + over.join(', ') + '이(가) 문항 수(' + nRaw + ')보다 커요'; out.push(it); continue; }
        if (!absent && window.SM_DIAG) {
          it.dg = {
            n: nRaw, wrongList: wl,
            causesRaw: String(g('causes') == null ? '' : g('causes')).trim(),
            good: String(g('good') == null ? '' : g('good')).trim().slice(0, 300),
            weak: String(g('weak') == null ? '' : g('weak')).trim().slice(0, 300),
            diff: SM_DIAG.parseDiff(g('diff')),
            part: String(g('part') == null ? '' : g('part')).trim(),
            fb: SM_DIAG.parseFb ? SM_DIAG.parseFb(g('fb')) : {}
          };
          dgParse(it);
        }
      }
      it.entry = e;
      out.push(it);
    }
    return out;
  }

  // 원인 칸 해석 + 확인할 점 (원인 없는 틀린 문항, 틀린 번호에 없는 원인, 못 읽은 글)
  function dgParse(it) {
    var d = it.dg, pc = SM_DIAG.parseCauses(d.causesRaw), map = {};
    var extra = [];
    Object.keys(pc.map).forEach(function (q) { if (d.wrongList.indexOf(+q) >= 0) map[q] = pc.map[q]; else extra.push(q); });
    d.causes = map;
    d.missing = d.wrongList.filter(function (q) { return !map[q]; });
    d.warn = [];
    if (d.missing.length) d.warn.push('원인 없는 틀린 문항: ' + d.missing.join(', '));
    if (extra.length) d.warn.push('틀린 번호에 없는 원인(무시): ' + extra.join(', '));
    var odd = Object.keys(d.fb || {}).filter(function (q) { return d.wrongList.indexOf(+q) < 0 && d.fb[q].c !== 'ok'; });
    if (odd.length) d.warn.push('답은 맞았지만 풀이를 봐야 할 문항: ' + odd.join(', ') + ' (점수는 그대로 두었어요)');
    if (pc.bad.length) d.warn.push('못 읽은 원인: ' + pc.bad.join(', ') + ' (개념·읽기·전략·연산·완주 중 하나로)');
  }

  /* ── 학생 맞추기 ── */
  function stuList() {
    return Object.entries((typeof students !== 'undefined' && students) || {}).filter(function (e) { return e[1] && typeof e[1] === 'object'; });
  }
  function matchStudent(it) {
    var all = stuList();
    var byName = all.filter(function (e) { return nospace(e[1].name) === nospace(it.name); });
    var pool = byName;
    if (it.cls) {
      var byCls = byName.filter(function (e) { return nospace(e[1].cls || '미지정') === nospace(it.cls); });
      if (byCls.length === 1) return { sid: byCls[0][0] };
      if (byCls.length > 1) return { why: '같은 반에 같은 이름이 ' + byCls.length + '명', cands: byCls.map(function (e) { return e[0]; }) };
      if (byName.length) return { why: '반이 달라요', cands: byName.map(function (e) { return e[0]; }) };
    } else {
      if (byName.length === 1) return { sid: byName[0][0] };
      if (byName.length > 1) return { why: '같은 이름이 ' + byName.length + '명', cands: byName.map(function (e) { return e[0]; }) };
    }
    return { why: '등록된 학생 중에 없어요', cands: [] };
  }

  /* ── 이미 들어간 결과 찾기 ── */
  var _ses = {}; // sid → 그 학생 수업 기록 전체 (불러올 때 새로 읽음)
  async function loadSessions(sid, fresh) {
    if (!fresh && _ses[sid]) return _ses[sid];
    var snap = await db.ref('smSessions/' + sid).get();
    _ses[sid] = snap.val() || {};
    return _ses[sid];
  }
  function sameTitle(a, b) { return nospace(a) === nospace(b); }
  function findExisting(sesMap, date, type, title) {
    var ks = Object.keys(sesMap || {});
    for (var i = 0; i < ks.length; i++) {
      var r = sesMap[ks[i]];
      if (!r || r.date !== date || !r.tests || typeof r.tests !== 'object') continue;
      var tk = Object.keys(r.tests);
      for (var j = 0; j < tk.length; j++) {
        var t = r.tests[tk[j]];
        if (t && t.type === type && sameTitle(t.title, title)) return { rid: ks[i], key: tk[j], t: t };
      }
    }
    return null;
  }
  // 스캔 채점 줄이 이미 들어 있나: 'same' 바로 이 채점, 'newer' 더 나중에 올린 스캔, '' 이전 기록 (t.su 올린 시각, t.sa 채점 끝난 시각)
  function scanSeen(it) {
    var t = it.ex && it.ex.t;
    if (!it.jid || !t || !t.su) return '';
    // 점수는 들어갔는데 진단지가 저장되지 않았으면 아직 덜 들어간 것
    if (it.dg && _diagAll && !((_diagAll[it.sid] || {})[t.dk])) return '';
    return t.su > it.jup ? 'newer' : t.su === it.jup && t.sa === it.jat ? 'same' : '';
  }
  // 이미 넣은 채점을 다시 열면 엑셀이 아니라 지금 저장된 진단지 글을 보여 준다 (고친 것이 되돌아가지 않게)
  // Firebase는 번호가 작은 것만 있으면 [null, 'con', …] 같은 배열로 돌려준다. 빈 칸을 뺀다
  function noNull(o) { var r = {}; Object.keys(o || {}).forEach(function (k) { if (o[k] != null) r[k] = o[k]; }); return r; }
  function fromSaved(it) {
    var r = it.dg && ((_diagAll || {})[it.sid] || {})[it.ex.t.dk];
    if (!r || it.pre) return;
    it.pre = true;
    it.dg.causesRaw = SM_DIAG.causesText(noNull(r.causes)); it.dg.good = r.good || ''; it.dg.weak = r.weak || '';
    it.dg.fb = noNull(JSON.parse(JSON.stringify(r.fb || {})));
    dgParse(it);
  }
  function dupKey(it) { return it.sid + '|' + it.date + '|' + it.type + '|' + nospace(it.title); }

  /* ── 진단지: 5요소·반 평균 ── */
  var _diagErr = false;
  var _diagAll = null; // 이미 저장된 진단지 전체 (불러올 때 한 번 읽음)
  async function loadDiagAll() {
    if (_diagAll) return _diagAll;
    try { var snap = await db.ref('smDiag').get(); _diagAll = snap.val() || {}; }
    catch (e) { console.error('smDiag read', e); _diagAll = {}; _diagErr = true; }
    return _diagAll;
  }
  function stuCls(sid) { var s = ((typeof students !== 'undefined' && students) || {})[sid] || {}; return s.cls || '미지정'; }
  function groupKey(date, type, code, title, cls) { return [date, type, nospace(code || title), nospace(cls)].join('|'); }
  function itemGk(it) { return groupKey(it.date, it.type, it.entry && it.entry.code, it.title, stuCls(it.sid)); }
  var _groups = {};
  function computeDiag() {
    if (!window.SM_DIAG) return;
    _groups = {};
    var inFile = {};
    _items.forEach(function (it) {
      it.dgr = null;
      if (!it.dg || it.err || !it.sid || it.state === 'dupfile') return;
      var gk = itemGk(it), G = _groups[gk] = _groups[gk] || { members: [], items: [], old: [] };
      G.items.push(it);
      G.members.push({ id: 'f' + _items.indexOf(it), n: it.dg.n, wrong: it.dg.wrongList, causes: it.dg.causes, diff: it.dg.diff, score: it.entry.score });
      inFile[gk + '#' + it.sid] = 1;
    });
    // 같은 시험의 이미 저장된 진단지(다른 날 따로 올린 학생 등)도 반 평균에 넣는다
    Object.keys(_diagAll || {}).forEach(function (sid) {
      var recs = _diagAll[sid] || {};
      Object.keys(recs).forEach(function (dk) {
        var r = recs[dk];
        if (!r || !r.n) return;
        var gk = groupKey(r.date, r.type, r.code, r.title, r.cls || stuCls(sid));
        var G = _groups[gk];
        if (!G) return;
        if (inFile[gk + '#' + sid]) { G.old.push({ sid: sid, dk: dk, replaced: true }); return; }
        G.old.push({ sid: sid, dk: dk, rec: r });
        G.members.push({ id: 'o' + sid + '/' + dk, n: +r.n, wrong: SM_DIAG.expandNums(r.wrong), causes: r.causes || {}, diff: r.diff || {}, score: r.score });
      });
    });
    Object.keys(_groups).forEach(function (gk) {
      var G = _groups[gk], res = SM_DIAG.computeGroup(G.members);
      G.res = res;
      G.stat = { k: res.k, avg: res.avg, six: res.six, rate: res.rate.slice(1).map(function (p) { return Math.round(p * 100); }).join(',') };
      G.items.forEach(function (it) { it.dgr = { six: res.per['f' + _items.indexOf(it)], stat: G.stat, gk: gk }; });
    });
  }
  // 이전 회차: 같은 학생의 수업 기록에서 같은 종류(누적테스트·숙제프린트·교재 숙제), 이번보다 앞 날짜, 점수가 있는 가장 최근 결과.
  // 둘 다 시험 코드가 있으면 숫자를 뺀 앞부분(예: 누테)이 같은 것만 본다.
  function codeHead(c) { return nospace(c).replace(/[0-9]+/g, ''); }
  function prevResult(sid, it) {
    var ses = _ses[sid] || {}, code = it.entry && it.entry.code, best = null;
    Object.keys(ses).forEach(function (rk) {
      var r = ses[rk];
      if (!r || !r.date || r.date >= it.date || !r.tests || typeof r.tests !== 'object') return;
      Object.keys(r.tests).forEach(function (tk) {
        var t = r.tests[tk];
        if (!t || t.type !== it.type || t.absent || t.score == null || t.score === '') return;
        if (code && t.code && codeHead(code) !== codeHead(t.code)) return;
        if (!best || r.date > best.date || (r.date === best.date && (t.at || 0) > (best.at || 0))) best = { date: r.date, at: t.at || 0, score: t.score, total: t.total, title: t.title };
      });
    });
    if (!best) return null;
    var o = { date: best.date, score: best.score };
    if (best.total != null && best.total !== '') o.total = best.total;
    if (best.title) o.title = best.title;
    return o;
  }
  function diagRecord(it, dk) {
    var e = it.entry || {}, d = it.dg || {}, r = it.dgr || {};
    var rec = {
      date: it.date, type: it.type, title: it.title, cls: stuCls(it.sid), name: (((typeof students !== 'undefined' && students) || {})[it.sid] || {}).name || it.name,
      n: d.n, score: e.score, causes: d.causes || {}, six: r.six || {}, stat: r.stat || {}, at: Date.now()
    };
    if (e.code) rec.code = e.code;
    if (e.total != null) rec.total = e.total;
    ['pt', 'pf', 'ok'].forEach(function (k) { if (e[k] != null) rec[k] = e[k]; });
    if (e.wrong) rec.wrong = e.wrong;
    if (d.good) rec.good = d.good;
    if (d.weak) rec.weak = d.weak;
    if (d.diff && Object.keys(d.diff).length) rec.diff = d.diff;
    // 서술형 부분점수: '17:8/9, 19:5/11' → 지금도 틀린 번호로 남아 있는 것만
    String(d.part || '').split(',').forEach(function (x) { var m = /^\s*(\d+):(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)\s*$/.exec(x); if (m && (d.wrongList || []).indexOf(+m[1]) >= 0) (rec.part = rec.part || {})[m[1]] = { g: +m[2], p: +m[3] }; });
    Object.keys(d.fb || {}).forEach(function (q) { var f = d.fb[q]; if (f.t && q <= d.n) (rec.fb = rec.fb || {})[q] = { c: f.c, t: f.t }; });
    if (dk) rec.dk = dk;
    var pv = it.sid ? prevResult(it.sid, it) : null;
    if (pv) rec.prev = pv;
    return rec;
  }
  function sixLine(six) {
    if (!six) return '';
    return SM_DIAG.EL.map(function (e) { return e.s + ' ' + (six[e.k] == null ? '–' : six[e.k]); }).join(' · ');
  }

  /* ── 상태 계산 ── */
  var _items = [];
  async function resolveAll() {
    var need = {};
    _items.forEach(function (it) {
      if (it.err) { it.state = 'err'; return; }
      if (it.fix) it.sid = it.fix;   // 스캔 채점에서 바로 온 줄: 학생이 이미 정해져 있음
      else if (!it.picked) {
        var m = matchStudent(it);
        it.sid = m.sid || null; it.why = m.why || ''; it.cands = m.cands || [];
      }
      if (it.sid) need[it.sid] = 1;
    });
    await Promise.all(Object.keys(need).map(function (sid) { return loadSessions(sid); }));
    if (_items.some(function (it) { return it.dg; })) await loadDiagAll();
    var seen = {};
    _items.forEach(function (it) {
      if (it.err) return;
      if (!it.sid) { it.state = 'pick'; it.on = false; return; }
      var k = dupKey(it);
      it.ex = findExisting(_ses[it.sid], it.date, it.type, it.title);
      if (seen[k]) { it.state = 'dupfile'; if (it.on == null) it.on = false; return; }
      seen[k] = 1;
      // 스캔 채점: 같은 날 같은 시험지를 다시 채점했으면 이전 기록을 새 것으로 바꾼다 (이미 넣은 것·더 나중에 올린 것이 들어 있으면 그대로)
      if (it.ex) { it.state = 'exists'; it.old = scanSeen(it); if (it.on == null) it.on = !!it.jid && !it.old; if (it.old === 'same') fromSaved(it); }
      else { it.state = 'new'; if (it.on == null) it.on = true; }
    });
    computeDiag();
    tellScan();
  }

  /* ── 스캔 채점에서 바로 넣기 (admin-scan.js) ── */
  // 그 채점의 결과가 모두 같은 내용으로 기록에 들어 있으면 '기록에 넣음'으로 알린다
  function tellScan() {
    if (typeof window.scRegDone !== 'function') return;
    var by = {};
    _items.forEach(function (it) { if (it.jid) (by[it.jid] = by[it.jid] || []).push(it); });
    var done = Object.keys(by).filter(function (j) {
      return by[j].every(function (it) {
        var a = it.entry, b = it.ex && it.ex.t;
        if (b && b.su) return !!scanSeen(it);
        return a && b && String(a.score) === String(b.score) && nospace(a.wrong) === nospace(b.wrong) && (!it.dg || !!b.dk);
      });
    }).map(function (j) { return { id: j, at: by[j][0].jat }; });
    if (done.length) window.scRegDone(done);
  }
  // 스캔 채점 화면 위에 뜨는 창. 화면을 옮기지 않고 확인·저장하고, 저장하면 닫히거나 다음 학생으로 넘어간다
  var _sheet = null;   // { next: { name, go }, done, back }
  function sheetEl() {
    var ov = document.getElementById('xlsOv');
    if (ov) return ov;
    ensureDom();
    ov = document.createElement('div');
    ov.id = 'xlsOv'; ov.className = 'xls-ov';
    ov.innerHTML = '<div class="xls-sh" role="dialog" aria-modal="true" aria-labelledby="xlsShT" tabindex="-1"><div class="xls-sh-b" id="xlsShB"></div></div>';
    ov.addEventListener('mousedown', function (e) { if (e.target === ov) window.xlsSheetClose(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && _sheet) window.xlsSheetClose(); });
    document.body.appendChild(ov);
    return ov;
  }
  window.xlsSheetOpen = function () { return !!_sheet; };
  window.xlsSheetWait = function (text) {
    var ov = sheetEl();
    if (!_sheet) { _sheet = { back: document.activeElement }; }
    var mgr = document.getElementById('xlsMgr'); if (mgr) mgr.innerHTML = '';   // 같은 표를 두 곳에 두지 않는다
    _items = []; _msg = '';
    document.getElementById('xlsShB').innerHTML = '<div class="xls-sh-w">' + esc(text) + '</div>';
    ov.classList.add('on');
    ov.firstChild.scrollTop = 0;
  };
  window.xlsSheetClose = function (force) {
    if (!_sheet || _busy) return;
    if (!force && _edited && !confirm('고친 내용을 저장하지 않았어요. 닫을까요?')) return;
    var s = _sheet; _sheet = null; _edited = false;
    _items = []; _msg = ''; _ses = {}; _diagAll = null; _groups = {};
    document.getElementById('xlsOv').classList.remove('on');
    document.getElementById('xlsShB').innerHTML = '';
    if (s.done) s.done();
    if (s.back && s.back.isConnected && s.back.focus) s.back.focus({ preventScroll: true });
  };
  var _edited = false;

  // 채점 엑셀들을 _items로 읽는다. 못 읽은 채점을 돌려준다
  async function readScan(list) {
    var bad = [];
    for (var i = 0; i < list.length; i++) {
      var x = list[i];
      try {
        var its = parseRows(await readXlsx(x.buf));
        if (!its.length) throw new Error('적힌 결과가 없어요');
        var known = !!(typeof students !== 'undefined' && students && students[x.sid]);
        its.forEach(function (it) { it.jid = x.id; it.jat = x.at; it.jup = x.up; if (known) it.fix = x.sid; _items.push(it); });
      } catch (e) { console.error('scan xlsx', x.id, e); bad.push(x); }
    }
    _items.forEach(function (it, i) { it.line = i + 1; });
    return bad;
  }
  // 창을 띄우지 않고 바로 저장한다 (admin-scan.js scAuto). 칸을 못 읽은 채점은 한 줄도 넣지 않고 hold로 돌려준다
  // → { ok:[채점 번호], hold:[사람이 봐야 하는 채점 번호], n: 새로 넣거나 바꾼 학생 수 }, 지금 할 수 없으면 null. 저장에 실패한 채점은 어디에도 없다
  var _auto = false;
  window.xlsAutoScan = async function (list) {
    if (_busy || _sheet || mode === 'xls') return null;
    var keep = [_items, _fileName, _msg, _ses, _diagAll, _groups], out = { ok: [], hold: [], n: 0 }, hold = {}, fail = {}, sids = {};
    _busy = _auto = true;
    try {
      _items = []; _ses = {}; _diagAll = null; _groups = {}; _diagErr = false;
      (await readScan(list)).forEach(function (x) { hold[x.id] = 1; });
      await resolveAll();
      if (_diagErr) throw new Error('진단지를 못 읽음');
      _items.forEach(function (it) { if (it.err || !it.sid) hold[it.jid] = 1; });
      _items = _items.filter(function (it) { return !hold[it.jid]; });
      computeDiag();
      var todo = _items.filter(function (it) { return it.on && it.entry; });
      if (todo.length) {
        var dg = await window.xlsSave();
        todo.forEach(function (it) { if ((it.result !== '저장' && it.result !== '덮어씀') || (it.dgr && dg.fail)) fail[it.jid] = 1; else sids[it.sid] = 1; });
      }
      list.forEach(function (x) { if (hold[x.id]) out.hold.push(x.id); else if (!fail[x.id]) out.ok.push(x.id); });
      out.n = Object.keys(sids).length;
      return out;
    } finally {
      _items = keep[0]; _fileName = keep[1]; _msg = keep[2]; _ses = keep[3]; _diagAll = keep[4]; _groups = keep[5];
      _busy = _auto = false;
      if (mode === 'xls') render();
    }
  };

  // list: [{ id: 채점 번호, sid, at: 채점 끝난 때, buf: 엑셀 }], opt: { next: { name, go }, done }
  window.xlsFromScan = async function (list, title, opt) {
    if (_busy) { toast('저장 중이에요. 끝난 뒤 다시 눌러 주세요'); return; }
    window.xlsSheetWait('불러오는 중…');
    _sheet.next = opt && opt.next || null; _sheet.done = opt && opt.done || null; _edited = false;
    var mine = _sheet;
    _msg = ''; _items = []; _fileName = title || '스캔 채점 결과'; _ses = {}; _diagAll = null;
    var bad = (await readScan(list)).map(function (x) { return x.stu || '?'; });
    try { await resolveAll(); if (_sheet !== mine) return; }   // 불러오는 사이 닫았으면 그만
    catch (e) { console.error('scan resolve', e); _items = []; toast('수업 기록을 못 읽었어요. 다시 눌러 주세요'); }
    if (bad.length) _msg = '엑셀을 못 읽은 학생: ' + bad.join(', ');
    render();
    var box = document.querySelector('#xlsOv .xls-sh');
    if (box && _sheet) box.focus({ preventScroll: true });
  };

  /* ── 화면 ── */
  function ensureDom() {
    if (document.getElementById('xlsMgr')) return;
    var st = document.createElement('style');
    st.id = 'xlsStyle';
    st.textContent =
      '.xls-ov{position:fixed;inset:0;z-index:1050;display:none;align-items:center;justify-content:center;background:rgba(29,28,36,.38);padding:20px}.xls-ov.on{display:flex}' +
      '.xls-sh{background:#F5F5F7;border-radius:20px;width:min(1060px,100%);max-height:100%;overflow:auto;outline:none;box-shadow:0 20px 60px rgba(29,28,36,.25)}' +
      '.xls-sh-b{padding:20px 20px 0}.xls-sh-w{padding:40px 0 60px;text-align:center;font-size:13px;color:#6E6C78}' +
      '.xls-sh-t{font-size:18px;font-weight:800;letter-spacing:-.03em;color:#1D1C24;margin:0 0 4px}' +
      '.xls-ft{position:sticky;bottom:0;display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;background:#F5F5F7;padding:12px 0 16px;margin-top:4px}' +
      '.xls-ft button{flex:0 0 auto}' +
      '@media(max-width:600px){.xls-ov{padding:0;align-items:flex-end}.xls-sh{border-radius:20px 20px 0 0;max-height:94%}.xls-sh-b{padding:16px 14px 0}.xls-ft .btn-sv,.xls-ft .btn-cn{flex:1 1 auto}}' +
      '.xls-hint{font-size:12px;color:#5C5680;background:#F7F5FE;border-radius:12px;padding:10px 12px;margin:0 0 12px;line-height:1.7}' +
      '.xls-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px}' +
      '.xls-bar .btn-sv,.xls-bar .btn-cn{flex:0 0 auto}' +
      '.xls-dl{display:inline-block;border:1.5px solid #D9D3F0;background:#fff;color:#5B4FA8;border-radius:10px;padding:8px 12px;font-size:13px;font-weight:700;text-decoration:none}' +
      '.xls-file{font-size:13px}' +
      '.xls-sum{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 10px}' +
      '.xls-pill{font-size:12px;font-weight:700;border-radius:8px;padding:3px 9px}' +
      '.xp-new{background:#EAF6F1;color:#2A6352}.xp-exists{background:#FDF2E6;color:#9A5F1F}.xp-pick{background:#FCEBF2;color:#B0497A}.xp-err{background:#F2F0F7;color:#6B6690}.xp-dupfile{background:#F2F0F7;color:#6B6690}' +
      '.xls-wrap{overflow-x:auto;background:#fff;border-radius:16px;box-shadow:var(--sh-card)}' +
      '.xls-tbl{width:100%;border-collapse:collapse;font-size:13px;min-width:760px}' +
      '.xls-tbl th{font-size:12px;color:#5F5B85;font-weight:700;text-align:left;padding:8px 6px;border-bottom:1px solid #EFECF9;white-space:nowrap;background:#FBFAFF}' +
      '.xls-tbl td{padding:7px 6px;border-bottom:1px solid #F5F3FC;vertical-align:middle}' +
      '.xls-tbl tr.xs-err td{color:#6E6C78}' +
      '.xls-tbl select{font-family:inherit;font-size:12.5px;padding:4px 6px;border:1.5px solid #E5E0F7;border-radius:8px;max-width:180px}' +
      '.xls-tbl input[type=checkbox]{width:16px;height:16px;accent-color:#6B5FB8}' +
      '.xls-st{font-size:12px;font-weight:700;white-space:nowrap}' +
      '.xls-why{font-size:12px;color:#B0497A;margin-top:2px}' +
      '.xls-old{font-size:12px;color:#9A5F1F;margin-top:2px}' +
      '.xls-ow{display:flex;align-items:center;gap:4px;font-size:12px;color:#9A5F1F;font-weight:700;cursor:pointer}' +
      '.xls-done{font-size:13px;color:#2A6352;font-weight:700;margin:10px 0}' +
      '.xls-tbl tr.xs-dg td{background:#FBFAFF;border-bottom:1px solid #EFECF9;padding:6px 6px 9px}' +
      '.xls-dg{display:grid;grid-template-columns:1.1fr 1fr 1fr auto;gap:6px;align-items:start}' +
      '.xls-fb{margin-top:8px;border:1.5px solid #E5E0F7;border-radius:10px;padding:8px 10px;background:#fff}.xls-fb summary{cursor:pointer;font-size:12px;font-weight:700;color:#5F5B85;word-break:keep-all}' +
      '.xls-fbi{display:grid;grid-template-columns:52px 128px 1fr;gap:6px;align-items:start;margin-top:7px;font-size:12.5px}.xls-fbi b{padding-top:5px}' +
      '.xls-fbi select,.xls-fbi textarea{width:100%;box-sizing:border-box;font-family:inherit;font-size:12.5px;padding:5px 7px;border:1.5px solid #E5E0F7;border-radius:8px;background:#fff;color:#3D3860}.xls-fbi textarea{line-height:1.55;resize:vertical;field-sizing:content;min-height:58px}' +
      '@media(max-width:700px){.xs-dg .xls-dg,.xs-dg .xls-fb{position:sticky;left:0;width:min(560px,calc(100vw - 56px));box-sizing:border-box}.xs-dg .xls-dg{grid-template-columns:1fr}.xls-fbi{grid-template-columns:52px 1fr}.xls-fbi textarea{grid-column:1/-1}}' +
      '.xls-dg label{font-size:12px;color:#5F5B85;font-weight:700;display:block;margin-bottom:2px}' +
      '.xls-dg input{width:100%;box-sizing:border-box;font-family:inherit;font-size:12.5px;padding:5px 7px;border:1.5px solid #E5E0F7;border-radius:8px;background:#fff}' +
      '.xls-six{font-size:12px;color:#5B4FA8;margin-top:5px}' +
      '.xls-warn{font-size:12px;color:#B0497A;margin-top:3px}' +
      '.xls-pv{border:1.5px solid #D9D3F0;background:#fff;color:#5B4FA8;border-radius:8px;padding:5px 9px;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;margin-top:15px;font-family:inherit}';
    document.head.appendChild(st);
    var ans = document.getElementById('ansMgr');
    var panel = document.createElement('div');
    panel.id = 'xlsMgr'; panel.style.display = 'none'; panel.style.padding = '22px';
    if (ans && ans.parentNode) ans.parentNode.insertBefore(panel, ans.nextSibling); else document.body.appendChild(panel);
    if (typeof SM_PANELS !== 'undefined' && SM_PANELS.indexOf('xlsMgr') < 0) SM_PANELS.push('xlsMgr');
  }
  function addSidebarItem() {
    if (document.getElementById('sbXls')) return;
    var after = document.getElementById('sbHwMgr');   // '채점' 묶음 안
    if (!after) return;
    var d = document.createElement('div');
    d.className = 'sb-consult'; d.id = 'sbXls';
    d.onclick = function () { window.showXlsImport(); };
    d.innerHTML = '<span class="sb-consult-label">결과 엑셀 불러오기</span>';
    after.parentNode.insertBefore(d, after.nextSibling);
  }

  window.showXlsImport = function () {
    if (_sheet) window.xlsSheetClose(true);
    if (typeof closeSidebar === 'function') closeSidebar();
    mode = 'xls'; uid_ = null;
    ensureDom();
    smShowPanel('xlsMgr');
    renderSidebar();
    render();
  };

  var _fileName = '', _busy = false, _msg = '';
  function stuLabel(sid) {
    var s = ((typeof students !== 'undefined' && students) || {})[sid] || {};
    return (s.name || '?') + ' (' + (s.cls || '미지정') + ')';
  }
  function allStudentOpts(it) {
    var c = it.cands && it.cands.length ? it.cands : null;
    var list = (c || stuList().sort(function (a, b) {
      return (a[1].cls || '').localeCompare(b[1].cls || '', 'ko') || (a[1].name || '').localeCompare(b[1].name || '', 'ko');
    }).map(function (e) { return e[0]; }));
    return '<option value="">학생 고르기' + (c ? '' : ' (전체)') + '</option>' +
      list.map(function (sid) { return '<option value="' + esc(sid) + '"' + (it.sid === sid ? ' selected' : '') + '>' + esc(stuLabel(sid)) + '</option>'; }).join('') +
      (c ? '<option value="*">다른 학생에서 고르기…</option>' : '');
  }
  function scoreText(e) {
    if (!e) return '';
    if (e.absent) return '미응시';
    return esc(window.smScore(e).text);
  }
  var ST = { new: ['새로 저장', 'xp-new'], exists: ['이미 있음', 'xp-exists'], pick: ['확인 필요', 'xp-pick'], err: ['오류', 'xp-err'], dupfile: ['파일 안 중복', 'xp-dupfile'] };

  function render() {
    var el = document.getElementById(_sheet ? 'xlsShB' : 'xlsMgr');
    if (!el) return;
    if (_auto) { el.innerHTML = '<div class="xls-hint">스캔 채점 결과를 기록에 넣고 있어요. 잠시만 기다려 주세요.</div>'; return; }
    var h = _sheet ? '<div class="xls-sh-t" id="xlsShT">' + esc(_fileName) + '</div>' : '<div style="font-size:16px;font-weight:700;margin-bottom:12px">결과 엑셀 불러오기</div>' +
      '<div class="xls-hint">양식에 날짜·반·학생 이름·종류·이름·범위·점수·만점·틀린 번호를 적어 올리면, 그 날짜 수업 기록의 <b>시험·숙제 결과</b>로 들어가요. 그날 기록이 없으면 새로 만들어요. 미응시는 점수 칸에 <b>.</b> 만 적으면 돼요.<br>' +
      '<b>문항 수</b>까지 적힌 줄은 <b>진단지</b>도 만들어요. 원인(예: 7:연산, 12:읽기)·잘한 점·약한 점을 아래에서 고친 뒤 저장하면 학생·학부모 화면에 진단지가 보여요.<br>' +
      '저장 전에 아래 표에서 확인할 수 있어요. 파일은 이 화면에서만 읽고 어디에도 올리지 않아요. 스캔 채점 결과는 파일 없이 <b>스캔 채점</b>에서 자동으로 들어가요.</div>' +
      '<div class="xls-bar"><a class="xls-dl" href="result_template.xlsx" download="채점결과_입력양식.xlsx">양식 받기</a>' +
      '<input class="xls-file" id="xlsFile" type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"' + (_busy ? ' disabled' : '') + '></div>';
    if (_msg) h += '<div class="xls-done">' + esc(_msg) + '</div>';
    var sel = 0;
    if (_items.length) {
      var cnt = {};
      _items.forEach(function (it) { cnt[it.state] = (cnt[it.state] || 0) + 1; if (it.on && it.sid && !it.err) sel++; });
      h += '<div style="font-size:13px;color:#3D3860;margin-bottom:4px">' + (_sheet ? '점수와 진단지를 확인하고 저장해 주세요 · ' : '<b>' + esc(_fileName) + '</b> · ') + _items.length + '줄</div><div class="xls-sum">' +
        Object.keys(ST).filter(function (k) { return cnt[k]; }).map(function (k) { return '<span class="xls-pill ' + ST[k][1] + '">' + ST[k][0] + ' ' + cnt[k] + '</span>'; }).join('') + '</div>' +
        (_sheet ? '' : '<div class="xls-bar"><button class="btn-sv" id="xlsSave" onclick="xlsSave()"' + (sel && !_busy ? '' : ' disabled') + '>' + (_busy ? '저장 중…' : '선택한 ' + sel + '줄 저장') + '</button>' +
        '<button class="btn-cn" onclick="xlsClear()"' + (_busy ? ' disabled' : '') + '>지우기</button></div>') +
        '<div class="xls-wrap"><table class="xls-tbl"><thead><tr><th>저장</th><th>상태</th><th>줄</th><th>날짜</th><th>학생</th><th>종류</th><th>이름·범위</th><th>점수</th><th>틀린 번호</th></tr></thead><tbody>';
      _items.forEach(function (it, i) {
        var s = ST[it.state] || ST.err;
        var chk;
        if (it.state === 'err' || it.state === 'pick') chk = '<input type="checkbox" disabled>';
        else if (it.state === 'exists') chk = '<label class="xls-ow"><input type="checkbox" onchange="xlsToggle(' + i + ',this.checked)"' + (it.on ? ' checked' : '') + '>' + (it.old === 'same' ? '고친 내용으로 다시 저장' : it.jid ? '이전 기록 지우고 저장' : '덮어쓰기') + '</label>' + (it.old === 'newer' ? '<div class="xls-warn">더 나중에 올린 채점이 이미 들어 있어요</div>' : '');
        else chk = '<input type="checkbox" onchange="xlsToggle(' + i + ',this.checked)"' + (it.on ? ' checked' : '') + '>';
        var who;
        if (it.err) who = esc(it.name) + (it.cls ? ' <span style="color:#6E6C78">(' + esc(it.cls) + ')</span>' : '');
        else if (it.state === 'pick' || it.picked) who = '<select onchange="xlsPick(' + i + ',this.value)">' + allStudentOpts(it) + '</select>' +
          '<div class="xls-why">' + esc(it.name) + (it.cls ? ' · ' + esc(it.cls) : '') + (it.why ? ' — ' + esc(it.why) : '') + '</div>';
        else who = esc(stuLabel(it.sid));
        var old = it.state === 'exists' && it.ex ? '<div class="xls-old">지금: ' + scoreText(it.ex.t) + (it.ex.t.wrong ? ' · 틀림 ' + esc(it.ex.t.wrong) : '') + '</div>' : '';
        h += '<tr class="' + (it.err ? 'xs-err' : '') + '"><td>' + chk + '</td>' +
          '<td><span class="xls-st xls-pill ' + s[1] + '">' + s[0] + '</span>' + (it.err ? '<div class="xls-why">' + esc(it.err) + '</div>' : '') + old + '</td>' +
          '<td>' + it.line + '</td><td>' + esc(it.date || it.rawDate || '') + '</td><td>' + who + '</td>' +
          '<td>' + esc(it.type ? T()[it.type] : '') + '</td><td>' + esc(it.title || '') + '</td>' +
          '<td>' + scoreText(it.entry) + '</td><td>' + esc(it.entry && it.entry.wrong ? it.entry.wrong : '') + '</td></tr>';
        if (it.dg && !it.err) h += dgRow(it, i);
      });
      h += '</tbody></table></div>';
    }
    if (_sheet) {
      var nx = _sheet.next, dis = _busy ? ' disabled' : '';
      h += '<div class="xls-ft"><button class="btn-cn" onclick="xlsSheetClose()"' + dis + '>닫기</button>' +
        (sel ? '<button class="' + (nx ? 'btn-cn' : 'btn-sv') + '" id="xlsSave" onclick="xlsSave()"' + dis + '>' + (_busy ? '저장 중…' : '저장') + '</button>' : '') +
        (nx ? '<button class="btn-sv" id="xlsNext" onclick="' + (sel ? 'xlsSave(true)' : 'xlsSheetNext()') + '"' + dis + '>' + (sel ? '저장하고 다음 학생' : '다음 학생') + ' (' + esc(nx.name) + ')</button>' : '') + '</div>';
    }
    el.innerHTML = h;
    var f = document.getElementById('xlsFile');
    if (f) f.onchange = function () { if (f.files && f.files[0]) xlsLoad(f.files[0]); };
  }

  // 진단지 줄: 원인·잘한 점·약한 점 고치기 + 5요소 + 미리보기
  function dgRow(it, i) {
    var d = it.dg, r = it.dgr;
    var causeVal = d.causesRaw;
    var info = r ? '<div class="xls-six">5요소 ' + esc(sixLine(r.six)) + (r.stat && r.stat.avg != null ? ' · 반 평균 ' + esc(r.stat.avg) + '점(' + esc(r.stat.k) + '명)' : '') + '</div>'
      : (it.sid ? '' : '<div class="xls-warn">학생을 고르면 5요소를 계산해요</div>');
    var warn = (d.warn || []).map(function (w) { return '<div class="xls-warn">' + esc(w) + '</div>'; }).join('');
    return '<tr class="xs-dg"><td></td><td colspan="8"><div class="xls-dg">' +
      '<div><label>원인 (틀린 ' + (d.wrongList.length ? esc(d.wrongList.join(', ')) : '없음') + ')</label><input value="' + esc(causeVal) + '" placeholder="7:연산, 12:읽기" onchange="xlsDg(' + i + ',\'causes\',this.value)"></div>' +
      '<div><label>잘한 점</label><input value="' + esc(d.good) + '" maxlength="300" onchange="xlsDg(' + i + ',\'good\',this.value)"></div>' +
      '<div><label>약한 점</label><input value="' + esc(d.weak) + '" maxlength="300" onchange="xlsDg(' + i + ',\'weak\',this.value)"></div>' +
      '<div><button class="xls-pv" onclick="xlsDgView(' + i + ')"' + (r ? '' : ' disabled') + '>진단지 보기</button></div>' +
      '</div>' + fbRows(it, i) + info + warn + '</td></tr>';
  }
  // 문항별 풀이 피드백: 선생님이 보고 고친 뒤 저장한다. 글을 비우면 그 문항은 진단지에 나가지 않는다
  function fbRows(it, i) {
    var fb = it.dg.fb || {}, qs = Object.keys(fb).sort(function (a, b) { return a - b; });
    if (!qs.length) return '';
    return '<details class="xls-fb" open><summary>풀이 피드백 ' + qs.length + '문항 — 저장하면 학생·학부모 진단지에 보여요. 글을 비우면 그 문항은 빠져요</summary>' + qs.map(function (q) {
      return '<div class="xls-fbi"><b>' + q + '번 ' + (it.dg.wrongList.indexOf(+q) >= 0 ? '✕' : '○') + '</b><select aria-label="' + q + '번 풀이 판정" onchange="xlsFb(' + i + ',' + q + ',\'c\',this.value)">' +
        Object.keys(SM_DIAG.FB).map(function (k) { return '<option value="' + k + '"' + (fb[q].c === k ? ' selected' : '') + '>' + SM_DIAG.FB[k][0] + '</option>'; }).join('') +
        '</select><textarea rows="3" maxlength="600" aria-label="' + q + '번 풀이 피드백" onchange="xlsFb(' + i + ',' + q + ',\'t\',this.value)">' + esc(fb[q].t) + '</textarea></div>';
    }).join('') + '</details>';
  }
  window.xlsFb = function (i, q, k, val) {
    var it = _items[i], f = it && it.dg && it.dg.fb && it.dg.fb[q];
    if (!f) return;
    if (_sheet) _edited = true;
    if (it.old === 'same' && !it.on) { it.on = true; setTimeout(render); }
    if (k === 't') f.t = String(val || '').trim().slice(0, 600);
    else if (SM_DIAG.FB[val]) f.c = val;
  };
  window.xlsDg = function (i, field, val) {
    var it = _items[i];
    if (!it || !it.dg) return;
    val = String(val || '').trim();
    if (_sheet) _edited = true;
    if (it.old === 'same' && !it.on) { it.on = true; setTimeout(render); }
    if (field === 'causes') { it.dg.causesRaw = val; dgParse(it); computeDiag(); render(); }
    else if (field === 'good' || field === 'weak') it.dg[field] = val.slice(0, 300);
  };
  window.xlsDgView = function (i) {
    var it = _items[i];
    if (!it || !it.dgr || !window.SM_DIAG) return;
    SM_DIAG.show(diagRecord(it));
  };

  async function xlsLoad(file) {
    _msg = '';
    if (file.size > 5 * 1024 * 1024) { toast('파일이 너무 커요 (5MB까지)'); return; }
    try {
      var buf = await file.arrayBuffer();
      var rows = /\.csv$/i.test(file.name) ? readCsv(decodeText(buf)) : await readXlsx(buf);
      _items = parseRows(rows);
      _fileName = file.name;
      _ses = {}; _diagAll = null;
      if (!_items.length) { toast('적힌 결과가 없어요'); render(); return; }
      await resolveAll();
    } catch (e) {
      _items = [];
      toast(e && e.message ? e.message : '파일을 못 읽었어요');
    }
    render();
  }
  window.xlsToggle = function (i, on) { if (_items[i]) { _items[i].on = !!on; render(); } };
  window.xlsPick = async function (i, sid) {
    var it = _items[i];
    if (!it) return;
    if (sid === '*') { it.cands = []; it.sid = null; render(); return; }
    it.sid = sid || null; it.picked = !!sid; it.on = sid ? null : false;
    if (!sid) { var m = matchStudent(it); it.cands = m.cands || []; }
    await resolveAll();
    render();
  };
  window.xlsClear = function () { _items = []; _fileName = ''; _msg = ''; _ses = {}; _diagAll = null; _groups = {}; render(); };

  // 기록이 여러 개인 날짜: 반 일괄 등록과 같은 기준으로 내용이 가장 많은 기록에 넣는다
  function pickRecord(sesMap, date) {
    var recs = Object.entries(sesMap || {}).filter(function (e) { return e[1] && e[1].date === date; });
    if (!recs.length) return null;
    var score = function (r) { return (r.eval != null ? 10 : 0) + (r.prevHw ? 5 : 0) + (r.prog ? 3 : 0) + (r.cli ? 4 : 0) + (r.hwC ? 2 : 0) + (r.comment ? 2 : 0) + (r.special ? 1 : 0); };
    recs.sort(function (a, b) { return score(b[1]) - score(a[1]); });
    return recs[0][0];
  }

  window.xlsSheetNext = function () { var n = _sheet && _sheet.next; if (n) { _edited = false; n.go(); } };
  window.xlsSave = async function (goNext) {
    if (_busy && !_auto) return;
    var todo = _items.filter(function (it) { return it.on && it.sid && !it.err && it.entry; });
    if (!todo.length) return;
    _busy = true; render();
    var bySid = {};
    todo.forEach(function (it) { (bySid[it.sid] = bySid[it.sid] || []).push(it); });
    var n = 0, created = 0;
    await Promise.all(Object.keys(bySid).map(async function (sid) {
      var list = bySid[sid];
      try {
        var ses = await loadSessions(sid, true); // 저장 직전에 다시 읽는다
        var up = {}, newRecs = {}, recOf = {}, touched = {}, placed = {};
        list.forEach(function (it) {
          var e = Object.assign({}, it.entry, { at: Date.now() + (n++) });
          if (it.jid && it.jup) { e.su = it.jup; e.sa = it.jat; }
          var k = dupKey(it);
          if (placed[k]) { // 같은 파일 안의 같은 결과: 앞 줄 자리에 덮어씀
            var p = placed[k];
            if (p.at) e.at = p.at;
            if (it.dgr) e.dk = p.key; else delete e.dk;
            it.dkey = it.dgr ? p.key : null;
            if (newRecs[p.rid]) newRecs[p.rid].tests[p.key] = e; else up[p.rid + '/tests/' + p.key] = e;
            it.result = '저장'; return;
          }
          var ex = findExisting(ses, it.date, it.type, it.title);
          if (ex && !it.ex) { it.result = '건너뜀'; return; } // 미리보기 뒤에 같은 결과가 생김
          if (ex) {
            if (ex.t.at) e.at = ex.t.at;
            if (it.dgr) { e.dk = ex.key; it.dkey = ex.key; }
            else if (ex.t.dk) e.dk = ex.t.dk; // 진단지 없이 덮어써도 이전 진단지 연결은 남김
            up[ex.rid + '/tests/' + ex.key] = e; touched[ex.rid] = 1;
            placed[k] = { rid: ex.rid, key: ex.key, at: e.at };
            it.result = '덮어씀'; return;
          }
          var rid = recOf[it.date] || pickRecord(ses, it.date);
          if (!rid) {
            rid = db.ref('smSessions/' + sid).push().key;
            newRecs[rid] = { date: it.date, at: Date.now(), upd: Date.now(), tests: {} };
            created++;
          }
          recOf[it.date] = rid;
          var key = newKey(n);
          if (it.dgr) { e.dk = key; it.dkey = key; }
          if (newRecs[rid]) newRecs[rid].tests[key] = e;
          else { up[rid + '/tests/' + key] = e; touched[rid] = 1; }
          placed[k] = { rid: rid, key: key, at: e.at };
          it.result = '저장';
        });
        Object.keys(touched).forEach(function (rid) { up[rid + '/upd'] = Date.now(); });
        Object.keys(newRecs).forEach(function (rid) { up[rid] = newRecs[rid]; });
        if (Object.keys(up).length) await db.ref('smSessions/' + sid).update(up);
        list.forEach(function (it) { if (it.dkey && (it.result === '저장' || it.result === '덮어씀')) it.dgOk = true; });
      } catch (err) {
        list.forEach(function (it) { if (it.result !== '건너뜀') it.result = '실패'; });
        console.error('xls save', sid, err);
      }
    }));
    var dgN = await saveDiag(todo);
    if (_auto) return dgN;
    var c = { '저장': 0, '덮어씀': 0, '건너뜀': 0, '실패': 0 };
    todo.forEach(function (it) { if (c[it.result] != null) c[it.result]++; });
    _busy = false;
    _msg = '저장 ' + c['저장'] + '줄' + (c['덮어씀'] ? ' · 덮어씀 ' + c['덮어씀'] + '줄' : '') + (created && !c['실패'] ? ' · 새 수업 기록 ' + created + '개' : '') +
      (c['건너뜀'] ? ' · 건너뜀 ' + c['건너뜀'] + '줄 (그사이 같은 결과가 생김)' : '') + (c['실패'] ? ' · 실패 ' + c['실패'] + '줄 (다시 시도해 주세요)' : '') +
      (dgN.ok ? ' · 진단지 ' + dgN.ok + '명' : '') + (dgN.fail ? ' · 진단지 저장 실패 (다시 저장해 주세요)' : '');
    toast(_msg);
    // 저장한 내용 기준으로 상태를 다시 계산 (방금 넣은 줄은 '이미 있음'으로 바뀜)
    _ses = {}; _diagAll = null;
    _items.forEach(function (it) { it.on = null; it.dkey = null; it.dgOk = false; });
    await resolveAll();
    if (_sheet && !c['실패'] && !c['건너뜀'] && !dgN.fail) {   // 다 들어갔으면 창을 닫거나 다음 학생으로
      _edited = false;
      if (goNext && _sheet.next) window.xlsSheetNext(); else window.xlsSheetClose(true);
      return;
    }
    render();
  };

  // 진단지 저장: 이번에 저장한 학생은 진단지 전체, 같은 시험의 다른 학생은 5요소·반 평균만 새 값으로
  async function saveDiag(todo) {
    var saved = todo.filter(function (it) { return it.dgOk && it.dgr; });
    if (!saved.length || !window.SM_DIAG) return { ok: 0, fail: 0 };
    computeDiag(); // 저장 직전 값으로 다시 계산
    var up = {}, mine = {};
    saved.forEach(function (it) {
      up['smDiag/' + it.sid + '/' + it.dkey] = diagRecord(it, it.dkey);
      mine[it.sid + '/' + it.dkey] = 1;
    });
    var gks = {};
    saved.forEach(function (it) { if (it.dgr) gks[it.dgr.gk] = 1; });
    Object.keys(gks).forEach(function (gk) {
      var G = _groups[gk];
      if (!G) return;
      G.old.forEach(function (o) {
        var path = 'smDiag/' + o.sid + '/' + o.dk;
        if (mine[o.sid + '/' + o.dk]) return;
        if (o.replaced) {
          // 같은 학생·같은 시험을 이번 파일로 다시 저장했으면 예전 진단지는 지운다
          var savedNow = saved.some(function (it) { return it.sid === o.sid && it.dgr.gk === gk; });
          if (savedNow) up[path] = null;
          return;
        }
        up[path + '/six'] = G.res.per['o' + o.sid + '/' + o.dk];
        up[path + '/stat'] = G.stat;
      });
    });
    try {
      // 저절로 넣을 때는 숙제 첨삭을 학생 진단지에 쓰지 않고 '숙제 첨삭' 메뉴에 둔다. 창에서 보고 저장한 것은 바로 보인다 (기다리던 초안은 서버가 치운다)
      var hw = saved.filter(function (it) { return it.type !== 'cumul'; });
      if (typeof _scHw !== 'undefined' && _scHw && hw.length) {
        for (var i = 0; i < hw.length; i += 40) await smWorkerJson('/hw/hold', JSON.stringify({ items: hw.slice(i, i + 40).map(function (it) {
          var r = up['smDiag/' + it.sid + '/' + it.dkey], x = { date: r.date, title: r.title, wrong: r.wrong, n: r.n, name: r.name, cls: r.cls };
          if (_auto) ['fb', 'good', 'weak'].forEach(function (k) { if (r[k]) { x[k] = r[k]; delete r[k]; } });
          return { sid: it.sid, dk: it.dkey, rec: x };
        }) }), { 'Content-Type': 'application/json' });
      }
      await db.ref().update(up); return { ok: saved.length, fail: 0 };
    }
    catch (e) { console.error('smDiag save', e); return { ok: 0, fail: saved.length }; }
  }

  // 사이드바 메뉴 켜짐 표시
  if (typeof renderSidebar === 'function') {
    var _rs = renderSidebar;
    window.renderSidebar = renderSidebar = function () {
      var r = _rs.apply(this, arguments);
      var el = document.getElementById('sbXls');
      if (el) el.className = 'sb-consult' + (mode === 'xls' ? ' on' : '');
      return r;
    };
  }
  addSidebarItem();

  // 시험용
  window.__xlsImport = { groups: function () { return _groups; }, diagRecord: diagRecord, readXlsx: readXlsx, readCsv: readCsv, decodeText: decodeText, parseRows: parseRows, parseDate: parseDate, matchStudent: matchStudent, findExisting: findExisting, items: function () { return _items; }, load: xlsLoad };
})();

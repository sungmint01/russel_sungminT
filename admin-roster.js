/* admin-roster.js — 관리자: 수강생 명단 엑셀(.xlsx)로 학생을 한 반에 한꺼번에 등록한다 (2026-12-28).
   - 파일은 브라우저에서만 읽는다. 저장하는 것은 '학생 추가' 창과 똑같이 이름·학년·과목·반·출신학교·비밀번호 해시뿐이다.
     전화번호·생년월일은 어디에도 저장하지 않는다 (전화번호는 첫 비밀번호를 만드는 데만 쓴다).
   - 반의 수업 요일·시간도 함께 정할 수 있다 (smClassDays: days, st, en).
   - 첫 비밀번호 규칙: 학생 = 학생 휴대전화 뒷 4자리, 학부모 = 학부모 휴대전화 뒷 4자리 + 11 (학부모 번호가 없으면 학생 뒷 4자리 + 11).
   - 비밀번호만으로 로그인하므로 겹치는 비밀번호는 등록하지 않는다 (명단 안에서 겹치거나 이미 있는 학생과 겹치면 그 줄은 직접 고쳐야 한다).
   - 같은 반에 같은 이름이 이미 있으면 건너뛴다 (두 번 눌러도 두 번 등록되지 않는다).
   - 형제·자매: 명단에서 학부모 휴대폰 번호가 완전히 같은 학생들은 가족 묶음(fam)으로 등록한다. 학부모 비밀번호가 같아도 되고,
     학부모는 로그인 하나로 자녀를 바꿔 본다 (로그인 서버의 /switch).
     쌍둥이처럼 묶인 학생끼리 휴대전화 뒷 4자리가 같으면, 그 학생들의 비밀번호는 모두 가운데 4자리로 한다 (성민 결정, 2026-12-28).
   admin.html의 db, students, classDays, classTimes, clsTimeOk, clsKey, daysLabel, DAY_KO, tuid, pwHashOf, csEsc, toast 와
   admin-xlsx-import.js의 엑셀 읽기(window.__xlsImport.readXlsx)를 쓴다. */
(function () {
  var _rows = [], _file = '', _msg = '', _busy = false, _days = '', _daysTouched = false, _timeTouched = false, _seq = 0, _done = 0;
  var GRADES = ['고1', '고2', '고3', '중1', '중2', '중3'];

  function ns(s) { return String(s == null ? '' : s).replace(/\s+/g, ''); }
  function dg(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }
  function el(id) { return document.getElementById(id); }
  function pwBad(pw) { return !pw || pw.length < 4 || pw.length > 40 || /\s/.test(pw); }

  function style() {
    if (el('rosterCss')) return;
    var s = document.createElement('style');
    s.id = 'rosterCss';
    s.textContent =
      '#rosterOv .mb{max-width:720px}' +
      '.rs-file{display:flex;align-items:center;gap:10px;margin-bottom:14px;flex-wrap:wrap}' +
      '.rs-file span{font-size:13px;color:#5F5B85;word-break:break-all}' +
      '.rs-grid{display:grid;grid-template-columns:1fr 92px 110px;gap:10px}' +
      '.rs-days{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}' +
      '.rs-day{min-width:40px;height:36px;border-radius:10px;border:1.5px solid rgba(139,127,217,.22);background:#FBFAFF;color:#5F5B85;font:inherit;font-size:13px;font-weight:700;cursor:pointer}' +
      '.rs-day.on{background:#5443D6;border-color:#5443D6;color:#fff}' +
      '.rs-time{display:flex;align-items:center;gap:8px;margin-bottom:12px}' +
      '.rs-time .inp{margin-bottom:0;max-width:150px}' +
      '.rs-two{display:grid;grid-template-columns:1fr 1fr;gap:14px}' +
      '.rs-rule{font-size:12.5px;line-height:1.6;color:#5F5B85;background:#F6F4FD;border-radius:12px;padding:10px 12px;margin-bottom:12px}' +
      '.rs-sum{font-size:13px;font-weight:700;color:#3D3860;margin:4px 0 8px}' +
      '.rs-sum small{font-weight:500;color:#6E6C78}' +
      '.rs-list{max-height:42vh;overflow:auto;border:1px solid rgba(139,127,217,.18);border-radius:14px}' +
      '.rs-row{display:grid;grid-template-columns:26px 1fr 86px 96px;gap:8px;align-items:center;padding:7px 10px;border-bottom:1px solid rgba(139,127,217,.1)}' +
      '.rs-row:last-child{border-bottom:none}' +
      '.rs-row.head{position:sticky;top:0;background:#F6F4FD;font-size:12px;font-weight:700;color:#5F5B85;z-index:1}' +
      '.rs-row input[type=text]{width:100%;border:1.5px solid rgba(139,127,217,.2);border-radius:8px;padding:6px 8px;font:inherit;font-size:13px;background:#FBFAFF;color:#3D3860;outline:none}' +
      '.rs-row input[type=text]:focus{border-color:#8B7FD9}' +
      '.rs-row input.bad{border-color:#D98A9A;background:#FDF5F7}' +
      '.rs-name{font-size:13.5px;font-weight:600;color:#3D3860;min-width:0}' +
      '.rs-name small{display:block;font-size:12px;font-weight:500;color:#6E6C78;line-height:1.45}' +
      '.rs-name small.bad{color:#A8485C}' +
      '.rs-name small.ok{color:#2F7D6B}' +
      '.rs-row.off .rs-name b{color:#8F8D9B;font-weight:500}' +
      '.rs-empty{padding:26px 16px;text-align:center;font-size:13px;color:#6E6C78;line-height:1.7}' +
      '@media(max-width:560px){.rs-two{grid-template-columns:1fr;gap:0}.rs-grid{grid-template-columns:1fr 1fr}.rs-grid .fg:first-child{grid-column:1/-1}.rs-row{grid-template-columns:22px 1fr 68px 78px;gap:6px;padding:7px 8px}}';
    document.head.appendChild(s);
  }

  function ensureDom() {
    style();
    if (!el('rosterBtn')) {
      var box = document.querySelector('.sb-actions');
      if (box) {
        var b = document.createElement('button');
        b.className = 'btn-add'; b.id = 'rosterBtn'; b.type = 'button';
        b.style.marginTop = '6px';
        b.textContent = '명단으로 등록';
        b.title = '수강생 명단 엑셀로 한 반 학생을 한꺼번에 등록';
        b.onclick = function () { openRoster(); };
        box.appendChild(b);
      }
    }
    if (el('rosterOv')) return;
    var ov = document.createElement('div');
    ov.className = 'ov'; ov.id = 'rosterOv';
    ov.innerHTML = '<div class="mb"><div class="mh"><h3>명단으로 학생 등록</h3><button class="mc" aria-label="닫기" onclick="closeRoster()">✕</button></div>' +
      '<div class="mbd">' +
      '<div class="rs-file"><button class="btn-sv" type="button" onclick="document.getElementById(\'rsFile\').click()">명단 파일 고르기</button>' +
      '<input type="file" id="rsFile" accept=".xlsx" style="display:none" onchange="rosterPick(this)"><span id="rsFileName">엑셀(.xlsx) 파일. 이름·휴대전화·학부모 휴대폰 칸이 있어야 해요</span></div>' +
      '<div class="rs-grid"><div class="fg"><label class="fl" for="rsCls">반 이름</label><input class="inp" id="rsCls" type="text" list="rsClsList" placeholder="예: [2027 윈터] 대수 빅뱅" oninput="rosterInput()"><datalist id="rsClsList"></datalist></div>' +
      '<div class="fg"><label class="fl" for="rsGrade">학년</label><select class="inp" id="rsGrade">' + GRADES.map(function (g) { return '<option>' + g + '</option>'; }).join('') + '</select></div>' +
      '<div class="fg"><label class="fl" for="rsSubj">과목</label><input class="inp" id="rsSubj" type="text" value="수학"></div></div>' +
      '<div class="rs-two"><div><label class="fl">수업 요일 <span style="font-weight:500;color:#6E6C78">(안 골라도 돼요)</span></label><div class="rs-days" id="rsDays"></div></div>' +
      '<div><label class="fl">수업 시간 <span style="font-weight:500;color:#6E6C78">(비워 둬도 돼요)</span></label><div class="rs-time"><input class="inp" id="rsSt" type="time" aria-label="시작 시간" oninput="rosterTime()"><span style="color:#6E6C78">~</span><input class="inp" id="rsEn" type="time" aria-label="끝나는 시간" oninput="rosterTime()"></div></div></div>' +
      '<div class="rs-rule">첫 비밀번호: 학생은 휴대전화 뒷 4자리, 학부모는 학부모 휴대폰 뒷 4자리 + 11 (학부모 번호가 없으면 학생 뒷 4자리 + 11). 뒷 4자리가 같은 쌍둥이는 학생 비밀번호를 가운데 4자리로 해요. ' +
      '아래 칸에서 고칠 수 있어요. 출신학교는 함께 저장하고, 전화번호·생년월일은 저장하지 않아요.</div>' +
      '<div id="rsBody"></div></div>' +
      '<div class="mf"><button class="btn-cn" type="button" onclick="closeRoster()">닫기</button><button class="btn-sv" type="button" id="rsGo" disabled onclick="rosterSave()">등록</button></div></div>';
    document.body.appendChild(ov);
  }

  function guessGrade(years) {
    // 가장 많은 출생 연도로 학년을 어림한다. 11월부터는 다음 학년도로 본다 (윈터 = 예비 학년)
    var cnt = {}, best = '', now = new Date(), y = now.getFullYear() + (now.getMonth() >= 10 ? 1 : 0);
    years.forEach(function (v) { if (v) cnt[v] = (cnt[v] || 0) + 1; });
    Object.keys(cnt).forEach(function (k) { if (!best || cnt[k] > cnt[best]) best = k; });
    if (!best) return '';
    var n = y - Number(best) - 15;            // 만 16세가 되는 해 = 고1
    if (n >= 1 && n <= 3) return '고' + n;
    if (n <= 0 && n >= -2) return '중' + (n + 3);
    return '';
  }

  function parse(rows) {
    var hi = -1, col = {};
    for (var i = 0; i < Math.min(rows.length, 30) && hi < 0; i++) {
      (rows[i] || []).forEach(function (c) { if (['이름', '학생이름', '학생명', '성명'].indexOf(ns(c)) >= 0) hi = i; });
    }
    if (hi < 0) throw new Error("'이름' 칸이 있는 머리줄을 찾지 못했어요");
    (rows[hi] || []).forEach(function (c, j) {
      var h = ns(c);
      if (!h) return;
      if (['이름', '학생이름', '학생명', '성명'].indexOf(h) >= 0) { if (col.name == null) col.name = j; }
      else if (/학부모|보호자|부모/.test(h) && /휴대|연락|전화|폰/.test(h)) { if (col.pp == null) col.pp = j; }
      else if (/휴대|연락처|전화|폰/.test(h)) { if (col.sp == null) col.sp = j; }
      else if (/생년|생일/.test(h)) { if (col.birth == null) col.birth = j; }
      else if (/학교/.test(h)) { if (col.school == null) col.school = j; }
    });
    if (col.sp == null) throw new Error("학생 '휴대전화' 칸을 찾지 못했어요");
    var out = [], years = [];
    for (var r = hi + 1; r < rows.length; r++) {
      var row = rows[r] || [], name = String(row[col.name] == null ? '' : row[col.name]).trim();
      if (!name) continue;
      var sd = dg(row[col.sp]), pd = col.pp != null ? dg(row[col.pp]) : '';
      var s4 = sd.slice(-4), p4 = pd.slice(-4), mid = sd.length >= 8 ? sd.slice(-8, -4) : '';
      if (s4.length < 4) s4 = '';
      if (p4.length < 4) p4 = '';
      var school = col.school != null ? String(row[col.school] == null ? '' : row[col.school]).trim().slice(0, 40) : '';
      out.push({ name: name, school: school, mid: mid, last4: s4, pkey: pd.length >= 8 ? pd : '', spw: s4, ppw: (p4 || s4) ? (p4 || s4) + '11' : '', noParent: !p4, on: true, touched: false, st: null });
      if (col.birth != null) years.push(dg(row[col.birth]).slice(0, 4));
    }
    if (!out.length) throw new Error('명단에 학생이 없어요');
    // 학부모 휴대폰 번호가 완전히 같은 학생들 = 형제·자매 (번호는 묶는 데만 쓰고 버린다)
    var grp = {};
    out.forEach(function (r) { if (r.pkey) (grp[r.pkey] = grp[r.pkey] || []).push(r); });
    Object.keys(grp).forEach(function (k) {
      if (grp[k].length < 2) return;
      var fam = 'f' + tuid().slice(-20);
      grp[k].forEach(function (r) { r.fam = fam; r.sibs = grp[k].filter(function (x) { return x !== r; }).map(function (x) { return x.name; }); });
      // 묶인 학생끼리 뒷 4자리가 같으면(쌍둥이) 그 학생들은 가운데 4자리를 쓴다
      grp[k].forEach(function (r) {
        var same = grp[k].filter(function (x) { return x.last4 && x.last4 === r.last4; });
        if (same.length > 1 && r.mid) { r.spw = r.mid; r.midAuto = true; }
      });
    });
    out.forEach(function (r) { delete r.pkey; delete r.last4; });
    return { rows: out, grade: guessGrade(years) };
  }

  // 줄마다 상태를 매긴다: 건너뜀(이미 있음)·확인 필요(다른 반에 같은 이름)·막힘(비밀번호 문제)
  async function check() {
    var seq = ++_seq, cls = el('rsCls').value.trim();
    var usedS = {}, usedP = {};
    Object.keys(students || {}).forEach(function (k) {
      var s = students[k]; if (!s) return;
      if (s.studentPwHash) usedS[s.studentPwHash] = s.name || '학생';
      if (s.parentPwHash) usedP[s.parentPwHash] = s.name || '학생';
    });
    var hs = await Promise.all(_rows.map(function (r) { return pwBad(r.spw) ? '' : pwHashOf(r.spw); }));
    var hp = await Promise.all(_rows.map(function (r) { return pwBad(r.ppw) ? '' : pwHashOf(r.ppw); }));
    if (seq !== _seq) return;
    var cntS = {}, cntP = {};
    _rows.forEach(function (r, i) {
      r.hs = hs[i]; r.hp = hp[i];
      r.here = !!r.saved || !!cls && Object.keys(students || {}).some(function (k) { return students[k] && students[k].name === r.name && (students[k].cls || '') === cls; });
      if (r.here) return;                         // 이미 있는 줄의 비밀번호는 겹침 계산에서 뺀다
      if (r.hs) (cntS[r.hs] = cntS[r.hs] || []).push(r.name);
      if (r.hp) (cntP[r.hp] = cntP[r.hp] || []).push(r.name);
    });
    _rows.forEach(function (r) {
      var bad = [], warn = '';
      r.badS = r.badP = false;
      if (!r.here) {
        if (pwBad(r.spw)) { bad.push(r.spw ? '학생 비밀번호는 띄어쓰기 없이 4~40자' : '학생 휴대전화가 없어요. 비밀번호를 직접 적어 주세요'); r.badS = true; }
        else if (usedS[r.hs]) { bad.push('학생 비밀번호가 이미 있는 학생(' + usedS[r.hs] + ')과 같아요'); r.badS = true; }
        else if (cntS[r.hs].length > 1) { bad.push('학생 비밀번호가 ' + cntS[r.hs].filter(function (n) { return n !== r.name; }).join(', ') + '와 같아요'); r.badS = true; }
        if (pwBad(r.ppw)) { bad.push(r.ppw ? '학부모 비밀번호는 띄어쓰기 없이 4~40자' : '학부모 비밀번호를 직접 적어 주세요'); r.badP = true; }
        else if (usedP[r.hp]) { bad.push('학부모 비밀번호가 이미 있는 학생(' + usedP[r.hp] + ')과 같아요'); r.badP = true; }
        else {
          // 형제·자매(같은 묶음)끼리는 학부모 비밀번호가 같아도 된다. 묶음 밖의 학생과 같으면 막는다
          var clash = _rows.filter(function (x) { return x !== r && !x.here && x.hp === r.hp && !(r.fam && x.fam === r.fam); }).map(function (x) { return x.name; });
          if (clash.length) { bad.push('학부모 비밀번호가 ' + clash.join(', ') + '와 같아요'); r.badP = true; }
        }
        var other = Object.keys(students || {}).filter(function (k) { return students[k] && students[k].name === r.name; }).map(function (k) { return students[k].cls || '미지정'; });
        if (other.length) { warn = '다른 반(' + other.join(', ') + ')에 같은 이름이 있어요. 다른 학생이면 체크하세요'; if (!r.touched) r.on = false; }
      }
      r.bad = bad; r.warn = warn;
    });
    draw();
  }

  function draw() {
    var body = el('rsBody'), go = el('rsGo');
    if (!body) return;
    if (!_rows.length) {
      body.innerHTML = '<div class="rs-empty">' + csEsc(_msg || '명단 파일을 고르면 여기에 학생이 보여요.') + '</div>';
      go.disabled = true; go.textContent = '등록';
      return;
    }
    var ready = _rows.filter(function (r) { return !r.here && !r.bad.length && r.on; }).length;
    var here = _rows.filter(function (r) { return r.here; }).length;
    var bad = _rows.filter(function (r) { return !r.here && r.bad.length; }).length;
    var hold = _rows.filter(function (r) { return !r.here && !r.bad.length && !r.on; }).length;
    var h = '<div class="rs-sum">명단 ' + _rows.length + '명 <small>· 등록할 학생 ' + ready + '명' + (bad ? ' · 비밀번호를 고쳐야 하는 학생 ' + bad + '명' : '') +
      (hold ? ' · 체크하지 않은 학생 ' + hold + '명' : '') + (here ? ' · 이미 이 반에 있는 학생 ' + here + '명' : '') + '</small></div>' +
      '<div class="rs-list"><div class="rs-row head"><span></span><span>이름</span><span>학생 비밀번호</span><span>학부모 비밀번호</span></div>';
    // 고쳐야 하는 줄을 맨 위에, 이미 있는 줄을 맨 아래에 보인다 (줄 번호 i 는 그대로)
    var rank = function (r) { return r.here ? 2 : r.bad.length ? 0 : 1; };
    _rows.map(function (r, i) { return i; }).sort(function (x, y) { return rank(_rows[x]) - rank(_rows[y]) || x - y; }).forEach(function (i) {
      var r = _rows[i], can = !r.here && !r.bad.length, note = '';
      if (r.here) note = '<small class="ok">' + (r.saved ? '등록했어요' : '이미 이 반에 있어요') + '</small>';
      else {
        r.bad.forEach(function (b) { note += '<small class="bad">' + csEsc(b) + '</small>'; });
        if (r.badS && r.mid && r.spw !== r.mid) note += '<small><button type="button" class="lnk" style="color:#5443D6;font-weight:700;padding:0" onclick="rosterMid(' + i + ')">학생 비밀번호를 가운데 4자리로 바꾸기</button></small>';
        if (r.fam) note += '<small>' + csEsc(r.sibs.join(', ')) + '와 형제·자매로 묶어요. 학부모는 로그인 하나로 함께 봐요' + (r.midAuto && r.spw === r.mid ? '. 뒷 4자리가 같아 학생 비밀번호는 가운데 4자리로 했어요' : '') + '</small>';
        if (r.warn) note += '<small>' + csEsc(r.warn) + '</small>';
        if (!r.bad.length && !r.warn) note += '<small>' + csEsc([r.school, r.noParent ? '학부모 번호가 없어 학생 번호로 만들었어요' : ''].filter(Boolean).join(' · ')) + '</small>';
      }
      h += '<div class="rs-row' + (can && r.on ? '' : ' off') + '">' +
        '<input type="checkbox" aria-label="' + csEsc(r.name) + ' 등록"' + (can && r.on ? ' checked' : '') + (can ? '' : ' disabled') + ' onchange="rosterToggle(' + i + ',this.checked)">' +
        '<div class="rs-name"><b>' + csEsc(r.name) + '</b>' + note + '</div>' +
        (r.here ? '<span></span><span></span>' :
          '<input type="text" inputmode="numeric" autocomplete="off" maxlength="40" aria-label="' + csEsc(r.name) + ' 학생 비밀번호" class="' + (r.badS ? 'bad' : '') + '" value="' + csEsc(r.spw) + '" onchange="rosterEdit(' + i + ',\'spw\',this.value)">' +
          '<input type="text" inputmode="numeric" autocomplete="off" maxlength="40" aria-label="' + csEsc(r.name) + ' 학부모 비밀번호" class="' + (r.badP ? 'bad' : '') + '" value="' + csEsc(r.ppw) + '" onchange="rosterEdit(' + i + ',\'ppw\',this.value)">') +
        '</div>';
    });
    body.innerHTML = h + '</div>';
    var cls = el('rsCls').value.trim();
    go.disabled = _busy || !ready || !cls;
    go.textContent = _busy ? '등록하는 중...' : !cls ? '반 이름을 적어 주세요' : ready ? ready + '명 등록' : '등록할 학생이 없어요';
  }

  function drawDays() {
    var box = el('rsDays'); if (!box) return;
    box.innerHTML = [1, 2, 3, 4, 5, 6, 0].map(function (d) {
      var on = _days.indexOf(String(d)) >= 0;
      return '<button type="button" class="rs-day' + (on ? ' on' : '') + '" aria-pressed="' + on + '" onclick="rosterDay(' + d + ')">' + DAY_KO[d] + '</button>';
    }).join('');
  }

  window.openRoster = function () {
    if (typeof closeSidebar === 'function') closeSidebar();
    ensureDom();
    var dl = el('rsClsList'), set = {};
    Object.keys(students || {}).forEach(function (k) { var c = (students[k] || {}).cls; if (c) set[c] = 1; });
    dl.innerHTML = Object.keys(set).sort(function (a, b) { return a.localeCompare(b, 'ko'); }).map(function (c) { return '<option value="' + csEsc(c) + '">'; }).join('');
    drawDays(); draw();
    el('rosterOv').classList.add('open');
  };
  window.closeRoster = function () {
    if (_busy) return;
    var ov = el('rosterOv'); if (ov) ov.classList.remove('open');
    _daysTouched = _timeTouched = false;
    _rows = []; _file = ''; _msg = ''; _done = 0;        // 닫으면 읽은 명단(비밀번호)을 화면에서 지운다
    if (el('rsFile')) el('rsFile').value = '';
    if (el('rsFileName')) el('rsFileName').textContent = '엑셀(.xlsx) 파일. 이름·휴대전화·학부모 휴대폰 칸이 있어야 해요';
    draw();
  };
  window.rosterPick = async function (inp) {
    var f = inp.files && inp.files[0];
    if (!f) return;
    try { await rosterLoad(await f.arrayBuffer(), f.name); }
    catch (e) { _rows = []; _msg = '읽지 못했어요: ' + (e.message || e); draw(); }
    inp.value = '';
  };
  async function rosterLoad(buf, name) {
    var x = window.__xlsImport;
    if (!x || !x.readXlsx) throw new Error('엑셀 읽기 도구가 아직 준비되지 않았어요. 화면을 새로 고침해 주세요');
    var p = parse(await x.readXlsx(buf));
    _rows = p.rows; _file = name || ''; _msg = ''; _done = 0;
    el('rsFileName').textContent = _file + ' · ' + _rows.length + '명';
    if (p.grade) el('rsGrade').value = p.grade;
    await check();
  }
  window.rosterInput = function () {
    // 이미 요일이 정해진 반 이름을 적으면 그 요일을 보여 준다 (손대기 전에만)
    var cls = el('rsCls').value.trim();
    if (!_daysTouched) { _days = (typeof classDays !== 'undefined' && classDays[cls]) || ''; drawDays(); }
    if (!_timeTouched) { var tm = ((typeof classTimes !== 'undefined' && classTimes[cls]) || '').split('~'); el('rsSt').value = tm[0] || ''; el('rsEn').value = tm[1] || ''; }
    if (_rows.length) check(); else draw();
  };
  window.rosterDay = function (d) {
    d = String(d); _daysTouched = true;
    _days = _days.indexOf(d) >= 0 ? _days.replace(d, '') : [1, 2, 3, 4, 5, 6, 0].filter(function (x) { return (_days + d).indexOf(String(x)) >= 0; }).join('');
    drawDays();
  };
  window.rosterTime = function () { _timeTouched = true; };
  window.rosterToggle = function (i, on) { if (_rows[i]) { _rows[i].on = !!on; _rows[i].touched = true; draw(); } };
  window.rosterMid = function (i) { if (_rows[i] && _rows[i].mid) { _rows[i].spw = _rows[i].mid; check(); } };
  window.rosterEdit = function (i, f, v) { if (_rows[i]) { _rows[i][f] = String(v || '').trim(); check(); } };

  window.rosterSave = async function () {
    if (_busy) return;
    var cls = el('rsCls').value.trim(), grade = el('rsGrade').value, subj = el('rsSubj').value.trim() || '수학';
    if (!cls) { toast('반 이름을 적어 주세요'); return; }
    await check();                                   // 저장 직전에 한 번 더 (그 사이 다른 기기에서 학생이 추가됐을 수 있다)
    var list = _rows.filter(function (r) { return !r.here && !r.bad.length && r.on; });
    if (!list.length) { toast('등록할 학생이 없어요'); return; }
    var st = el('rsSt').value, en = el('rsEn').value;
    if (!!st !== !!en) { toast('수업 시간은 시작과 끝을 둘 다 적어 주세요'); return; }
    if (st && (!clsTimeOk(st) || !clsTimeOk(en) || st >= en)) { toast('끝나는 시간이 시작 시간보다 뒤여야 해요'); return; }
    // 반의 요일·시간: 적은 것만 바꾼다 (비워 둔 쪽은 지금 설정을 그대로 둔다)
    var curD = (typeof classDays !== 'undefined' && classDays[cls]) || '', curT = (typeof classTimes !== 'undefined' && classTimes[cls]) || '';
    var newD = _days || curD, newT = st ? st + '~' + en : curT, setDays = newD !== curD || newT !== curT;
    var when = [newD ? daysLabel(newD) : '', newT].filter(Boolean).join(' ');
    if (!confirm('[' + cls + '] ' + grade + ' · ' + subj + '\n학생 ' + list.length + '명을 등록합니다.' + (setDays ? '\n수업: ' + when : '') + '\n\n계속할까요?')) return;
    _busy = true; draw();
    try {
      var up = {}, now = Date.now();
      list.forEach(function (r, i) {
        var rec = { name: r.name, grade: grade, subj: subj, cls: cls, token: tuid(), at: now + i, studentPwHash: r.hs, parentPwHash: r.hp, studentPwFirst: r.hs, parentPwFirst: r.hp };
        if (r.school) rec.school = r.school;
        if (r.fam && list.some(function (x) { return x !== r && x.fam === r.fam && x.hp === r.hp; })) rec.fam = r.fam;   // 함께 등록되고 학부모 비밀번호도 같을 때만 묶는다
        up[db.ref('smStudents').push().key] = rec;
      });
      await db.ref('smStudents').update(up);
      list.forEach(function (r) { r.saved = true; r.here = true; });
      // 이 반에 정해 둔 교재가 있으면 새 학생에게도 배정한다
      if (window.clsBooksGive) { try { await clsBooksGive(Object.keys(up), cls); } catch (e0) {} }
      _done += list.length;
      var dayMsg = '';
      if (setDays) {
        var cd = { cls: cls, upd: Date.now() }, tp = newT.split('~');
        if (newD) cd.days = newD;
        if (tp[1]) { cd.st = tp[0]; cd.en = tp[1]; }
        if (typeof classStarts !== 'undefined' && classStarts[cls]) cd.start = classStarts[cls];
        try { await db.ref('smClassDays/' + clsKey(cls)).set(cd); dayMsg = ' · ' + when + ' 수업'; }
        catch (e2) { dayMsg = ' · 수업 요일·시간은 저장하지 못했어요'; }
      }
      toast(list.length + '명을 등록했어요' + dayMsg);
    } catch (e) { alert('등록하지 못했습니다: ' + (e.message || e)); }
    _busy = false;
    await check();
  };

  window.__roster = { load: rosterLoad, rows: function () { return _rows; }, parse: parse, guessGrade: guessGrade };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureDom); else ensureDom();
})();

/* admin-level.js — 관리자 전용: 학생을 누르면 다음 숙제프린트의 추천 난이도(Core·Plus·Max)와
   시험·숙제 결과 목록(진단지·원본 보기)을 보여 준다.
   수업 기록의 시험·숙제 결과로 그때그때 계산만 하고 어디에도 저장하지 않는다(학생·학부모 화면에는 나가지 않음).
   2026-12-30 숙제 이름이 하·중·상 → Core·Plus·Max 로 바뀜. 예전 기록의 하·중·상도 그대로 알아본다.
   기준: 결과 하나하나를 Core=1, Plus=2, Max=3으로 바꿔 평균을 낸다.
   - 숙제프린트(Core·Plus·Max가 적힌 것): 85% 이상 맞히면 한 단계 위, 60% 이상이면 그대로, 그보다 낮으면 한 단계 아래
   - 누적테스트: 80점 이상 Max, 55점 이상 Plus, 그 아래 Core (100점 기준)
   - 교재 숙제: 90% 이상 Max, 70% 이상 Plus, 그 아래 Core. 답만 보는 쉬운 문제가 많아 0.6배만 반영
   - 종류마다 최근 두 날짜만 쓰고 앞 날짜는 절반만 반영. 90일이 지난 결과와 미응시는 뺀다 */
(function () {
  var NAME = { 1: 'Core', 2: 'Plus', 3: 'Max' }, NUM = { core: 1, plus: 2, max: 3, '하': 1, '중': 2, '상': 3 };
  var DAYS = 90, WEIGHT = { print: 1, cumul: 1, book: 0.6 };
  var CUT = { cumul: [80, 55], book: [90, 70], print: [90, 70] };   // print: 난이도가 안 적힌 프린트
  function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function levelOf(t) { var m = /(?:^|[\s·(\-_])(core|plus|max|[상중하])\)?\s*$/i.exec(String(t || '')); return m ? NUM[m[1].toLowerCase()] : 0; }
  function md(d) { var p = String(d).split('-'); return +p[1] + '/' + +p[2]; }

  // ses: 그 학생의 수업 기록 → { level:'Core'|'Plus'|'Max'|null, rows:[{date,type,title,rate,to,why,used}] }
  function recommend(ses, todayStr) {
    var from = new Date(Date.parse(todayStr) - DAYS * 864e5).toISOString().slice(0, 10), all = [];
    Object.keys(ses || {}).forEach(function (rid) {
      var r = ses[rid];
      if (!r || !r.date || r.date < from || !r.tests || typeof r.tests !== 'object') return;
      Object.keys(r.tests).forEach(function (k) {
        var t = r.tests[k];
        if (!t || t.absent || !WEIGHT[t.type] || t.score == null || t.score === '' || !(Number(t.total) > 0) || !isFinite(Number(t.score))) return;
        all.push({ date: r.date, at: t.at || 0, type: t.type, title: String(t.title || ''), score: Number(t.score), total: Number(t.total), rate: Number(t.score) / Number(t.total) * 100, lv: t.type === 'print' ? (levelOf(t.title) || levelOf(t.code)) : 0 });
      });
    });
    all.sort(function (a, b) { return b.date.localeCompare(a.date) || b.at - a.at; });
    var dates = {}, seen = {}, sum = 0, wsum = 0, rows = [];
    all.forEach(function (x) {
      var key = x.type + '|' + x.title.replace(/\s+/g, '');
      if (seen[key]) return; seen[key] = 1;                 // 같은 시험을 다시 봤으면 마지막 것만
      var ds = dates[x.type] = dates[x.type] || [];
      if (ds.indexOf(x.date) < 0) ds.push(x.date);
      var rank = ds.indexOf(x.date);
      if (rank > 1) return;
      if (x.lv) {
        var step = x.rate >= 85 ? 1 : x.rate >= 60 ? 0 : -1;
        x.to = Math.max(1, Math.min(3, x.lv + step));
        x.why = x.to === x.lv ? NAME[x.lv] + ' 그대로' : step > 0 ? '한 단계 위로' : '한 단계 아래로';
      } else {
        var c = CUT[x.type];
        x.to = x.rate >= c[0] ? 3 : x.rate >= c[1] ? 2 : 1;
        x.why = NAME[x.to] + ' 수준';
      }
      var w = WEIGHT[x.type] * (rank ? 0.5 : 1);
      sum += x.to * w; wsum += w; rows.push(x);
    });
    if (!rows.length) return { level: null, rows: [] };
    var avg = sum / wsum;
    return { level: NAME[avg >= 2.5 ? 3 : avg >= 1.5 ? 2 : 1], avg: avg, rows: rows, bookOnly: rows.every(function (x) { return x.type === 'book'; }) };
  }

  function box() {
    var el = document.getElementById('dLevelCard');
    if (el) return el;
    var before = document.getElementById('dConsultCard');
    if (!before) return null;
    var st = document.createElement('style');
    st.textContent = '.lv-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.lv-top b{font-size:13px}.lv-pick{display:flex;gap:4px}' +
      '.lv-pick span{min-width:34px;text-align:center;padding:4px 9px;border-radius:9px;font-size:13px;font-weight:700;color:#8F8D9B;background:#F3F2F8}' +
      '.lv-all{display:flex;align-items:center;gap:5px;font-size:12.5px;color:#5F5B85;cursor:pointer;padding:4px 0}.lv-all input{width:16px;height:16px;accent-color:#5B4FA8;margin:0}.lv-pick span.on{background:#5B4FA8;color:#fff}.lv-sub{font-size:12px;color:#6E6C78}' +
      '.lv-day{font-size:12.5px;font-weight:700;color:#6E6C78;margin:12px 0 6px}' +
      '.lv-rows{margin-top:8px;font-size:12.5px;color:#3D3860;line-height:1.7}.lv-rows i{font-style:normal;color:#6E6C78}' +
      '.lv-more{margin-top:6px;font-size:12px;color:#6E6C78}.lv-more summary{cursor:pointer}.lv-more div{padding-top:4px;line-height:1.6;word-break:keep-all}';
    document.head.appendChild(st);
    el = document.createElement('div');
    el.className = 'card'; el.id = 'dLevelCard'; el.style.padding = '14px 18px';
    before.insertAdjacentElement('beforebegin', el);
    return el;
  }
  function draw() {
    var el = box();
    if (!el || !uid_) return;
    var ses = sessions[uid_], T = window.SM_GRADE_TYPES || {};
    var r = ses ? recommend(ses, today()) : null, open = el.dataset.sid === uid_ && !!el.querySelector('details[open]');
    el.dataset.sid = uid_;
    var all = !!(students[uid_] || {}).hwAll;   // 학생이 세 가지를 다 원한다고 체크해 둠 (smStudents/{id}/hwAll, admin-hwrec.js 의 smHwAll 이 저장)
    el.innerHTML = '<div class="lv-top"><b>추천 프린트 난이도</b><div class="lv-pick" role="img" aria-label="' + (all ? '추천 전부' : r && r.level ? '추천 ' + r.level : '추천 없음') + '">' +
      ['Core', 'Plus', 'Max', '전부'].map(function (k) { return '<span class="' + (k === (all ? '전부' : r && r.level) ? 'on' : '') + '">' + k + '</span>'; }).join('') + '</div>' +
      '<label class="lv-all"><input type="checkbox" id="lvAll"' + (all ? ' checked' : '') + '>학생이 전부 원함</label>' +
      '<span class="lv-sub">' + (all ? '세 가지를 다 주세요' + (r && r.level ? ' · 점수로는 ' + r.level : '') : !r ? '불러오는 중…' : !r.level ? '최근 ' + DAYS + '일 안에 채점 결과가 없어 아직 추천할 수 없어요' : r.bookOnly ? '교재 숙제만 보고 정했어요' : '선생님에게만 보여요') + '</span></div>' +
      (r && r.level ? '<div class="lv-rows">' + r.rows.map(function (x) {
        return '<div>' + md(x.date) + ' · ' + esc((T[x.type] || '') + (x.title && x.title !== T[x.type] ? ' · ' + x.title : '')) + ' <b>' + esc(x.score) + '/' + esc(x.total) + '</b> <i>(' + Math.round(x.rate) + '%) → ' + x.why + '</i></div>';
      }).join('') + '</div><details class="lv-more"' + (open ? ' open' : '') + '><summary>정하는 기준</summary><div>숙제프린트는 85% 이상 맞히면 한 단계 위, 60% 이상이면 그대로, 그보다 낮으면 한 단계 아래로 봐요. ' +
        '누적테스트는 80점 이상 Max, 55점 이상 Plus, 그 아래 Core. 교재 숙제는 90% 이상 Max, 70% 이상 Plus, 그 아래 Core로 보되 조금만 반영해요. 종류마다 최근 두 번을 쓰고, 앞의 것은 절반만 반영해 평균을 내요.</div></details>' : '');
    var ck = document.getElementById('lvAll'), sid = uid_;
    if (ck) ck.onchange = function () { smHwAll(sid, ck.checked, ck); };
  }
  // 시험·숙제 결과: 최근 세 날짜, '이전 결과 더 보기'로 모두. 줄 모양과 단추는 학생 화면과 같은 것(sm-grades.js)을 쓴다
  var _all = '';
  window.smResAll = function () { _all = uid_; drawTests(); };
  function drawTests() {
    var lv = box();
    if (!lv || !uid_) return;
    window.SM_DIAG_SID = uid_;   // 진단지·원본을 이 학생 것으로 찾는다
    var el = document.getElementById('dTestsCard');
    if (!el) { el = document.createElement('div'); el.className = 'card'; el.id = 'dTestsCard'; el.style.padding = '14px 18px'; lv.insertAdjacentElement('afterend', el); }
    var ses = sessions[uid_], by = {};
    Object.keys(ses || {}).forEach(function (k) { var r = ses[k]; if (r && r.date && window.smHasTests && smHasTests(r)) by[r.date] = Object.assign(by[r.date] || {}, r.tests); });
    var days = Object.keys(by).sort().reverse(), show = _all === uid_ ? days : days.slice(0, 3);
    el.innerHTML = '<div class="lv-top"><b>시험·숙제 결과</b><span class="lv-sub">' + (!ses ? '불러오는 중…' : !days.length ? '아직 넣은 결과가 없어요' : '원본은 올린 뒤 3일 동안만 받을 수 있어요') + '</span></div>' +
      show.map(function (d) { return '<div class="lv-day">' + esc(md(d)) + '</div>' + smTestsHtml(by[d], d); }).join('') +
      (days.length > show.length ? '<button class="btn-sm bo" style="margin-top:10px" onclick="smResAll()">이전 결과 더 보기 (' + (days.length - show.length) + '일)</button>' : '');
  }
  var rc = renderCal, rh = renderHeader;
  window.renderCal = renderCal = function () { var v = rc.apply(this, arguments); draw(); drawTests(); return v; };
  window.renderHeader = renderHeader = function () { var v = rh.apply(this, arguments); draw(); drawTests(); return v; };
  window.SM_LEVEL = { recommend: recommend, levelOf: levelOf };
})();

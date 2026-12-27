/* sm-today.js — '오늘 할 일' 계산 (화면 없이 데이터만).
   admin 첫 화면(admin-today.js)과 로그인 서버(Cloudflare Worker)의 아침 요약이 같은 계산을 쓴다.
   Worker에는 이 함수 본문을 그대로 붙여 넣는다 — 한쪽을 고치면 다른 쪽도 같이 고칠 것.

   입력 d = { students, planners, consults, stuConsults, tbQuestions, textbooks, freeQuestions, sessions, classDays }
     (Firebase 노드 값 그대로. 없으면 {} )
   now = 기준 시각(ms)
   날짜 기준
     - 플래너: 학생 화면과 같이 한국 시간 새벽 4시에 날짜가 넘어간다
     - 수업 기록: 한국 날짜 그대로 (반 수업 요일 smClassDays 기준) */
function smTodayCompute(d, now) {
  d = d || {};
  now = now || Date.now();
  var DAY = 86400000;
  function ymd(ms) {
    var t = new Date(ms);
    return t.getUTCFullYear() + '-' + String(t.getUTCMonth() + 1).padStart(2, '0') + '-' + String(t.getUTCDate()).padStart(2, '0');
  }
  function kst(ms, cut) { return ymd(ms + (9 - (cut || 0)) * 3600000); }
  function dow(dateStr) { var p = dateStr.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay(); }
  function obj(x) { return x && typeof x === 'object' ? x : {}; }
  function txt(v) { return v != null && String(v).trim() !== ''; }

  var students = obj(d.students);
  var sids = Object.keys(students).filter(function (k) { return students[k] && typeof students[k] === 'object'; });
  function who(sid) { var s = students[sid] || {}; return { sid: sid, name: String(s.name || '?'), cls: String(s.cls || '미지정') }; }
  function byCls(a, b) { return a.cls.localeCompare(b.cls, 'ko') || a.name.localeCompare(b.name, 'ko'); }

  var day = kst(now, 4), yday = kst(now - DAY, 4);
  var cday = kst(now, 0), cyday = kst(now - DAY, 0);

  // ── 플래너 ──
  var planToday = [], doneYday = [], noComment = [];
  sids.forEach(function (sid) {
    var ps = obj(obj(d.planners)[sid]);
    var hasPlan = false, hasDone = false;
    Object.keys(ps).forEach(function (pid) {
      var p = ps[pid];
      if (!p || typeof p !== 'object') return;
      var type = p.type === 'done' ? 'done' : 'plan';
      if (p.date === day && type === 'plan') hasPlan = true;
      if (p.date === yday && type === 'done') hasDone = true;
      // 어제·오늘 낸 플래너 중 코멘트가 없는 것
      if ((p.date === day || p.date === yday) && !txt(p.comment)) {
        var w = who(sid); w.pid = pid; w.date = p.date; w.type = type;
        noComment.push(w);
      }
    });
    if (!hasPlan) planToday.push(who(sid));
    if (!hasDone) doneYday.push(who(sid));
  });
  noComment.sort(function (a, b) { return byCls(a, b) || a.date.localeCompare(b.date) || a.type.localeCompare(b.type); });

  // ── 상담 요청 (안 읽은 것) ──
  var consults = [];
  sids.forEach(function (sid) {
    var par = 0, stu = 0, last = 0;
    [[d.consults, 'p'], [d.stuConsults, 's']].forEach(function (src) {
      var list = obj(obj(src[0])[sid]);
      Object.keys(list).forEach(function (cid) {
        var c = list[cid];
        if (!c || typeof c !== 'object' || c.isRead) return;
        if (src[1] === 'p') par++; else stu++;
        if ((c.ts || 0) > last) last = c.ts || 0;
      });
    });
    if (par || stu) { var w = who(sid); w.parent = par; w.student = stu; w.last = last; consults.push(w); }
  });
  consults.sort(function (a, b) { return b.last - a.last; });

  // ── 질문 ──
  // 교재 질문: 영상이 아직 없는 문제에 걸린 질문. 최근 36시간 안에 새로 체크한 것은 따로 센다
  var since = now - 36 * 3600000;
  var textbooks = obj(d.textbooks);
  var tbq = obj(d.tbQuestions);
  var books = [];
  Object.keys(tbq).forEach(function (tid) {
    var tb = obj(textbooks[tid]);
    var probs = obj(tb.problems);
    var waitNums = {}, newNums = {}, newStu = {};
    Object.keys(obj(tbq[tid])).forEach(function (sid) {
      if (!students[sid]) return;
      var nums = obj(tbq[tid][sid]);
      Object.keys(nums).forEach(function (num) {
        if (obj(probs[num]).youtubeUrl) return;
        waitNums[num] = 1;
        var at = obj(nums[num]).checkedAt || 0;
        if (at >= since) { newNums[num] = 1; newStu[sid] = 1; }
      });
    });
    var wait = Object.keys(waitNums).length;
    if (!wait) return;
    var nn = Object.keys(newNums).sort(function (a, b) { return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0) || a.localeCompare(b); });
    books.push({ tid: tid, title: String(tb.title || '교재'), wait: wait, newNums: nn, newStudents: Object.keys(newStu).length });
  });
  books.sort(function (a, b) { return b.newNums.length - a.newNums.length || b.wait - a.wait; });
  // 자유 질문: 영상 링크도 손글씨 풀이(solAt)도 없는 것
  var free = [];
  var fq = obj(d.freeQuestions);
  Object.keys(fq).forEach(function (sid) {
    if (!students[sid]) return;
    var n = 0, nNew = 0;
    Object.keys(obj(fq[sid])).forEach(function (pid) {
      var q = fq[sid][pid];
      if (!q || typeof q !== 'object' || txt(q.youtubeUrl) || q.solAt) return;
      n++;
      if ((q.createdAt || 0) >= since) nNew++;
    });
    if (n) { var w = who(sid); w.wait = n; w.fresh = nNew; free.push(w); }
  });
  free.sort(function (a, b) { return b.fresh - a.fresh || byCls(a, b); });

  // ── 수업 기록이 빠진 반 (반 수업 요일이 정해진 반만) ──
  var classDays = {};
  Object.keys(obj(d.classDays)).forEach(function (k) {
    var v = d.classDays[k];
    if (v && v.cls && v.days) classDays[String(v.cls)] = String(v.days);
  });
  function hasRec(r) {
    return !!(r && (r.eval != null || txt(r.prog) || txt(r.hwC) || txt(r.cli) || txt(r.comment) || txt(r.special) ||
      r.absent || r.late || txt(r.prevHw) || txt(r.note) || (r.tests && typeof r.tests === 'object' && Object.keys(r.tests).length)));
  }
  function recordsFor(dateStr) {
    var dw = String(dow(dateStr));
    var out = [];
    var groups = {};
    sids.forEach(function (sid) {
      var cls = who(sid).cls;
      if (!classDays[cls] || classDays[cls].indexOf(dw) < 0) return;
      (groups[cls] = groups[cls] || []).push(sid);
    });
    Object.keys(groups).sort(function (a, b) { return a.localeCompare(b, 'ko'); }).forEach(function (cls) {
      var missing = groups[cls].filter(function (sid) {
        var ss = obj(obj(d.sessions)[sid]);
        return !Object.keys(ss).some(function (rid) { var r = ss[rid]; return r && r.date === dateStr && hasRec(r); });
      }).map(who).sort(byCls);
      if (missing.length) out.push({ cls: cls, date: dateStr, total: groups[cls].length, missing: missing });
    });
    return out;
  }

  planToday.sort(byCls);
  doneYday.sort(byCls);
  return {
    day: day, yday: yday, cday: cday, cyday: cyday, at: now,
    students: sids.length,
    planToday: planToday,
    doneYday: doneYday,
    noComment: noComment,
    consults: consults,
    books: books,
    free: free,
    recordsYday: recordsFor(cyday),
    recordsToday: recordsFor(cday)
  };
}
if (typeof window !== 'undefined') window.smTodayCompute = smTodayCompute;

/* admin-voice.js — 선생님이 쓴 코멘트를 말투 본보기로 모으기 (2026-12-30)
   폰에서 적은 것도 빠지지 않게, 저장할 때가 아니라 노트북(PC)으로 관리자에 들어와 '오늘 할 일'을 읽을 때 한꺼번에 모은다.
   admin-today.js 의 tdLoad 가 이미 읽은 플래너·수업 기록을 넘겨주므로 더 읽는 것은 없다.
   모은 글은 로그인 서버(/claude/aic/mine)로 보낸다. 서버가 AI 초안과 비슷한 글에 표시를 붙이고, 풀이 컴퓨터(성민gram)가 받아 말투_예시.md 에 적는다.
   학생 이름은 보내기 전에 지운다. 다른 학생 이름은 '친구'로 바꾼다. */
var _voBusy = false;

function voIsPhone() { return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent); }
function voHash(t) { var h = 5381; for (var i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36); }
function voRe(t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// 이름을 지운 한 줄. 쓸 수 없는 글이면 ''
function voClean(text, name, names) {
  var t = String(text || '').replace(/\s+/g, ' ').trim();
  name = String(name || '').trim();
  var given = name.length >= 3 ? name.slice(1) : '';
  if (name.length >= 2) t = t.replace(new RegExp(voRe(name) + '(?:\\s*학생)?(?:이가|이는|이의|이도|이|가|는|은|의|도|아|야)?(?=[\\s,.!?~]|$)[,!~]*\\s*', 'g'), '');
  if (given) t = t.replace(new RegExp('(^|[.!?~]\\s*)' + voRe(given) + '(?:이|아|야)?[,!~]*(?=\\s)\\s*', 'g'), '$1')
                  .replace(new RegExp('(^|\\s)' + voRe(given) + '(?:아|야)(?=[\\s,.!?~]|$)[,!~]*\\s*', 'g'), '$1');
  names.forEach(function (n) { if (n !== name && n.length >= 3) t = t.split(n).join('친구'); });
  t = t.replace(/0\d{1,2}[- ]?\d{3,4}[- ]?\d{4}/g, '').replace(/\s+/g, ' ').trim();   // 전화번호
  return /[가-힣]/.test(t) ? t.slice(0, 600) : '';
}

// 저장된 코멘트 모두, 옛것부터 (빼는 글 없음: 성민 결정 2026-12-30)
function voRows(pl, ses) {
  var out = [], names = Object.keys(students).map(function (k) { return String((students[k] || {}).name || '').trim(); }).filter(Boolean);
  var add = function (kind, sid, id, date, text) {
    var t = text ? voClean(text, students[sid].name, names) : '';
    if (t) out.push({ k: kind + ':' + sid + ':' + id, text: t, date: String(date || '') });
  };
  Object.keys(students).forEach(function (sid) {
    if (!students[sid]) return;
    var p = pl[sid] || {}, s = ses[sid] || {};
    Object.keys(p).forEach(function (id) { if (p[id]) add('planner', sid, id, p[id].date, p[id].comment); });
    Object.keys(s).forEach(function (id) {
      var r = s[id];
      if (!r) return;
      add('homework', sid, id, r.date, r.comment);
      add('parent', sid, id, r.date, r.note);
      // 클리닉 칸에 저절로 쌓이는 '제목, 12/15, 80점'·'제목, 13/25점'·'제목, 15문항' 같은 점수 줄은 쓴 글이 아니므로 뺀다
      add('clinic', sid, id, r.date, String(r.cli || '').split('\n').filter(function (l) { return !/(\d+\s*\/\s*\d+|\d\s*문항|\d\s*점(\s*\([^)]*\))?)\s*$/.test(l); }).join(' '));
    });
  });
  return out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
}

async function voCollect(pl, ses) {
  if (_voBusy || voIsPhone() || !Object.keys(students || {}).length) return;
  _voBusy = true;
  try {
    var sent = [];
    try { sent = JSON.parse(localStorage.getItem('smVoSent') || '[]'); } catch (e) {}
    if (!Array.isArray(sent)) sent = [];
    var has = {}; sent.forEach(function (x) { has[x] = 1; });
    var mark = function (r) { return r.k + '|' + voHash(r.text); };
    var rows = voRows(pl || {}, ses || {}).filter(function (r) { return !has[mark(r)]; }), added = 0;
    for (var i = 0; i < rows.length; i += 25) {
      var part = rows.slice(i, i + 25).map(function (r) { return { k: r.k, text: r.text }; });
      var r = await smWorkerJson('/claude/aic/mine', JSON.stringify({ rows: part }), { 'Content-Type': 'application/json' });
      if (!r || typeof r.added !== 'number') return;
      added += r.added;
      sent = sent.concat(part.map(mark)).slice(-20000);
      try { localStorage.setItem('smVoSent', JSON.stringify(sent)); } catch (e) {}
    }
    if (added) toast('새 코멘트 ' + added + '개를 말투 파일에 적을게요');
  } catch (e) {   // 서버가 아직 옛 코드이거나 인터넷이 끊김: 다음에 들어올 때 다시 한다
  } finally { _voBusy = false; }
}

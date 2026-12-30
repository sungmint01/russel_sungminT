/* admin-voice.js — 선생님이 쓴 코멘트를 말투 본보기로 모으기 (2026-12-30)
   폰에서 적은 것도 빠지지 않게, 저장할 때가 아니라 노트북(PC)으로 관리자에 들어와 '오늘 할 일'을 읽을 때 한꺼번에 모은다.
   admin-today.js 의 tdLoad 가 이미 읽은 플래너·수업 기록을 넘겨주므로 더 읽는 것은 없다.
   모은 글은 로그인 서버(/claude/aic/mine)로 보낸다. 서버가 그 학생의 AI 초안과 비슷한 글을 빼고, 풀이 컴퓨터(성민gram)가 받아 말투_예시.md 에 적는다.
   학생 이름은 보내기 전에 지운다. 이름이 남는 글은 보내지 않는다. */
var VO_FROM = '2026-12-28';   // AI 초안을 기록하기 시작한 날. 그 전 글은 AI가 쓴 것인지 가릴 수 없어 모으지 않는다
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
  t = t.trim();
  if (given && t.indexOf(given) >= 0) return '';
  if (names.some(function (n) { return n.length >= 2 && t.indexOf(n) >= 0; })) return '';
  if (/\d{2,3}[- ]?\d{3,4}[- ]?\d{4}/.test(t)) return '';           // 전화번호
  return (t.match(/[가-힣]/g) || []).length >= 10 ? t.slice(0, 300) : '';
}

function voRows(pl, ses) {
  var out = [], names = Object.keys(students).map(function (k) { return String((students[k] || {}).name || '').trim(); }).filter(Boolean);
  var add = function (kind, sid, id, date, text) {
    if (!text || !(String(date) >= VO_FROM)) return;
    var t = voClean(text, students[sid].name, names);
    if (t) out.push({ k: kind + ':' + sid + ':' + id, text: t });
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
      // 클리닉 칸에는 '제목, 점수' 줄이 저절로 쌓인다. 문장으로 끝나는 줄만 선생님 글로 본다
      add('clinic', sid, id, r.date, String(r.cli || '').split('\n').filter(function (l) { return /[요다자해네어아지음함]\s*[.!~]*$/.test(l.trim()) && !/,\s*\d+\s*점/.test(l); }).join(' '));
    });
  });
  return out;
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
    for (var i = 0; i < rows.length; i += 50) {
      var part = rows.slice(i, i + 50);
      var r = await smWorkerJson('/claude/aic/mine', JSON.stringify({ rows: part }), { 'Content-Type': 'application/json' });
      if (!r || typeof r.added !== 'number') return;
      added += r.added;
      sent = sent.concat(part.map(mark)).slice(-4000);
      try { localStorage.setItem('smVoSent', JSON.stringify(sent)); } catch (e) {}
    }
    if (added) toast('직접 쓴 코멘트 ' + added + '개를 말투 파일에 적을게요');
  } catch (e) {   // 서버가 아직 옛 코드이거나 인터넷이 끊김: 다음에 들어올 때 다시 한다
  } finally { _voBusy = false; }
}

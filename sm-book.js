/* sm-book.js — 교재 숙제 진단지. student.html, view.html, admin.html (sm-diag.js 다음, sm-scan-orig.js 앞)
   교재 답안지에는 답만 있고 풀이가 없어 원인(5요소)은 낼 수 없다. 대신 소단원별로 몇 개 맞았는지 보여 준다.
   수업 기록의 결과(제목·점수·틀린 번호)만으로 그리므로 따로 저장하는 것이 없고, 예전 기록에도 나온다.
   SEC: 교재 답안지(정답/교재_XX.json)의 구역. { 단원 이름: [[묶음, 소단원, 문항 번호], …] } — 교재 답안지를 바꾸거나 새 교재를 더하면 여기도 고친다. */
(function () {
  var SEC = {
  "01 지수와 로그": [["쌍둥이 문제", "1 거듭제곱근 · 2 지수의 확장", "7~12"], ["숙제", "1 거듭제곱근 · 2 지수의 확장", "13~24"], ["쌍둥이 문제", "3 로그의 뜻 · 4 로그의 성질 · 5 상용로그", "31~36"], ["숙제", "3 로그의 뜻 · 4 로그의 성질 · 5 상용로그", "37~48"]],
  "02 지수함수": [["쌍둥이 문제", "1 지수함수와 그래프 · 2 지수함수의 활용", "57~64"], ["숙제", "1 지수함수와 그래프 · 2 지수함수의 활용", "65~88"]],
  "03 로그함수": [["쌍둥이 문제", "1 로그함수와 그래프 · 2 로그함수의 활용", "97~104"], ["숙제", "1 로그함수와 그래프 · 2 로그함수의 활용", "105~124"]],
  "04 지수·로그 방정식과 부등식": [["쌍둥이 문제", "1 지수방정식과 지수부등식 · 2 로그방정식과 로그부등식", "133~140"], ["숙제", "1 지수방정식과 지수부등식 · 2 로그방정식과 로그부등식", "141~160"]],
  "05 지수·로그함수의 그래프": [["쌍둥이 문제", "1 그래프로 푸는 방정식과 부등식", "165~168"], ["숙제", "1 그래프로 푸는 방정식과 부등식", "169~180"], ["쌍둥이 문제", "2 지수함수와 로그함수의 그래프", "185~188"], ["숙제", "2 지수함수와 로그함수의 그래프", "189~200"]],
  "06 삼각함수": [["쌍둥이 문제", "1 일반각과 호도법", "205~208"], ["숙제", "1 일반각과 호도법", "209~216"], ["쌍둥이 문제", "2 삼각함수", "223~228"], ["숙제", "2 삼각함수", "229~236"], ["쌍둥이 문제", "3 삼각함수의 각의 변환", "241~244"], ["숙제", "3 삼각함수의 각의 변환", "245~252"]],
  "07 삼각함수의 그래프": [["쌍둥이 문제", "1 삼각함수의 그래프", "257~260"], ["숙제", "1 삼각함수의 그래프", "261~268"], ["쌍둥이 문제", "2 삼각함수의 그래프의 변형", "275~280"], ["숙제", "2 삼각함수의 그래프의 변형", "281~292"], ["쌍둥이 문제", "3 삼각함수를 포함한 식의 최대와 최소", "297~300"], ["숙제", "3 삼각함수를 포함한 식의 최대와 최소", "301~308"]],
  "08 삼각방정식과 삼각부등식": [["쌍둥이 문제", "1 삼각방정식", "317~324"], ["숙제", "1 삼각방정식", "325~336"], ["쌍둥이 문제", "2 삼각부등식", "341~344"], ["숙제", "2 삼각부등식", "345~356"]],
  "09 사인법칙과 코사인법칙": [["쌍둥이 문제", "1 사인법칙", "363~368"], ["숙제", "1 사인법칙", "369~372"], ["쌍둥이 문제", "2 코사인법칙", "379~384"], ["숙제", "2 코사인법칙", "385~400"], ["쌍둥이 문제", "3 삼각형의 모양", "405~408"], ["숙제", "3 삼각형의 모양", "409~412"]],
  "10 삼각형의 넓이": [["쌍둥이 문제", "1 삼각형과 사각형의 넓이", "421~428"], ["숙제", "1 삼각형과 사각형의 넓이", "429~448"]],
  "11 등차수열": [["쌍둥이 문제", "1 등차수열", "453~456"], ["숙제", "1 등차수열", "457~468"], ["쌍둥이 문제", "2 등차수열의 합", "477~484"], ["숙제", "2 등차수열의 합", "485~496"]],
  "12 등비수열": [["쌍둥이 문제", "1 등비수열", "503~508"], ["숙제", "1 등비수열", "509~520"], ["쌍둥이 문제", "2 등비수열의 합", "527~532"], ["숙제", "2 등비수열의 합", "533~548"]],
  "13 수열의 합": [["쌍둥이 문제", "1 합의 기호 Σ", "553~556"], ["숙제", "1 합의 기호 Σ", "557~572"], ["쌍둥이 문제", "2 여러 가지 수열의 합", "581~588"], ["숙제", "2 여러 가지 수열의 합", "589~600"]],
  "14 수열의 귀납적 정의": [["쌍둥이 문제", "1 수열의 귀납적 정의", "605~608"], ["숙제", "1 수열의 귀납적 정의", "609~624"], ["쌍둥이 문제", "2 여러 가지 귀납적 정의", "633~640"], ["숙제", "2 여러 가지 귀납적 정의", "641~652"]],
  "15 수학적 귀납법": [["쌍둥이 문제", "1 수학적 귀납법", "659~662"], ["숙제", "1 수학적 귀납법", "663~670"]]
  };
  function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function nospace(s) { return String(s == null ? '' : s).replace(/\s+/g, ''); }
  function p3(n) { return String(n).padStart(3, '0'); }
  function has(v) { return v != null && v !== '' && isFinite(Number(v)); }

  // 이 결과의 구역. 단원 이름이 같고 문항 수가 만점과 맞을 때만 쓴다 (답안지가 바뀌었으면 틀린 표를 그리지 않게)
  function secOf(g) {
    var k = Object.keys(SEC).filter(function (t) { return nospace(t) === nospace(g.title) || (g.code && nospace(t) === nospace(g.code)); })[0];
    if (!k) return null;
    var list = SEC[k].map(function (s) { return { grp: s[0], name: s[1], ns: SM_DIAG.expandNums(s[2]) }; });
    var all = list.reduce(function (a, s) { return a.concat(s.ns); }, []);
    if (all.length !== Number(g.total)) return null;
    return SM_DIAG.expandNums(g.wrong).every(function (n) { return all.indexOf(n) >= 0; }) ? list : null;
  }

  function sheetHtml(g, date, name) {
    var dp = String(date || '').split('-'), wrong = SM_DIAG.expandNums(g.wrong), secs = secOf(g), total = Number(g.total);
    var h = '<div class="smd-top"><div class="smd-ttl"><b>' + esc(g.title || '교재 숙제') + ' 진단지</b><span>' +
      (dp.length === 3 ? +dp[1] + '월 ' + +dp[2] + '일 · ' : '') + '교재 숙제' + (name ? ' · ' + esc(name) : '') + '</span></div>' +
      '<button class="smd-pr" onclick="window.print()">인쇄</button><button class="smd-x" onclick="smDiagClose()" aria-label="닫기">×</button></div>';
    h += '<div class="smd-sum"><div class="smd-box"><div class="l">맞은 개수</div><div class="v">' + esc(g.score) + (has(g.total) ? '<small> / ' + esc(g.total) + '</small>' : '') + '</div></div>' +
      (total > 0 ? '<div class="smd-box"><div class="l">맞은 비율</div><div class="v">' + Math.round(Number(g.score) / total * 100) + '<small> %</small></div></div>' : '') + '</div>';
    if (secs) {
      h += '<div class="smd-sec">소단원별 결과</div><div class="smd-els">';
      secs.forEach(function (s) {
        var bad = s.ns.filter(function (n) { return wrong.indexOf(n) >= 0; }).length, ok = s.ns.length - bad;
        h += '<div class="smb-row"><div class="smb-n"><b>' + esc(s.name || s.grp) + '</b>' + (s.name ? '<span>' + esc(s.grp) + '</span>' : '') + '</div>' +
          '<div class="smd-el"><span class="bar"><i style="width:' + Math.round(ok / s.ns.length * 100) + '%"></i></span><span class="smd-v">' + ok + '<small> / ' + s.ns.length + '</small></span></div></div>';
      });
      h += '</div><div class="smd-sec">문항별 결과</div>';
      secs.forEach(function (s) {
        h += '<div class="smb-g">' + esc(s.grp + (s.name ? ' · ' + s.name : '')) + '</div><div class="smd-grid">' + s.ns.map(function (n) {
          var x = wrong.indexOf(n) >= 0;
          return '<div class="smd-q ' + (x ? 'x' : 'o') + '"><div class="n">' + p3(n) + '</div><div class="m">' + (x ? '✕' : '○') + '</div></div>';
        }).join('') + '</div>';
      });
    }
    h += '<div class="smd-sec">' + (wrong.length ? '다시 풀 문제' : '틀린 문제 없음') + '</div>';
    if (wrong.length) h += '<div class="smd-cz"><div>' + wrong.map(function (n) { return p3(n) + '번'; }).join(', ') + '</div></div>';
    return h + '<div class="smd-foot">교재 숙제는 답안지에 답만 적기 때문에 틀린 원인은 알 수 없어요. 어느 소단원에서 틀렸는지 보고 그 문제부터 다시 풀어 보세요.</div>';
  }

  function style() {
    if (document.getElementById('smbStyle')) return;
    var st = document.createElement('style'); st.id = 'smbStyle';
    st.textContent = '.smb-row{padding:4px 0}.smb-n{display:flex;gap:8px;align-items:baseline;font-size:12.5px;margin-bottom:4px}.smb-n b{font-weight:700;word-break:keep-all}.smb-n span{font-size:11.5px;color:#7B76A8;flex-shrink:0}' +
      '.smb-g{font-size:12px;color:#7B76A8;margin:10px 0 5px;word-break:keep-all}.smb-g:first-of-type{margin-top:0}';
    document.head.appendChild(st);
  }
  var kept = [];
  window.smBookOpen = function (i) { var k = kept[i]; if (!k) return; style(); SM_DIAG.showHtml(sheetHtml(k.g, k.date)); };
  window.smBookKept = function (i) { return kept[i]; };
  // 시험 결과 줄 아래 단추 (sm-grades.js가 부른다)
  window.smBookBtn = function (g, date) {
    if (!has(g.score) || !(secOf(g) || g.code)) return '';
    SM_DIAG.style();
    var i = kept.push({ g: g, date: date }) - 1;
    return '<button type="button" class="smd-btn" onclick="smBookOpen(' + i + ')">진단지 보기</button>';
  };
  window.SM_BOOK = { sheetHtml: sheetHtml, secOf: secOf };
})();

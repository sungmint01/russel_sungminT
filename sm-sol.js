/* sm-sol.js — 손글씨 풀이지 (admin.html · textbook_q.html 공용)
   풀이를 열 때만 불러온다. 글씨체 파일(fonts/SungminHand12.otf, 2027-01-02 어사이드가 만들고 세 번 고친 글꼴에 아래 PUA 코드만 더한 것)·수식(KaTeX)도 그때 받는다.
   SmSol.norm(값)                 풀이 JSON을 검사해서 { ok, sol, err } 로 돌려준다
   SmSol.render(칸, 풀이, 정보)    풀이지를 그린다 → Promise<{ pages, warns, missing }>
   SmSol.print(풀이, 정보)         A4 쪽으로 다시 그려 인쇄(PDF로 저장) 창을 연다
   SmSol.save(풀이, 정보, 'pdf'|'img')  A4 쪽을 그림으로 바꿔 PDF 파일·사진 파일로 바로 내려 준다 (인쇄 앱이 없어도 된다)
   서버·DB로 보내는 것은 없다. */
(function () {
'use strict';
if (window.SmSol) return;
var KX = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/';
var KX_CSS = 'sha384-nB0miv6/jRmo5UMMR1wu3Gz6NLsoTkbqJghGIsx//Rlm+ZU03BU6SQNC66uf4l5+';
var KX_JS = 'sha384-7zkQWkzuo3B5mTepMUcHkMB5jZaolc2xDwL6VFqjFALcbeS9Ggm/Yr2r3Dy4lfFg';
var GFONT = 'https://fonts.googleapis.com/css2?family=Single+Day&family=Noto+Serif+KR:wght@400;600&display=swap';
var FONT_URL = 'fonts/SungminHand12.otf';
// 크기 (선생님이 정함): 문제 9pt = 12px. 풀이 손글씨는 인쇄 글씨 7.5pt와 같은 크기로 보이게 12px
// (손글씨체는 같은 숫자여도 작게 보인다. 한글 높이가 문제 글씨체의 0.83배). 줄 간격 ROW, 선 굵기 LW
// 2026-12-28 새 글씨체는 한글이 예전보다 1.1배 크게 그려져 있어, 보이는 크기가 그대로이게 11px로 쓴다
// 2027-01-02 가장 긴 글자(log: 위 0.8 + 아래 0.46em)도 한 줄의 80% 안에 들게 줄 간격 14 → 17 (글자 크기는 그대로)
var ROW = 17, FS = 11, LW = 0.9, QFS = 12, FOOT = 56, K = ROW / 36;
function P(n) { return (Math.round(n * K * 10) / 10) + 'px'; }
// 선생님 글씨체에 들어 있는 글자 (없는 글자는 다른 손글씨체로 나온다)
var HAN = "가각간갈감값갔강갖같개객거건걸검것게겠겨격견결겹경계고곡곱곳공과관광괜교구국군굵궁권귀규균그극근글금급기긴길김깊까깔깝꺼꺾께꼭꼴꼼꽤꾸꿀끊끔끝나난날남납났낮내낸낼냈냐너널넓넘넣네넷년념노논높놓누눈눗눠뉴느는늘능늦니닌님다단닫달닮담답당닿대댓더던덜덟덧데도독돌동됐되된될됩두둔둘뒤드득든들듭등디따때떤떨떻또뚜뜻라란랄람랑래램랬량러런럴럼럽렇레려력련렬렴렵렷령례로록론뢰료루룬류률르른를름리린릴림립링마막만많말망맞매머먼멀메며면명몇모목몫무묶문물므미민밀및밑바박밖반받발방배백버번벌범법베벡변별병보복본볼봐봤부북분불브비빠빨빼뺄뽑뾰뿐사산살삼삿상새색생서석선설섯성세센셈셋소속솟송쇄수숙순술숫쉬쉽스습승시식신실심쌍써썼쓰쓴쓸씬아악안않알암았앙앞애야약얇양얕어억언얻얼엄업없엇었에여역연열였영옆예오온올옮옳와완왔왕왜외왼요용우운울움워원월위유육율으은을음응의이인일임입잇있자작잘잡장재쟁저적전절점접정제젠져졌조족존좀좁종좋좌주준줄중줬즉증지직진질짐집짓징짝짧째쪼쪽찍차찮찰참창찾채책챙처천철첫청체쳐초총최추축출충취츠측층치칙친칭카커컴케코크큰클큼키킨타탄탕태택터턴테템토통투트특틀티팁팅파판패퍼페편평폐포폭표풀퓨프플피필하학한할함합항해핵했행향허헌험헷현형호홀홉화확환활황회획효후훨휘히힌";
var OTH = "!\"%'()*+,-./0123456789:;<=>?ABCDEFGHIJKLMNOPQRSTUVWXYZ[]abcdefghijklmnopqrstuvwxyz{|}~°±·×÷ΔΣαβγθπφω…′※←↑→↓↔⇒⇔∈∑−∙√∞∠∣∥∩∪∫∴∵∼≈≠≤≥⊂⊥⋅⋯①②③④⑤△▵○★✓⟶ㄱㄴㄷψ액∽띄붙낱옴꿈탭";
// 같은 글자의 다른 모양 (자주 쓰는 숫자·문자·기호)
var ALT = {"0":[57344,57345,57346],"1":[57347,57348,57349],"2":[57350,57351,57352],"3":[57353,57354,57355],"4":[57356,57357,57358],"5":[57359,57360,57361],"6":[57362,57363,57364],"7":[57365,57366],"8":[57368,57369,57370],"9":[57371],"y":[57372,57373,57374],"=":[57375,57376,57377],"(":[57378,57379,57380],"−":[57381,57382,57383],"x":[57384,57385,57386],"+":[57387,57388,57389],"a":[57390,57391,57392],")":[57393,57394,57395],"의":[57396,57397],"최":[57398,57399],"대":[57400,57401],"⇒":[57402,57403,57404],"진":[57405,57406],"수":[57407,57408],"가":[57409,57410],">":[57411],"<":[57412,57413,57414],",":[57415,57416,57417],"나":[57418],"밑":[57419,57420],"조":[57421,57422],"건":[57423,57424],":":[57425,57426,57427],".":[57428,57429,57430],"∴":[57431,57432,57433],"일":[57434,57435],"때":[57436,57437],"b":[57438,57439,57440],"⇔":[57441,57442],"축":[57443,57444],"위":[57445],"치":[57446],"에":[57447,57448],"라":[57449,57450],"소":[57451],"①":[57452],"≤":[57453,57454,57455],"M":[57456,57457,57458],"f":[57459,57460,57461],"m":[57462,57463,57464],"②":[57465],"A":[57466,57467,57468],"B":[57469,57470,57471],"t":[57472,57473,57474],"이":[57475,57476],"므":[57477,57478],"로":[57479,57480],"k":[57481,57482,57483],"역":[57484,57485],"함":[57486,57487],"점":[57488,57489],"근":[57490,57491],"o":[57492],"q":[57494,57495,57496],"n":[57497,57498,57499],"c":[57500],"×":[57501,57502],"p":[57503,57504,57505],"불":[57506,57507],"능":[57508],"→":[57509],"평":[57510,57511],"을":[57512],"솟":[57513],"값":[57514,57515],"산":[57516],"술":[57518],"기":[57520,57521],"하":[57522,57523],"균":[57524,57525],"≥":[57526,57527,57528],"⟶":[57529,57530,57531],"는":[57532],"정":[57533],"되":[57534],"어":[57535],"야":[57536,57537],"서":[57538,57539],"양":[57540],"변":[57541,57542],"인":[57543],"시":[57544],"지":[57545,57546],"날":[57547],"개":[57548],"포":[57549,57550],"α":[57551],"K":[57552]};
var LOG = [57600,57601,57602,57603];   // log 한 낱말로 쓴 모양
// 첨자용 굵은 글자 (2027-01-02 글꼴 9): 지수·아래첨자는 60%로 줄여 그려서 획이 얇아 보였다. 획을 미리 굵게 그린 글자를 U+E500 부터 넣어 두고 첨자 안에서만 쓴다
// 순서는 어사이드의 SungminHand_script.json 과 같다 (본문 글자 → U+E500 + 순번). 표에 없는 글자(한글, √ 등)는 본문 글자를 줄여 쓴다
var SCR = {}, TNY = {};
Array.from('0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+−-=(),./′∞→αβγθπφω×÷·±<>≤≥≠|!°√[]%').forEach(function (c, i) { SCR[c] = 0xE500 + i; });
// 글꼴 10 (어사이드 5차): 분수용(84%) 글자는 첨자용 번호 + 0x100 (U+E600~), 아주 작은 자리용(48~50%) 24자는 U+E700~
Array.from('0123456789nkmijxabpq+−-=cdefghlorstuvwyzABCDEFGHIJKLMNOPQRSTUVWXYZ(),./′∞→αβγθπφω×÷·±<>≤≥≠|!°√[]%').forEach(function (c, i) { TNY[c] = 0xE700 + i; });
// 글자 벌: 0 본문, 1 분수(84%), 2 첨자(55~66%), 3 아주 작은 자리(48~50%), 4 덧붙임 글(74%). 표에 없는 글자는 한 단계 큰 벌, 그것도 없으면 본문 글자를 쓴다
// 글꼴 12 (어사이드 7차): 덧붙임 글용 = 영문·숫자·기호는 첨자용 번호 + 0x300 (U+E800~), 한글 548자는 유니코드 순서로 U+E900~
var NOTE = {};
Array.from(HAN + OTH).filter(function (c) { return c >= '가' && c <= '힣'; }).sort().forEach(function (c, i) { NOTE[c] = 0xE900 + i; });
function small(c, gs) { return gs === 4 ? (NOTE[c] || (SCR[c] ? SCR[c] + 0x300 : 0)) : gs === 3 ? (TNY[c] || SCR[c]) : gs === 2 ? SCR[c] : gs === 1 ? (SCR[c] ? SCR[c] + 0x100 : 0) : 0; }
var COV = {};
Array.from(HAN + OTH + ' ').forEach(function (c) { COV[c] = 1; });
// 폰의 '기기 글꼴'이 웹 글씨체를 덮어쓰는 브라우저(삼성 인터넷)가 있다. 글씨체 파일에는 같은 글자가 기기 글꼴에 없는 코드(U+E200~)로도 들어 있어, 그 코드로 그리면 덮어쓰지 못한다
var PUA = {};
Array.from(HAN + OTH).forEach(function (c, i) { PUA[c] = 0xE200 + i; });

var CSS = [
'.ss-view{position:relative;overflow:auto;-webkit-overflow-scrolling:touch;background:#ECEAF4;border-radius:12px}',
'.ss-sizer{position:relative;overflow:hidden}',
'.ss-stage{position:absolute;left:0;top:0;transform-origin:0 0;width:210mm}',
'.ss-page{width:210mm;height:297mm;padding:15mm 16mm 12mm;position:relative;overflow:hidden;box-sizing:border-box;font-family:Pretendard,-apple-system,sans-serif;font-size:14px;font-weight:400;line-height:normal;letter-spacing:normal;text-align:left;word-break:normal;color:#3D3860;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}',
'.ss-page *{box-sizing:border-box}',
'.ss-page+.ss-page{margin-top:14px}',
'.ss-page.ss-flow{height:auto;padding:16px 14px 12px}',
'.ss-flow .ss-hd{flex-wrap:wrap;gap:2px 8px}',
'.ss-flow .ss-ft{position:static;margin-top:12px}',
'.ss-hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1.5px solid #6B5FB8;padding-bottom:8px}',
'.ss-hd b{font-size:15px;letter-spacing:-.2px;color:#453D78}',
'.ss-hd b span{font-weight:500;color:#8B7FD9;margin-left:7px;font-size:11.5px}',
'.ss-hd small{font-size:10px;color:#7B76A8;font-variant-numeric:tabular-nums}',
'.ss-tag{display:inline-block;font-size:9.5px;font-weight:700;letter-spacing:.7px;color:#6B5FB8;background:#F2EFFC;border-radius:5px;padding:2px 8px;margin:14px 0 8px}',
'.ss-tag.ss-m{color:#357A63;background:#E9F6F1}',
'.ss-tag small{font-weight:500;letter-spacing:0;margin-left:6px}',
'.ss-q{font-family:"Noto Serif KR",serif;font-size:' + QFS + 'px;line-height:1.95;color:#1d1b2e;padding:1px 3px 12px;border-bottom:1px dashed #C4C0DA;overflow-wrap:anywhere}',
'.ss-q .ss-num{font-family:Pretendard,sans-serif;font-weight:800;font-size:14.5px;margin-right:6px;color:#1d1b2e}',
'.ss-q .ss-tx{font-family:ui-monospace,monospace;font-size:.9em}',
'.ss-ch{display:flex;flex-wrap:wrap;gap:0 22px;margin-top:2px}',
'.ss-fig{display:block;margin:8px auto 0;border-radius:6px}',
'.ss-sol{position:relative;margin-top:6px;padding:0 0 0 14px;background:repeating-linear-gradient(180deg,transparent 0 ' + (ROW - 1) + 'px,rgba(107,95,184,.11) ' + (ROW - 1) + 'px ' + ROW + 'px)}',
'.ss-sol:after{content:"";position:absolute;top:0;bottom:0;left:5px;width:1px;background:rgba(240,166,196,.45)}',
'.ss-hwz{font-family:"SungminHand","Single Day",cursive;font-size:' + FS + 'px;line-height:' + ROW + 'px;color:#141414;transform:translateY(' + P(5) + ')}',
'.ss-b{position:relative}',
// 풀이 줄이 짧으면 두 단으로 나눠 쓴다 (오른쪽이 비지 않게)
'.ss-hwz.ss-cols{display:flex;align-items:flex-start}.ss-col{flex:0 0 50%;width:50%;min-width:0;position:relative}.ss-col+.ss-col{padding-left:14px}.ss-div{position:absolute;top:0;bottom:0;left:calc(50% + 11px);width:1px;background:rgba(240,166,196,.45)}',
'.ss-ln{display:flex;flex-wrap:wrap;align-items:flex-end;min-height:' + ROW + 'px;white-space:nowrap}',
'.ss-ln.ss-nw{flex-wrap:nowrap}',
'.ss-w{display:flex;align-items:flex-end;height:' + ROW + 'px;flex:none}',
'.ss-w.ss-tall{height:' + (ROW * 2) + 'px}',
'.ss-g{display:inline-block}.ss-sp{display:inline-block}',
'.ss-fr{display:inline-flex;flex-direction:column;align-items:center;margin:0 1px;transform:translateY(' + P(-9) + ')}',
'.ss-fr>span{display:flex;height:' + P(21) + ';align-items:center}.ss-fr .ss-g{line-height:' + P(21) + '}',
'.ss-fr>i{display:block;width:120%;height:' + LW + 'px;background:#141414;border-radius:2px;margin:0}',
'.ss-fr .ss-fr{font-size:.78em;transform:none;margin:0 2px}.ss-fr .ss-fr>span{height:' + P(17) + '}.ss-fr .ss-fr .ss-g{line-height:' + P(17) + '}.ss-fr>span.ss-deep{height:auto;padding:' + P(2) + ' 0}',
'.ss-frm{font-size:.84em;margin:0 4px;transform:translateY(' + P(6) + ')}.ss-frm>span{height:' + P(25) + '}.ss-frm .ss-g{line-height:' + P(25) + '}',
'.ss-ul,.ss-circ,.ss-an{position:relative;display:flex;align-items:flex-end}',
// 밑줄·동그라미가 글자를 가리지 않게: 밑줄은 글자 꼬리(g·y, 아래첨자, 분모)보다 아래에 긋고, 동그라미는 안의 글보다 넉넉하게 두른다(분수가 들어 있으면 두 줄 높이로)
'.ss-ul:after{content:"";position:absolute;left:-2px;right:-2px;bottom:' + P(-2) + ';height:' + LW + 'px;border-radius:2px;background:#141414}',
'.ss-ul.ss-lo:after{bottom:' + P(-5) + '}.ss-tall .ss-ul:after,.ss-ul.ss-hasfr:after{bottom:' + P(-3) + '}',
'.ss-circ{padding:0 ' + P(9) + ';margin:0 ' + P(3) + '}',
'.ss-circ>svg{position:absolute;left:-1px;top:' + P(2) + ';width:calc(100% + 2px);height:' + P(35) + ';overflow:visible}',
'.ss-circ.ss-lo>svg{height:' + P(38) + '}',
'.ss-tall .ss-circ>svg,.ss-circ.ss-hasfr>svg{top:auto;bottom:' + P(-12) + ';height:' + P(68) + '}',
'.ss-circ.ss-hasfr{padding:0 ' + P(10) + '}',
'.ss-circ.ss-rnd{padding:0 ' + P(11) + '}.ss-circ.ss-rnd>svg{left:50%;width:' + P(38) + ';height:' + P(38) + ';margin-left:' + P(-19) + ';top:' + P(0) + '}.ss-circ>svg circle{fill:none;stroke:#141414;stroke-width:' + LW + 'px}',
'.ss-hwz svg path{fill:none;stroke:#141414;stroke-width:' + LW + ';stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}',
'.ss-sup,.ss-sub{display:flex;align-items:flex-end;font-size:.6em;transform:translateY(' + P(-13) + ');margin-left:-1px}',
'.ss-sub{transform:translateY(' + P(7) + ')}',
'.ss-sup .ss-g,.ss-sub .ss-g{line-height:' + ROW + 'px;-webkit-text-stroke:0.3px #141414;paint-order:stroke fill}',
'.ss-sup .ss-fr,.ss-sub .ss-fr{transform:translateY(' + P(-6) + ');font-size:1em;margin:0 1px}',
'.ss-sup .ss-fr>span,.ss-sub .ss-fr>span{height:' + P(17) + '}.ss-sup .ss-fr .ss-g,.ss-sub .ss-fr .ss-g{line-height:' + P(17) + '}',
'.ss-sup .ss-sup,.ss-sub .ss-sub,.ss-sup .ss-sub,.ss-sub .ss-sup{font-size:.8em}',
// 지수 안의 지수·아래첨자 안의 아래첨자는 조금만 더 올리고 내린다(윗줄·아랫줄 글자와 닿지 않게)
'.ss-sup .ss-sup{transform:translateY(' + P(-4.5) + ')}.ss-sub .ss-sub{transform:translateY(' + P(4.5) + ')}',
// log: 손글씨체의 l·o·g 는 크고 벌어져 있어 한 낱말로 안 보인다. 붙여 쓰고 o 를 줄인다. 밑은 g 의 꼬리에 겹치지 않게 띄우고, 더 작게 더 아래에 쓴다
'.ss-fn{margin-right:-.12em}.ss-sub.ss-lb{font-size:.55em;margin-left:2px;transform:translateY(' + P(12) + ')}',
'.ss-note{display:flex;align-items:flex-end;font-size:.74em;margin-left:1.4em}',
'.ss-sq{display:flex;align-items:flex-end}',
'.ss-rd{display:flex;align-items:flex-end;position:relative;padding-left:.5em;margin:0 1px}',
'.ss-rd>svg{position:absolute;left:0;top:calc(50% - .62em);width:.52em;height:1em;overflow:visible}',
'.ss-rad{display:flex;align-items:flex-end;position:relative;padding:0 3px 0 2px}',
'.ss-rad:before{content:"";position:absolute;left:-1px;right:0;top:calc(50% - .62em);height:' + LW + 'px;border-radius:2px;background:#141414}',
// 루트 안에 지수가 있으면 지수를 조금 낮추고 윗줄을 그 위로 올린다. 분수가 있으면 윗줄을 분자 위에, 꺾인 획을 분모 아래까지
'.ss-rd.ss-hi>svg{top:calc(50% - .86em);height:1.24em}.ss-rd.ss-hi>.ss-rad:before{top:calc(50% - .86em)}.ss-rad .ss-sup{transform:translateY(-.68em)}',
'.ss-sqhi>.ss-ix{transform:translateY(-1.45em)}.ss-fr>span.ss-rtden{padding-top:' + P(5) + '}',
'.ss-rd.ss-tall>svg{top:' + P(4) + ';height:calc(100% - ' + P(4) + ')}.ss-rd.ss-tall>.ss-rad:before{top:' + P(4) + '}',
'.ss-ix{display:flex;align-items:flex-end;font-size:.5em;transform:translateY(-.95em);margin-right:-.5em}.ss-ix .ss-g{-webkit-text-stroke:0.3px #141414;paint-order:stroke fill}',
'.ss-ov{display:flex;align-items:flex-end;position:relative}',
'.ss-ov:before{content:"";position:absolute;left:1px;right:1px;top:calc(50% - .44em);height:' + LW + 'px;border-radius:2px;background:#141414}',
'.ss-nrow{position:relative;height:' + (ROW * 2) + 'px}',
'.ss-nrow>svg{position:absolute;left:0;top:0;width:100%;height:' + ROW + 'px;overflow:visible}',
'.ss-nt{position:absolute;top:' + ROW + 'px;display:flex;align-items:flex-end;height:' + ROW + 'px;white-space:nowrap}',
'.ss-ft{position:absolute;left:16mm;right:16mm;bottom:9mm;display:flex;justify-content:space-between;font-size:9px;color:#AAA5C8}',
'@media screen{#smSolPrint{position:absolute;left:-10000px;top:0;width:210mm;visibility:hidden}}',
'@media print{html.ss-printing body>*:not(#smSolPrint){display:none!important}html.ss-printing,html.ss-printing body{background:#fff!important;margin:0!important;padding:0!important;height:auto!important;min-height:0!important;overflow:visible!important;position:static!important}#smSolPrint{display:block}#smSolPrint .ss-page{margin:0!important;break-after:page;page-break-after:always}#smSolPrint .ss-page:last-child{break-after:auto;page-break-after:auto}}'
].join('\n');

var SYM = { alpha: 'α', beta: 'β', gamma: 'γ', theta: 'θ', pi: 'π', phi: 'φ', omega: 'ω', Delta: 'Δ', Sigma: 'Σ', sum: '∑', int: '∫',
  times: '×', cdot: '·', div: '÷', pm: '±', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', sim: '∼', infty: '∞',
  to: '→', rightarrow: '→', leftarrow: '←', leftrightarrow: '↔', Rightarrow: '⇒', Leftrightarrow: '⇔', iff: '⇔', therefore: '∴', because: '∵',
  angle: '∠', triangle: '△', perp: '⊥', parallel: '∥', 'in': '∈', subset: '⊂', cup: '∪', cap: '∩', cdots: '⋯', ldots: '…', dots: '…',
  circ: '°', prime: '′', mid: '∣', uparrow: '↑', downarrow: '↓', star: '★', checkmark: '✓', lt: '<', gt: '>', quad: ' ', qquad: ' ' };
var WRAP = { text: 1, mathrm: 1, mathbf: 1, mathit: 1, textbf: 1, operatorname: 1, mbox: 1, displaystyle: 0 };
var DI = [['<=', '≤'], ['>=', '≥'], ['!=', '≠'], ['->', '→'], ['=>', '⇒'], ['...', '⋯']];

function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* ── 한 줄 글 읽기: ^{ } _{ } \frac{ }{ } \sqrt{ } 와 기호 이름 ── */
var FN = { sin: 1, cos: 1, tan: 1, log: 1, ln: 1, lim: 1, max: 1, min: 1, sec: 1, csc: 1, cot: 1, exp: 1, det: 1, gcd: 1, lcm: 1, deg: 1 };
function parse(src, warn) {
  var S = Array.from(src), i = 0;
  warn = warn || function () {};
  function ch(c) { return { k: 'ch', c: c === '-' ? '−' : c === '*' ? '×' : c === "'" ? '′' : c }; }
  function chars(s) { return Array.from(s).map(function (c) { return { k: 'ch', c: c }; }); }
  function seq(stop) {
    var out = [];
    while (i < S.length) {
      if (stop && S[i] === stop) { i++; return out; }
      if (S[i] === '}' || S[i] === '\u0002') { if (stop) return out; i++; continue; }
      var a = atom(); for (var j = 0; j < a.length; j++) out.push(a[j]);
    }
    return out;
  }
  // 이미 ( ) 한 쌍으로 전체가 묶여 있는가
  function wrapped(g) {
    var v = g.filter(function (x) { return x.k !== 'sp'; }), d = 0;
    if (!(v[0].k === 'ch' && v[0].c === '(' && v[v.length - 1].k === 'ch' && v[v.length - 1].c === ')')) return false;
    for (var j = 0; j < v.length; j++) { if (v[j].k === 'ch' && v[j].c === '(') d++; else if (v[j].k === 'ch' && v[j].c === ')') { d--; if (d === 0 && j < v.length - 1) return false; } }
    return true;
  }
  function arg() {
    while (S[i] === ' ') i++;
    if (S[i] === '{') { i++; return seq('}'); }
    return i < S.length ? atom() : [];
  }
  function script() {
    if (S[i] === '{') { i++; return seq('}'); }
    if (S[i] === '\\' || S[i] === '\u0001') return atom();
    var out = [];
    if (S[i] === '-' || S[i] === '+' || S[i] === '−') out.push(ch(S[i++]));
    if (/[0-9]/.test(S[i] || '')) { while (i < S.length && /[0-9]/.test(S[i])) out.push(ch(S[i++])); }
    else if (i < S.length && S[i] !== ' ') { var a = atom(); for (var j = 0; j < a.length; j++) out.push(a[j]); }
    return out;
  }
  function atom() {
    var c = S[i];
    if (c === '\u0001') { var m = S[i + 1].charCodeAt(0) - 48; i += 2; return [{ k: 'mark', m: m, kids: seq('\u0002') }]; }
    if (c === '{') {
      i++; var g = seq('}');
      // { 여러 글자 }^2 : 종이에는 중괄호가 안 보여 2(k-1)^2 처럼 틀린 식이 된다. 소괄호로 묶어 보인다
      if (S[i] === '^' && g.filter(function (x) { return x.k !== 'sp'; }).length > 1 && !wrapped(g)) {
        warn('{ }로 묶은 식에 지수가 붙어 있어 ( )로 묶어 보였어요. 식을 확인해 주세요');
        return [ch('(')].concat(g, [ch(')')]);
      }
      return g;
    }
    if (c === '$') { i++; return []; }
    if (c === '^' || c === '_') { i++; var sc = slash(script()); if (!sc.length) { warn((c === '^' ? '지수' : '아래첨자') + '가 비어 있어요'); return []; } return [{ k: c === '^' ? 'sup' : 'sub', kids: sc }]; }
    if (/\s/.test(c)) { var w0 = i; while (i < S.length && /\s/.test(S[i])) i++; return [{ k: 'sp', n: i - w0 }]; }
    if (c === '\\') {
      i++;
      var name = '';
      if (/[A-Za-z]/.test(S[i] || '')) { while (i < S.length && /[A-Za-z]/.test(S[i])) name += S[i++]; }
      else name = S[i++] || '';
      if (name === 'frac' || name === 'dfrac' || name === 'tfrac') { var n = arg(), d = arg(); if (!n.length || !d.length) warn('분수의 분자나 분모가 비어 있어요'); return [{ k: 'fr', num: n, den: d }]; }
      if (name === 'sqrt') { var ix = null; if (S[i] === '[') { i++; ix = seq(']'); } return [{ k: 'sqrt', ix: ix, kids: arg() }]; }
      if (name === 'overline' || name === 'bar' || name === 'vec') return [{ k: 'over', kids: arg() }];
      if (name === 'left' || name === 'right') { if (S[i] === '.') i++; return []; }
      if (WRAP.hasOwnProperty(name)) return WRAP[name] ? arg() : [];
      if (name === '\\' || name === ',' || name === ';' || name === ':' || name === ' ') return [{ k: 'sp' }];
      if (name === '!') return [];
      if (SYM.hasOwnProperty(name)) return SYM[name] === ' ' ? [{ k: 'sp' }] : [{ k: 'ch', c: SYM[name] }];
      if (!FN.hasOwnProperty(name)) warn('모르는 기호 이름이 글자 그대로 보여요: \\' + name);
      return chars(name);
    }
    for (var q = 0; q < DI.length; q++) { var dg = DI[q][0]; if (S.slice(i, i + dg.length).join('') === dg) { i += dg.length; return [{ k: 'ch', c: DI[q][1] }]; } }
    i++; return [ch(c)];
  }
  // 지수·아래첨자 안의 a/b 는 작은 분수로
  function slash(ns) {
    var at = -1, cnt = 0;
    for (var j = 0; j < ns.length; j++) { if (ns[j].k === 'sp') return ns; if (ns[j].k === 'ch' && ns[j].c === '/') { at = j; cnt++; } }
    if (cnt !== 1 || at === 0 || at === ns.length - 1) return ns;
    var num = ns.slice(0, at), den = ns.slice(at + 1), pre = [];
    while (num.length > 1 && num[0].k === 'ch' && (num[0].c === '−' || num[0].c === '+')) pre.push(num.shift());
    return pre.concat([{ k: 'fr', num: num, den: den }]);
  }
  return seq(null);
}

/* 표시(밑줄·동그라미·화살표 메모)가 걸릴 자리를 글 안에 심는다 */
function balanced(s) { var d = 0; for (var i = 0; i < s.length; i++) { if (s[i] === '{') d++; else if (s[i] === '}') { d--; if (d < 0) return false; } } return d === 0; }
function occ(t, tg, n, last) {
  var all = [], p = t.indexOf(tg);
  while (p >= 0) { all.push(p); p = t.indexOf(tg, p + 1); }
  if (!all.length) return -1;
  if (n > 0) return all[Math.min(n, all.length) - 1];
  return last ? all[all.length - 1] : all[0];
}
function plant(t, marks, warn) {
  var rs = [];
  marks.forEach(function (m, idx) {
    var tgs = m.type === 'note' ? (Array.isArray(m.targets) ? m.targets : [m.target]) : [m.target];
    tgs.forEach(function (tg) {
      tg = String(tg == null ? '' : tg);
      if (!tg) return;
      var p = balanced(tg) ? occ(t, tg, m.n | 0, m.type === 'circle') : -1;
      if (p < 0) { warn('표시할 곳을 못 찾았어요: ' + tg); return; }
      rs.push({ s: p, e: p + tg.length, idx: idx });
    });
  });
  rs.sort(function (a, b) { return a.s - b.s || b.e - a.e; });
  var ok = [];
  rs.forEach(function (r) {
    if (ok.every(function (o) { return r.s >= o.e || r.e <= o.s || (r.s >= o.s && r.e <= o.e) || (o.s >= r.s && o.e <= r.e); })) ok.push(r);
    else warn('표시가 서로 걸쳐 있어 하나를 뺐어요');
  });
  var ins = [];
  ok.forEach(function (r) { ins.push({ p: r.s, o: 1, r: r }); ins.push({ p: r.e, o: 0, r: r }); });
  ins.sort(function (a, b) { if (a.p !== b.p) return a.p - b.p; if (a.o !== b.o) return a.o - b.o; var la = a.r.e - a.r.s, lb = b.r.e - b.r.s; return a.o ? lb - la : la - lb; });
  var out = '', at = 0;
  ins.forEach(function (x) { out += t.slice(at, x.p) + (x.o ? '\u0001' + String.fromCharCode(48 + x.r.idx) : '\u0002'); at = x.p; });
  return out + t.slice(at);
}

/* ── 글자 하나하나를 손글씨로 ── */
function glyph(c, C, dy, gs) {
  var out = c, v = c === 'log' ? LOG.slice(1) : ALT[c];
  if (c === 'log') out = String.fromCharCode(LOG[0]);
  var sm = gs && C.alt ? small(c, gs) : 0;
  if (sm) { out = String.fromCharCode(sm); v = null; }   // 줄여 그리는 자리: 그 비율에 맞춰 굵게 그린 글자 (변형 글자는 쓰지 않는다)
  if (v && C.alt) { var n = v.length + 1, k = Math.floor(C.R() * n); if (k === C.last[c]) k = (k + 1) % n; C.last[c] = k; if (k) out = String.fromCharCode(v[k - 1]); }
  if (out === c && C.alt && PUA[c]) out = String.fromCharCode(PUA[c]);
  if (!COV[c] && c !== 'log') C.miss[c] = 1;
  var e = el('span', 'ss-g', out);
  // 글자를 흔들지 않는다(돌리기·기울이기·크기 바꾸기 없음). 삐뚤삐뚤해 보여서 2026-12-28 에 뺐다
  if (dy) e.style.transform = 'translateY(' + dy + 'px)';
  e.style.marginRight = '0.03em';
  return e;
}
// 띄어쓰기 한 칸 = 0.5em (2027-01-02: 0.3 은 새 글꼴에서 낱말이 붙어 보였다)
var SP = 0.5;
function space(C, w) { var e = el('span', 'ss-sp'); e.style.width = (w || SP).toFixed(2) + 'em'; return e; }
function hasSup(ns) { return ns.some(function (n) { return n.k === 'sup' || (n.kids && n.k !== 'sub' && hasSup(n.kids)); }); }
function tick() {
  var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  s.setAttribute('viewBox', '0 0 10 20'); s.setAttribute('preserveAspectRatio', 'none'); p.setAttribute('d', 'M0.6 11.5 L3 9.8 L5.9 19 L10 1'); s.appendChild(p); return s;
}
function hasFr(ns) { return ns.some(function (n) { return n.k === 'fr' || (n.kids && hasFr(n.kids)); }); }
// 강조 테두리: 각진 네모(글자를 깎지 않는다). 글자 한두 개짜리는 반듯한 동그라미(round)
function ring(round) {
  var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p;
  if (round) {
    s.setAttribute('viewBox', '0 0 100 100'); p = document.createElementNS(NS, 'circle');
    p.setAttribute('cx', 50); p.setAttribute('cy', 50); p.setAttribute('r', 48); p.setAttribute('vector-effect', 'non-scaling-stroke');
  } else {
    s.setAttribute('viewBox', '0 0 100 50'); s.setAttribute('preserveAspectRatio', 'none'); p = document.createElementNS(NS, 'path');
    p.setAttribute('d', 'M1 1 H99 V49 H1 Z');
  }
  s.appendChild(p); return s;
}
// 글자 하나면 동그라미로 두른다 (둘 이상은 네모)
function isShort(ns) { return ns.length === 1 && ns.every(function (n) { return n.k === 'ch'; }); }
// lv: 0 = 본문 크기, 1 = 지수·아래첨자 안
// gs: 글자 벌 (glyph 위의 설명). 지수·아래첨자·근의 지수 안으로 들어가면 2, 그 안이나 분수 안에서 또 들어가면 3. 분수는 본문에서 1, 분수 안의 분수는 2
function put(box, ns, C, lv, marks, gs) {
  gs = gs || 0;
  var gsub = gs && gs !== 4 ? 3 : 2, gfr = lv ? gs : gs === 0 ? 1 : gs === 1 ? 2 : gs;
  var lift = lv && ns.some(function (n) { return n.k === 'fr'; }) ? Math.round(-14 * K * 10) / 10 : 0;
  var isAz = function (n) { return !!n && n.k === 'ch' && /[A-Za-z]/.test(n.c); };
  ns.forEach(function (n, i) {
    var e, a, b;
    // 'log' 낱말의 몇 번째 글자인가 (1~3, 아니면 0). 앞뒤에 다른 영문자가 붙어 있으면 낱말이 아니다
    var fn = 0;
    if (n.k === 'ch') [0, 1, 2].forEach(function (j) {
      var s = i - j;
      if (s >= 0 && 'log'.charAt(j) === n.c && [0, 1, 2].every(function (q) { return ns[s + q] && ns[s + q].k === 'ch' && ns[s + q].c === 'log'.charAt(q); }) && !isAz(ns[s - 1]) && !isAz(ns[s + 3])) fn = j + 1;
    });
    if (fn && C.alt) {   // 선생님이 한 번에 쓴 log
      if (fn === 1) { e = glyph('log', C, lift); e.className += ' ss-log'; e.setAttribute('aria-label', 'log'); box.appendChild(e); }
    }
    else if (fn) {
      e = glyph(n.c, C, lift); e.className += ' ss-fn'; e.style.marginRight = fn === 3 ? '0' : '-0.1em';
      if (fn === 1) { e.style.transformOrigin = '50% 72%'; e.style.transform += ' scale(1.05,1.3)'; }   // l 은 길게
      if (fn === 2) { e.style.transformOrigin = '50% 72%'; e.style.transform += ' scale(.78)'; }
      box.appendChild(e);
    }
    else if (n.k === 'ch') box.appendChild(glyph(n.c, C, lift, gs));
    else if (n.k === 'sp') {
      // log 바로 뒤(밑이 있으면 밑 뒤)의 한 칸은 좁게: 진수가 log 에서 멀리 떨어져 보이지 않게
      var pi = i - 1; if (ns[pi] && ns[pi].k === 'sub') pi--;
      var aft = !(n.n > 1) && [0, 1, 2].every(function (q) { return ns[pi - q] && ns[pi - q].k === 'ch' && ns[pi - q].c === 'gol'.charAt(q); }) && !isAz(ns[pi - 3]);
      box.appendChild(space(C, aft ? 0.12 : n.n > 1 ? SP + Math.min(4, n.n - 1) * 0.55 : 0));
    }
    else if (n.k === 'sup' || n.k === 'sub') {
      e = el('span', n.k === 'sup' ? 'ss-sup' : 'ss-sub');
      if (n.k === 'sub' && i >= 3 && ns[i - 1].k === 'ch' && ns[i - 1].c === 'g' && ns[i - 2].k === 'ch' && ns[i - 2].c === 'o' && ns[i - 3].k === 'ch' && ns[i - 3].c === 'l' && !isAz(ns[i - 4])) e.className += ' ss-lb';
      put(e, n.kids, C, 1, marks, gsub); box.appendChild(e);
    }
    else if (n.k === 'fr') {
      e = el('span', lv ? 'ss-fr' : 'ss-fr ss-frm'); a = el('span'); b = el('span');
      put(a, n.num, C, lv, marks, gfr); put(b, n.den, C, lv, marks, gfr);
      if (a.querySelector('.ss-fr')) a.className = 'ss-deep';
      if (b.querySelector('.ss-fr')) b.className = 'ss-deep';
      else if (b.querySelector('.ss-rd')) b.className = 'ss-rtden';
      e.appendChild(a); e.appendChild(el('i')); e.appendChild(b); box.appendChild(e);
    }
    else if (n.k === 'sqrt') {
      e = el('span', hasSup(n.kids) && !hasFr(n.kids) ? 'ss-sq ss-sqhi' : 'ss-sq');
      if (n.ix && n.ix.length) { a = el('span', 'ss-ix'); put(a, n.ix, C, 1, marks, 3); e.appendChild(a); }
      var rd = el('span', 'ss-rd' + (hasFr(n.kids) ? ' ss-tall' : hasSup(n.kids) ? ' ss-hi' : '')); rd.appendChild(tick());
      b = el('span', 'ss-rad'); put(b, n.kids, C, lv, marks, gs); rd.appendChild(b); e.appendChild(rd); box.appendChild(e);
    }
    else if (n.k === 'over') { e = el('span', 'ss-ov'); put(e, n.kids, C, lv, marks, gs); box.appendChild(e); }
    else if (n.k === 'mark') {
      var m = marks[n.m] || {};
      e = el('span', m.type === 'circle' ? 'ss-circ' : m.type === 'underline' ? 'ss-ul' : 'ss-an');
      if (m.type === 'note') e.setAttribute('data-m', n.m);
      put(e, n.kids, C, lv, marks, gs);
      // 안에 분수가 있으면 두 줄 높이, 아래첨자·꼬리 긴 글자(g j p q y)가 있으면 조금 더 아래까지
      if (hasFr(n.kids)) e.className += ' ss-hasfr';
      else if (e.querySelector('.ss-sub') || /[gjpqy,]/.test(n.kids.map(function (x) { return x.k === 'ch' ? x.c : ''; }).join(''))) e.className += ' ss-lo';
      if (m.type === 'circle') { if (isShort(n.kids) && !n.kids.some(function (x) { return x.k === 'ch' && /[①-⑩]/.test(x.c); })) { e.className += ' ss-rnd'; e.appendChild(ring(true)); } else e.appendChild(ring()); }
      box.appendChild(e);
    }
  });
}
var IND0 = 3, IND = 14;   // 줄 앞은 칸에 딱 맞춘다 (들여쓰기 한 단계 = 14px)
function mkLine(L, no, C) {
  var b = el('div', 'ss-b'), ln = el('div', 'ss-ln');
  b.appendChild(ln);
  if (!L || L.blank || !String(L.t == null ? '' : L.t).trim()) return { el: b, blank: true };
  var marks = Array.isArray(L.marks) ? L.marks : [];
  var warn = function (msg) { C.warns.push((no + 1) + '번째 줄: ' + msg); };
  if (!balanced(String(L.t))) warn('중괄호 { } 짝이 맞지 않아요. 식이 다르게 보일 수 있어요');
  var ns = parse(marks.length ? plant(String(L.t), marks, warn) : String(L.t), warn);
  var notes = marks.map(function (m, i) { return m && m.type === 'note' && String(m.text || '').trim() ? i : -1; }).filter(function (i) { return i >= 0; });
  ln.style.paddingLeft = (IND0 + IND * Math.max(0, Math.min(4, L.indent | 0))) + 'px';
  if (notes.length) ln.className += ' ss-nw';
  // 띄어쓰기마다 낱말로 묶는다 (줄이 길면 낱말 사이에서 다음 줄로 넘어간다)
  var word = [], words = [], gaps = [];
  ns.forEach(function (n) { if (n.k === 'sp') { if (word.length) { words.push(word); gaps.push(n.n || 1); word = []; } } else word.push(n); });
  if (word.length) words.push(word);
  words.forEach(function (w, i) {
    var e = el('span', 'ss-w' + (hasFr(w) ? ' ss-tall' : ''));
    put(e, w, C, 0, marks);
    // log(또는 log 의 밑) 바로 뒤 한 칸은 예전 너비 그대로: 진수가 멀어 보이지 않게
    var q = w.length - 1; if (w[q] && w[q].k === 'sub') q--;
    var lg = gaps[i] === 1 && [0, 1, 2].every(function (z) { return w[q - z] && w[q - z].k === 'ch' && w[q - z].c === 'gol'.charAt(z); });
    if (i < words.length - 1) e.style.marginRight = ((lg ? 0.3 : SP) + Math.min(4, gaps[i] - 1) * 0.55).toFixed(2) + 'em';
    ln.appendChild(e);
  });
  if (L.aside && String(L.aside).trim()) {
    var w2 = el('span', 'ss-w'), nt = el('span', 'ss-note');
    put(nt, parse(String(L.aside)), C, 0, [], 4); w2.appendChild(nt); ln.appendChild(w2);
  }
  // 분수를 두른 네모는 줄 아래로 내려오므로, 그 줄 아래에 한 줄을 비워 다음 줄 글자를 건드리지 않게 한다
  if (ln.querySelector('.ss-circ.ss-hasfr')) ln.style.paddingBottom = ROW + 'px';
  var out = { el: b, ln: ln, no: no };
  if (notes.length) {
    out.notes = notes.map(function (i) { return { i: i, m: marks[i] }; });
    out.nrow = el('div', 'ss-nrow'); b.appendChild(out.nrow);
  }
  return out;
}
function relX(e, root) { var x = 0; while (e && e !== root) { x += e.offsetLeft; e = e.offsetParent; } return x; }
// 화살표 메모: 대상 아래 줄에 화살표, 그 아래 줄에 메모
function placeNotes(b, C) {
  if (!b.notes || b.placed) return;
  b.placed = true;
  var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), W = b.el.clientWidth, right = -99;
  b.nrow.appendChild(svg);
  b.notes.forEach(function (nt) {
    var as = [].slice.call(b.ln.querySelectorAll('[data-m="' + nt.i + '"]')).map(function (a) { return relX(a, b.el) + a.offsetWidth / 2; });
    if (!as.length) return;
    var box = el('span', 'ss-nt'), inner = box;
    if (nt.m.circle) { inner = el('span', 'ss-circ'); box.appendChild(inner); }
    put(inner, parse(String(nt.m.text)), C, 0, []);
    if (nt.m.circle) { inner.appendChild(ring()); if (inner.querySelector('.ss-fr')) inner.className += ' ss-hasfr'; else if (inner.querySelector('.ss-sub')) inner.className += ' ss-lo'; }
    b.nrow.appendChild(box);
    var w = box.offsetWidth, cx = as.reduce(function (s, x) { return s + x; }, 0) / as.length;
    var left = Math.max(0, Math.min(W - w, cx - w / 2));
    if (left < right + 8) left = right + 8;
    box.style.left = left.toFixed(1) + 'px'; right = left + w;
    as.forEach(function (ax) {
      var mid = left + w / 2, pad = Math.min(8, w / 2);
      var tx = Math.max(left + pad, Math.min(left + w - pad, as.length > 1 ? mid + (ax - mid) * 0.45 : ax));
      var y0 = Math.round(ROW * 0.14), y1 = Math.round(ROW * 0.92), ang = Math.atan2(y1 - y0, tx - ax), d = 'M' + ax.toFixed(1) + ' ' + y0 + ' L' + tx.toFixed(1) + ' ' + y1;
      var h1 = ang + Math.PI - 0.5, h2 = ang + Math.PI + 0.5, r = 4.5;
      d += ' M' + (tx + r * Math.cos(h1)).toFixed(1) + ' ' + (y1 + r * Math.sin(h1)).toFixed(1) + ' L' + tx.toFixed(1) + ' ' + y1 + ' L' + (tx + r * Math.cos(h2)).toFixed(1) + ' ' + (y1 + r * Math.sin(h2)).toFixed(1);
      var p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); svg.appendChild(p);
    });
  });
}

/* ── 문제 칸: 인쇄 글씨 + 수식 ── */
var _texBad = {};   // 이번에 그리면서 읽지 못한 수식 (관리자 창에 알려 준다)
function texHtml(t, dm) {
  if (window.katex) {
    try {
      // 틀린 수식은 빨강이 아니라 흐린 보라로 (학생 화면에 빨강을 쓰지 않는다)
      var h = window.katex.renderToString(t, { throwOnError: false, errorColor: '#6F6A93', displayMode: !!dm, strict: 'ignore', trust: false, output: 'html' });
      if (h.indexOf('katex-error') >= 0) _texBad[t] = 1;
      return h;
    } catch (e) { _texBad[t] = 1; }
  } else _texBad[''] = 1;
  return '<span class="ss-tx">' + esc(t) + '</span>';
}
function mathHtml(s) {
  s = String(s == null ? '' : s);
  var out = '', re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g, at = 0, m;
  function tx(x) { return esc(x).replace(/\n/g, '<br>'); }
  while ((m = re.exec(s))) { out += tx(s.slice(at, m.index)) + texHtml(m[1] != null ? m[1] : m[2], m[1] != null); at = re.lastIndex; }
  return out + tx(s.slice(at));
}
var IMG_OK = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
function fmtDate(ms) { var d = new Date(ms); return isNaN(d) ? '' : d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0'); }
function mkPage(first, sol, meta, flowW) {
  var pg = el('div', 'ss-page' + (flowW ? ' ss-flow' : '')), hd = el('div', 'ss-hd'), b = el('b', null, '박성민 수학'), sm = el('small');
  b.appendChild(el('span', null, '질문 풀이'));
  var where = meta.book ? String(meta.book) + (meta.page ? ' ' + meta.page + '쪽' : '') : '기타 질문';
  sm.textContent = [meta.name, where, meta.date ? fmtDate(meta.date) : ''].filter(Boolean).join(' · ');
  if (flowW) pg.style.width = flowW + 'px';
  hd.appendChild(b); hd.appendChild(sm); pg.appendChild(hd);
  if (first) {
    pg.appendChild(el('div', 'ss-tag', 'QUESTION'));
    var q = el('div', 'ss-q'), num = String(meta.num == null ? '' : meta.num).trim();
    q.innerHTML = (num && num.length <= 5 ? '<span class="ss-num">' + esc(num) + '</span>' : '') + mathHtml(sol.problem);
    if (sol.choices && sol.choices.length) {
      var ch = el('div', 'ss-ch');
      sol.choices.forEach(function (c, i) { var s = el('span'); c = String(c); s.innerHTML = mathHtml(/^[①-⑤]/.test(c) ? c : '①②③④⑤'.charAt(i) + ' ' + c); ch.appendChild(s); });
      q.appendChild(ch);
    }
    if (sol.photo && IMG_OK.test(sol.photo) && meta._fig) {
      var im = el('img', 'ss-fig'); im.alt = '문제 사진'; im.style.width = meta._fig.w + 'px'; im.style.height = meta._fig.h + 'px'; im.src = sol.photo; q.appendChild(im);
    }
    pg.appendChild(q);
  }
  var tag = el('div', 'ss-tag ss-m', 'SOLUTION');
  if (!first) tag.appendChild(el('small', null, '이어서'));
  pg.appendChild(tag);
  var so = el('div', 'ss-sol'), hw = el('div', 'ss-hwz');
  so.appendChild(hw); pg.appendChild(so);
  var ft = el('div', 'ss-ft'), mid = el('span');
  ft.appendChild(el('span', null, '러셀 대치 · 박성민 수학')); ft.appendChild(mid); ft.appendChild(el('span', null, '질문은 학생 페이지 ‘교재 질문’에서'));
  pg.appendChild(ft);
  return { el: pg, tag: tag, sol: so, hwz: hw, mid: mid };
}
// cols: 단 수(기본 1). 2단이면 왼쪽 단을 채운 뒤 오른쪽 단, 그다음 새 쪽. C.total(전체 줄 수)이 한 쪽에 들어가면 두 단 높이를 비슷하게 맞춘다
function paint(stage, sol, meta, C, flowW, cols) {
  var pages = [], pg, cap, capCol, used, col, colEl;
  cols = cols || 1; C.rows = 0; C.maxW = 0;
  function newCol() { colEl = cols > 1 ? pg.hwz.appendChild(el('div', 'ss-col')) : pg.hwz; used = 0; }
  function start(first) {
    pg = mkPage(first, sol, meta, flowW); stage.appendChild(pg.el); pages.push(pg);
    if (cols > 1) { pg.hwz.className += ' ss-cols'; pg.sol.appendChild(el('i', 'ss-div')); }   // 단 구분선은 줄 친 칸 끝까지
    col = 0; pg.most = 0; newCol();
    if (flowW) { cap = capCol = 1e9; return; }
    cap = Math.floor((pg.el.clientHeight - FOOT - pg.sol.offsetTop) / ROW);
    if (first && cap < 8) { pg.tag.style.display = 'none'; pg.sol.style.display = 'none'; start(false); return; }
    capCol = cap;
    if (cols > 1 && C.total && pages.length === 1 && C.total <= 2 * cap - 4) capCol = Math.min(cap, Math.max(8, Math.ceil(C.total / 2) + 2));
    pg.sol.style.height = (cap * ROW) + 'px';
  }
  start(true);
  (sol.lines || []).forEach(function (L, i) {
    var b = mkLine(L, i, C);
    if (b.blank && used === 0) return;
    colEl.appendChild(b.el); placeNotes(b, C);
    var rows = Math.max(1, Math.round(b.el.offsetHeight / ROW));
    // 단을 비슷한 높이로 나눌 때는 빈 줄(풀이 단계 사이)에서 끊는다. 한 단계가 두 단에 걸치지 않게
    var full = used + rows > capCol, soft = cols > 1 && col < cols - 1 && capCol < cap && b.blank && used >= capCol - 5;
    if ((full || soft) && used > 0) {
      colEl.removeChild(b.el);
      if (cols > 1 && col < cols - 1) { col++; newCol(); capCol = cap; } else start(false);
      if (b.blank) return;
      colEl.appendChild(b.el);
      if (b.notes) { b.placed = false; b.nrow.textContent = ''; placeNotes(b, C); }
    }
    used += rows; C.rows += rows; if (used > pg.most) pg.most = used;
    if (b.ln) [].forEach.call(b.el.querySelectorAll('.ss-ln>*,.ss-nt'), function (x) { var r = x.offsetLeft + x.offsetWidth; if (r > C.maxW) C.maxW = r; });
    if (b.ln && b.ln.scrollWidth > b.ln.clientWidth + 3) C.warns.push((i + 1) + '번째 줄: 너무 길어서 종이 밖으로 나가요. 둘로 나눠 주세요');
  });
  if (flowW) pg.sol.style.height = ((pg.most + 2) * ROW) + 'px';
  else if (pg.sol.style.display !== 'none') pg.sol.style.height = (Math.min(cap, Math.max(pg.most + 4, cols > 1 ? 12 : 20)) * ROW) + 'px';   // 마지막 쪽은 쓴 만큼만 줄을 긋는다
  if (pages.length > 1) pages.forEach(function (p, i) { p.mid.textContent = (i + 1) + ' / ' + pages.length; });
  return pages.length;
}

// A4 쪽으로 그리기(인쇄·저장용): 풀이 줄이 모두 반 폭 안에 들어가면 두 단으로 쓴다
function paintA4(box, sol, meta, seed) {
  var mk = function (total) { return { R: rng(seed), last: {}, miss: {}, warns: [], alt: _fontOk, total: total }; }, C = mk(0);
  box.textContent = ''; paint(box, sol, meta, C, 0);
  var hz = box.querySelector('.ss-hwz');
  if (hz && C.rows >= 16 && C.maxW <= hz.clientWidth / 2 - 18) { C = mk(C.rows); box.textContent = ''; paint(box, sol, meta, C, 0, 2); }
}

/* ── 글씨체·수식 받기 (풀이를 처음 열 때 한 번) ── */
var _ready = null, _fontOk = false;
function addCss(href, sri) {
  return new Promise(function (res) {
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href;
    if (sri) { l.integrity = sri; l.crossOrigin = 'anonymous'; }
    l.onload = function () { res(true); }; l.onerror = function () { res(false); };
    document.head.appendChild(l);
  });
}
function addJs(src, sri) {
  return new Promise(function (res) {
    var s = document.createElement('script'); s.src = src; s.integrity = sri; s.crossOrigin = 'anonymous';
    s.onload = function () { res(true); }; s.onerror = function () { res(false); };
    document.head.appendChild(s);
  });
}
function wait(p, ms) { return Promise.race([p, new Promise(function (r) { setTimeout(r, ms); })]).catch(function () {}); }
function ensure() {
  if (_ready) return _ready;
  var st = document.createElement('style'); st.id = 'smSolCss'; st.textContent = CSS; document.head.appendChild(st);
  var font = Promise.resolve(false);
  try { font = new FontFace('SungminHand', 'url(' + FONT_URL + ')').load().then(function (f) { document.fonts.add(f); _fontOk = true; return true; }, function () { return false; }); } catch (e) {}
  _ready = Promise.all([wait(font, 8000), wait(addCss(GFONT), 4000), wait(addCss(KX + 'katex.min.css', KX_CSS), 6000), wait(addJs(KX + 'katex.min.js', KX_JS), 6000)]);
  return _ready;
}

/* ── 풀이 JSON 검사 ── */
function norm(v) {
  var o = v;
  if (typeof v === 'string') {
    var s = v.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    try { o = JSON.parse(s); } catch (e) { return { ok: false, err: 'JSON 글이 맞지 않아요: ' + e.message }; }
  }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, err: '풀이 JSON이 아니에요' };
  if (o.readable === false) return { ok: false, unreadable: true, err: '사진을 읽지 못했어요' + (o.reason ? ': ' + String(o.reason).slice(0, 200) : '') };
  if (!Array.isArray(o.lines) || !o.lines.length) return { ok: false, err: '풀이 줄(lines)이 없어요' };
  if (o.lines.length > 120) return { ok: false, err: '풀이가 120줄을 넘어요' };
  var sol = { problem: String(o.problem == null ? '' : o.problem).slice(0, 4000), lines: [] }, bad = null;
  if (Array.isArray(o.choices) && o.choices.length) sol.choices = o.choices.slice(0, 6).map(function (c) { return String(c).slice(0, 200); });
  if (o.answer != null && String(o.answer).trim()) sol.answer = String(o.answer).slice(0, 100);
  if (o.figureNeeded) sol.figureNeeded = true;
  if (typeof o.photo === 'string' && IMG_OK.test(o.photo)) sol.photo = o.photo;
  o.lines.forEach(function (L, i) {
    if (!L || typeof L !== 'object') { bad = (i + 1) + '번째 줄이 { } 모양이 아니에요'; return; }
    if (L.blank || !String(L.t == null ? '' : L.t).trim()) { sol.lines.push({ blank: true }); return; }
    var x = { t: String(L.t).slice(0, 300) };
    if (L.indent | 0) x.indent = Math.max(0, Math.min(4, L.indent | 0));
    if (L.aside != null && String(L.aside).trim()) x.aside = String(L.aside).slice(0, 80);
    if (Array.isArray(L.marks) && L.marks.length) {
      var ms = [];
      L.marks.slice(0, 8).forEach(function (m) {
        if (!m || ['underline', 'circle', 'note'].indexOf(m.type) < 0) return;
        var y = { type: m.type };
        if (Array.isArray(m.targets) && m.type === 'note') y.targets = m.targets.slice(0, 4).map(function (t) { return String(t).slice(0, 120); });
        else if (m.target != null) y.target = String(m.target).slice(0, 120);
        else return;
        if (m.n | 0) y.n = m.n | 0;
        if (m.type === 'note') { if (!String(m.text == null ? '' : m.text).trim()) return; y.text = String(m.text).slice(0, 40); if (m.circle) y.circle = true; }
        ms.push(y);
      });
      if (ms.length) x.marks = ms;
    }
    sol.lines.push(x);
  });
  if (bad) return { ok: false, err: bad };
  return { ok: true, sol: sol };
}

// 그리기 전에 글씨체·사진 크기를 기다린다
function prep(sol, meta) {
  return ensure().then(function () {
    var txt = sol.lines.map(function (L) { return (L.t || '') + (L.aside || '') + (L.marks || []).map(function (m) { return m.text || ''; }).join(''); }).join('');
    var lack = Array.from(txt).filter(function (c) { return !COV[c] && c.charCodeAt(0) > 127; }).join('');
    var waits = [];
    try {
      if (lack) waits.push(document.fonts.load(FS + 'px "Single Day"', lack));
      waits.push(document.fonts.load(QFS + 'px "Noto Serif KR"', sol.problem || '가'));
      waits.push(document.fonts.load('15px Pretendard', '박성민 수학'));
    } catch (e) {}
    if (sol.photo) waits.push(new Promise(function (res) {
      var im = new Image();
      im.onload = function () { meta._nat = { w: im.naturalWidth, h: im.naturalHeight }; res(); };
      im.onerror = function () { res(); };
      im.src = sol.photo;
    }));
    return wait(Promise.all(waits), 3000);
  });
}
function figSize(meta, maxW, maxH) {
  if (!meta._nat) { meta._fig = null; return; }
  var k = Math.min(1, maxW / meta._nat.w, maxH / meta._nat.h);
  meta._fig = { w: Math.round(meta._nat.w * k), h: Math.round(meta._nat.h * k) };
}
function fitsAll(stage) {
  return [].every.call(stage.querySelectorAll('.ss-page'), function (p) {
    var so = p.querySelector('.ss-sol');
    return p.classList.contains('ss-flow') || so.style.display === 'none' || so.offsetTop + so.offsetHeight <= p.clientHeight - FOOT + 2;
  });
}
// opts.mode: 'flow'(기본, 화면 폭에 맞춘 한 장) | 'a4'(PDF와 같은 쪽 모양)
function render(host, solIn, meta, opts) {
  meta = Object.assign({}, meta || {}); opts = opts || {};
  var n = norm(solIn);
  if (!n.ok) return Promise.reject(new Error(n.err));
  var sol = n.sol, a4 = opts.mode === 'a4';
  return prep(sol, meta).then(function () {
    var C, pages, W0 = 0, seed = hash(JSON.stringify(sol.lines) + '|' + sol.problem);
    host.textContent = '';
    var view = el('div', 'ss-view'), sizer = el('div', 'ss-sizer'), stage = el('div', 'ss-stage');
    sizer.appendChild(stage); view.appendChild(sizer); host.appendChild(view);
    // useW: 0이면 지금 폭, 값이 있으면 그 폭에 고정 (아래 onSize 참고)
    var useW = 0, wNow = 0, wPrev = 0, tLast = 0, lock = null;
    function vw() { return useW || view.clientWidth; }
    function flowW() { var w = vw() || 340; return Math.round(Math.max(300, Math.min(440, w / 1.3))); }
    function draw() {
      W0 = a4 ? 0 : flowW();
      stage.style.width = a4 ? '' : W0 + 'px';
      figSize(meta, a4 ? 420 : W0 - 60, a4 ? 200 : 180);
      C = { R: rng(seed), last: {}, miss: {}, warns: [], alt: _fontOk }; stage.textContent = '';
      _texBad = {};
      pages = paint(stage, sol, meta, C, W0);
      // A4 쪽: 풀이 줄이 모두 반 폭 안에 들어가고 줄 수가 넉넉하면 두 단으로 다시 쓴다 (오른쪽 여백을 줄이고 쪽 수도 줄인다)
      var hz = a4 && stage.querySelector('.ss-hwz');
      if (hz && C.rows >= 16 && C.maxW <= hz.clientWidth / 2 - 18) {
        var total = C.rows;
        C = { R: rng(seed), last: {}, miss: {}, warns: [], alt: _fontOk, total: total }; stage.textContent = '';
        pages = paint(stage, sol, meta, C, W0, 2);
      }
      C.tex = Object.keys(_texBad);
    }
    function fit() {
      var w = vw(); if (!w || !stage.offsetWidth) return;
      // 폭에 딱 맞추면 소수점 차이로 1px이 넘쳐 스크롤 막대가 생긴다. 반 픽셀 작게, 내림으로 맞춘다
      var s = Math.min(a4 ? 1 : 1.5, (w - 0.5) / stage.offsetWidth);
      stage.style.transform = 'scale(' + s + ')';
      sizer.style.width = Math.floor(stage.offsetWidth * s) + 'px'; sizer.style.height = Math.ceil(stage.offsetHeight * s) + 'px';
      sizer.style.margin = stage.offsetWidth * s < w - 1 ? '0 auto' : '0';
    }
    // 칸 크기가 바뀌면 다시 맞춘다. 다만 스크롤 막대가 생겼다 사라졌다 하며 폭이 두 값 사이를 오가면
    // (맞춤 → 막대 사라짐 → 다시 맞춤 → 막대 생김 … 화면이 덜덜 떨림) 좁은 쪽 폭에 고정하고 멈춘다
    function onSize() {
      var w = view.clientWidth, now = Date.now(); if (!w || w === wNow) return;
      if (lock) { if (w === lock[0] || w === lock[1]) return; lock = null; useW = 0; }
      if (w === wPrev && Math.abs(w - wNow) <= 40 && now - tLast < 700) {
        lock = [Math.min(w, wNow), Math.max(w, wNow)]; useW = lock[0]; wPrev = wNow; wNow = w; tLast = now;
        if (!a4 && Math.abs(flowW() - W0) > 6) draw(); fit(); return;
      }
      wPrev = wNow; wNow = w; tLast = now;
      if (!a4 && Math.abs(flowW() - W0) > 6) draw();
      fit();
    }
    draw(); fit(); wNow = view.clientWidth; tLast = Date.now();
    if (window.ResizeObserver) { try { new ResizeObserver(onSize).observe(view); } catch (e) {} }
    return wait(document.fonts.ready, 2500).then(function () {
      if (!a4 || !fitsAll(stage)) { draw(); fit(); }
      if (!_fontOk) C.warns.unshift('선생님 글씨체 파일을 받지 못해 다른 글씨로 보여요');
      if (C.tex.indexOf('') >= 0) C.warns.unshift('수식 프로그램을 받지 못해 문제의 수식이 글자 그대로 보여요');
      var badTex = C.tex.filter(Boolean);
      if (badTex.length) C.warns.push('문제 글에 읽지 못한 수식이 있어요: ' + badTex.map(function (x) { return x.length > 30 ? x.slice(0, 30) + '…' : x; }).join('  ,  '));
      return { pages: pages, warns: C.warns, missing: Object.keys(C.miss).filter(function (c) { return c.trim(); }), fontOk: _fontOk, answer: sol.answer || '' };
    });
  });
}

// PDF로 저장(인쇄): A4 쪽으로 다시 그려서 인쇄 창을 연다
function print(solIn, meta) {
  meta = Object.assign({}, meta || {});
  var n = norm(solIn);
  if (!n.ok) return Promise.reject(new Error(n.err));
  var sol = n.sol;
  return prep(sol, meta).then(function () {
    var old = document.getElementById('smSolPrint'); if (old) old.remove();
    var box = el('div'); box.id = 'smSolPrint';
    document.body.appendChild(box);
    figSize(meta, 420, 200);
    var seed = hash(JSON.stringify(sol.lines) + '|' + sol.problem);
    function draw() { paintA4(box, sol, meta, seed); }
    draw();
    return wait(document.fonts.ready, 2500).then(function () {
      if (!fitsAll(box)) draw();
      var pageCss = document.createElement('style'); pageCss.textContent = '@page{size:A4;margin:0}';
      document.head.appendChild(pageCss);
      document.documentElement.classList.add('ss-printing');
      var done = function () { window.removeEventListener('afterprint', done); document.documentElement.classList.remove('ss-printing'); box.remove(); pageCss.remove(); };
      window.addEventListener('afterprint', done);
      setTimeout(function () { try { window.print(); } catch (e) { done(); } }, 60);
    });
  });
}

/* ── 파일로 바로 저장 (PDF · 사진) ──
   인쇄 창(window.print)은 폰에 인쇄 앱이 있어야 PDF로 저장할 수 있다. 그래서 풀이지를 그림으로 바꿔 파일로 내려 준다.
   방법: A4 쪽을 SVG 안에 그대로 넣어(foreignObject) 그림으로 그린 뒤 JPEG 로 만든다. 그 그림 안에서는 바깥 파일을 못 쓰므로 글씨체를 글자로 바꿔 함께 넣는다.
   PDF 는 그 JPEG 를 쪽마다 한 장씩 담은 파일이다(글자를 긁을 수는 없다). 브라우저가 이 방법을 막으면 실패로 돌려주고, 부르는 쪽이 인쇄 창으로 넘어간다. */
var _b64 = {};
function fetchB64(url) {
  if (_b64[url]) return _b64[url];
  return (_b64[url] = fetch(url, { mode: 'cors' }).then(function (r) {
    if (!r.ok) throw new Error('font');
    return r.blob();
  }).then(function (b) {
    return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = rej; fr.readAsDataURL(b); });
  }).catch(function (e) { delete _b64[url]; throw e; }));
}
var _cssTxt = {};
function fetchTxt(url) { return _cssTxt[url] || (_cssTxt[url] = fetch(url, { mode: 'cors' }).then(function (r) { if (!r.ok) throw new Error('css'); return r.text(); }).catch(function (e) { delete _cssTxt[url]; throw e; })); }
function inRange(rangeTxt, cps) {
  if (!rangeTxt) return true;
  var rs = rangeTxt.split(',').map(function (s) {
    var m = s.trim().replace(/^U\+/i, '').split('-');
    if (m[0].indexOf('?') >= 0) return [parseInt(m[0].replace(/\?/g, '0'), 16), parseInt(m[0].replace(/\?/g, 'F'), 16)];
    var a = parseInt(m[0], 16); return [a, m[1] ? parseInt(m[1], 16) : a];
  });
  return cps.some(function (c) { return rs.some(function (r) { return c >= r[0] && c <= r[1]; }); });
}
// 글씨체 묶음(CSS)에서 이 쪽에 실제로 쓰인 것만 골라, 파일을 글자(data:)로 바꿔 돌려준다
function embedFaces(cssUrl, pick) {
  return fetchTxt(cssUrl).then(function (css) {
    var blocks = (css.match(/@font-face\s*\{[^}]*\}/g) || []).filter(pick);
    return Promise.all(blocks.map(function (b) {
      var m = /url\(([^)]+\.woff2)\)/.exec(b) || /url\(([^)]+)\)/.exec(b);
      if (!m) return '';
      var u = new URL(m[1].replace(/["']/g, ''), cssUrl).href;
      return fetchB64(u).then(function (d) { return b.replace(/src\s*:[^;}]*/, 'src:url(' + d + ')'); }, function () { return ''; });
    }));
  }).then(function (a) { return a.join('\n'); }, function () { return ''; });
}
function faceProp(b, name) { var m = new RegExp(name + '\\s*:\\s*([^;}]+)').exec(b); return m ? m[1].trim().replace(/["']/g, '') : ''; }
function embedCss(pages) {
  var qTxt = '', hwTxt = '', kx = {};
  pages.forEach(function (p) {
    Array.prototype.forEach.call(p.querySelectorAll('.ss-q'), function (e) { qTxt += e.textContent; });
    Array.prototype.forEach.call(p.querySelectorAll('.ss-hwz'), function (e) { hwTxt += e.textContent; });
    Array.prototype.forEach.call(p.querySelectorAll('.katex *'), function (e) { getComputedStyle(e).fontFamily.split(',').forEach(function (f) { f = f.trim().replace(/["']/g, ''); if (/^KaTeX_/.test(f)) kx[f] = 1; }); });
  });
  var cps = function (s) { var o = {}; Array.from(s).forEach(function (c) { o[c.codePointAt(0)] = 1; }); return Object.keys(o).map(Number); };
  var qC = cps(qTxt), lackC = cps(hwTxt).filter(function (c) { return c > 127 && !(c >= 0xE000 && c <= 0xF8FF) && !COV[String.fromCodePoint(c)]; });
  var jobs = [
    fetchB64(new URL(FONT_URL, location.href).href).then(function (d) { return '@font-face{font-family:"SungminHand";src:url(' + d + ')}'; }, function () { return ''; }),
    embedFaces(GFONT, function (b) {
      var fam = faceProp(b, 'font-family'), rg = faceProp(b, 'unicode-range');
      if (fam === 'Noto Serif KR') return faceProp(b, 'font-weight') === '400' && qC.length && inRange(rg, qC);
      if (fam === 'Single Day') return lackC.length && inRange(rg, lackC);
      return false;
    }),
    Object.keys(kx).length ? fetchTxt(KX + 'katex.min.css').then(function (css) {
      var rest = css.replace(/@font-face\s*\{[^}]*\}/g, '');
      return embedFaces(KX + 'katex.min.css', function (b) { return kx[faceProp(b, 'font-family')]; }).then(function (f) { return f + '\n' + rest; });
    }, function () { return ''; }) : Promise.resolve('')
  ];
  return Promise.all(jobs).then(function (a) { return a.join('\n') + '\n' + CSS; });
}
function pageToCanvas(page, css, scale) {
  var W = page.offsetWidth, H = page.offsetHeight;
  var xml = new XMLSerializer().serializeToString(page);
  var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.round(W * scale) + '" height="' + Math.round(H * scale) + '" viewBox="0 0 ' + W + ' ' + H + '">' +
    '<foreignObject x="0" y="0" width="' + W + '" height="' + H + '"><div xmlns="http://www.w3.org/1999/xhtml" style="margin:0;width:' + W + 'px;height:' + H + 'px"><style>' +
    css.replace(/]]>/g, '') + '</style>' + xml + '</div></foreignObject></svg>';
  var url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  function load() { return new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { rej(new Error('svg')); }; im.src = url; }); }
  // 처음 그릴 때는 안에 넣은 글씨체가 아직 준비되지 않은 브라우저가 있어(사파리) 한 번 그려 보고 잠깐 뒤에 다시 그린다
  return load().then(function (im) {
    var cv = document.createElement('canvas'); cv.width = Math.round(W * scale); cv.height = Math.round(H * scale);
    var cx = cv.getContext('2d');
    var drawIt = function (i) { cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(i, 0, 0, cv.width, cv.height); };
    drawIt(im);
    var again = function () { return new Promise(function (r) { setTimeout(r, 300); }).then(load).then(function (im2) { drawIt(im2); return cv; }); };
    // 아이폰·아이패드(사파리 엔진)는 글씨체가 늦게 붙는 일이 잦아 한 번 더 그린다
    return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? again().then(again) : again();
  });
}
function canvasJpeg(cv) {
  return new Promise(function (res, rej) {
    try { cv.toBlob(function (b) { if (b) res(b); else rej(new Error('blob')); }, 'image/jpeg', 0.9); } catch (e) { rej(e); }   // 브라우저가 막으면(SecurityError) 여기서 실패
  });
}
function pdfFromJpegs(list) {   // list: [{ bytes: Uint8Array, w, h }] → A4 쪽마다 그림 한 장
  var enc = new TextEncoder(), parts = [], offs = [], len = 0;
  function push(x) { var u = typeof x === 'string' ? enc.encode(x) : x; parts.push(u); len += u.length; }
  function obj(n, body) { offs[n] = len; push(n + ' 0 obj\n'); body(); push('\nendobj\n'); }
  var PW = 595.28, PH = 841.89, n = list.length, kids = [];
  push('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
  for (var i = 0; i < n; i++) kids.push((3 + i * 3) + ' 0 R');
  obj(1, function () { push('<< /Type /Catalog /Pages 2 0 R >>'); });
  obj(2, function () { push('<< /Type /Pages /Count ' + n + ' /Kids [' + kids.join(' ') + '] >>'); });
  list.forEach(function (im, i) {
    var p = 3 + i * 3, c = p + 1, x = p + 2, cs = 'q ' + PW + ' 0 0 ' + PH + ' 0 0 cm /Im0 Do Q';
    obj(p, function () { push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PW + ' ' + PH + '] /Resources << /XObject << /Im0 ' + x + ' 0 R >> >> /Contents ' + c + ' 0 R >>'); });
    obj(c, function () { push('<< /Length ' + cs.length + ' >>\nstream\n' + cs + '\nendstream'); });
    obj(x, function () { push('<< /Type /XObject /Subtype /Image /Width ' + im.w + ' /Height ' + im.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + im.bytes.length + ' >>\nstream\n'); push(im.bytes); push('\nendstream'); });
  });
  var total = 3 + n * 3, xref = len, s = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
  for (var k = 1; k < total; k++) s += ('0000000000' + offs[k]).slice(-10) + ' 00000 n \n';
  push(s + 'trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  return new Blob(parts, { type: 'application/pdf' });
}
function fileName(meta, ext, i, n) {
  var base = ['풀이', meta.book, meta.page ? meta.page + 'p' : '', meta.num ? meta.num + '번' : ''].filter(Boolean).join('_').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60);
  return base + (n > 1 ? '_' + (i + 1) : '') + '.' + ext;
}
function giveFile(blob, name) {
  var a = document.createElement('a'), u = URL.createObjectURL(blob);
  a.href = u; a.download = name; a.style.display = 'none'; document.body.appendChild(a); a.click();
  setTimeout(function () { a.remove(); URL.revokeObjectURL(u); }, 30000);
}
// kind: 'pdf' | 'img'. 돌려주는 값: { files: 내려 준 파일 수, shared: 공유 창으로 넘겼는지 }
// opt.keep 이면 내려 주지 않고 쪽 그림만 돌려준다: { blobs: [JPEG...] } (파일을 못 받는 앱 안 브라우저에서 화면에 띄워 주는 용도)
function save(solIn, meta, kind, opt) {
  meta = Object.assign({}, meta || {});
  var n = norm(solIn);
  if (!n.ok) return Promise.reject(new Error(n.err));
  var sol = n.sol, box;
  return prep(sol, meta).then(function () {
    box = el('div'); box.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;pointer-events:none';
    document.body.appendChild(box);
    figSize(meta, 420, 200);
    var seed = hash(JSON.stringify(sol.lines) + '|' + sol.problem);
    function draw() { paintA4(box, sol, meta, seed); }
    draw();
    return wait(document.fonts.ready, 2500).then(function () {
      if (!fitsAll(box)) draw();
      var pages = Array.prototype.slice.call(box.querySelectorAll('.ss-page'));
      if (!pages.length) throw new Error('쪽이 없어요');
      return embedCss(pages).then(function (css) {
        var out = [], chain = Promise.resolve();
        pages.forEach(function (p) {
          chain = chain.then(function () { return pageToCanvas(p, css, 2); }).then(function (cv) {
            return canvasJpeg(cv).then(function (b) { out.push({ blob: b, w: cv.width, h: cv.height }); cv.width = cv.height = 0; });
          });
        });
        return chain.then(function () { return out; });
      });
    });
  }).then(function (out) {
    if (box) box.remove();
    if (opt && opt.keep) {
      var kept = { blobs: out.map(function (o) { return o.blob; }), names: out.map(function (o, i) { return fileName(meta, 'jpg', i, out.length); }) };
      if (kind !== 'pdf') return kept;
      return Promise.all(out.map(function (o) { return o.blob.arrayBuffer().then(function (ab) { return { bytes: new Uint8Array(ab), w: o.w, h: o.h }; }); })).then(function (list) {
        kept.pdf = pdfFromJpegs(list); kept.pdfName = fileName(meta, 'pdf', 0, 1); return kept;
      });
    }
    if (kind === 'img') {
      var files = out.map(function (o, i) { return new File([o.blob], fileName(meta, 'jpg', i, out.length), { type: 'image/jpeg' }); });
      // 아이폰은 내려받은 그림이 사진첩으로 가지 않는다. 공유 창을 열어 '이미지 저장'을 고르게 한다
      if (/iPhone|iPad|iPod/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: files }))
        return navigator.share({ files: files }).then(function () { return { files: files.length, shared: true }; }, function () { return { files: 0, shared: true }; });
      files.forEach(function (f, i) { setTimeout(function () { giveFile(f, f.name); }, i * 400); });
      return { files: files.length, shared: false };
    }
    return Promise.all(out.map(function (o) { return o.blob.arrayBuffer().then(function (ab) { return { bytes: new Uint8Array(ab), w: o.w, h: o.h }; }); })).then(function (list) {
      giveFile(pdfFromJpegs(list), fileName(meta, 'pdf', 0, 1));
      return { files: 1, shared: false };
    });
  }, function (e) { if (box) box.remove(); throw e; });
}

window.SmSol = { norm: norm, render: render, print: print, save: save, ensure: ensure, han: HAN };   // han: 선생님 글씨체에 들어 있는 한글
})();

// 코멘트 적는 칸을 편하게 (admin.html)
//  1) 적는 만큼 칸이 저절로 늘어난다. 새 브라우저는 CSS(field-sizing)만으로 되고, 안 되는 브라우저에서만 여기서 높이를 맞춘다.
//  2) Ctrl+Enter(맥은 ⌘+Enter)로 바로 저장: 플래너 코멘트, 상담 답변, 오늘 할 일의 코멘트 칸.
(function () {
  var SEL = 'textarea.inp,.ci-reply-form textarea,.rm-pcomment-form textarea,.aiv-edit textarea,.aic-ta,.cdr-ta,.hf-q textarea,.nt-form textarea,#ntcText';
  var SAVE = [['.rm-pcomment-form', '.btn-rpc-save'], ['.ci-reply-form', '.btn-reply-save'], ['.aiv-edit', '.aiv-pri']];
  var css = !!(window.CSS && CSS.supports && CSS.supports('field-sizing', 'content'));
  function fit(el) {
    if (css || !el || !el.matches || !el.matches(SEL) || /monospace/.test(el.getAttribute('style') || '')) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight + 2, Math.round(window.innerHeight * 0.46)) + 'px';
  }
  window.smCmtFit = fit;
  document.addEventListener('input', function (e) { fit(e.target); }, true);
  document.addEventListener('focusin', function (e) { fit(e.target); }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.isComposing) return;
    var t = e.target;
    if (!t || t.tagName !== 'TEXTAREA' || !t.closest) return;
    for (var i = 0; i < SAVE.length; i++) {
      var box = t.closest(SAVE[i][0]);
      if (!box) continue;
      var b = box.querySelector(SAVE[i][1]);
      if (b && !b.disabled) { e.preventDefault(); b.click(); }
      return;
    }
  });
  function tip() {
    SAVE.forEach(function (s) {
      [].forEach.call(document.querySelectorAll(s[0] + ' ' + s[1]), function (b) { if (!b.title) b.title = 'Ctrl+Enter 로도 저장돼요'; });
    });
  }
  document.addEventListener('focusin', tip, true);
})();

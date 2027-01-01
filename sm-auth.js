/* sm-auth.js — 로그인 공용 (모든 페이지가 같은 파일을 쓴다)
   비밀번호는 로그인 서버(Cloudflare Worker)가 확인하고, 통과하면 Firebase 로그인 토큰을 준다.
   firebase-app · firebase-auth 스크립트보다 뒤에 불러야 한다. */
/* 다른 사이트가 이 화면을 틀(iframe) 안에 넣어, 보이지 않게 덮어 놓고 누르게 하는 것을 막는다.
   틀 안에서 열렸고 바깥이 우리 사이트가 아니면 화면을 숨기고 바깥 창을 우리 주소로 바꾸려 해 본다. (같은 사이트 안의 틀은 그대로 둔다) */
(function () {
  try {
    if (window.top === window.self) return;
    var same = false;
    try { same = window.top.location.origin === window.location.origin; } catch (e) {}
    if (same) return;
    document.documentElement.style.display = 'none';
    try { window.top.location = window.location.href; } catch (e) {}
  } catch (e) {}
})();
var SM_AUTH_ENDPOINT = 'https://sungmint-auth.zpcp1212.workers.dev';

(function () {
  function fbAuth() {
    if (!firebase.apps.length) {
      var cfg = (typeof SM_CONFIG !== 'undefined') ? SM_CONFIG
              : (typeof firebaseConfig !== 'undefined') ? firebaseConfig : null;
      if (!cfg) throw new Error('Firebase 설정이 없습니다');
      firebase.initializeApp(cfg);
    }
    return firebase.auth();
  }
  function saveProfile(p) { try { sessionStorage.setItem('smProfile', JSON.stringify(p)); } catch (e) {} }
  function readProfile() { try { return JSON.parse(sessionStorage.getItem('smProfile') || 'null'); } catch (e) { return null; } }

  // 로그인. cred = { pw: '...' } 또는 { token: '학부모 링크 토큰' }
  // 성공: { role, sid, profile, roster }  /  실패: Error(안내 문구), err.code = HTTP 상태
  async function loginOnce(role, cred) {
    var res, data = null;
    try {
      res = await fetch(SM_AUTH_ENDPOINT + '/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ role: role }, cred || {}))
      });
    } catch (e) {
      throw new Error('로그인 서버에 연결하지 못했습니다');
    }
    try { data = await res.json(); } catch (e) {}
    if (!res.ok || !data || !data.token) {
      var err = new Error((data && data.error) || '로그인하지 못했습니다');
      err.code = res.status;
      throw err;
    }
    var auth = fbAuth();
    // 지금까지와 같이 탭을 닫으면 로그아웃된다
    await auth.setPersistence(firebase.auth.Auth.Persistence.SESSION);
    await auth.signInWithCustomToken(data.token);
    // 학생·학부모: 개인정보 수집·이용 동의(필수)를 아직 안 했으면 먼저 받는다
    if ((data.role === 'student' || data.role === 'parent') && data.consentVer && data.consent !== true) {
      var agreed = await consentGate(data.role);
      if (!agreed) {
        await window.smLogout();
        var derr = new Error('개인정보 수집·이용에 동의해야 이용할 수 있습니다');
        derr.code = 'consent';
        throw derr;
      }
    }
    var out = { role: data.role, sid: data.sid || null, profile: data.profile || null };
    if (data.kids && data.kids.length > 1) out.kids = data.kids;   // 형제·자매: 학부모가 볼 수 있는 자녀 목록
    saveProfile(out);
    out.roster = data.roster || null;
    return out;
  }
  // 학부모: 로그아웃 없이 형제·자매로 묶인 다른 자녀의 화면으로 바꾼다 (2026-12-28).
  // 로그인 서버가 지금 로그인과 묶음을 확인하고 그 자녀의 로그인으로 바꿔 준다. 비밀번호는 다시 묻지 않는다.
  // 성공: { role, sid, profile, kids }  /  실패: Error(안내 문구)
  window.smSwitchChild = async function (sid) {
    var data = await window.smWorkerJson('/switch', JSON.stringify({ sid: sid }), { 'Content-Type': 'application/json' });
    if (!data.token) throw new Error('바꾸지 못했습니다');
    var auth = fbAuth();
    await auth.setPersistence(firebase.auth.Auth.Persistence.SESSION);
    await auth.signInWithCustomToken(data.token);
    if (data.consentVer && data.consent !== true) {
      var agreed = await consentGate('parent');
      if (!agreed) {
        await window.smLogout();
        var derr = new Error('개인정보 수집·이용에 동의해야 이용할 수 있습니다');
        derr.code = 'consent';
        throw derr;
      }
    }
    var out = { role: 'parent', sid: data.sid || null, profile: data.profile || null };
    if (data.kids && data.kids.length > 1) out.kids = data.kids;
    saveProfile(out);
    return out;
  };
  // 같은 로그인(역할과 비밀번호가 같은 것)이 아직 끝나지 않았으면 다시 보내지 않고 그 결과를 함께 기다린다.
  // 전: 로그인 단추를 연달아 누르거나 Enter 를 누르고 있으면 누른 만큼 요청이 나갔다
  //     → 틀린 비밀번호가 그만큼 세어져 로그인 제한(10분)에 금방 걸렸고, 동의 창도 겹쳐 떴다.
  var loginWait = {};
  window.smLogin = function (role, cred) {
    var key = role + '\n' + JSON.stringify(cred || {});
    if (loginWait[key]) return loginWait[key];
    var p = loginOnce(role, cred);
    loginWait[key] = p;
    function done() { if (loginWait[key] === p) delete loginWait[key]; }
    p.then(done, done);
    if (cred && cred.pw) p.then(function () { keepAfter(role, cred.pw); }, function (e) { if (e && e.code === 401) keepWrong(role, cred.pw); });
    return p;
  };
  /* ── 비밀번호 저장 체크 (2027-01-01) ──
     로그인 화면의 '비밀번호 저장'을 켜고 로그인하면 이 기기에만 적어 두었다가 다음에 칸을 채운다. 체크를 끄면 바로 지운다.
     글자 그대로 두지 않고, 밖으로 꺼낼 수 없는 열쇠(WebCrypto)로 잠가 브라우저 저장소(IndexedDB smKeep)에 둔다. 서버로는 보내지 않는다.
     여럿이 쓰는 조교 화면에는 넣지 않는다 */
  var PW_ID = { student: '성민T 학생', parent: '성민T 학부모', admin: '성민T 관리자' };
  function keepDb(mode, fn) {
    return new Promise(function (ok, no) {
      var r = indexedDB.open('smKeep', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('pw'); };
      r.onerror = function () { no(r.error); };
      r.onsuccess = function () {
        var d = r.result, t = d.transaction('pw', mode), q = fn(t.objectStore('pw'));
        t.oncomplete = function () { d.close(); ok(q.result); };
        t.onerror = t.onabort = function () { d.close(); no(t.error); };
      };
    });
  }
  async function keepSave(role, pw) {
    try {
      var k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']), iv = crypto.getRandomValues(new Uint8Array(12));
      var v = { k: k, iv: iv, d: await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, new TextEncoder().encode(pw)) };
      await keepDb('readwrite', function (o) { return o.put(v, role); });
    } catch (e) {}      // 저장소를 못 쓰는 브라우저(사생활 보호 창 등)에서는 저장만 안 될 뿐 로그인은 된다
  }
  async function keepLoad(role) {
    try {
      var v = await keepDb('readonly', function (o) { return o.get(role); });
      return v ? new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: v.iv }, v.k, v.d)) : '';
    } catch (e) { return ''; }
  }
  function keepDrop(role) { return keepDb('readwrite', function (o) { return o.delete(role); }).catch(function () {}); }
  // 로그인에 성공하면 체크대로 저장하거나 지운다. 저장해 둔 비밀번호가 틀리면(선생님이 되돌린 경우 등) 지운다
  function keepAfter(role, pw) { var c = document.getElementById('smKeepPw'); if (PW_ID[role] && c) return c.checked ? keepSave(role, pw) : keepDrop(role); }
  async function keepWrong(role, pw) { if (PW_ID[role] && await keepLoad(role) === pw) await keepDrop(role); }
  function keepBox(role, inp) {
    var l = document.createElement('label');
    l.className = 'sm-keep';
    l.style.cssText = 'display:flex;align-items:center;gap:8px;min-height:40px;margin:0 2px 8px;font-size:14px;color:var(--muted,#5C5680);cursor:pointer;text-align:left';
    l.innerHTML = '<input type="checkbox" id="smKeepPw" style="width:18px;height:18px;margin:0;flex:none;accent-color:#5443D6"><span>비밀번호 저장</span>';
    var c = l.firstChild, eye = function (v) { var w = inp.closest('.smui-pw'), b = w && w.querySelector('.smui-eye'); if (b) b.style.visibility = v ? '' : 'hidden'; };
    c.onchange = function () { if (!c.checked) keepDrop(role); };
    keepLoad(role).then(function (pw) {
      if (!pw) return;
      c.checked = true;
      if (inp.value) return;
      inp.value = pw; eye(false);      // 저장된 비밀번호는 남이 '보기'로 볼 수 없게, 고쳐 쓰기 시작하면 다시 보인다
      inp.addEventListener('input', function f() { inp.removeEventListener('input', f); eye(true); });
    });
    return l;
  }
  function idField(role) {      // 비밀번호 저장 기능이 누구 것인지 알게 하는 보이지 않는 이름 칸
    var i = document.createElement('input');
    i.type = 'text'; i.name = 'username'; i.autocomplete = 'username'; i.value = PW_ID[role]; i.readOnly = true; i.tabIndex = -1;
    i.setAttribute('aria-hidden', 'true');
    i.style.cssText = 'position:absolute;width:1px;height:1px;padding:0;border:0;opacity:0;pointer-events:none';
    return i;
  }
  // 로그인 칸과 단추를 form 으로 감싼다 (저장 기능은 form 을 보고 알아본다). 모양은 그대로
  function loginForm() {
    var pg = (location.pathname.split('/').pop() || '').replace(/\.html$/, '');
    var role = { student: 'student', textbook_q: 'student', grades: 'student', clinic: 'student', view: 'parent', admin: 'admin' }[pg];
    var inp = document.querySelector('#loginPage input[type=password]'), btn = document.querySelector('#loginPage button[onclick]');
    if (!role || !inp || !btn || inp.form) return;
    var run = btn.onclick, at = inp.closest('.smui-pw') || inp, f = document.createElement('form');
    if (!run || at.parentNode !== btn.parentNode) return;
    f.style.display = 'contents'; f.method = 'post'; f.noValidate = true;
    at.parentNode.insertBefore(f, at);
    f.appendChild(idField(role));
    while (f.nextSibling) { var n = f.nextSibling; f.appendChild(n); if (n === btn) break; }
    f.insertBefore(keepBox(role, inp), at.nextSibling);
    inp.name = 'password'; inp.autocomplete = 'current-password';
    btn.type = 'submit'; btn.onclick = null; inp.onkeydown = null;      // 단추와 Enter 가 모두 아래 submit 한 곳으로 모인다
    inp.addEventListener('keydown', function (e) {      // 글쇠 이름이 Enter 로 오지 않는 자판
      if (e.key !== 'Enter' && (e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) { e.preventDefault(); if (!btn.disabled) run.call(btn, e); }
    });
    f.addEventListener('submit', function (e) { e.preventDefault(); run.call(btn, e); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', loginForm); else loginForm();

  // Enter 를 누르고 있을 때 저절로 되풀이되는 Enter 는 비밀번호 칸에서 버린다 (한 번 누르면 한 번만 보낸다)
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (e.key === 'Enter' && e.repeat && t && t.tagName === 'INPUT' && t.type === 'password') { e.preventDefault(); e.stopPropagation(); }
  }, true);

  // 이미 로그인된 상태인지 확인 (새로고침·탭 이동). roles 중 하나일 때만 { role, sid, profile }, 아니면 null
  window.smSession = function (roles) {
    return new Promise(function (resolve) {
      var auth, done = false, off = null;
      try { auth = fbAuth(); } catch (e) { resolve(null); return; }
      off = auth.onAuthStateChanged(function (user) {
        if (done) return;
        done = true;
        if (off) off(); else setTimeout(function () { if (off) off(); }, 0);
        if (!user) { resolve(null); return; }
        user.getIdTokenResult().then(function (t) {
          var c = t.claims || {};
          if (roles.indexOf(c.role) < 0) { resolve(null); return; }
          var p = readProfile();
          var sid = c.sid || null;
          resolve({
            role: c.role, sid: sid,
            profile: (p && p.sid === sid && p.profile) ? p.profile : { name: c.name || '' }
          });
        }).catch(function () { resolve(null); });
      }, function () { if (!done) { done = true; resolve(null); } });
    });
  };

  /* ── 로그인한 학생·학부모 본인 요청 (동의 기록, 비밀번호 변경) ── */
  async function authedPost(path, payload) {
    var user = fbAuth().currentUser;
    if (!user) throw new Error('다시 로그인해 주세요');
    var idt = await user.getIdToken();
    var res, data = null;
    try {
      res = await fetch(SM_AUTH_ENDPOINT + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + idt },
        body: JSON.stringify(payload || {})
      });
    } catch (e) {
      throw new Error('서버에 연결하지 못했습니다');
    }
    try { data = await res.json(); } catch (e) {}
    if (!res.ok || !data || !data.ok) {
      var err = new Error((data && data.error) || '처리하지 못했습니다');
      err.code = res.status;
      throw err;
    }
    return data;
  }

  /* ── 로그인 토큰을 붙여 로그인 서버에 보내는 요청 (빠른답안·해설지) ──
     body: 문자열·파일(Blob) 그대로 보낸다. 응답(Response)을 그대로 돌려준다 */
  window.smWorkerFetch = async function (path, body, headers, signal) {
    var user = fbAuth().currentUser, err = null;
    if (!user) { err = new Error('다시 로그인해 주세요'); err.code = 401; throw err; }
    var idt = await user.getIdToken();
    var h = Object.assign({ 'Authorization': 'Bearer ' + idt }, headers || {});
    try {
      return await fetch(SM_AUTH_ENDPOINT + path, { method: 'POST', headers: h, body: body == null ? '{}' : body, signal: signal || undefined });
    } catch (e) {
      throw new Error('서버에 연결하지 못했습니다');
    }
  };
  // 폰 알림: 학생·학부모가 질문·상담을 올린 직후 부른다. 선생님이 알림을 켜 둔 기기로 서버가 알린다.
  // kind: 'freeq'(사진 질문) | 'tbq'(교재 질문) | 'consult'(상담 요청) | 'chat'(메시지) | 'plan'(플래너 제출, type: 'plan' 계획·'done' 완료). 실패해도 화면에는 아무 일도 없다
  window.smPushNotify = function (kind, type) {
    try { window.smWorkerJson('/push/notify', JSON.stringify(type ? { kind: kind, type: type } : { kind: kind }), { 'Content-Type': 'application/json' }).catch(function () {}); } catch (e) {}
  };
  // 폰 알림(관리자 → 학생·학부모): 질문에 답했거나('answer') 수업 기록을 올렸거나('lesson') 전달사항을 보냈거나('notice', 학생에게만) 플래너에 코멘트를 단('planner', 학생에게만) 직후 부른다. sids: 학생 ID 목록
  // 서버가 한 번에 처리할 수 있는 양이 정해져 있어 10명씩 차례로 보낸다. 실패해도 화면에는 아무 일도 없다
  window.smPushTell = async function (kind, sids) {
    sids = (sids || []).filter(Boolean);
    for (var i = 0; i < sids.length; i += 10) {
      var q = sids.slice(i, i + 10);
      for (var n = 0; q.length && n < 8; n++) {      // 기기가 많아 서버가 다 못 보냈으면 남은 학생(left)을 이어서
        try { q = (await window.smWorkerJson('/push/tell', JSON.stringify({ kind: kind, sids: q }), { 'Content-Type': 'application/json' })).left || []; } catch (e) { break; }
      }
    }
  };
  // JSON 응답을 받는 경우. 실패하면 Error(안내 문구)
  window.smWorkerJson = async function (path, body, headers, signal) {
    var res = await window.smWorkerFetch(path, body, headers, signal), data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok || !data || !data.ok) {
      var err = new Error((data && data.error) || '처리하지 못했습니다');
      err.code = res.status;
      throw err;
    }
    return data;
  };

  /* ── 파일 올리기 (숙제 사진·스캔) ──
     폰 인터넷이 끊기거나 서버가 잠깐 안 되면 스스로 다섯 번까지 보낸다. 파일마다 이름표(rid)를 붙이므로 이미 받은 것을 또 보내도 서버는 한 번만 받는다.
     다시 보내도 소용없는 것(다시 로그인, 너무 큰 파일)은 바로 알린다. say(몇 번째): 다시 보내기 전에 부른다 */
  window.smUpload = async function (path, body, headers, say) {
    var rid = '', a = new Uint8Array(12), i;
    crypto.getRandomValues(a);
    for (i = 0; i < a.length; i++) rid += ('0' + a[i].toString(16)).slice(-2);
    path += (path.indexOf('?') < 0 ? '?' : '&') + 'rid=' + rid;
    for (var n = 0; ; n++) {
      var stop = new AbortController(), tm = setTimeout(function () { stop.abort(); }, 60000 + (body && body.size || 0) / 30);      // 1초에 30KB도 못 가면 끊긴 것
      try { return await window.smWorkerJson(path, body, headers, stop.signal); }
      catch (e) {
        if (n >= 4 || (e && e.code >= 400 && e.code < 500 && e.code !== 408 && e.code !== 429) || (e && e.code === 507)) throw e;
        if (say) try { say(n + 1); } catch (x) {}
      } finally { clearTimeout(tm); }
      await smRest([2, 4, 8, 15][n] * 1000);
    }
  };
  // 잠깐 쉰다. 인터넷이 끊겨 있으면 다시 이어질 때까지 (길어도 1분 더)
  function smRest(ms) {
    return new Promise(function (ok) {
      setTimeout(function () {
        if (navigator.onLine !== false) { ok(); return; }
        var t = setTimeout(go, 60000);
        function go() { clearTimeout(t); window.removeEventListener('online', go); ok(); }
        window.addEventListener('online', go);
      }, ms);
    });
  }

  // 화면 공용 스타일 (한 번만 넣는다)
  function ensureStyle() {
    if (document.getElementById('smAcctStyle')) return;
    var st = document.createElement('style');
    st.id = 'smAcctStyle';
    st.textContent =
      '.sm-ov{position:fixed;inset:0;z-index:5000;background:rgba(61,56,96,.42);display:flex;align-items:center;justify-content:center;padding:16px}' +
      '.sm-md{width:100%;max-width:460px;max-height:calc(100vh - 32px);display:flex;flex-direction:column;background:var(--surface,#fff);color:var(--ink,#3D3860);' +
        'border-radius:var(--r-card,20px);box-shadow:0 20px 50px rgba(61,56,96,.22);font-family:inherit;overflow:hidden}' +
      '.sm-md-h{padding:20px 20px 6px;font-size:18px;font-weight:700;letter-spacing:-.3px}' +
      '.sm-md-sub{padding:0 20px 12px;font-size:13px;color:var(--muted,#5C5680);line-height:1.6}' +
      '.sm-md-b{padding:0 20px;overflow-y:auto;flex:1}' +
      '.sm-terms{background:var(--panel,#F4F2FC);border-radius:var(--r-inner,14px);padding:14px 16px;font-size:13px;line-height:1.7;color:var(--ink,#3D3860)}' +
      '.sm-terms dt{font-weight:700;margin-top:10px}.sm-terms dt:first-child{margin-top:0}' +
      '.sm-terms dd{margin:2px 0 0;color:var(--muted,#5C5680)}' +
      '.sm-chk{display:flex;gap:10px;align-items:flex-start;margin:14px 0 4px;font-size:14px;font-weight:700;cursor:pointer;line-height:1.5}' +
      '.sm-chk input{width:20px;height:20px;margin:1px 0 0;flex:none;accent-color:var(--accent-ink,#5B4FA8)}' +
      '.sm-gate{align-items:flex-start;overflow-y:auto}' +
      '.sm-gate .sm-md{margin:auto;max-height:calc(100dvh - 32px)}' +
      '.sm-md-c{flex:none;padding:0 20px}' +
      '.sm-md-c .sm-chk{margin:12px 0 0;padding:11px 12px;border-radius:var(--r-inner,14px);background:var(--panel,#F4F2FC);transition:box-shadow .2s}' +
      '.sm-md-c .sm-err{margin-top:8px}' +
      '.sm-chk.nudge{box-shadow:0 0 0 2px var(--accent,#6B5FB8);animation:smGateNudge .45s ease}' +
      '@keyframes smGateNudge{0%,100%{transform:translateX(0)}20%{transform:translateX(-5px)}40%{transform:translateX(5px)}60%{transform:translateX(-3px)}80%{transform:translateX(3px)}}' +
      '@media (prefers-reduced-motion:reduce){.sm-chk.nudge{animation:none}}' +
      '.sm-bt.pri.off{background:var(--panel-2,#EEEBFA);color:var(--faint,#6B6690)}' +
      '.sm-lb{display:block;font-size:13px;font-weight:700;color:var(--muted,#5C5680);margin:12px 0 6px}' +
      '.sm-in{width:100%;box-sizing:border-box;height:48px;border:1px solid var(--control,#D9D3F0);border-radius:var(--r-inner,14px);padding:0 14px;' +
        'font-size:15px;font-family:inherit;outline:none;background:var(--surface,#fff);color:var(--ink,#3D3860)}' +
      '.sm-in:focus{border-color:var(--accent,#6B5FB8)}' +
      '.sm-hint{font-size:12px;color:var(--faint,#6B6690);margin-top:6px}' +
      '.sm-err{min-height:18px;font-size:13px;color:var(--rose,#B0497A);margin-top:10px}' +
      '.sm-ok{font-size:14px;font-weight:700;color:var(--mint,#2E735E);background:var(--mint-tint,#EAF6F1);border-radius:12px;padding:12px;text-align:center;margin-top:10px}' +
      '.sm-md-f{display:flex;gap:8px;padding:14px 20px 20px}' +
      '.sm-bt{flex:1;height:48px;border-radius:var(--r-inner,14px);font-size:15px;font-weight:700;font-family:inherit;cursor:pointer;border:1px solid var(--control,#D9D3F0);' +
        'background:var(--surface,#fff);color:var(--muted,#5C5680)}' +
      '.sm-bt.pri{border:none;background:var(--accent-ink,#5B4FA8);color:#fff}' +
      '.sm-bt:disabled{background:var(--panel-2,#EEEBFA);color:var(--faint,#6B6690);cursor:not-allowed}' +
      '.sm-acct-btn{background:none;border:1px solid var(--control,#D9D3F0);color:var(--muted,#5C5680);font-size:12px;font-family:inherit;border-radius:99px;' +
        'height:32px;padding:0 14px;cursor:pointer;flex:none;transition:border-color .2s,color .2s}' +
      '.sm-acct-btn:hover{border-color:var(--accent,#6B5FB8);color:var(--ink,#3D3860)}';
    document.head.appendChild(st);
  }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  // 동의 문구 — 바꾸면 로그인 서버(worker.js)의 CONSENT_VER 도 함께 올린다
  function consentHtml(role) {
    var items = role === 'parent'
      ? '학생의 이름, 학교, 학년, 반·수강 과목, 출결·수업 기록, 과제·클리닉·테스트 성적, 플래너 사진, 질문 내용과 사진, 상담 내역 / 학부모 연락처(입력한 경우), 상담 요청 시 남기는 이름과 내용, 비밀번호(암호화하여 저장)'
      : '이름, 학교, 학년, 반·수강 과목, 출결·수업 기록, 과제·클리닉·테스트 성적, 플래너 사진, 교재·문제 질문 내용과 사진, 상담 요청 내용과 상담 내역, 비밀번호(암호화하여 저장)';
    return '<dl class="sm-terms">' +
      '<dt>1. 수집·이용 목적</dt><dd>수업·출결·과제 관리, 성적 분석과 학습 지도, 질문 답변, 상담 요청 처리, 학부모께 학습 현황 안내, 본인 확인(로그인)</dd>' +
      '<dt>2. 수집 항목</dt><dd>' + items + '</dd>' +
      '<dt>3. 보유·이용 기간</dt><dd>수강하는 동안 보관하며, 수강이 끝나면 3개월 안에 파기합니다. 학생·학부모가 삭제를 요청하면 그 전에라도 지웁니다.</dd>' +
      '<dt>4. 저장과 처리</dt><dd>정보는 Google Firebase(미국 서버)에 저장되고, 로그인 처리는 Cloudflare를 거칩니다. 다른 곳(제3자)에 제공하지 않습니다.</dd>' +
      '<dt>5. 동의를 거부할 권리</dt><dd>동의하지 않을 수 있습니다. 다만 위 정보는 수업 관리에 꼭 필요하므로, 동의하지 않으면 이 화면을 이용할 수 없습니다.</dd>' +
      '<dt>6. 열람·정정·삭제 요청</dt><dd>언제든 담당 선생님(박성민)께 요청하실 수 있습니다.</dd>' +
      '</dl>';
  }

  // 동의하면 true, 동의하지 않으면 false
  // 꼭 받아야 하는 동의다. 창 바깥을 누르거나 Esc 를 눌러도 닫히지 않고, 닫히는 길은 단추 둘뿐이다
  // (동의 칸에 체크하고 '동의하고 시작하기' → true / '동의하지 않음' → false, 로그아웃된다).
  var gateWait = null; // 창이 떠 있는 동안 또 부르면 같은 창의 답을 기다린다 (창이 겹쳐 뜨지 않게)
  function consentGate(role) {
    if (gateWait) return gateWait;
    ensureStyle();
    gateWait = new Promise(function (resolve) {
      var ov = el('div', 'sm-ov sm-gate');
      var md = el('div', 'sm-md');
      md.setAttribute('role', 'dialog');
      md.setAttribute('aria-modal', 'true');
      md.setAttribute('aria-label', '개인정보 수집·이용 동의 (필수)');
      md.tabIndex = -1;
      md.style.outline = 'none';
      md.appendChild(el('div', 'sm-md-h', '개인정보 수집·이용 동의 (필수)'));
      md.appendChild(el('div', 'sm-md-sub', '처음 한 번만 확인합니다. 아래 내용을 읽고 동의해 주세요.'));
      md.appendChild(el('div', 'sm-md-b', consentHtml(role)));
      // 체크 칸은 긴 안내문과 함께 밀려 내려가지 않게 단추 바로 위에 따로 둔다 (작은 화면에서도 늘 보인다)
      var ck = el('div', 'sm-md-c');
      var lab = el('label', 'sm-chk');
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      lab.appendChild(cb);
      lab.appendChild(el('span', '', '위 내용을 읽었으며, 개인정보 수집·이용에 동의합니다. (필수)'));
      ck.appendChild(lab);
      var er = el('div', 'sm-err');
      er.setAttribute('role', 'status');
      ck.appendChild(er);
      md.appendChild(ck);
      var ft = el('div', 'sm-md-f');
      var no = el('button', 'sm-bt', '동의하지 않음');
      var yes = el('button', 'sm-bt pri off', '동의하고 시작하기');
      no.type = 'button'; yes.type = 'button';
      yes.setAttribute('aria-disabled', 'true');
      ft.appendChild(no); ft.appendChild(yes);
      md.appendChild(ft);
      ov.appendChild(md);

      var busy = false, nudgeT = null, held = [], kids = document.body.children, i, n;
      function setYes() {
        var on = cb.checked && !busy;
        yes.classList.toggle('off', !on);
        yes.setAttribute('aria-disabled', on ? 'false' : 'true');
      }
      // 체크하지 않고 지나가려 할 때: 창을 닫지 않고 무엇을 해야 하는지 알려 준다
      function nudge() {
        if (busy) return;
        er.textContent = cb.checked ? "'동의하고 시작하기'를 눌러 주세요." : "동의 칸에 체크한 뒤 '동의하고 시작하기'를 눌러 주세요.";
        lab.classList.remove('nudge'); void lab.offsetWidth; lab.classList.add('nudge');
        clearTimeout(nudgeT);
        nudgeT = setTimeout(function () { lab.classList.remove('nudge'); }, 900);
        try { (cb.checked ? yes : cb).focus(); } catch (e) {}
      }
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); nudge(); return; }
        if (ov.contains(e.target)) {
          if (e.key !== 'Tab') return;
          // Tab 은 창 안에서만 돈다
          var f = [cb, no, yes], at = f.indexOf(document.activeElement);
          at = e.shiftKey ? (at <= 0 ? f.length - 1 : at - 1) : (at + 1) % f.length;
          e.preventDefault();
          try { f[at].focus(); } catch (e2) {}
          return;
        }
        // 뒤 화면으로 가는 글쇠는 뒤 화면이 받지 못하게 한다 (비밀번호 칸에서 Enter 를 또 눌러 로그인이 다시 나가지 않게)
        e.stopPropagation();
        if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); try { cb.focus(); } catch (e3) {} }
      }
      function close(v) {
        document.removeEventListener('keydown', onKey, true);
        clearTimeout(nudgeT);
        for (var k = 0; k < held.length; k++) held[k].removeAttribute('inert');
        if (ov.parentNode) ov.parentNode.removeChild(ov);
        gateWait = null;
        resolve(v);
      }
      cb.onchange = function () { if (cb.checked) er.textContent = ''; setYes(); };
      ov.addEventListener('click', function (e) { if (e.target === ov) nudge(); });
      no.onclick = function () { if (!busy) close(false); };
      yes.onclick = async function () {
        if (busy) return;
        if (!cb.checked) { nudge(); return; }
        busy = true; no.disabled = true; cb.disabled = true; er.textContent = ''; setYes();
        yes.textContent = '저장 중...';
        try {
          await authedPost('/consent', { agree: true });
          close(true);
        } catch (e) {
          busy = false; no.disabled = false; cb.disabled = false; setYes();
          er.textContent = e.message;
          yes.textContent = '동의하고 시작하기';
        }
      };
      // 창이 떠 있는 동안 뒤 화면은 누르거나 글쇠로 건드릴 수 없게 한다 (닫을 때 되돌린다)
      for (i = 0; i < kids.length; i++) {
        n = kids[i];
        if (!/^(SCRIPT|STYLE|LINK)$/.test(n.tagName) && !n.hasAttribute('inert')) { n.setAttribute('inert', ''); held.push(n); }
      }
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(ov);
      try {
        if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur) document.activeElement.blur();
        md.focus();
      } catch (e) {}
    });
    return gateWait;
  }

  // 비밀번호 변경 창. role: 'student' 는 지금 비밀번호도 확인한다
  window.smOpenPwChange = function (role) {
    ensureStyle();
    var needCur = role === 'student';
    var ov = el('div', 'sm-ov');
    var md = el('div', 'sm-md');
    md.setAttribute('role', 'dialog');
    md.setAttribute('aria-modal', 'true');
    md.appendChild(el('div', 'sm-md-h', '비밀번호 변경'));
    md.appendChild(el('div', 'sm-md-sub', role === 'parent'
      ? '학부모 화면에 들어올 때 쓸 비밀번호를 정해 주세요. 바꾸면 로그아웃되고, 새 비밀번호로 다시 로그인합니다. 받으신 링크로도 계속 들어오실 수 있습니다.'
      : '바꾸면 로그아웃되고, 새 비밀번호로 다시 로그인해요.'));
    var bd = el('form', 'sm-md-b');
    bd.onsubmit = function (e) { e.preventDefault(); };
    if (PW_ID[role]) bd.appendChild(idField(role));
    function field(label, id) {
      bd.appendChild(el('label', 'sm-lb', label));
      var i = document.createElement('input');
      i.className = 'sm-in'; i.type = 'password'; i.id = id; i.maxLength = 40;
      i.autocomplete = id === 'smPwCur' ? 'current-password' : 'new-password';
      bd.appendChild(i);
      return i;
    }
    var cur = needCur ? field('지금 비밀번호', 'smPwCur') : null;
    var n1 = field('새 비밀번호', 'smPwNew');
    bd.appendChild(el('div', 'sm-hint', '4자 이상 (숫자 4자리도 됩니다)'));
    var n2 = field('새 비밀번호 확인', 'smPwNew2');
    var er = el('div', 'sm-err');
    bd.appendChild(er);
    md.appendChild(bd);
    var ft = el('div', 'sm-md-f');
    var cancel = el('button', 'sm-bt', '닫기');
    var save = el('button', 'sm-bt pri', '변경하기');
    cancel.type = 'button'; save.type = 'button';
    ft.appendChild(cancel); ft.appendChild(save);
    md.appendChild(ft);
    ov.appendChild(md);
    document.body.appendChild(ov);
    var changed = false;
    function close() {
      if (changed) { again(); return; }
      if (ov.parentNode) ov.parentNode.removeChild(ov);
    }
    // 바꾼 뒤에는 어떻게 닫아도 로그아웃하고 로그인 화면으로 (학부모 링크의 token 은 주소에서 뺀다)
    async function again() {
      if (cancel.disabled) return;
      cancel.disabled = true;
      try { if (typeof window.flushPendingQ === 'function') window.flushPendingQ(); } catch (e) {}
      try { sessionStorage.removeItem('stuId'); sessionStorage.removeItem('stuHash'); } catch (e) {}
      await Promise.race([window.smLogout(), new Promise(function (ok) { setTimeout(ok, 3000); })]);
      location.replace(location.pathname);
    }
    cancel.onclick = close;
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    setTimeout(function () { (cur || n1).focus(); }, 50);
    save.onclick = async function () {
      var a = n1.value, b = n2.value;
      er.textContent = '';
      if (needCur && !cur.value) { er.textContent = '지금 비밀번호를 입력하세요'; return; }
      if (a.length < 4 || a.length > 40) { er.textContent = '비밀번호는 4~40자로 정해 주세요'; return; }
      if (/\s/.test(a)) { er.textContent = '비밀번호에 띄어쓰기는 쓸 수 없습니다'; return; }
      if (a !== b) { er.textContent = '새 비밀번호가 서로 다릅니다'; return; }
      save.disabled = true; save.textContent = '변경 중...';
      try {
        await authedPost('/change-pw', { newPw: a, curPw: cur ? cur.value : '' });
        changed = true;
        if (PW_ID[role] && await keepLoad(role)) await keepSave(role, a);      // 저장해 두고 쓰던 사람은 새 비밀번호로 바꿔 둔다
        bd.innerHTML = '';
        bd.appendChild(el('div', 'sm-ok', '비밀번호를 바꿨어요. 새 비밀번호로 다시 로그인해 주세요.'));
        save.style.display = 'none';
        cancel.textContent = '다시 로그인'; cancel.className = 'sm-bt pri'; cancel.focus();
      } catch (e) {
        er.textContent = e.message;
        save.disabled = false; save.textContent = '변경하기';
      }
    };
  };

  // 화면의 '비밀번호 변경' 버튼 모양을 위해 미리 넣어 둔다
  try { if (document.head) ensureStyle(); } catch (e) {}

  window.smLogout = function () {
    try { sessionStorage.removeItem('smProfile'); } catch (e) {}
    try { indexedDB.deleteDatabase('smtPlanner'); } catch (e) {}
    try { localStorage.removeItem('smui.consultName'); } catch (e) {}
    try { return fbAuth().signOut().catch(function () {}); } catch (e) { return Promise.resolve(); }
  };
})();

/* ── 화면을 안 보면 서버 연결 끊기 (Firebase 무료 요금제 동시 접속 100 한도 대응) ──
   다른 앱을 보거나 폰을 잠근 채 1분 30초가 지나면 데이터베이스 연결을 끊고, 화면으로 돌아오면 다시 붙인다.
   - 저장 중인 것이 있으면 끝날 때까지 끊지 않는다(15초마다 다시 확인).
   - 끊긴 동안 붙어 있던 화면 갱신(.on)은 돌아오면 SDK가 알아서 다시 맞춘다.
   - 학생(student·textbook_q·grades), 학부모(view), 관리자(admin) 화면에만 적용. */
(function () {
  if (!/(?:^|\/)(student|textbook_q|grades|clinic|view|admin)\.html$/.test(location.pathname)) return;
  if (typeof firebase === 'undefined' || !firebase.database) return;
  var IDLE_MS = window.SM_IDLE_MS || 90 * 1000;
  var timer = null, offline = false, pending = 0;

  // 저장(set·update·remove·push·transaction)이 끝났는지 센다
  var R = firebase.database.Reference && firebase.database.Reference.prototype;
  function track(p) {
    if (p && typeof p.then === 'function') {
      pending++;
      var done = function () { pending = Math.max(0, pending - 1); };
      p.then(done, done);
    }
    return p;
  }
  if (R) {
    ['set', 'update', 'remove', 'setWithPriority', 'setPriority', 'transaction'].forEach(function (m) {
      var f = R[m];
      if (typeof f !== 'function') return;
      R[m] = function () { return track(f.apply(this, arguments)); };
    });
    var fp = R.push;
    if (typeof fp === 'function') R.push = function (v) {
      var r = fp.apply(this, arguments);
      if (arguments.length && v !== undefined) track(r);
      return r;
    };
  }

  function db() { try { return firebase.apps.length ? firebase.database() : null; } catch (e) { return null; } }
  function goOff() {
    timer = null;
    if (document.visibilityState !== 'hidden') return;
    if (pending > 0) { timer = setTimeout(goOff, 15000); return; }
    var d = db(); if (!d) return;
    d.goOffline(); offline = true;
  }
  window.smDbOff = function () { return offline; };   // 화면을 숨겨 둬서 연결을 끊어 놓은 상태인지 (admin-scan.js)
  function goOn() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!offline) return;
    offline = false;
    var d = db(); if (d) d.goOnline();
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      if (timer) clearTimeout(timer);
      timer = setTimeout(goOff, IDLE_MS);
    } else goOn();
  });
  window.addEventListener('pageshow', goOn);
  window.addEventListener('focus', goOn);
  window.smConnState = function () { return { offline: offline, pending: pending, waiting: !!timer }; };
})();

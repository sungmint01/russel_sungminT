/* 반 관리 (2026-12-28)
   왼쪽 학생 목록의 반 머리에서 '반 관리'를 누르면 열린다.
   - 과목: 반 학생 전체의 과목을 한 번에 바꾼다 (예: 수학 → 대수).
   - 교재: 반에 교재를 정한다. 고르면 그 반 학생 모두에게 배정되고(smTbAssign), 반 설정(smClsBooks)에도 남아서
           나중에 그 반으로 들어오는 학생(학생 추가, 명단 등록, 반 옮기기)에게도 자동으로 배정된다.
   - 반 옮기기: 학생을 골라 다른 반(또는 새 반)으로 옮긴다. 기록은 학생에게 붙어 있으므로 그대로 따라간다.
   저장 모양: smClsBooks/{clsKey(반 이름)} = { cls, books:[교재 id…], upd }
   교재 내용은 읽지 않는다. 교재 목록은 키만 읽고(shallow) 제목만 하나씩 읽는다 (교재 전체를 받으면 무겁다). */
(function () {
  'use strict';
  var el = function (id) { return document.getElementById(id); };
  var _cls = null, _books = [], _booksErr = false, _loaded = false, _assign = {}, _clsBooks = [], _busy = false, _pick = {};

  function norm(v) {
    if (!v) return [];
    if (typeof v === 'string') return [v];
    return (Array.isArray(v) ? v : Object.values(v)).filter(Boolean);
  }
  function idsIn(cls) {
    return Object.keys(students).filter(function (k) { return students[k] && (students[k].cls || '미지정') === cls; })
      .sort(function (a, b) { return (students[a].name || '').localeCompare(students[b].name || '', 'ko'); });
  }
  function classNames() {
    var s = {};
    Object.keys(students).forEach(function (k) { if (students[k]) s[students[k].cls || '미지정'] = 1; });
    return Object.keys(s).sort(function (a, b) { return a.localeCompare(b, 'ko'); });
  }

  // 교재 목록: 이미 교재 화면에서 읽어 둔 것이 있으면 그것을 쓰고, 없으면 키와 제목만 읽는다
  async function loadBooks() {
    if (typeof tbSets !== 'undefined' && tbSets && Object.keys(tbSets).length)
      return Object.keys(tbSets).map(function (id) { return { id: id, title: (tbSets[id] && tbSets[id].title) || '교재' }; });
    var u = firebase.auth().currentUser;
    if (!u) throw new Error('다시 로그인해 주세요');
    var t = encodeURIComponent(await u.getIdToken());
    var top = (await (await fetch(SM_CONFIG.databaseURL + '/smTextbooks.json?shallow=true&auth=' + t)).json()) || {};
    if (top.error) throw new Error(top.error);
    var ids = Object.keys(top);
    var titles = await Promise.all(ids.map(function (id) { return db.ref('smTextbooks/' + id + '/title').get().then(function (s) { return s.val(); }); }));
    return ids.map(function (id, i) { return { id: id, title: titles[i] || '교재' }; });
  }
  async function bookExists(tid) {
    if (typeof tbSets !== 'undefined' && tbSets && tbSets[tid]) return true;
    try { return (await db.ref('smTextbooks/' + tid + '/title').get()).val() != null; } catch (e) { return false; }
  }
  async function clsBooksOf(cls) {
    try { return norm(((await db.ref('smClsBooks/' + clsKey(cls)).get()).val() || {}).books); } catch (e) { return []; }
  }

  // 반 교재를 켜고 끈다: 그 반 학생 모두의 배정과 반 설정을 한 번에 바꾼다
  async function clsBookSet(cls, tid, on) {
    var ids = idsIn(cls);
    var got = await Promise.all([db.ref('smTbAssign').get(), db.ref('smClsBooks/' + clsKey(cls)).get()]);
    var A = got[0].val() || {}, cur = norm((got[1].val() || {}).books);
    var nb = on ? (cur.indexOf(tid) < 0 ? cur.concat(tid) : cur) : cur.filter(function (x) { return x !== tid; });
    var up = {};
    up['smClsBooks/' + clsKey(cls)] = nb.length ? { cls: cls, books: nb, upd: Date.now() } : null;
    ids.forEach(function (sid) {
      var c = norm(A[sid]), has = c.indexOf(tid) >= 0;
      if (on && !has) up['smTbAssign/' + sid] = c.concat(tid);
      else if (!on && has) { var n = c.filter(function (x) { return x !== tid; }); up['smTbAssign/' + sid] = n.length ? n : null; }
    });
    await db.ref().update(up);
    return ids.length;
  }
  // 그 반으로 새로 들어온 학생들에게 반 교재를 준다. from 이 있으면(반을 옮긴 경우) 옛 반의 교재 중 새 반에 없는 것은 뺀다
  async function clsBooksGive(ids, cls, from) {
    ids = (ids || []).filter(Boolean);
    if (!ids.length) return 0;
    var add = [], raw = await clsBooksOf(cls || '미지정');
    for (var i = 0; i < raw.length; i++) if (await bookExists(raw[i])) add.push(raw[i]);   // 지워진 교재는 주지 않는다
    var drop = from ? (await clsBooksOf(from)).filter(function (x) { return add.indexOf(x) < 0; }) : [];
    if (!add.length && !drop.length) return 0;
    var up = {}, n = 0;
    for (var j = 0; j < ids.length; j++) {
      var c = norm((await db.ref('smTbAssign/' + ids[j]).get()).val());
      var nx = c.filter(function (x) { return drop.indexOf(x) < 0; });
      add.forEach(function (x) { if (nx.indexOf(x) < 0) nx.push(x); });
      if (nx.join('|') !== c.join('|')) { up['smTbAssign/' + ids[j]] = nx.length ? nx : null; n++; }
    }
    if (n) await db.ref().update(up);
    return n;
  }
  // 반 이름이 바뀌면 반 교재 설정도 새 이름으로 옮긴다 (새 이름에 이미 설정이 있으면 그대로 둔다)
  async function clsBooksRename(oldName, newName) {
    try {
      var cur = await clsBooksOf(oldName);
      if (!cur.length) return;
      var up = {};
      if (!(await clsBooksOf(newName)).length) up['smClsBooks/' + clsKey(newName)] = { cls: newName, books: cur, upd: Date.now() };
      up['smClsBooks/' + clsKey(oldName)] = null;
      await db.ref().update(up);
    } catch (e) {}
  }

  function ensureDom() {
    if (el('clsOv')) return;
    var st = document.createElement('style');
    st.textContent =
      '#clsOv .mb{max-width:520px}' +
      '.cm-sec{padding:14px 0;border-top:1px solid rgba(139,127,217,.14)}.cm-sec:first-child{border-top:none;padding-top:0}' +
      '.cm-h{font-size:13px;font-weight:700;color:#3D3860;margin-bottom:8px}' +
      '.cm-sub{font-size:12px;color:#6E6C78;margin:-4px 0 8px;line-height:1.5}' +
      '.cm-row{display:flex;gap:8px;align-items:center}.cm-row .inp{margin:0;flex:1;min-width:0}' +
      '.cm-chips{display:flex;flex-wrap:wrap;gap:6px}' +
      '.cm-chip{display:flex;align-items:center;gap:6px;cursor:pointer;border:1.5px solid rgba(120,100,200,.18);background:#fff;border-radius:10px;padding:7px 11px;font-size:13px;color:#3D3860}' +
      '.cm-chip.on{background:rgba(157,145,238,.18);border-color:#8B7FD9}' +
      '.cm-chip input{accent-color:#8B7FD9;width:15px;height:15px;margin:0}' +
      '.cm-chip small{font-size:12px;color:#6E6C78}' +
      '.cm-list{max-height:220px;overflow-y:auto;border:1px solid rgba(139,127,217,.16);border-radius:12px;padding:4px 0;margin-bottom:10px}' +
      '.cm-stu{display:flex;align-items:center;gap:9px;padding:7px 12px;font-size:13px;color:#3D3860;cursor:pointer}' +
      '.cm-stu:hover{background:#FBFAFF}.cm-stu input{accent-color:#8B7FD9;width:15px;height:15px;margin:0}' +
      '.cm-stu small{font-size:12px;color:#6E6C78;margin-left:auto}' +
      '.cm-go{border:none;border-radius:10px;padding:10px 14px;font-size:13px;font-weight:700;font-family:inherit;cursor:pointer;background:#5443D6;color:#fff;white-space:nowrap}' +
      '.cm-go:disabled{opacity:.45;cursor:default}' +
      '.cm-link{border:none;background:none;color:#5443D6;font-size:12px;font-weight:700;font-family:inherit;cursor:pointer;padding:0}' +
      '.cm-check{display:flex;align-items:center;gap:7px;font-size:12px;color:#5F5B85;margin:8px 0 10px;cursor:pointer}.cm-check input{accent-color:#8B7FD9;margin:0}';
    document.head.appendChild(st);
    var ov = document.createElement('div');
    ov.className = 'ov'; ov.id = 'clsOv';
    ov.innerHTML = '<div class="mb"><div class="mh"><h3 id="cmTitle">반 관리</h3><button class="mc" aria-label="닫기" onclick="closeClsMgr()">✕</button></div><div class="mbd" id="cmBody"></div></div>';
    document.body.appendChild(ov);
  }

  function subjInfo(ids) {
    var cnt = {};
    ids.forEach(function (k) { var s = (students[k].subj || '').trim() || '(없음)'; cnt[s] = (cnt[s] || 0) + 1; });
    var keys = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; });
    return { top: keys[0] === '(없음)' ? '' : (keys[0] || ''), mixed: keys.length > 1, text: keys.map(function (k) { return k + ' ' + cnt[k] + '명'; }).join(', ') };
  }

  function draw(keep) {
    var ids = idsIn(_cls);
    if (!ids.length) { closeClsMgr(); return; }
    var keepSubj = keep && el('cmSubj') ? el('cmSubj').value : null, keepTo = keep && el('cmTo') ? el('cmTo').value : '', keepNew = keep && el('cmNew') ? el('cmNew').value : '';
    var keepTb = !(keep && el('cmTb')) || el('cmTb').checked;
    Object.keys(_pick).forEach(function (k) { if (ids.indexOf(k) < 0) delete _pick[k]; });
    var si = subjInfo(ids), others = classNames().filter(function (c) { return c !== _cls; }), nPick = Object.keys(_pick).length;
    el('cmTitle').textContent = _cls + ' · ' + ids.length + '명';
    var books = _books.length ? '<div class="cm-chips">' + _books.map(function (b) {
      var n = ids.filter(function (k) { return norm(_assign[k]).indexOf(b.id) >= 0; }).length, on = _clsBooks.indexOf(b.id) >= 0 || n === ids.length;
      return '<label class="cm-chip' + (on ? ' on' : '') + '"><input type="checkbox" ' + (on ? 'checked' : '') + (_busy ? ' disabled' : '') + ' onchange="clsMgrBook(' + jsArg(b.id) + ',this.checked)">' + csEsc(b.title) +
        (n && n < ids.length ? '<small>' + n + '명만 배정됨</small>' : (on && n < ids.length ? '<small>아직 ' + (ids.length - n) + '명 없음</small>' : '')) + '</label>';
    }).join('') + '</div>' : '<div class="cm-sub" style="margin:0">' + (_booksErr ? '교재 목록을 읽지 못했어요. 창을 닫았다가 다시 열어 주세요' : (_loaded ? '등록된 교재가 없어요. 교재 화면에서 먼저 등록해 주세요' : '교재 목록을 읽는 중…')) + '</div>';
    el('cmBody').innerHTML =
      '<div class="cm-sec"><div class="cm-h">과목</div>' +
        '<div class="cm-sub">반 학생 ' + ids.length + '명의 과목을 한 번에 바꿔요. 지금: ' + csEsc(si.text) + '</div>' +
        '<div class="cm-row"><input class="inp" id="cmSubj" type="text" maxlength="20" placeholder="예: 대수" value="' + csEsc(keepSubj != null ? keepSubj : si.top) + '"><button type="button" class="cm-go" onclick="clsMgrSubj()">반 전체에 적용</button></div></div>' +
      '<div class="cm-sec"><div class="cm-h">교재</div>' +
        '<div class="cm-sub">고르면 이 반 학생 모두에게 배정돼요. 나중에 이 반으로 들어오는 학생에게도 자동으로 배정돼요.</div>' + books + '</div>' +
      '<div class="cm-sec"><div class="cm-h">다른 반으로 옮기기</div>' +
        '<div class="cm-sub">옮길 학생을 고르세요. 수업 기록·상담·질문은 학생을 따라가요. <button type="button" class="cm-link" onclick="clsMgrAll()">' + (nPick === ids.length ? '모두 해제' : '모두 선택') + '</button></div>' +
        '<div class="cm-list">' + ids.map(function (k) {
          return '<label class="cm-stu"><input type="checkbox" ' + (_pick[k] ? 'checked' : '') + ' onchange="clsMgrPick(' + jsArg(k) + ',this.checked)">' + csEsc(students[k].name || '?') + '<small>' + csEsc(students[k].school || '') + '</small></label>';
        }).join('') + '</div>' +
        '<div class="cm-row"><select class="inp" id="cmTo" onchange="clsMgrTo()"><option value="">옮겨 갈 반 고르기</option>' + others.map(function (c) { return '<option value="' + csEsc(c) + '">' + csEsc(c) + ' (' + idsIn(c).length + '명)</option>'; }).join('') + '<option value="::new::">새 반 만들기…</option></select>' +
        '<button type="button" class="cm-go" id="cmMove" onclick="clsMgrMove()"' + (nPick ? '' : ' disabled') + '>' + (nPick ? nPick + '명 옮기기' : '옮기기') + '</button></div>' +
        '<input class="inp" id="cmNew" type="text" maxlength="40" placeholder="새 반 이름" style="display:none;margin:8px 0 0" value="' + csEsc(keepNew) + '">' +
        '<label class="cm-check"><input type="checkbox" id="cmTb"' + (keepTb ? ' checked' : '') + '>교재도 옮겨 갈 반의 교재로 바꾸기</label></div>' +
      '<div class="cm-sec" style="padding-bottom:0"><button type="button" class="cm-link" onclick="clsMgrRename()">반 이름 바꾸기</button></div>';
    if (keepTo) { el('cmTo').value = keepTo; clsMgrTo(); }
  }

  async function reload() {
    var cls = _cls, books = [], err = false, assign = {};
    try { books = (await loadBooks()).sort(function (a, b) { return a.title.localeCompare(b.title, 'ko'); }); } catch (e) { err = true; }
    try { assign = (await db.ref('smTbAssign').get()).val() || {}; } catch (e2) {}
    var cb = await clsBooksOf(cls);
    if (_cls !== cls) return;   // 그 사이 창을 닫았거나 다른 반을 열었다
    _books = books; _booksErr = err; _assign = assign; _clsBooks = cb; _loaded = true;
    draw(true);
  }

  window.openClsMgr = function (cls) {
    ensureDom();
    _cls = cls; _pick = {}; _books = []; _booksErr = false; _loaded = false; _assign = {}; _clsBooks = []; _busy = false;
    draw(false);
    el('clsOv').classList.add('open');
    reload();
  };
  window.closeClsMgr = function () { var o = el('clsOv'); if (o) o.classList.remove('open'); _cls = null; _pick = {}; };

  window.clsMgrSubj = async function () {
    var v = el('cmSubj').value.trim().slice(0, 20), ids = idsIn(_cls);
    if (!v) { alert('과목을 적어 주세요.'); return; }
    var chg = ids.filter(function (k) { return (students[k].subj || '') !== v; });
    if (!chg.length) { toast('이미 모두 ' + v + '예요'); return; }
    if (!confirm('[' + _cls + '] 학생 ' + chg.length + '명의 과목을 "' + v + '"(으)로 바꿉니다.\n\n계속할까요?')) return;
    var up = {};
    chg.forEach(function (k) { up[k + '/subj'] = v; });
    try { await db.ref('smStudents').update(up); toast(chg.length + '명의 과목을 ' + v + '(으)로 바꿨어요'); }
    catch (e) { alert('바꾸지 못했습니다: ' + (e.message || e)); return; }
    chg.forEach(function (k) { if (students[k]) students[k].subj = v; });
    if (_cls) draw(false);
  };

  window.clsMgrBook = async function (tid, on) {
    if (_busy || !_cls) return;
    _busy = true;
    try {
      var n = await clsBookSet(_cls, tid, on), b = _books.filter(function (x) { return x.id === tid; })[0];
      toast((b ? b.title : '교재') + (on ? ' · ' + n + '명에게 배정했어요' : ' · 이 반 배정을 뺐어요'));
    } catch (e) { alert('저장하지 못했습니다: ' + (e.message || e)); }
    _busy = false;
    if (_cls) await reload();
    if (typeof mode !== 'undefined' && mode === 'textbook' && typeof renderTbAssignList === 'function') renderTbAssignList();
  };

  window.clsMgrPick = function (k, on) { if (on) _pick[k] = 1; else delete _pick[k]; var n = Object.keys(_pick).length, b = el('cmMove'); b.disabled = !n; b.textContent = n ? n + '명 옮기기' : '옮기기'; };
  window.clsMgrAll = function () { var ids = idsIn(_cls), all = Object.keys(_pick).length === ids.length; _pick = {}; if (!all) ids.forEach(function (k) { _pick[k] = 1; }); draw(true); };
  window.clsMgrTo = function () { var nw = el('cmTo').value === '::new::'; el('cmNew').style.display = nw ? '' : 'none'; if (nw) el('cmNew').focus(); };
  window.clsMgrMove = async function () {
    var ids = Object.keys(_pick).filter(function (k) { return students[k]; }), sel = el('cmTo').value, from = _cls;
    var to = sel === '::new::' ? el('cmNew').value.trim().slice(0, 40) : sel;
    if (!ids.length) return;
    if (!to) { alert(sel ? '새 반 이름을 적어 주세요.' : '옮겨 갈 반을 골라 주세요.'); return; }
    if (to === from) { alert('지금 있는 반이에요.'); return; }
    var withTb = el('cmTb').checked;
    var names = ids.map(function (k) { return students[k].name || '?'; });
    if (!confirm(names.slice(0, 8).join(', ') + (names.length > 8 ? ' 외 ' + (names.length - 8) + '명' : '') + '\n\n[' + from + '] → [' + to + ']\n학생 ' + ids.length + '명을 옮깁니다. 계속할까요?')) return;
    var up = {};
    ids.forEach(function (k) { up[k + '/cls'] = to; });
    try { await db.ref('smStudents').update(up); }
    catch (e) { alert('옮기지 못했습니다: ' + (e.message || e)); return; }
    ids.forEach(function (k) { if (students[k]) students[k].cls = to; });
    var tbMsg = '';
    if (withTb) { try { await clsBooksGive(ids, to, from); } catch (e2) { tbMsg = ' (교재는 바꾸지 못했어요)'; } }
    toast(ids.length + '명을 ' + to + ' 반으로 옮겼어요' + tbMsg);
    _pick = {};
    if (typeof renderSidebar === 'function') renderSidebar();
    if (idsIn(from).length) { _cls = from; await reload(); } else closeClsMgr();
  };
  window.clsMgrRename = function () { var c = _cls; closeClsMgr(); renameClass(c); };

  window.clsBookSet = clsBookSet;
  window.clsBooksGive = clsBooksGive;
  window.clsBooksRename = clsBooksRename;
  window.__clsMgr = { norm: norm, idsIn: idsIn, booksOf: clsBooksOf };
})();

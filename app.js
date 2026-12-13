(function () {
  'use strict';
  var S = window.SITE;
  if (window.PV && !S.pvMerged) { S.pvMerged = true; S.parts.unshift(window.PV.part); S.pages = window.PV.pages.concat(S.pages); }
  var PVA = window.PV_AUDIO || { voices: [], t: {}, pad: 8 };
  var byKey = {};
  S.pages.forEach(function (p) { byKey[p.key] = p; });
  var partById = {};
  S.parts.forEach(function (p) { partById[p.id] = p; });

  /* ---------- storage ---------- */
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  /* ---------- helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function em(s) { return esc(s).replace(/\*(.+?)\*/g, '<em>$1</em>'); }
  var MODE_NAME = { ko: '영어', en: '영어', ex: '예문만' };
  var REPEATS = [1, 2, 3, 5, 10, 20, 30, 50, 100, 200, 300, 500];
  var SLEEPS = [0, 15, 30, 60, 90];
  function xpHtml(key, i) {
    var x = xpOf(key, i); if (!x) return '';
    var h = '<div class="xp"><button type="button" class="xp1"><b>💡</b><span>' + esc(x.e || x.s) + '</span><em>펼치기</em></button><div class="xpd">';
    x.d.forEach(function (c) { h += '<div class="xr' + (x.e && !c[2] ? ' xonly' : '') + '"><b>' + esc(c[0]) + '</b><span>' + (x.e ? esc(c[2] || '') + '<i class="xko">' + esc(c[1]) + '</i>' : esc(c[1])) + '</span></div>'; });
    if (x.e) h += '<div class="xko">' + esc(x.s) + '</div><button type="button" class="xkb">한글 뜻 확인</button>';
    return h + '</div></div>';
  }
  function xpMark(key, i) {
    var x = xpOf(key, i); if (!x || !(x.f || x.k || x.ok)) return '';
    var h = '<div class="xm">';
    if (x.f) h += '<div class="xf">⚠ ' + esc(x.f) + '</div>';
    if (x.k) h += '<div class="xk"><b>* 수정안</b><span class="xke">' + esc(x.k[0]) + '</span><span class="xkk">' + esc(x.k[1]) + '</span>' + (x.r ? '<i>영어가 바뀌어서 음성을 다시 녹음해야 해요</i>' : '') + '</div>';
    if (x.ok) h += '<div class="xo">✔ ' + esc(x.ok) + '</div>';
    return h + '</div>';
  }
  function xpOf(key, i) { var X = window.XP && window.XP[key]; return X && X[i] ? X[i] : null; }
  function xpOn() { return LS.get('ep_xp', '0') === '1'; }
  function eoOf(key, i) { var E = window.EO && window.EO[key]; return E && E[i] ? E[i] : ''; }
  function eoOn() { return LS.get('ep_eo', '0') === '1'; }
  function enOn() { return LS.get('ep_showen', '1') !== '0'; }
  function trainPanel(key) {
    var T = window.TRAIN && window.TRAIN[key]; if (!T) return '';
    var h = '<div class="corebox"><h3>🧠 1단계 · 원형(Core) — 이 그림만 머리에 남겨요</h3><ul class="tcore">';
    T.core.forEach(function (c) { h += '<li>' + esc(c) + '</li>'; });
    h += '</ul><p class="tg">한국어 뜻은 외우지 않아요. 이 이미지는 이해를 돕는 비유예요.</p></div>';
    h += '<details class="train"><summary>2·3단계 훈련 펼치기</summary><div class="tbody">';
    h += '<h3>2단계 · 한국어 해석 대신 장면을 떠올리기</h3>';
    T.drill.forEach(function (d) {
      h += '<div class="drill"><p class="den">' + esc(d.en) + '</p><p class="dno">❌ 한국어: “' + esc(d.no) + '” (X)</p><p class="dyes">⭕ 뇌 훈련: ' + esc(d.yes) + '</p></div>';
    });
    h += '<h3>3단계 · 반대말(대조군)로 감각 튕겨 보기</h3>';
    T.contrast.forEach(function (c) {
      h += '<div class="contrast"><p><span>' + esc(c.a) + '</span> <b>↔</b> <span>' + esc(c.b) + '</span></p><p class="cn">' + esc(c.note) + '</p></div>';
    });
    return h + '</div></details>';
  }
  function iconRow(word) {
    var ws = word.split(' · '), o = '';
    ws.forEach(function (w) { var s = window.ICONS && window.ICONS[w.trim()]; if (s) o += '<figure class="ico">' + s + '<figcaption>' + esc(w.trim()) + '</figcaption></figure>'; });
    return o ? '<div class="icons">' + o + '</div>' : '';
  }
  function pageTitle(p) { return p.label + ' ' + p.num + ' ' + p.word; }

  /* ---------- state ---------- */
  var st = {
    rv: false, key: null, mode: null, units: [], u: 0, played: 0, wantPlay: false,
    speed: LS.get('ep_speed', 1),
    repeat: LS.get('ep_repeat2', 100),   // 0 = infinite, default 100
    loop: LS.get('ep_loop', false),
    auto: LS.get('ep_auto', true),
    compact: LS.get('ep_compact', null),
    sleepMin: 0, sleepEnd: 0,
    viewKey: null,
    repUnit: LS.get('pv_repunit', 's'), gap: LS.get('pv_gap', 4), voice: LS.get('pv_voice', null), src: ''
  };
  function isPv(key) { var p = byKey[key]; return !!(p && p.pv); }
  function voiceId() {
    var ids = PVA.voices.map(function (v) { return v.id; });
    if (!ids.length) return null;
    return ids.indexOf(st.voice) >= 0 ? st.voice : ids[0];
  }
  function audioUrl(key, mode) { return 'voice/' + key + '_en_' + voiceId() + '.mp3'; }
  if (st.compact === null) st.compact = window.innerWidth < 760;
  var audio = new Audio();
  audio.preload = 'auto';
  try { audio.preservesPitch = true; audio.webkitPreservesPitch = true; audio.mozPreservesPitch = true; } catch (e) {}
  var timer = null, pendingStart = null, sleepTimer = null;

  /* ---------- navigation ---------- */
  function renderToc() {
    var h = '<button id="tocClose" class="toc-close" type="button">✕ 목차 숨기기</button>';
    S.parts.forEach(function (part) {
      h += '<div class="tp">' + esc(part.title) + '</div>';
      S.pages.filter(function (p) { return p.part === part.id; }).forEach(function (p) {
        h += '<a href="#' + p.key + '" data-key="' + p.key + '"><b>' + p.num + '</b>' + esc(p.word) +
          (p.sub ? '<small>' + esc(p.sub) + '</small>' : '') + '</a>';
      });
    });
    h += '<div class="offline"><div>비행기 모드나 데이터 없이 들으려면 음성을 저장해 두세요. (지금 고른 목소리, 약 60MB)</div>' +
      '<button class="chip" id="offBtn" type="button">음성 전부 오프라인 저장</button> <span id="offMsg"></span></div>';
    $('toc').innerHTML = h;
  }
  function markToc() {
    var links = $('toc').querySelectorAll('a[data-key]');
    for (var i = 0; i < links.length; i++) {
      var k = links[i].getAttribute('data-key');
      links[i].classList.toggle('on', k === st.viewKey);
      var dot = links[i].querySelector('.dot');
      if (dot) dot.remove();
      if (k === st.key) { var d = document.createElement('span'); d.className = 'dot'; d.title = '재생 중인 페이지'; links[i].insertBefore(d, links[i].querySelector('small')); }
    }
  }

  function renderPage(key) {
    var p = byKey[key] || S.pages[0];
    st.viewKey = p.key;
    var part = partById[p.part];
    var last = LS.get('ep_last', null);
    var h = '';
    if (last && byKey[last.key] && !st.key) {
      var lp = byKey[last.key];
      h += '<div class="resume"><span>이어서 듣기 · <b>' + esc(pageTitle(lp)) + '</b> · ' + MODE_NAME[last.mode] + ' · ' + (last.u + 1) + '번째 문장부터</span>' +
        '<button class="chip" id="resumeBtn">이어서 재생</button></div>';
    }
    h += '<p class="partname">' + esc(part.title) + '</p>';
    h += '<header class="ph"><span class="no">' + esc(p.label) + ' ' + p.num + '</span><h1>' + esc(p.word) + '</h1></header>';
    if (p.sub) h += '<p class="subtitle">' + esc(p.sub) + '</p>';
    h += p.pv ? '<p class="disc">🚶 걸으면서 들으세요. 영어 문장 뒤에 <b>따라 말하는 쉬는 시간</b>이 있어요. 간격과 목소리는 아래 플레이어의 설정에서 바꿔요.</p>' :
      '<p class="disc">💡 “왜 이런 뜻?”은 이해를 돕기 위한 이미지 해석이에요. 단어의 뜻은 영영사전과 대조했지만, 그림 설명은 외우기 쉽게 만든 비유예요.</p>';
    h += '<div class="audiobar">' +
      '<button class="abtn" data-mode="' + nm(LS.get('ep_mode', 'en')) + '" aria-label="재생">▶ 재생</button>' +
      (eoOf(p.key, 0) ? '<button class="kotgl" id="eoTgl" aria-pressed="false" title="영어 어순 한국어만 보고 영작 연습">✍ 영작</button>' : '') +
      (window.XP && window.XP[p.key] ? '<button class="kotgl" id="xpTgl" aria-pressed="false" title="문장마다 왜 이 단어를 썼는지 쉬운 풀이">💡 풀이</button>' : '') + '</div>';
    h += iconRow(p.word);
    h += trainPanel(p.key);
    h += '<p class="core"><span class="tag">핵심 그림</span>' + em(p.core) + '</p>';
    p.groups.forEach(function (g, gi) {
      h += '<article class="grp"><h3><span class="gn">' + (gi + 1) + '</span>' + esc(g.title) + '</h3>';
      h += (g.gflag ? '<p class="gflag"><b class="star">*</b> ⚠ 확인 필요 · ' + esc(g.gflag) + '</p>' : '') + '<p class="why"><span class="tag">' + (p.pv ? '그림' : '왜 이런 뜻?') + '</span>' + em(g.why) + '</p>' + (g.ver ? '<p class="ver">' + (p.pv ? '✂ ' : '✔ 검증 · ') + em(g.ver) + '</p>' : '') + '<ul class="ex">';
      g.rows.forEach(function (r) {
        var eoT = eoOf(p.key, r.i);
        h += '<li data-i="' + r.i + '" class="' + (isRv(p.key, r.i) ? 'rv ' : '') + (r.flag ? 'flagged ' : '') + (eoT ? 'has-eo' : '') + '"><span class="en">' + esc(r.en) + ((r.flag || (xpOf(p.key, r.i) && (xpOf(p.key, r.i).k || xpOf(p.key, r.i).f))) ? ' <b class="star">*</b>' : '') + '</span><span class="ko">' + esc(r.ko) + '</span>' + (eoT ? '<span class="eo">' + esc(eoT) + '</span>' : '') + (r.flag ? '<span class="flag">⚠ 확인 필요 · ' + esc(r.flag) + '</span>' : '') + xpMark(p.key, r.i) + xpHtml(p.key, r.i) + '</li>';
      });
      h += '</ul></article>';
    });
    if (p.note) h += '<p class="note">확인 메모 · ' + em(p.note) + '</p>';
    var idx = S.pages.indexOf(p);
    h += '<div class="pager">' +
      (idx > 0 ? '<a href="#' + S.pages[idx - 1].key + '">← ' + esc(pageTitle(S.pages[idx - 1])) + '</a>' : '<span></span>') +
      (idx < S.pages.length - 1 ? '<a href="#' + S.pages[idx + 1].key + '">' + esc(pageTitle(S.pages[idx + 1])) + ' →</a>' : '<span></span>') + '</div>';
    $('content').innerHTML = h;
    window.scrollTo(0, 0);
    markToc();
    setToc(false);
    LS.set('ep_view', p.key);
    setTimeout(function () { applyKo(); applyEo(); applyXp(); }, 0);
    highlight();
  }

  function route() {
    var k = (location.hash || '').replace('#', '');
    var def = LS.get('ep_view', S.pages[0].key);
    if (window.PV && !LS.get('pv_seen', false)) { LS.set('pv_seen', true); def = S.pages[0].key; }
    renderPage(byKey[k] ? k : (byKey[def] ? def : S.pages[0].key));
  }

  /* ---------- units / positions ---------- */
  function buildUnits(key, mode) {
    var p = byKey[key], out = [], exOnly = (mode === 'ex' && p.pv);
    if (mode === 'ex') mode = 'en';
    p.groups.forEach(function (g, gi) {
      g.rows.forEach(function (r) {
        if (st.rv && !isRv(key, r.i)) return;
        var t = mode === 'ko' ? r.ko_t : r.en_t, pad = false;
        var v = voiceId(), tt = v && PVA.t[v] && PVA.t[v][key] && PVA.t[v][key].en;
        t = tt ? tt[r.i] : null; pad = !!(p.pv && r.pad);
        if (exOnly && !pad) t = null;
        if (t) out.push({ grp: gi, i: r.i, s: t[0], e0: t[1], e: t[1] + (pad ? Math.min(st.gap, PVA.pad || 8) : 0), pad: pad, en: r.en, ko: r.ko });
      });
    });
    return out;
  }
  function posMap() { return LS.get('ep_pos', {}); }
  function savePos() {
    if (!st.key || st.rv) return;
    var m = posMap(); m[st.key + '|' + st.mode] = st.u; LS.set('ep_pos', m);
    LS.set('ep_last', { key: st.key, mode: st.mode, u: st.u });
  }

  /* ---------- playback core ---------- */
  function applyRate() {
    audio.defaultPlaybackRate = st.speed;
    audio.playbackRate = st.speed;
  }
  function seek(t) {
    if (audio.readyState >= 1) { try { audio.currentTime = t; } catch (e) {} }
    else { pendingStart = t; }
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    if (!st.units.length || audio.paused) return;
    var un = st.units[st.u];
    var ms = Math.max(30, ((un.e - audio.currentTime) / st.speed) * 1000 + 15);
    timer = setTimeout(check, ms);
  }
  function check() {
    if (!st.units.length || audio.paused) return;
    var un = st.units[st.u];
    if (audio.currentTime >= un.e - 0.02) advance(); else schedule();
  }
  function goUnit(u) {
    st.u = u; st.played = 0;
    seek(st.units[u].s);
    updateUI();
    savePos();
    if (audio.paused && st.wantPlay) play();
  }
  function pageIndex() { return S.pages.indexOf(byKey[st.key]); }
  function goNextPage(fromAuto) {
    var idx = pageIndex();
    var nxt = st.rv ? rvAdj(1) : S.pages[idx + 1];
    if (!nxt) { return false; }
    var follow = st.follow || (st.viewKey === st.key);
    var mode = st.mode, was = st.wantPlay || fromAuto;
    load(nxt.key, mode, 0, was);
    if (follow) { if (location.hash !== '#' + nxt.key) location.hash = '#' + nxt.key; }
    toast((st.rv ? '복습장 · ' : '다음 페이지로 넘어갔어요 · ') + pageTitle(nxt));
    return true;
  }
  function groupStart(gi) { for (var k = 0; k < st.units.length; k++) if (st.units[k].grp === gi) return k; return 0; }
  function stepOn() {
    if (st.u + 1 < st.units.length) { st.u++; seek(st.units[st.u].s); updateUI(); savePos(); return; }
    if (st.loop && st.rv) {
      var pgs = rvPages();
      if (pgs.length && pgs[0].key !== st.key) { var ok = st.key, fl = st.follow || (st.viewKey === st.key); load(pgs[0].key, st.mode, 0, true); if (fl && location.hash !== '#' + pgs[0].key) location.hash = '#' + pgs[0].key; return; }
    }
    if (st.loop) { st.u = 0; seek(st.units[0].s); updateUI(); savePos(); return; }
    if (st.auto && goNextPage(true)) return;
    st.wantPlay = false; audio.pause(); st.u = 0; savePos(); seek(st.units[0].s); updateUI();
    toast('끝까지 들었어요. 다음에는 처음부터 시작해요.');
  }
  function advance() {
    var target = st.repeat === 0 ? Infinity : st.repeat;
    if (st.repUnit === 'g') {
      var un = st.units[st.u], nx = st.units[st.u + 1];
      if (nx && nx.grp === un.grp) { st.u++; seek(st.units[st.u].s); updateUI(); savePos(); return; }
      st.played++;
      if (st.played < target) { st.u = groupStart(un.grp); seek(st.units[st.u].s); updateUI(); savePos(); return; }
      st.played = 0; stepOn(); return;
    }
    st.played++;
    if (st.played < target) { seek(st.units[st.u].s); updateUI(); return; }
    st.played = 0;
    stepOn();
  }
  function jumpGroup(dir) {
    if (!st.key) return;
    var gi = st.units[st.u].grp, start = groupStart(gi);
    if (dir < 0) {
      if (st.u > start) { goUnit(start); return; }
      var pg = null; for (var k = 0; k < st.units.length; k++) if (st.units[k].grp < gi) pg = st.units[k].grp;
      goUnit(pg === null ? 0 : groupStart(pg));
    } else {
      for (var j = st.u + 1; j < st.units.length; j++) if (st.units[j].grp !== gi) { goUnit(j); return; }
      if (st.auto) { if (!goNextPage(false)) toast('마지막 페이지예요.'); } else toast('이 페이지의 마지막 구동사예요.');
    }
  }
  function play() {
    st.wantPlay = true;
    applyRate();
    var pr = audio.play();
    if (pr && pr.catch) pr.catch(function () { updateUI(); });
  }
  function pause() { st.wantPlay = false; audio.pause(); savePos(); updateUI(); }
  function toggle() { if (!st.key) return; if (audio.paused) play(); else pause(); }
  function prev() {
    if (!st.key) return;
    if (st.rv && st.u === 0) {
      var pk = rvAdj(-1);
      if (pk) { var fl = st.follow || (st.viewKey === st.key); load(pk.key, st.mode, 99999, !audio.paused || st.wantPlay); if (fl && location.hash !== '#' + pk.key) location.hash = '#' + pk.key; toast('복습장 · ' + pageTitle(pk)); return; }
    }
    goUnit(Math.max(0, st.u - 1));
  }
  function next() {
    if (!st.key) return;
    if (st.u + 1 < st.units.length) { goUnit(st.u + 1); return; }
    if (st.auto || st.rv) { if (!goNextPage(false)) toast(st.rv ? '복습장의 마지막 문장이에요.' : '마지막 페이지예요.'); }
    else toast('이 페이지의 마지막 문장이에요.');
  }

  function nm(m) { return m === 'ex' ? 'ex' : 'en'; }
  function load(key, mode, startU, autoplay) {
    mode = nm(mode);
    if (mode === 'ex' && !isPv(key)) mode = 'en';
    var url = !voiceId() ? '' : audioUrl(key, mode);
    var same = (st.key === key && st.mode === mode && audio.getAttribute('src') && st.src === url);
    st.key = key; st.mode = mode;
    st.units = buildUnits(key, mode);
    if (!st.units.length) { toast('이 페이지의 음성이 아직 없어요. (음성 파일을 올린 뒤에 들을 수 있어요)'); return; }
    st.u = Math.min(Math.max(0, startU || 0), st.units.length - 1);
    st.played = 0; st.wantPlay = !!autoplay;
    $('player').hidden = false;
    applyCompact();
    if (!same) {
      st.src = url; audio.src = url;
      pendingStart = st.units[st.u].s;
      audio.load();
    } else {
      seek(st.units[st.u].s);
    }
    applyRate();
    if (autoplay) play();
    updateUI(); savePos(); markToc();
    setMediaSession();
  }

  audio.addEventListener('loadedmetadata', function () {
    applyRate();
    if (pendingStart !== null) { try { audio.currentTime = pendingStart; } catch (e) {} pendingStart = null; }
  });
  audio.addEventListener('timeupdate', function () {
    if (st.sleepEnd && Date.now() >= st.sleepEnd) { sleepDone(); return; }
    if (!st.units.length) return;
    var un = st.units[st.u];
    if (un && audio.currentTime >= un.e - 0.02) advance();
  });
  audio.addEventListener('play', function () { updateUI(); schedule(); setPlaybackState(); });
  audio.addEventListener('pause', function () { updateUI(); setPlaybackState(); });
  audio.addEventListener('ended', function () { if (st.key && st.wantPlay) advance(); });
  audio.addEventListener('ratechange', function () { schedule(); });
  audio.addEventListener('error', function () { if (!st.key) return; toast('음성 파일을 불러오지 못했어요.'); });

  /* ---------- sleep timer ---------- */
  function sleepLabel() {
    if (!st.sleepEnd) return '⏲ 끔';
    var left = Math.max(0, Math.ceil((st.sleepEnd - Date.now()) / 60000));
    return '⏲ ' + left + '분';
  }
  function setSleep(min) {
    st.sleepMin = min;
    clearTimeout(sleepTimer);
    if (!min) { st.sleepEnd = 0; }
    else {
      st.sleepEnd = Date.now() + min * 60000;
      sleepTimer = setTimeout(sleepDone, min * 60000 + 50);
    }
    $('bSleep').textContent = sleepLabel();
  }
  function sleepDone() {
    if (!st.sleepEnd) return;
    setSleep(0);
    pause();
    toast('타이머가 끝나서 멈췄어요.');
  }
  setInterval(function () { if (st.sleepEnd) { if (Date.now() >= st.sleepEnd) sleepDone(); else $('bSleep').textContent = sleepLabel(); } }, 15000);

  /* ---------- UI ---------- */
  function highlight(scroll) {
    var lis = $('content').querySelectorAll('.ex li');
    for (var i = 0; i < lis.length; i++) lis[i].classList.remove('playing');
    if (!st.key || !st.units.length) return;
    if (st.viewKey !== st.key) { if (scroll && st.follow && location.hash !== '#' + st.key) location.hash = '#' + st.key; return; }
    var un = st.units[st.u];
    var li = $('content').querySelector('.ex li[data-i="' + un.i + '"]');
    if (li) {
      li.classList.add('playing');
      if (scroll && st.follow && $('fs').hidden) {
        var pl = $('player'), vh = (pl && !pl.hidden) ? pl.getBoundingClientRect().top : window.innerHeight;
        var r = li.getBoundingClientRect();
        window.scrollTo({ top: window.pageYOffset + r.top + r.height / 2 - vh / 2, behavior: 'smooth' });
      }
    }
  }
  function repLabel() { return st.repeat === 0 ? '∞' : st.repeat; }
  function rvMap() { var m = LS.get('ep_rv', null); return (m && typeof m === 'object') ? m : {}; }
  function isRv(key, i) { return !!rvMap()[key + '|' + i]; }
  function curRvUnit() { return (st.key && st.units && st.units[st.u]) ? st.units[st.u] : null; }
  function syncMark() {
    var b = $('bMark'); if (!b) return;
    var un = curRvUnit(); b.setAttribute('aria-pressed', (un && isRv(st.key, un.i)) ? 'true' : 'false');
  }
  function hasMarks(key) { var m = rvMap(), p = key + '|'; for (var k in m) if (k.indexOf(p) === 0) return true; return false; }
  function rvUnitsOf(key, mode) { var o = st.rv; st.rv = true; var u = buildUnits(key, mode); st.rv = o; return u; }
  function rvPages() { return S.pages.filter(function (p) { return hasMarks(p.key) && rvUnitsOf(p.key, st.mode).length; }); }
  function rvAdj(dir) { var pg = rvPages(), i = pg.indexOf(byKey[st.key]); if (i < 0) return null; return pg[i + dir] || null; }
  function setRvUI() { var b = $('bRv'); if (b) b.setAttribute('aria-pressed', st.rv ? 'true' : 'false'); }
  function toggleRv() {
    if (!st.key) return;
    if (st.rv) {
      var un = st.units[st.u], was = !audio.paused, nu, idx = 0;
      st.rv = false; nu = buildUnits(st.key, st.mode);
      for (var k = 0; k < nu.length; k++) if (un && nu[k].i === un.i) { idx = k; break; }
      audio.removeAttribute('src'); load(st.key, st.mode, idx, was); setRvUI();
      toast('복습장을 닫았어요. 전체 문장으로 돌아가요.');
      return;
    }
    st.rv = true;
    var pgs = rvPages();
    if (!pgs.length) { st.rv = false; setRvUI(); toast('복습 표시한 문장이 없어요. 🔖로 먼저 표시해 주세요.'); return; }
    var n = 0, m = rvMap(); for (var q in m) n++;
    var tgt = pgs.indexOf(byKey[st.key]) >= 0 ? byKey[st.key] : pgs[0], fl = st.follow || (st.viewKey === st.key);
    audio.removeAttribute('src');
    load(tgt.key, st.mode, 0, true);
    if (fl && location.hash !== '#' + tgt.key) location.hash = '#' + tgt.key;
    setRvUI();
    toast('복습장 · 표시한 ' + n + '문장만 이어서 연습해요.');
  }
  function toggleMark() {
    var un = curRvUnit(); if (!un) return;
    var m = rvMap(), k = st.key + '|' + un.i, on = !m[k];
    if (on) m[k] = 1; else delete m[k];
    LS.set('ep_rv', m);
    var li = $('content').querySelector('.ex li[data-i="' + un.i + '"]');
    if (li) li.classList.toggle('rv', on);
    syncMark();
  }
  function updateUI() {
    updateSettingsUI();
    if (!st.key) return;
    var p = byKey[st.key], un = st.units[st.u];
    var playing = !audio.paused;
    $('pTitle').textContent = pageTitle(p) + ' · ' + MODE_NAME[st.mode];
    $('pTitle').setAttribute('href', '#' + p.key);
    $('pCount').textContent = (st.u + 1) + ' / ' + st.units.length + ' · 반복 ' + (st.played + 1) + '/' + repLabel();
    $('mEn').setAttribute('aria-pressed', st.mode === 'en' ? 'true' : 'false'); $('mEx').setAttribute('aria-pressed', st.mode === 'ex' ? 'true' : 'false');
    $('pText').textContent = un.en;
    setPKo(un);
    $('bPlay').textContent = playing ? '⏸' : '▶';
    $('bPlay').setAttribute('aria-label', playing ? '일시정지' : '재생');
    $('fPlay').textContent = playing ? '⏸' : '▶';
    $('fsEn').textContent = un.en;
    var eoF = (st.key && eoOn()) ? eoOf(st.key, un.i) : '';
    $('fsKo').textContent = un.ko + (eoF ? '\n' + eoF : '');
    $('fsEn').classList.toggle('mask', !enOn()); $('fsEn').classList.remove('peek');
    $('fsMeta').textContent = pageTitle(p) + ' · ' + MODE_NAME[st.mode] + ' · ' + (st.u + 1) + '/' + st.units.length + ' · 반복 ' + (st.played + 1) + '/' + repLabel();
    highlight(playing);
    setMediaSession();
  }
  function renderPvBox() {
    var box = $('pvBox'); if (!box) return;
    var on = st.key && isPv(st.key);
    box.hidden = !on; $('mEx').hidden = !on; $('mEn').hidden = !on; $('voiceBox').hidden = !st.key; $('rUnit').hidden = !on;
    renderVoices();
    if (!on) { st.repUnit = 's'; return; }
    st.repUnit = LS.get('pv_repunit', 's'); $('rUnit').textContent = st.repUnit === 'g' ? '구동사' : '문장'; $('rUnit').setAttribute('aria-pressed', st.repUnit === 'g' ? 'true' : 'false');
    $('gVal').textContent = st.gap + '초';
  }
  function renderVoices() {
    var h = '', cur = voiceId();
    PVA.voices.forEach(function (v) { h += '<button class="chip vbtn" data-v="' + v.id + '" aria-pressed="' + (v.id === cur ? 'true' : 'false') + '">' + esc(v.name.replace('고품질 ', '')) + '</button>'; });
    $('voiceBox').innerHTML = h || '<span class="lab">음성 파일 준비 전</span>';
  }
  function setGap(g) {
    st.gap = Math.max(0, Math.min(PVA.pad || 8, g)); LS.set('pv_gap', st.gap);
    st.units.forEach(function (u) { if (u.pad) u.e = u.e0 + st.gap; });
    schedule(); updateUI();
  }
  function updateSettingsUI() {
    renderPvBox();
    $('rVal').textContent = st.repeat === 0 ? '∞' : st.repeat + '회';
    $('rInf').setAttribute('aria-pressed', st.repeat === 0 ? 'true' : 'false');
    $('bLoop').setAttribute('aria-pressed', st.loop ? 'true' : 'false');
    $('bAuto').setAttribute('aria-pressed', st.auto ? 'true' : 'false');
    syncMark(); setRvUI();
    $('bSleep').textContent = sleepLabel();
    var sp = document.querySelectorAll('.speed');
    for (var i = 0; i < sp.length; i++) sp[i].setAttribute('aria-pressed', parseFloat(sp[i].getAttribute('data-rate')) === st.speed ? 'true' : 'false');
  }
  function applyCompact() {
    $('player').classList.toggle('compact', !!st.compact);
    $('bMore').textContent = st.compact ? '설정 ▴' : '설정 ▾';
    $('bMore').setAttribute('aria-expanded', st.compact ? 'false' : 'true');
  }

  var toastTimer = null;
  function toast(msg, actionLabel, action) {
    var t = $('toast');
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (actionLabel ? '<button id="toastAct">' + esc(actionLabel) + '</button>' : '');
    t.hidden = false;
    if (actionLabel) $('toastAct').onclick = function () { t.hidden = true; action(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 5000);
  }

  /* ---------- media session (lock screen / background) ---------- */
  function setMediaSession() {
    if (!('mediaSession' in navigator) || !st.key || !window.MediaMetadata) return;
    var p = byKey[st.key], un = st.units[st.u];
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: un ? un.en : p.word,
        artist: pageTitle(p) + ' · ' + MODE_NAME[st.mode],
        album: '영어 그림 풀이',
        artwork: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }]
      });
    } catch (e) {}
  }
  function setPlaybackState() {
    if ('mediaSession' in navigator) { try { navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing'; } catch (e) {} }
  }
  if ('mediaSession' in navigator) {
    var acts = {
      play: function () { play(); }, pause: function () { pause(); },
      previoustrack: function () { prev(); }, nexttrack: function () { next(); },
      seekbackward: function () { prev(); }, seekforward: function () { next(); }
    };
    Object.keys(acts).forEach(function (a) { try { navigator.mediaSession.setActionHandler(a, acts[a]); } catch (e) {} });
  }

  /* ---------- fullscreen reading mode ---------- */
  var wakeLock = null;
  function openFs() {
    if (!st.key) return;
    var el = $('fs');
    el.hidden = false;
    try { if (el.requestFullscreen) el.requestFullscreen().catch(function () {}); else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen(); } catch (e) {}
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (w) { wakeLock = w; }).catch(function () {}); } catch (e) {}
    updateUI();
  }
  function closeFs() {
    var el = $('fs');
    if (el.hidden) return;
    el.hidden = true;
    try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen(); else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen(); } catch (e) {}
    try { if (wakeLock) { wakeLock.release(); wakeLock = null; } } catch (e) {}
    highlight(true);
  }
  document.addEventListener('fullscreenchange', function () { if (!document.fullscreenElement && !$('fs').hidden) closeFs(); });
  document.addEventListener('webkitfullscreenchange', function () { if (!document.webkitFullscreenElement && !$('fs').hidden) closeFs(); });
  $('fs').addEventListener('dblclick', function (e) { if (!e.target.closest('button')) closeFs(); });
  var lastTap = 0;
  $('fs').addEventListener('touchend', function (e) {
    if (e.target.closest('button')) return;
    var now = Date.now();
    if (now - lastTap < 350) { closeFs(); e.preventDefault(); lastTap = 0; } else { lastTap = now; }
  }, { passive: false });

  /* ---------- table of contents drawer ---------- */
  function setToc(open) {
    $('toc').hidden = !open; $('tocBack').hidden = !open;
    $('tocBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) { var on = $('toc').querySelector('a.on'); if (on) on.scrollIntoView({ block: 'center' }); }
  }

  /* ---------- offline save ---------- */
  function saveOffline() {
    var msg = $('offMsg');
    if (!window.caches || !/^https?:$/.test(location.protocol)) { msg.textContent = '이 주소에서는 저장할 수 없어요. (https로 열어야 해요)'; return; }
    var urls = [];
    S.pages.forEach(function (p) {
      if (!voiceId()) return;
      urls.push(audioUrl(p.key, 'en'));
    });
    var done = 0, failed = 0;
    $('offBtn').disabled = true;
    caches.open('ep-audio-v4').then(function (cache) {
      var i = 0;
      function step() {
        if (i >= urls.length) {
          msg.textContent = failed ? ('저장 완료 (' + failed + '개 실패, 다시 눌러 보세요)') : '모두 저장했어요. 이제 오프라인에서도 들을 수 있어요.';
          $('offBtn').disabled = false; return;
        }
        var u = urls[i++];
        cache.match(u).then(function (hit) {
          if (hit) return;
          return fetch(u).then(function (r) { if (!r.ok) throw new Error('x'); return cache.put(u, r); });
        }).catch(function () { failed++; }).then(function () { done++; msg.textContent = done + ' / ' + urls.length + ' 저장 중…'; step(); });
      }
      step();
    }).catch(function () { msg.textContent = '저장할 수 없었어요.'; $('offBtn').disabled = false; });
  }

  /* ---------- events ---------- */
  function startPage(key, mode, fromU) {
    mode = nm(mode);
    if (st.rv) { st.rv = false; setRvUI(); }
    var saved = posMap()[key + '|' + mode];
    var n = buildUnits(key, mode).length;
    var u = 0, resumed = false;
    if (typeof fromU === 'number') u = fromU;
    else if (typeof saved === 'number' && saved > 0 && saved < n) { u = saved; resumed = true; }
    load(key, mode, u, true);
    if (resumed) toast('멈춘 곳(' + (u + 1) + '번째 문장)부터 이어서 재생해요.', '처음부터', function () { goUnit(0); });
  }

  function setPKo(un) {
    var el = $('pKoText'); if (!el) return;
    un = un || (st.units && st.units[st.u]);
    var e = (un && st.key && eoOn()) ? eoOf(st.key, un.i) : '';
    var eel = $('pEoText'); if (eel) { eel.textContent = e; eel.hidden = !e; }
    var pt = $('pText'); if (pt) { pt.classList.toggle('mask', !enOn()); pt.classList.remove('peek'); }
    var show = LS.get('ep_showko', '0') === '1' && un && un.ko;
    el.textContent = show ? un.ko : ''; el.hidden = !show;
  }
  function applyKo() {
    setPKo();
    var show = LS.get('ep_showko', '0') === '1';
    document.documentElement.classList.toggle('hideko', !show);
    var pk = $('pKo'); if (pk) pk.setAttribute('aria-pressed', show ? 'true' : 'false');
    var t = document.getElementById('koTgl');
    if (t) { t.setAttribute('aria-pressed', show ? 'true' : 'false'); t.textContent = show ? '한국번역 숨기기' : '한국번역'; t.classList.toggle('on', show); }
  }
  applyKo();
  function applyXp() {
    var on = xpOn();
    document.documentElement.classList.toggle('showxp', on);
    var t = document.getElementById('xpTgl');
    if (t) { t.setAttribute('aria-pressed', on ? 'true' : 'false'); t.classList.toggle('on', on); t.textContent = on ? '💡 풀이 끄기' : '💡 풀이'; }
  }
  function applyEo() {
    var on = eoOn();
    document.documentElement.classList.toggle('showeo', on);
    document.documentElement.classList.toggle('hideen', !enOn());
    var pe = $('pEo'); if (pe) pe.setAttribute('aria-pressed', on ? 'true' : 'false');
    var pn = $('pEn'); if (pn) pn.setAttribute('aria-pressed', enOn() ? 'true' : 'false');
    var t = document.getElementById('eoTgl');
    if (t) { t.setAttribute('aria-pressed', on ? 'true' : 'false'); t.classList.toggle('on', on); t.textContent = on ? '✍ 영작 끄기' : '✍ 영작'; }
    var lis = document.querySelectorAll('.ex li.peek'); for (var k = 0; k < lis.length; k++) lis[k].classList.remove('peek');
    setPKo();
    if (st.key && st.units && st.units.length) updateUI();
  }
  function toggleEo() {
    var key = st.key || st.viewKey;
    if (!(window.EO && window.EO[key])) { toast('이 페이지는 아직 영어 어순 한국어가 없어요. (지금은 Part 1 전치사만 있어요)'); return; }
    LS.set('ep_eo', eoOn() ? '0' : '1'); applyEo();
  }
  applyEo();
  $('pEo').onclick = toggleEo;
  $('pEn').onclick = function () { LS.set('ep_showen', enOn() ? '0' : '1'); applyEo(); };
  $('pText').addEventListener('click', function () { if (this.classList.contains('mask')) this.classList.toggle('peek'); });
  $('fsEn').addEventListener('click', function () { if (this.classList.contains('mask')) this.classList.toggle('peek'); });
  $('content').addEventListener('click', function (e) {
    if (e.target.id === 'eoTgl') { toggleEo(); return; }
    if (e.target.id === 'xpTgl') { LS.set('ep_xp', xpOn() ? '0' : '1'); applyXp(); return; }
    var kb = e.target.closest('.xkb');
    if (kb) { var kl = kb.closest('li'); kl.classList.toggle('xkopen'); kb.textContent = kl.classList.contains('xkopen') ? '한글 뜻 숨기기' : '한글 뜻 확인'; return; }
    var x1 = e.target.closest('.xp1');
    if (x1) { var xl = x1.closest('li'); xl.classList.toggle('xpopen'); x1.querySelector('em').textContent = xl.classList.contains('xpopen') ? '접기' : '펼치기'; return; }
    var b = e.target.closest('.abtn');
    if (b && st.viewKey) {
      var mode = b.getAttribute('data-mode');
      LS.set('ep_mode', mode);
      if (st.key === st.viewKey && st.mode === mode) { toggle(); return; }
      startPage(st.viewKey, mode); return;
    }
    if (e.target.id === 'resumeBtn') {
      var last = LS.get('ep_last', null);
      if (last) { location.hash = '#' + last.key; setTimeout(function () { load(last.key, last.mode, last.u, true); }, 30); }
      return;
    }
    var li = e.target.closest('.ex li');
    if (li && st.viewKey) {
      if (!enOn()) li.classList.add('peek');
      var i = parseInt(li.getAttribute('data-i'), 10);
      if (st.rv && st.key !== st.viewKey) { st.rv = false; setRvUI(); }
      var mode2 = (st.key === st.viewKey) ? st.mode : (nm(LS.get('ep_mode', 'en')));
      var units = buildUnits(st.viewKey, mode2);
      var u = -1;
      for (var k = 0; k < units.length; k++) if (units[k].i === i) { u = k; break; }
      if (u < 0) { toast(st.rv ? '복습장에는 🔖 표시한 문장만 있어요. 복습장을 끄면 전체를 들을 수 있어요.' : '이 문장은 음성이 없어요.'); return; }
      if (st.key === st.viewKey && st.mode === mode2) { st.wantPlay = true; goUnit(u); play(); }
      else startPage(st.viewKey, mode2, u);
    }
  });
  $('toc').addEventListener('click', function (e) {
    if (e.target.closest('#tocClose')) setToc(false);
    else if (e.target.closest('#offBtn')) saveOffline();
  });

  $('bPlay').onclick = toggle; $('fPlay').onclick = toggle;
  $('bPrev').onclick = prev; $('fPrev').onclick = prev;
  $('bNext').onclick = next; $('fNext').onclick = next;
  $('bRestart').onclick = function () { if (st.key) { st.wantPlay = true; goUnit(0); play(); } };
  $('bFull').onclick = openFs;
  $('bMore').onclick = function () { st.compact = !st.compact; LS.set('ep_compact', st.compact); applyCompact(); };
  $('bClose').onclick = function () {
    pause(); closeFs(); $('player').hidden = true; st.key = null; st.units = [];
    audio.removeAttribute('src'); audio.load(); markToc(); highlight();
  };
  function stepRepeat(dir) {
    var cur = st.repeat === 0 ? REPEATS[REPEATS.length - 1] : st.repeat, i;
    if (dir < 0) { for (i = REPEATS.length - 1; i >= 0; i--) if (REPEATS[i] < cur) { cur = REPEATS[i]; break; } if (i < 0) cur = REPEATS[0]; }
    else { for (i = 0; i < REPEATS.length; i++) if (REPEATS[i] > cur) { cur = REPEATS[i]; break; } if (i >= REPEATS.length) cur = REPEATS[REPEATS.length - 1]; }
    st.repeat = cur; LS.set('ep_repeat2', st.repeat); st.played = 0; updateUI();
  }
  $('rMinus').onclick = function () { stepRepeat(-1); };
  $('rPlus').onclick = function () { stepRepeat(1); };
  $('bJPrev').onclick = function () { jumpGroup(-1); };
  $('bJNext').onclick = function () { jumpGroup(1); };
  $('rUnit').onclick = function () { st.repUnit = st.repUnit === 'g' ? 's' : 'g'; LS.set('pv_repunit', st.repUnit); st.played = 0; updateUI(); };
  function switchMode(m) {
    if (!st.key || m === st.mode) return;
    var cur = st.units[st.u], was = !audio.paused, nu = buildUnits(st.key, m), idx = 0;
    if (!nu.length) { toast('이 모드의 음성이 없어요.'); return; }
    for (var k = 0; k < nu.length; k++) { if (nu[k].i >= cur.i) { idx = k; break; } idx = k; }
    audio.removeAttribute('src'); load(st.key, m, idx, was); renderPvBox();
  }
  st.follow = LS.get('ep_follow', '1') === '1';
  function setFollowUI() { $('bFollow').setAttribute('aria-pressed', st.follow ? 'true' : 'false'); }
  setFollowUI();
  $('bFollow').onclick = function () {
    st.follow = !st.follow; LS.set('ep_follow', st.follow ? '1' : '0'); setFollowUI();
    if (!st.follow) { toast('따라가기 끔 · 화면을 자유롭게 볼 수 있어요.'); return; }
    toast('따라가기 켬 · 재생 중인 문장으로 이동해요.');
    if (!st.key) return;
    if (st.viewKey !== st.key) { location.hash = '#' + st.key; setTimeout(function () { highlight(true); }, 120); }
    else highlight(true);
  };
  $('mEn').onclick = function () { switchMode('en'); };
  $('mEx').onclick = function () { switchMode('ex'); };
  $('pKo').onclick = function () { LS.set('ep_showko', LS.get('ep_showko', '0') === '1' ? '0' : '1'); applyKo(); };
  $('gMinus').onclick = function () { setGap(st.gap - 1); };
  $('gPlus').onclick = function () { setGap(st.gap + 1); };
  $('voiceBox').addEventListener('click', function (e) {
    var b = e.target.closest('.vbtn'); if (!b || !st.key) return;
    st.voice = b.getAttribute('data-v'); LS.set('pv_voice', st.voice);
    var was = !audio.paused, u = st.u;
    audio.removeAttribute('src'); load(st.key, st.mode, u, was);
  });
  $('rInf').onclick = function () { st.repeat = st.repeat === 0 ? 100 : 0; LS.set('ep_repeat2', st.repeat); st.played = 0; updateUI(); };
  $('bMark').onclick = toggleMark;
  $('bRv').onclick = toggleRv;
  $('bLoop').onclick = function () { st.loop = !st.loop; LS.set('ep_loop', st.loop); updateUI(); };
  $('bAuto').onclick = function () { st.auto = !st.auto; LS.set('ep_auto', st.auto); updateUI(); };
  $('bSleep').onclick = function () {
    var i = SLEEPS.indexOf(st.sleepMin); setSleep(SLEEPS[(i + 1) % SLEEPS.length]);
    toast(st.sleepMin ? ('타이머 ' + st.sleepMin + '분: 그때 멈춰요.') : '타이머를 껐어요.');
  };
  var sp = document.querySelectorAll('.speed');
  for (var i = 0; i < sp.length; i++) sp[i].onclick = function () {
    st.speed = parseFloat(this.getAttribute('data-rate')); LS.set('ep_speed', st.speed); applyRate(); schedule(); updateUI();
  };
  $('tocBtn').onclick = function () { setToc($('toc').hidden); };
  $('tocBack').onclick = function () { setToc(false); };
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeFs(); setToc(false); return; }
    if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
    if (!st.key) return;
    if (e.key === ' ' && !(e.target && e.target.tagName === 'BUTTON')) { e.preventDefault(); toggle(); }
    else if (e.key === 'ArrowRight') next();
    else if (e.key === 'ArrowLeft') prev();
  });
  window.addEventListener('hashchange', route);
  window.addEventListener('pagehide', savePos);
  document.addEventListener('visibilitychange', function () { if (document.hidden) savePos(); });
  window.addEventListener('beforeunload', savePos);

  /* ---------- init ---------- */
  renderToc();
  route();
  applyRate();
  applyCompact();
  updateSettingsUI();
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    try { navigator.serviceWorker.register('sw.js').catch(function () {}); } catch (e) {}
  }
})();

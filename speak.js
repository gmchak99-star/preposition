/* 말하기 모드: 장면 보기 → 입으로 말하기 → 정답 확인 */
(function () {
  'use strict';
  var S = window.SPEAK || {}, content = document.getElementById('content');
  var on = false, onlyMiss = false, au = null, stopAt = 0;
  function get(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function key() { var k = location.hash.replace('#', ''); return k || get('ep_view', ''); }
  function hasMain() { var p = document.getElementById('player'); return p && !p.hidden && document.getElementById('bPlay'); }
  function hear(k, i) {
    var A = window.PV_AUDIO; if (!A) return;
    var v = get('ep_voice', A.voices[0].id); if (!A.t[v]) v = A.voices[0].id;
    var t = A.t[v][k] && A.t[v][k].en[i]; if (!t) return;
    var url = 'voice/' + k + '_en_' + v + '.mp3';
    if (!au) { au = new Audio(); au.addEventListener('timeupdate', function () { if (au.currentTime >= stopAt) au.pause(); }); }
    function go() { au.currentTime = t[0]; stopAt = t[1]; au.play(); }
    if (au.getAttribute('src') !== url) { au.src = url; au.addEventListener('loadedmetadata', go, { once: true }); au.load(); } else go();
  }
  function card(k, c, n, total, res) {
    var parts = c.q.split('______');
    return '<div class="spc' + (res[c.i] === 0 ? ' miss' : '') + '" data-i="' + c.i + '">' +
      '<div class="spn">' + n + ' / ' + total + '</div>' +
      '<p class="sps">' + esc(c.scene) + '</p>' + (c.say ? '<p class="spt">' + esc(c.say) + '</p>' : '') +
      '<p class="spq">' + esc(parts[0]) + '<span class="blank">______</span>' + esc(parts[1]) + '</p>' +
      '<button type="button" class="sph">힌트</button> <button type="button" class="spo">입으로 말한 뒤 → 정답</button>' +
      '<div class="spa" hidden><p class="spq">' + esc(parts[0]) + '<mark>' + esc(c.target) + '</mark>' + esc(parts[1]) + '</p>' +
      (c.how ? '<p class="spw">' + esc(c.how) + '</p>' : '') +
      '<button type="button" class="spl">🔊 듣고 따라 말하기</button> <button type="button" class="spk">한국어 확인</button>' +
      '<p class="spko" hidden>' + esc(c.ko) + '</p>' +
      '<div class="spr"><button type="button" data-r="1"' + (res[c.i] === 1 ? ' class="sel"' : '') + '>⭕ 말했어</button><button type="button" data-r="0"' + (res[c.i] === 0 ? ' class="sel"' : '') + '>❌ 못 했어</button></div></div></div>';
  }
  function draw() {
    var k = key(), box = document.getElementById('spk'); if (!box) return;
    var res = get('sp_' + k, {});
    var list = S[k].filter(function (c) { return !onlyMiss || res[c.i] === 0; });
    box.innerHTML = '<div class="spbar"><button type="button" id="spMiss"' + (onlyMiss ? ' class="sel"' : '') + '>못 한 것만</button><button type="button" id="spReset">처음부터</button></div>' +
      (list.length ? list.map(function (c, n) { return card(k, c, n + 1, list.length, res); }).join('') : '<p class="spempty">못 한 문장이 없어요.</p>');
  }
  function apply() {
    var k = key(), btn = document.getElementById('spTgl'), bar = content.querySelector('.audiobar');
    if (!S[k] || !bar) { document.documentElement.classList.remove('speaking'); return; }
    if (!btn) {
      btn = document.createElement('button'); btn.id = 'spTgl'; btn.type = 'button'; btn.className = 'kotgl'; bar.appendChild(btn);
      var box = document.createElement('div'); box.id = 'spk'; bar.parentNode.insertBefore(box, bar.nextSibling);
    }
    btn.textContent = on ? '📖 듣기 화면' : '🗣 말하기';
    btn.classList.toggle('on', on);
    document.documentElement.classList.toggle('speaking', on);
    if (on && !document.getElementById('spk').firstChild) draw();
  }
  content.addEventListener('click', function (e) {
    var t = e.target, k = key();
    if (t.id === 'spTgl') { on = !on; if (on && hasMain()) document.getElementById('bClose').click(); document.getElementById('spk').innerHTML = ''; apply(); return; }
    if (t.id === 'spMiss') { onlyMiss = !onlyMiss; draw(); return; }
    if (t.id === 'spReset') { set('sp_' + k, {}); onlyMiss = false; draw(); return; }
    var c = t.closest('.spc'); if (!c) return;
    var i = +c.getAttribute('data-i');
    var item = S[k].filter(function (x) { return x.i === i; })[0];
    if (t.classList.contains('sph')) { c.querySelector('.blank').textContent = item.hint + ' …'; return; }
    if (t.classList.contains('spo')) { c.querySelector('.spa').hidden = false; t.hidden = true; c.querySelector('.sph').hidden = true; c.querySelector('.spq').hidden = true; return; }
    if (t.classList.contains('spl')) { if (hasMain()) document.getElementById('bClose').click(); hear(k, i); return; }
    if (t.classList.contains('spk')) { var p = c.querySelector('.spko'); p.hidden = !p.hidden; t.textContent = p.hidden ? '한국어 확인' : '한국어 숨기기'; return; }
    var r = t.getAttribute('data-r');
    if (r !== null) {
      var res = get('sp_' + k, {}); res[i] = +r; set('sp_' + k, res);
      c.classList.toggle('miss', r === '0');
      c.querySelectorAll('.spr button').forEach(function (b) { b.classList.toggle('sel', b === t); });
    }
  });
  new MutationObserver(function () { if (!document.getElementById('spTgl')) { if (au) au.pause(); apply(); } }).observe(content, { childList: true });
  apply();
})();

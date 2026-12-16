(function () {
  "use strict";

  // ---------- Veri ve kayit ----------
  var KEY = "lid-space-v1";
  var INT = [0, 1, 3, 7, 16, 35];
  var WORDS = [], BYID = {}, ORDER = [], BYK = { n: [], v: [], o: [] };
  var S = load();
  if (window.LID) S.w = LID.w;

  function load() {
    try { var s = JSON.parse(localStorage.getItem(KEY)); if (s && s.w) return s; } catch (e) {}
    return { best: 0, bestWave: 0, cursor: 0, w: {}, sound: true, runs: 0 };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} if (window.LID) LID.save(); }
  function today() { return Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000); }

  function $(id) { return document.getElementById(id); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function shortTr(t) { var p = t.split(/[,;]\s*/), s = p[0]; if (p[1] && (s + ", " + p[1]).length <= 26) s += ", " + p[1]; return s; }

  // ---------- Ses ----------
  var AC = null;
  function tone(f, d, type, v, slide) {
    if (!S.sound) return;
    try {
      if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
      if (AC.state === "suspended") AC.resume();
      var o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
      o.type = type || "square"; o.frequency.setValueAtTime(f, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
      g.gain.setValueAtTime(v || 0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + d);
    } catch (e) {}
  }
  var sfx = {
    shot: function () { tone(880, 0.04, "square", 0.012, 520); },
    hit: function () { tone(300, 0.05, "triangle", 0.04, 180); },
    boom: function () { tone(160, 0.25, "sawtooth", 0.07, 40); },
    good: function () { tone(660, 0.09, "triangle", 0.08); setTimeout(function () { tone(990, 0.16, "triangle", 0.08); }, 80); },
    bad: function () { tone(200, 0.35, "sawtooth", 0.08, 70); },
    hurt: function () { tone(120, 0.3, "square", 0.08, 50); },
    power: function () { tone(520, 0.08, "sine", 0.08, 1040); },
    boss: function () { tone(90, 0.6, "sawtooth", 0.09, 45); }
  };
  function speak(text) {
    if (!S.sound || !window.speechSynthesis) return;
    try { var u = new SpeechSynthesisUtterance(text); u.lang = "de-DE"; u.rate = 0.95; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) {}
  }
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

  // ---------- Tuval ----------
  var cv = $("cv"), ctx = cv.getContext("2d"), W = 0, H = 0, DPR = 1;
  var FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  var ship = { x: 0, y: 0, tx: 0, ty: 0, inv: 0, dbl: 0, shield: false, fire: 0, init: false };
  var stars = [];
  for (var si = 0; si < 80; si++) stars.push({ x: Math.random(), y: Math.random(), z: rnd(0.2, 1) });

  function resize() {
    var st = $("stage");
    W = st.clientWidth || 360; H = st.clientHeight || 560;
    DPR = Math.min(window.devicePixelRatio || 1, 2.5);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    if (!ship.init) { ship.x = ship.tx = W / 2; ship.y = ship.ty = H - 70; ship.init = true; }
  }

  // ---------- Oyun durumu ----------
  var playing = false, T = 0, shake = 0, flash = 0;
  var R = null, Wv = null, B = null;
  var bullets = [], drones = [], ebul = [], pods = [], parts = [], pups = [], floats = [];
  var keys = {}, down = false, autoFire = false;

  function clearField() { bullets = []; drones = []; ebul = []; pods = []; pups = []; B = null; }

  function newRun() {
    R = { score: 0, lives: 3, wave: 0, combo: 0, maxCombo: 0, correct: 0, asked: 0, all: [], recent: [], missed: {} };
    S.runs++; save();
    ship.x = ship.tx = W / 2; ship.y = ship.ty = H - 70; ship.inv = 0; ship.dbl = 0; ship.shield = false;
    parts = []; floats = [];
    startWave(null);
  }

  function pickWords(n, exclude) {
    var t = today(), out = [], used = {};
    (exclude || []).forEach(function (id) { used[id] = 1; });
    function add(id) { if (out.length < n && !used[id] && BYID[id]) { used[id] = 1; out.push(id); } }
    var ids = Object.keys(S.w).map(Number);
    shuffle(ids.filter(function (id) { return S.w[id].k; })).slice(0, Math.ceil(n / 2)).forEach(add);
    shuffle(ids.filter(function (id) { return !S.w[id].k && S.w[id].d <= t; })).slice(0, Math.max(1, Math.floor(n / 4))).forEach(add);
    // Yeni kelimeler: hicbir oyunda henuz gorulmemis olanlar, sabit sirayla
    for (var c = 0; c < ORDER.length && out.length < n; c++) { if (!S.w[ORDER[c]]) add(ORDER[c]); }
    var guard = 0;
    while (out.length < n && guard++ < 200) add(pick(WORDS).i);
    return out;
  }

  function clozeOf(w) {
    var ok = (w.x || []).filter(function (x) { return x[2] && /^[A-Za-zÄÖÜäöüß-]+$/.test(x[2]) && x[0].indexOf(x[2]) >= 0; });
    if (!ok.length) return null;
    var x = pick(ok);
    return { de: x[0], tr: x[1], c: x[2] };
  }

  function buildQueue(ids, boss) {
    var p1 = shuffle(ids).map(function (id) { return { id: id, kind: boss ? pick(["de", "tr", "cz"]) : "de" }; });
    if (boss) return p1;
    var p2 = shuffle(ids).map(function (id) { return { id: id, kind: Math.random() < 0.5 ? "cz" : "tr" }; });
    if (p2[0].id === p1[p1.length - 1].id && p2.length > 1) p2.push(p2.shift());
    return p1.concat(p2);
  }

  function startWave(clearedMsg) {
    R.wave++;
    clearField();
    var boss = R.wave % 3 === 0, ids;
    if (boss) ids = R.recent.slice(-8);
    else { ids = pickWords(4, R.all); R.all = R.all.concat(ids); R.recent = R.recent.concat(ids); }
    Wv = { ids: ids, boss: boss, queue: buildQueue(ids, boss), round: null, gap: 1.0, droneT: R.wave === 1 ? 9 : 2.5, miss: {}, n: 0 };
    save();
    setPrompt("Hazır ol", "", "");
    hud();
    brief(clearedMsg);
  }

  function begin() {
    hideOv();
    if (Wv.boss) {
      B = { x: W / 2, y: 58, w: 132, h: 56, hp: 28 + R.wave * 4, max: 28 + R.wave * 4, vuln: 0, t: 0, fireT: 2 };
      sfx.boss();
    }
    playing = true;
  }

  function settle() {
    var t = today();
    Wv.ids.forEach(function (id) {
      var st = S.w[id] || { b: 0, d: t, k: 0 };
      if (Wv.miss[id]) { st.b = 0; st.k = 1; st.d = t; }
      else if (Wv.asked && Wv.asked[id]) { st.b = Math.min(5, (st.b || 0) + 1); st.k = 0; st.d = t + INT[st.b]; }
      delete st.n;
      S.w[id] = st;
    });
    save();
  }

  function waveClear() {
    playing = false;
    settle();
    var bonus = 200 + R.wave * 50;
    R.score += bonus;
    drones.forEach(function (d) { boom(d.x, d.y, "#FF5470", 10); });
    sfx.good();
    startWave("Dalga " + R.wave + " temizlendi · +" + bonus + " puan");
  }

  function gameOver() {
    playing = false;
    settle();
    if (R.score > S.best) S.best = R.score;
    if (R.wave > S.bestWave) S.bestWave = R.wave;
    save();
    sfx.bad();
    var ids = Object.keys(R.missed).map(Number);
    var h = '<h2>Gemi düştü</h2><div class="big">' + R.score + '</div><p>Dalga ' + R.wave + ' · ' + R.correct + ' doğru · en uzun seri ×' + R.maxCombo + '<br>Rekor: ' + S.best + '</p>';
    if (ids.length) {
      h += '<div class="panel"><div class="p-title">Kaçırdığın kelimeler</div>';
      ids.forEach(function (id) { var w = BYID[id]; h += '<div class="wrow"><span><b>' + esc(w.w) + '</b></span><em>' + esc(w.t) + '</em></div>'; });
      h += '</div><p style="margin-top:8px">Bir sonraki uçuşta ilk onlar karşına çıkacak.</p>';
    }
    h += '<button class="btn" data-act="start">Tekrar uç</button><button class="btn ghost" data-act="menu">Ana menü</button>';
    showOv(h);
  }

  // ---------- Sorular ----------
  function distract(w, n, f) {
    var pool = BYK[w.k] && BYK[w.k].length > 10 ? BYK[w.k] : WORDS, right = f(w).toLowerCase(), out = [], seen = {}, tries = 0;
    seen[right] = 1;
    while (out.length < n && tries++ < 80) {
      var o = pick(pool); if (o.i === w.i) continue;
      var v = f(o); if (!v || seen[v.toLowerCase()]) continue;
      seen[v.toLowerCase()] = 1; out.push(v);
    }
    return out;
  }

  function setPrompt(label, html, sub, sent) {
    $("p-l").textContent = label;
    var t = $("p-t"); t.innerHTML = html; t.className = sent ? "sent" : "";
    $("p-s").textContent = sub || "";
    var p = $("prompt"); p.classList.remove("pop"); void p.offsetWidth; p.classList.add("pop");
  }

  function startRound() {
    if (!Wv.queue.length) Wv.queue = buildQueue(Wv.ids, true);
    var q = Wv.queue.shift(), w = BYID[q.id], kind = q.kind, c = null, opts, pre = Wv.boss ? "Kalkanı kır · " : "";
    if (kind === "cz") { c = clozeOf(w); if (!c) kind = "tr"; }
    if (kind === "de") {
      opts = [shortTr(w.t)].concat(distract(w, 2, function (o) { return shortTr(o.t); }));
      setPrompt(pre + "Türkçesini vur", esc(w.w), "");
    } else if (kind === "tr") {
      opts = [w.w].concat(distract(w, 2, function (o) { return o.w; }));
      setPrompt(pre + "Almancasını vur", esc(shortTr(w.t)), "");
    } else {
      opts = [c.c].concat(distract(w, 2, function (o) { var x = clozeOf(o); return x ? x.c : (o.b || o.w); }));
      var i = c.de.indexOf(c.c);
      setPrompt(pre + "Boşluğa geleni vur", esc(c.de.slice(0, i)) + "<u>&nbsp;</u>" + esc(c.de.slice(i + c.c.length)), c.tr, true);
    }
    Wv.round = { id: q.id, kind: kind, c: c };
    Wv.n++;
    R.asked++;
    var lanes = shuffle([0, 1, 2]), pw = (W - 24) / 3, y0 = B ? B.y + 74 : -34;
    var fall = Math.max(5.5, 10.5 - R.wave * 0.35) + (kind === "cz" ? 2.5 : 0);
    var vy = (H - 24 - y0) / fall;
    pods = opts.map(function (text, k) {
      var p = { x: 6 + pw / 2 + lanes[k] * (pw + 6), y: y0, w: pw, h: 52, text: text, ok: k === 0, hp: 6, hitT: 0, vy: vy, arm: 1.0 };
      layout(p);
      return p;
    });
  }

  function layout(p) {
    var maxW = p.w - 12, size = 15, lines;
    for (; size >= 9; size--) {
      ctx.font = "700 " + size + "px " + FONT;
      var words = p.text.split(" "), cur = "", fits = true; lines = [];
      for (var i = 0; i < words.length; i++) {
        if (ctx.measureText(words[i]).width > maxW) { fits = false; break; }
        var t = cur ? cur + " " + words[i] : words[i];
        if (ctx.measureText(t).width > maxW) { lines.push(cur); cur = words[i]; } else cur = t;
      }
      if (cur) lines.push(cur);
      if (fits && lines.length <= (size > 11 ? 2 : 3)) break;
    }
    p.size = Math.max(size, 9); p.lines = lines.length ? lines : [p.text];
  }

  function resolve(pod, late) {
    var id = Wv.round.id, w = BYID[id], good = pod && pod.ok && !late;
    Wv.asked = Wv.asked || {}; Wv.asked[id] = 1;
    pods.forEach(function (p) { boom(p.x, p.y, p.ok ? "#4BE39A" : "#5FE3FF", p === pod ? 26 : 8); });
    pods = [];
    Wv.round = null;
    if (good) {
      R.combo++; R.correct++; if (R.combo > R.maxCombo) R.maxCombo = R.combo;
      var pts = Math.round(100 * (1 + Math.min(R.combo - 1, 10) * 0.2));
      R.score += pts;
      floats.push({ x: pod.x, y: pod.y, text: "+" + pts, color: "#4BE39A", t: 0 });
      toast(w.w + " = " + shortTr(w.t));
      sfx.good(); speak(w.b || w.w);
      if (B) { B.vuln = 6; floats.push({ x: B.x, y: B.y + 50, text: "KALKAN KIRILDI!", color: "#FFC857", t: 0 }); }
      else if (Math.random() < 0.2) dropPup(pod.x, pod.y);
      Wv.gap = B ? 6.2 : 1.0;
      hud();
    } else {
      Wv.miss[id] = 1; R.missed[id] = 1;
      R.lives--; R.combo = 0; shake = 0.4; flash = 0.5; buzz(120); sfx.bad();
      ebul = [];
      if (!Wv.boss && !Wv.re) { Wv.queue.push({ id: id, kind: "de" }); }
      Wv.gap = 0.8;
      hud();
      playing = false;
      var ex = w.x && w.x[0];
      var h = '<div class="learn-t">' + (late ? "Kaçırdın! Kapsül geçti." : "Yanlış kapsül!") + '</div>' +
        '<div class="card"><div class="card-h"><b>' + esc(w.w) + '</b><button class="say" data-act="say" data-id="' + id + '">🔊</button></div>' +
        (w.d !== w.w ? '<div class="forms">' + esc(w.d) + '</div>' : '') + '<div class="tr">' + esc(w.t) + '</div>' +
        (ex ? '<div class="ex">' + hi(ex) + '<i>' + esc(ex[1]) + '</i></div>' : '') + '</div>' +
        '<p style="margin-top:10px">' + (R.lives > 0 ? "Kalan can: " + R.lives : "Canın bitti.") + '</p>' +
        '<button class="btn" data-act="cont">Devam</button>';
      showOv(h);
      speak(w.b || w.w);
    }
  }
  function hi(ex) {
    var i = ex[2] ? ex[0].indexOf(ex[2]) : -1;
    return i < 0 ? esc(ex[0]) : esc(ex[0].slice(0, i)) + "<b>" + esc(ex[2]) + "</b>" + esc(ex[0].slice(i + ex[2].length));
  }

  // ---------- Varliklar ----------
  function boom(x, y, color, n) {
    for (var i = 0; i < n; i++) {
      var a = rnd(0, 6.283), s = rnd(40, 230);
      parts.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, max: rnd(0.3, 0.7), color: color, size: rnd(1.5, 4) });
    }
  }
  function spark(x, y, color) { for (var i = 0; i < 3; i++) parts.push({ x: x, y: y, vx: rnd(-90, 90), vy: rnd(-40, 120), life: 0, max: 0.2, color: color, size: 2 }); }
  function dropPup(x, y) { pups.push({ x: x, y: y, type: R.lives < 3 && Math.random() < 0.5 ? "life" : pick(["dbl", "shield", "dbl"]) }); }

  function spawnDrone() {
    var dive = R.wave >= 2 && Math.random() < 0.35;
    drones.push({ x: rnd(30, W - 30), bx: 0, y: -20, r: 13, hp: dive ? 2 : 3, type: dive ? "dive" : "zig", t: rnd(0, 6), fireT: rnd(1.2, 2.6), vy: dive ? 60 : rnd(38, 60) + R.wave * 2, flash: 0 });
    drones[drones.length - 1].bx = drones[drones.length - 1].x;
  }

  function hurt() {
    if (ship.inv > 0) return;
    if (ship.shield) { ship.shield = false; ship.inv = 1; sfx.hit(); boom(ship.x, ship.y, "#5FE3FF", 14); return; }
    R.lives--; R.combo = 0; ship.inv = 1.8; shake = 0.4; flash = 0.5; buzz(150); sfx.hurt();
    boom(ship.x, ship.y, "#FF5470", 20);
    hud();
  }

  // ---------- Guncelleme ----------
  function update(dt) {
    T += dt;
    var i, j, d, b, p;

    if (keys.ArrowLeft) ship.tx -= 380 * dt;
    if (keys.ArrowRight) ship.tx += 380 * dt;
    if (keys.ArrowUp) ship.ty -= 320 * dt;
    if (keys.ArrowDown) ship.ty += 320 * dt;
    ship.tx = clamp(ship.tx, 16, W - 16); ship.ty = clamp(ship.ty, H * 0.4, H - 26);
    var k = Math.min(1, dt * 20);
    ship.x += (ship.tx - ship.x) * k; ship.y += (ship.ty - ship.y) * k;
    if (ship.inv > 0) ship.inv -= dt;
    if (ship.dbl > 0) ship.dbl -= dt;

    if (ship.fire > 0) ship.fire -= dt;
    if (ship.fire <= 0 && (down || keys[" "] || autoFire)) {
      ship.fire = 0.15;
      if (ship.dbl > 0) { bullets.push({ x: ship.x - 8, y: ship.y - 14 }, { x: ship.x + 8, y: ship.y - 14 }); }
      else bullets.push({ x: ship.x, y: ship.y - 16 });
      sfx.shot();
    }

    // dalga akisi
    if (!Wv.round) {
      Wv.gap -= dt;
      if (Wv.gap <= 0) {
        if (Wv.boss) { if (B && B.vuln <= 0) startRound(); }
        else if (Wv.queue.length) startRound();
        else { waveClear(); return; }
      }
    }
    Wv.droneT -= dt;
    var cap = Wv.boss ? 2 : Math.min(2 + Math.floor(R.wave / 2), 6);
    if (Wv.droneT <= 0) {
      Wv.droneT = Math.max(1.1, 3.4 - R.wave * 0.2) * (Wv.boss ? 1.6 : 1);
      if (drones.length < cap) spawnDrone();
    }

    // boss
    if (B) {
      B.t += dt;
      B.x = W / 2 + Math.sin(B.t * 0.8) * (W / 2 - B.w / 2 - 8);
      if (B.vuln > 0) B.vuln -= dt;
      B.fireT -= dt;
      if (B.fireT <= 0) {
        B.fireT = B.vuln > 0 ? 2.4 : 1.7;
        var sp = 150 + R.wave * 6;
        for (j = -1; j <= 1; j++) ebul.push({ x: B.x + j * 30, y: B.y + B.h / 2, vx: j * 55, vy: sp });
      }
    }

    // mermiler
    for (i = bullets.length - 1; i >= 0; i--) {
      b = bullets[i]; b.y -= 580 * dt;
      var gone = b.y < -10;
      if (!gone) for (j = drones.length - 1; j >= 0; j--) {
        d = drones[j];
        if (Math.abs(b.x - d.x) < d.r + 3 && Math.abs(b.y - d.y) < d.r + 3) {
          d.hp--; d.flash = 0.1; gone = true; spark(b.x, b.y, "#FFC857");
          if (d.hp <= 0) { drones.splice(j, 1); boom(d.x, d.y, "#FF5470", 16); sfx.boom(); R.score += 20; if (Math.random() < 0.07) dropPup(d.x, d.y); hud(); }
          else sfx.hit();
          break;
        }
      }
      if (!gone) for (j = 0; j < pods.length; j++) {
        p = pods[j];
        if (Math.abs(b.x - p.x) < p.w / 2 && Math.abs(b.y - p.y) < p.h / 2) {
          gone = true; spark(b.x, b.y, "#EAF2FF");
          if (p.arm > 0) break;
          p.hp--; p.hitT = 0.4; sfx.hit();
          if (p.hp <= 0) { bullets.splice(i, 1); resolve(p, false); if (!playing) return; gone = false; i = Math.min(i, bullets.length); }
          break;
        }
      }
      if (!gone && B && Math.abs(b.x - B.x) < B.w / 2 && Math.abs(b.y - B.y) < B.h / 2) {
        gone = true;
        if (B.vuln > 0) {
          B.hp--; spark(b.x, b.y, "#FFC857"); R.score += 5;
          if (B.hp <= 0) {
            boom(B.x, B.y, "#A98BFF", 60); boom(B.x, B.y, "#FFC857", 40); sfx.boom(); shake = 0.6;
            R.score += 1000; floats.push({ x: W / 2, y: 120, text: "BOSS YOK EDİLDİ +1000", color: "#FFC857", t: 0 });
            if (R.lives < 5) R.lives++;
            B = null; pods = []; Wv.round = null; Wv.boss = false; Wv.queue = []; Wv.gap = 1.6; ebul = [];
            hud();
          }
        } else spark(b.x, b.y, "#5FE3FF");
      }
      if (gone && bullets[i] === b) bullets.splice(i, 1);
    }

    // kapsuller
    for (i = 0; i < pods.length; i++) {
      p = pods[i]; p.y += p.vy * dt;
      if (p.arm > 0) p.arm -= dt;
      if (p.hitT > 0) p.hitT -= dt; else if (p.hp < 6) p.hp = Math.min(6, p.hp + 3 * dt);
    }
    if (pods.length && pods[0].y + 26 > H - 6) { resolve(null, true); return; }

    // dronlar
    for (i = drones.length - 1; i >= 0; i--) {
      d = drones[i]; d.t += dt; if (d.flash > 0) d.flash -= dt;
      if (d.type === "zig") { d.y += d.vy * dt; d.x = clamp(d.bx + Math.sin(d.t * 2) * 44, 14, W - 14); }
      else { if (d.y < 90) d.y += d.vy * dt; else { d.vy = Math.min(d.vy + 260 * dt, 330); d.y += d.vy * dt; d.x += clamp(ship.x - d.x, -1, 1) * 70 * dt; } }
      d.fireT -= dt;
      if (d.fireT <= 0 && d.type === "zig" && d.y > 10 && d.y < H * 0.55) {
        d.fireT = rnd(2.2, 3.6);
        var dx = ship.x - d.x, dy = ship.y - d.y, L = Math.sqrt(dx * dx + dy * dy) || 1, v = 140 + R.wave * 8;
        ebul.push({ x: d.x, y: d.y + 10, vx: dx / L * v, vy: dy / L * v });
      }
      if (d.y > H + 30) { drones.splice(i, 1); continue; }
      if (Math.abs(d.x - ship.x) < d.r + 10 && Math.abs(d.y - ship.y) < d.r + 10) { drones.splice(i, 1); boom(d.x, d.y, "#FF5470", 16); sfx.boom(); hurt(); }
    }

    // dusman mermileri
    for (i = ebul.length - 1; i >= 0; i--) {
      b = ebul[i]; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.y > H + 10 || b.x < -10 || b.x > W + 10) { ebul.splice(i, 1); continue; }
      if (Math.abs(b.x - ship.x) < 9 && Math.abs(b.y - ship.y) < 11) { ebul.splice(i, 1); hurt(); }
    }

    // guclendirmeler
    for (i = pups.length - 1; i >= 0; i--) {
      p = pups[i]; p.y += 95 * dt;
      if (p.y > H + 20) { pups.splice(i, 1); continue; }
      if (Math.abs(p.x - ship.x) < 24 && Math.abs(p.y - ship.y) < 24) {
        pups.splice(i, 1); sfx.power();
        if (p.type === "life") { if (R.lives < 5) R.lives++; toast("+1 can"); }
        else if (p.type === "dbl") { ship.dbl = 10; toast("Çift atış!"); }
        else { ship.shield = true; toast("Kalkan!"); }
        hud();
      }
    }

    if (R.lives <= 0 && playing) gameOver();
  }

  function updateFx(dt) {
    var i, p;
    for (i = parts.length - 1; i >= 0; i--) { p = parts[i]; p.life += dt; if (p.life > p.max) { parts.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96; }
    for (i = floats.length - 1; i >= 0; i--) { p = floats[i]; p.t += dt; p.y -= 34 * dt; if (p.t > 1.1) floats.splice(i, 1); }
    for (i = 0; i < stars.length; i++) { p = stars[i]; p.y += dt * p.z * 0.09; if (p.y > 1) { p.y = 0; p.x = Math.random(); } }
    if (shake > 0) shake -= dt;
    if (flash > 0) flash -= dt;
  }

  // ---------- Cizim ----------
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function draw() {
    var i, p, d;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = "#070B1A"; ctx.fillRect(0, 0, W, H);
    for (i = 0; i < stars.length; i++) { p = stars[i]; ctx.globalAlpha = 0.25 + p.z * 0.6; ctx.fillStyle = "#BFD6FF"; ctx.fillRect(p.x * W, p.y * H, p.z * 1.8, p.z * 1.8); }
    ctx.globalAlpha = 1;
    if (shake > 0) ctx.translate(rnd(-5, 5) * shake * 2, rnd(-5, 5) * shake * 2);

    // kapsuller
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (i = 0; i < pods.length; i++) {
      p = pods[i];
      var x = p.x - p.w / 2, y = p.y - p.h / 2, hot = p.hitT > 0.3;
      ctx.globalAlpha = p.arm > 0 ? 0.55 : 1;
      ctx.shadowColor = "#5FE3FF"; ctx.shadowBlur = hot ? 18 : 8;
      rr(x, y, p.w, p.h, 12); ctx.fillStyle = hot ? "#1E3A6B" : "#111A36"; ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 2; ctx.strokeStyle = hot ? "#FFFFFF" : "#5FE3FF"; ctx.stroke();
      if (p.hp < 6) { ctx.fillStyle = "#FFC857"; rr(x + 6, y + p.h - 7, (p.w - 12) * (1 - p.hp / 6), 3, 1.5); ctx.fill(); }
      ctx.fillStyle = "#EAF2FF"; ctx.font = "700 " + p.size + "px " + FONT;
      var lh = p.size + 3, y0 = p.y - (p.lines.length - 1) * lh / 2 - 1;
      for (var l = 0; l < p.lines.length; l++) ctx.fillText(p.lines[l], p.x, y0 + l * lh);
      ctx.globalAlpha = 1;
    }

    // boss
    if (B) {
      var vul = B.vuln > 0;
      ctx.shadowColor = vul ? "#FFC857" : "#A98BFF"; ctx.shadowBlur = 16;
      rr(B.x - B.w / 2, B.y - B.h / 2, B.w, B.h, 18); ctx.fillStyle = vul && Math.floor(T * 10) % 2 ? "#6B4FD0" : "#3B2A8C"; ctx.fill();
      ctx.shadowBlur = 0; ctx.lineWidth = 2; ctx.strokeStyle = "#A98BFF"; ctx.stroke();
      ctx.fillStyle = "#FF5470"; ctx.beginPath(); ctx.arc(B.x - 26, B.y, 8, 0, 6.3); ctx.arc(B.x + 26, B.y, 8, 0, 6.3); ctx.fill();
      ctx.fillStyle = "#070B1A"; ctx.beginPath(); ctx.arc(B.x - 26, B.y + 2, 3.5, 0, 6.3); ctx.arc(B.x + 26, B.y + 2, 3.5, 0, 6.3); ctx.fill();
      if (!vul) { ctx.strokeStyle = "rgba(95,227,255," + (0.5 + 0.3 * Math.sin(T * 5)) + ")"; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(B.x, B.y, B.w / 2 + 10, B.h / 2 + 10, 0, 0, 6.3); ctx.stroke(); }
      ctx.fillStyle = "#1B2547"; rr(10, 8, W - 20, 8, 4); ctx.fill();
      ctx.fillStyle = vul ? "#FFC857" : "#A98BFF"; rr(10, 8, Math.max(0, (W - 20) * B.hp / B.max), 8, 4); ctx.fill();
      if (vul) { ctx.fillStyle = "#FFC857"; ctx.font = "800 12px " + FONT; ctx.fillText("KALKAN KAPALI · ATEŞ! " + Math.ceil(B.vuln), W / 2, 28); }
    }

    // dronlar
    for (i = 0; i < drones.length; i++) {
      d = drones[i];
      ctx.save(); ctx.translate(d.x, d.y);
      ctx.fillStyle = d.flash > 0 ? "#FFFFFF" : d.type === "dive" ? "#FF8A3D" : "#FF5470";
      ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 8;
      ctx.beginPath();
      if (d.type === "dive") { ctx.moveTo(0, d.r + 2); ctx.lineTo(-d.r, -d.r); ctx.lineTo(0, -d.r / 2); ctx.lineTo(d.r, -d.r); }
      else { ctx.moveTo(0, -d.r); ctx.lineTo(d.r, 0); ctx.lineTo(0, d.r); ctx.lineTo(-d.r, 0); }
      ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
      ctx.fillStyle = "#070B1A"; ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, 6.3); ctx.fill();
      ctx.restore();
    }

    // mermiler
    ctx.fillStyle = "#5FE3FF";
    for (i = 0; i < bullets.length; i++) ctx.fillRect(bullets[i].x - 1.5, bullets[i].y - 7, 3, 12);
    ctx.fillStyle = "#FFB03D"; ctx.shadowColor = "#FF5470"; ctx.shadowBlur = 8;
    for (i = 0; i < ebul.length; i++) { ctx.beginPath(); ctx.arc(ebul[i].x, ebul[i].y, 4.5, 0, 6.3); ctx.fill(); }
    ctx.shadowBlur = 0;

    // guclendirmeler
    ctx.font = "20px " + FONT;
    for (i = 0; i < pups.length; i++) {
      p = pups[i];
      ctx.strokeStyle = "#4BE39A"; ctx.lineWidth = 2; ctx.fillStyle = "rgba(75,227,154,.15)";
      ctx.beginPath(); ctx.arc(p.x, p.y, 15 + Math.sin(T * 6) * 1.5, 0, 6.3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.fillText(p.type === "life" ? "❤️" : p.type === "dbl" ? "⚡" : "🛡️", p.x, p.y + 1);
    }

    // gemi
    if (R && (ship.inv <= 0 || Math.floor(T * 14) % 2)) {
      ctx.save(); ctx.translate(ship.x, ship.y);
      ctx.fillStyle = "#FFB03D"; ctx.beginPath(); ctx.moveTo(-5, 12); ctx.lineTo(0, 20 + Math.random() * 8); ctx.lineTo(5, 12); ctx.fill();
      ctx.shadowColor = "#5FE3FF"; ctx.shadowBlur = 12; ctx.fillStyle = "#EAF2FF";
      ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(13, 13); ctx.lineTo(0, 7); ctx.lineTo(-13, 13); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = "#2FB7E6"; ctx.beginPath(); ctx.arc(0, -2, 3.5, 0, 6.3); ctx.fill();
      if (ship.shield) { ctx.strokeStyle = "#5FE3FF"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 24, 0, 6.3); ctx.stroke(); }
      ctx.restore();
    }

    // efektler
    for (i = 0; i < parts.length; i++) { p = parts[i]; ctx.globalAlpha = 1 - p.life / p.max; ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, p.size, p.size); }
    ctx.font = "800 16px " + FONT;
    for (i = 0; i < floats.length; i++) { p = floats[i]; ctx.globalAlpha = Math.max(0, 1 - p.t / 1.1); ctx.fillStyle = p.color; ctx.fillText(p.text, clamp(p.x, 90, W - 90), p.y); }
    ctx.globalAlpha = 1;
    if (flash > 0) { ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.fillStyle = "rgba(255,60,90," + flash * 0.6 + ")"; ctx.fillRect(0, 0, W, H); }
  }

  var last = 0;
  function frame(ts) {
    var dt = Math.min(0.034, (ts - last) / 1000 || 0); last = ts;
    if (playing) update(dt);
    updateFx(dt);
    draw();
    requestAnimationFrame(frame);
  }

  // ---------- Arayuz ----------
  function hud() {
    if (!R) return;
    var h = ""; for (var i = 0; i < Math.max(R.lives, 0); i++) h += "♥";
    $("lives").textContent = h || "–";
    $("wave").textContent = (Wv && Wv.boss ? "BOSS · " : "") + "Dalga " + R.wave;
    $("combo").textContent = R.combo > 1 ? "×" + R.combo + " seri" : "";
    $("score").textContent = R.score;
  }
  var toastT = 0;
  function toast(t) { var e = $("toast"); e.textContent = t; e.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(function () { e.classList.remove("on"); }, 1900); }
  function showOv(h) { var o = $("ov"); o.querySelector(".box").innerHTML = h; o.classList.remove("hidden"); o.querySelector(".box").scrollTop = 0; }
  function hideOv() { $("ov").classList.add("hidden"); }

  function menu() {
    playing = false; R = null; clearField();
    setPrompt("Kelime Uzayı", "", "");
    $("lives").textContent = ""; $("wave").textContent = ""; $("combo").textContent = ""; $("score").textContent = "";
    var ids = Object.keys(S.w), seen = 0, good = 0, cur = 0;
    ids.forEach(function (id) { var s = S.w[id]; if (!s.n) seen++; if (s.b >= 3) good++; if (s.k) cur++; });
    showOv('<div class="logo">🚀</div><h1>Kelime Uzayı</h1><p>Uç, ateş et, doğru kelimeyi vur.</p>' +
      '<button class="btn" data-act="start">Uçuşa başla</button>' +
      '<div class="panel"><div class="trio"><div><b>' + S.best + '</b>rekor</div><div><b>' + seen + '</b>görülen kelime</div><div><b>' + good + '</b>iyi bilinen</div></div>' +
      (cur ? '<p style="margin:8px 0 0;font-size:13px">' + cur + ' kaçırılmış kelime ilk dalgalarda geri gelecek.</p>' : '') + '</div>' +
      '<div class="panel"><div class="p-title">Nasıl oynanır</div><ul class="how">' +
      '<li>Parmağını ekranda sürükle: gemi onu izler. <b>Parmağın ekrandayken ateş eder</b>, kaldırınca durur.</li>' +
      '<li>Üstte kelime yazar. Aşağı inen üç kapsülden <b>doğru olanı</b> ateş altında tutup patlat. Önce oku, sonra vur.</li>' +
      '<li>Yanlış kapsülü patlatmak ya da kapsülleri kaçırmak can götürür.</li>' +
      '<li>Kırmızı dronlardan ve turuncu mermilerden kaç; dronları vurmak puan verir.</li>' +
      '<li>Her 3. dalgada boss gelir: kalkanı yalnızca doğru kapsül kırar.</li></ul></div>' +
      '<div class="row3"><button class="btn ghost small" data-act="sound">' + (S.sound ? "🔊 Ses açık" : "🔇 Ses kapalı") + '</button>' +
      '<a class="btn ghost small" href="../">🏠 Ana sayfa</a><a class="btn ghost small" href="../bahce/">Bahçe</a></div>');
  }

  function brief(msg) {
    var h = (msg ? '<p style="color:#4BE39A;font-weight:800;margin-bottom:4px">' + esc(msg) + '</p>' : '');
    if (Wv.boss) {
      h += '<div class="logo">👾</div><h2>Dalga ' + R.wave + ' · BOSS</h2><p>Kalkanı ancak doğru kapsül kırar. Kalkan düşünce 6 saniye ateş et. Sorular son dalgaların kelimelerinden:</p><div class="panel">';
      Wv.ids.forEach(function (id) { var w = BYID[id]; h += '<div class="wrow"><span><b>' + esc(w.w) + '</b></span><em>' + esc(w.t) + '</em></div>'; });
      h += '</div>';
    } else {
      h += '<h2>Dalga ' + R.wave + '</h2><p>Bu dalganın kelimeleri. Bir göz at, sonra vur.</p>';
      Wv.ids.forEach(function (id) {
        var w = BYID[id], st = S.w[id] || {}, ex = w.x && w.x[0];
        var tag = st.k ? '<span class="tag cur">Kaçırdın</span>' : st.n || !st.b ? '<span class="tag new">Yeni</span>' : '<span class="tag">Tekrar</span>';
        h += '<div class="card"><div class="card-h"><b>' + esc(w.w) + '</b>' + tag + '<button class="say" data-act="say" data-id="' + id + '">🔊</button></div>' +
          (w.d !== w.w ? '<div class="forms">' + esc(w.d) + '</div>' : '') + '<div class="tr">' + esc(w.t) + '</div>' +
          (ex ? '<div class="ex">' + hi(ex) + '<i>' + esc(ex[1]) + '</i></div>' : '') + '</div>';
      });
    }
    h += '<button class="btn" data-act="begin">' + (Wv.boss ? "Savaş!" : "Başla") + '</button>';
    showOv(h);
  }

  function pause() {
    if (!playing) return;
    playing = false;
    showOv('<h2>Duraklatıldı</h2><p>Dalga ' + R.wave + ' · ' + R.score + ' puan</p><button class="btn" data-act="resume">Devam</button>' +
      '<button class="btn ghost" data-act="sound">' + (S.sound ? "🔊 Ses açık" : "🔇 Ses kapalı") + '</button><button class="btn ghost" data-act="quit">Uçuşu bitir</button>');
  }

  $("ov").addEventListener("click", function (e) {
    var el = e.target.closest("[data-act]"); if (!el) return;
    var act = el.getAttribute("data-act");
    if (act === "start") newRun();
    else if (act === "begin") begin();
    else if (act === "cont") { hideOv(); if (R.lives <= 0) gameOver(); else { ship.inv = 1.5; playing = true; } }
    else if (act === "resume") { hideOv(); playing = true; }
    else if (act === "quit") gameOver();
    else if (act === "menu") menu();
    else if (act === "say") { var w = BYID[el.getAttribute("data-id")]; var was = S.sound; S.sound = true; speak(w.b || w.w); S.sound = was; }
    else if (act === "sound") { S.sound = !S.sound; save(); el.textContent = S.sound ? "🔊 Ses açık" : "🔇 Ses kapalı"; if (S.sound) sfx.power(); }
  });
  $("pause").addEventListener("click", pause);
  document.addEventListener("visibilitychange", function () { if (document.hidden) pause(); });

  // ---------- Kontrol ----------
  var lx = 0, ly = 0;
  cv.addEventListener("pointerdown", function (e) {
    down = true; lx = e.clientX; ly = e.clientY;
    if (e.pointerType === "mouse") { var r = cv.getBoundingClientRect(); ship.tx = e.clientX - r.left; ship.ty = e.clientY - r.top; }
    try { cv.setPointerCapture(e.pointerId); } catch (x) {}
    e.preventDefault();
  });
  cv.addEventListener("pointermove", function (e) {
    if (e.pointerType === "mouse") { var r = cv.getBoundingClientRect(); ship.tx = e.clientX - r.left; ship.ty = e.clientY - r.top; return; }
    if (!down) return;
    ship.tx = clamp(ship.tx + (e.clientX - lx) * 1.3, 16, W - 16); ship.ty = clamp(ship.ty + (e.clientY - ly) * 1.3, H * 0.4, H - 26);
    lx = e.clientX; ly = e.clientY;
    e.preventDefault();
  });
  function up() { down = false; }
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  window.addEventListener("keydown", function (e) { keys[e.key] = true; if (e.key === "Escape" || e.key === "p") pause(); });
  window.addEventListener("keyup", function (e) { keys[e.key] = false; });
  window.addEventListener("resize", resize);

  // Test ve hata ayiklama icin
  window.KU = {
    step: function (n, dt) { for (var i = 0; i < n && playing; i++) { update(dt || 0.016); updateFx(dt || 0.016); } draw(); },
    state: function () { return { playing: playing, run: R, wave: Wv && { boss: Wv.boss, left: Wv.queue.length, round: Wv.round, n: Wv.n }, boss: B && { hp: B.hp, vuln: B.vuln }, pods: pods.map(function (p) { return { x: p.x, y: p.y, ok: p.ok, text: p.text, size: p.size, hp: p.hp }; }), drones: drones.length, ebul: ebul.length, ship: { x: ship.x, y: ship.y }, W: W, H: H }; },
    aim: function (x, y) { ship.tx = x; if (y != null) ship.ty = y; },
    fire: function (on) { autoFire = !!on; }
  };

  // ---------- Baslat ----------
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("../sw.js").catch(function () {});
  resize();
  requestAnimationFrame(frame);
  fetch("../words.json").then(function (r) { return r.json(); }).then(function (d) {
    WORDS = d.words; ORDER = d.order;
    WORDS.forEach(function (w) { BYID[w.i] = w; (BYK[w.k] || BYK.o).push(w); });
    resize();
    menu();
  }).catch(function () { showOv("<h2>Kelimeler yüklenemedi</h2><p>İnternet bağlantını kontrol edip sayfayı yenile.</p>"); });
})();

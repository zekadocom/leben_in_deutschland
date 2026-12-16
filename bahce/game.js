(function () {
  "use strict";

  // ---------- Veri ve kayit ----------
  var KEY = "lid-garden-v1";
  var INT = [0, 1, 3, 7, 16, 35];
  var STAGE = ["🌰", "🌱", "🌿", "🌷", "🌻", "🌳"];
  var STAGE_N = ["tohum", "filiz", "fidan", "çiçek", "ayçiçeği", "ağaç"];
  var WORDS = [], BYID = {}, ORDER = [], BYK = { n: [], v: [], o: [] };
  var S = load();
  if (window.LID) S.w = LID.w;

  function load() {
    try { var s = JSON.parse(localStorage.getItem(KEY)); if (s && s.w) return s; } catch (e) {}
    return { w: {}, cursor: 0, sound: true, streak: 0, last: 0, sessions: 0, water: 0, imported: false };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} if (window.LID) LID.save(); }
  function today() { return Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000); }

  // Diger oyunlardaki ilerlemeyi bitki olarak al (yalnizca ilk acilista)
  function importOthers() {
    if (S.imported) return;
    S.imported = true;
    ["lid-game-v1", "lid-dungeon-v1", "lid-space-v1"].forEach(function (k) {
      try {
        var o = JSON.parse(localStorage.getItem(k));
        if (!o || !o.w) return;
        Object.keys(o.w).forEach(function (id) {
          var r = o.w[id];
          if (!BYID[id] || S.w[id] || r.n) return;
          S.w[id] = { b: clamp(r.b || 1, 1, 5), d: r.d || today(), k: r.k ? 1 : 0 };
        });
      } catch (e) {}
    });
    save();
  }

  function $(id) { return document.getElementById(id); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function shortTr(t) { var p = t.split(/[,;]\s*/), s = p[0]; if (p[1] && (s + ", " + p[1]).length <= 26) s += ", " + p[1]; return s; }
  function plant(st) { return !st ? "·" : st.k ? "🥀" : STAGE[clamp(st.b || 0, 0, 5)]; }
  function isDue(st) { return st && (st.k || st.d <= today()); }

  // ---------- Ses ----------
  var AC = null;
  function tone(f, d, type, v, slide) {
    if (!S.sound) return;
    try {
      if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
      if (AC.state === "suspended") AC.resume();
      var o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
      o.type = type || "sine"; o.frequency.setValueAtTime(f, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
      g.gain.setValueAtTime(v || 0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + d);
    } catch (e) {}
  }
  var sfx = {
    shoot: function () { tone(420, 0.12, "sine", 0.06, 760); },
    bounce: function () { tone(520, 0.05, "triangle", 0.04); },
    good: function () { tone(620, 0.09, "sine", 0.08); setTimeout(function () { tone(930, 0.18, "sine", 0.08); }, 80); },
    bad: function () { tone(240, 0.28, "triangle", 0.07, 150); },
    grow: function () { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { tone(f, 0.14, "sine", 0.07); }, i * 70); }); },
    tap: function () { tone(700, 0.04, "sine", 0.04); }
  };
  function speak(text, force) {
    if ((!S.sound && !force) || !window.speechSynthesis) return;
    try { var u = new SpeechSynthesisUtterance(text); u.lang = "de-DE"; u.rate = 0.95; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) {}
  }

  // ---------- Oturum kurma ----------
  // Agirlik bilinmeyenlerde: ~%60 solmus/susamis, ~%25 yeni tohum, ~%15 eski agaclardan hatirlatma.
  function buildSession() {
    var t = today(), ids = Object.keys(S.w).map(Number).filter(function (id) { return BYID[id]; });
    var wilt = shuffle(ids.filter(function (id) { return S.w[id].k; }));
    var due = ids.filter(function (id) { return !S.w[id].k && S.w[id].d <= t; }).sort(function (a, b) { return S.w[a].d - S.w[b].d || S.w[a].b - S.w[b].b; });
    var old = shuffle(ids.filter(function (id) { return !S.w[id].k && S.w[id].d > t && S.w[id].b >= 3; }));
    var SIZE = 12, review = wilt.concat(due).slice(0, 7), olds = old.slice(0, 2);
    var nNew = Math.min(SIZE - review.length - olds.length, review.length >= 5 ? 3 : 6), news = [];
    var c = S.cursor;
    while (news.length < nNew && c < ORDER.length) { var id = ORDER[c++]; if (!S.w[id] && BYID[id]) news.push(id); }
    var rest = wilt.concat(due).slice(7, 7 + Math.max(0, SIZE - review.length - olds.length - news.length));
    var items = [];
    review.concat(rest).forEach(function (id) { items.push({ id: id, need: 1, isNew: false, asked: 0, wrong: false, type: S.w[id].k ? "wilt" : "due" }); });
    olds.forEach(function (id) { items.push({ id: id, need: 1, isNew: false, asked: 0, wrong: false, type: "old" }); });
    var newItems = news.map(function (id) { return { id: id, need: 2, isNew: true, asked: 0, wrong: false, type: "new" }; });
    // yeni tohumlar tekrarlarin arasina serpilir
    var q = shuffle(items), step = Math.max(1, Math.floor((q.length + 1) / (newItems.length + 1)));
    newItems.forEach(function (it, i) { q.splice(Math.min(q.length, i * (step + 1) + (q.length ? 1 : 0)), 0, it); });
    return q;
  }
  function counts() {
    var t = today(), c = { total: 0, wilt: 0, due: 0, st: [0, 0, 0, 0, 0, 0] };
    Object.keys(S.w).forEach(function (id) { var s = S.w[id]; if (!BYID[id]) return; c.total++; if (s.k) c.wilt++; else if (s.d <= t) c.due++; c.st[clamp(s.b || 0, 0, 5)]++; });
    return c;
  }

  // ---------- Soru uretme ----------
  function clozeOf(w) {
    var ok = (w.x || []).filter(function (x) { return x[2] && /^[A-Za-zÄÖÜäöüß-]+$/.test(x[2]) && x[0].indexOf(x[2]) >= 0; });
    return ok.length ? (function (x) { return { de: x[0], tr: x[1], c: x[2] }; })(pick(ok)) : null;
  }
  function distract(w, n, f) {
    var pool = BYK[w.k] && BYK[w.k].length > 10 ? BYK[w.k] : WORDS, out = [], seen = {}, tries = 0;
    seen[f(w).toLowerCase()] = 1;
    while (out.length < n && tries++ < 100) {
      var o = pick(pool); if (o.i === w.i) continue;
      var v = f(o); if (!v || seen[v.toLowerCase()]) continue;
      seen[v.toLowerCase()] = 1; out.push(v);
    }
    return out;
  }
  function spellable(w) { var b = w.b || w.w; return /^[A-Za-zÄÖÜäöüß]+$/.test(b) && b.length >= 3 && b.length <= 12 ? b : null; }
  function kindFor(it) {
    var st = S.w[it.id], b = st ? st.b || 0 : 0, w = BYID[it.id];
    if (it.wrong) return it.asked % 2 ? "tr" : "de";
    if (it.isNew || b <= 1) return it.asked === 0 ? "de" : "tr";
    if (b === 2) return Math.random() < 0.5 ? "tr" : "cz";
    if (b === 3) return "cz";
    return spellable(w) && Math.random() < 0.6 ? "sp" : "cz";
  }

  // ---------- Tuval ve sahne ----------
  var cv = $("cv"), ctx = cv.getContext("2d"), W = 0, H = 0, DPR = 1, T = 0;
  var FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  var bubbles = [], stones = [], drop = null, parts = [], floats = [], rain = 0;
  var aim = null, locked = true, Sess = null, cur = null, grow = null;
  var SPEED = 640;

  function resize() {
    var st = $("stage");
    W = st.clientWidth || 360; H = st.clientHeight || 560;
    DPR = Math.min(window.devicePixelRatio || 1, 2.5);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  }
  function origin() { return { x: W / 2, y: H - 96 }; }

  function layout(p, maxW) {
    var size = 16, lines;
    for (; size >= 9; size--) {
      ctx.font = "700 " + size + "px " + FONT;
      var words = p.text.split(" "), c = "", fits = true; lines = [];
      for (var i = 0; i < words.length; i++) {
        if (ctx.measureText(words[i]).width > maxW) { fits = false; break; }
        var t = c ? c + " " + words[i] : words[i];
        if (ctx.measureText(t).width > maxW) { lines.push(c); c = words[i]; } else c = t;
      }
      if (c) lines.push(c);
      if (fits && lines.length <= 2) break;
    }
    p.size = Math.max(size, 9); p.lines = lines.length ? lines : [p.text];
  }

  function setBubbles(opts) {
    // Ustte ortada bir, altta iki yanda birer baloncuk: ucune de dogrudan atis yolu acik kalir.
    var bw = Math.min(150, (W - 76) / 2), bh = 56, top = 44, order = shuffle(opts.map(function (t, i) { return { text: t, ok: i === 0 }; }));
    var pos = shuffle([[W / 2, 0], [8 + bw / 2, 1], [W - 8 - bw / 2, 1]]);
    bubbles = order.map(function (o, i) {
      var b = { x: pos[i][0], y: top + pos[i][1] * (bh + 30) + rnd(-3, 3), w: bw, h: bh, text: o.text, ok: o.ok, ph: rnd(0, 6), state: "" };
      layout(b, bw - 18);
      return b;
    });
    stones = [];
    var st = S.w[cur.id], lvl = st ? st.b || 0 : 0;
    if (lvl >= 2 && !cur.wrong) {
      var sy = top + 2 * (bh + 30) + 40;
      stones.push({ x: rnd(W * 0.25, W * 0.75), y: sy, w: 74, h: 16 });
      if (lvl >= 4) stones.push({ x: stones[0].x < W / 2 ? rnd(W * 0.62, W * 0.85) : rnd(W * 0.15, W * 0.38), y: sy + 58, w: 60, h: 16 });
    }
  }

  function splash(x, y, color, n) {
    for (var i = 0; i < n; i++) { var a = rnd(0, 6.283), s = rnd(40, 220); parts.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0, max: rnd(0.35, 0.8), color: color, size: rnd(2, 4.5) }); }
  }

  function fire(dx, dy) {
    var L = Math.sqrt(dx * dx + dy * dy); if (L < 1 || locked || drop) return;
    if (dy / L > -0.12) { dy = -0.12 * L; var s = dx < 0 ? -1 : 1; dx = s * Math.sqrt(Math.max(0, L * L - dy * dy)); }
    var o = origin();
    drop = { x: o.x, y: o.y, vx: dx / L * SPEED, vy: dy / L * SPEED, n: 0, trail: [] };
    sfx.shoot();
  }

  // Damlanin izleyecegi yolu onceden hesapla (nisan cizgisi icin)
  function trace(dx, dy) {
    var o = origin(), x = o.x, y = o.y, vx = dx, vy = dy, n = 0, pts = [], k, j, st = 4;
    for (k = 0; k < 900; k++) {
      var px = x, py = y;
      x += vx * st; y += vy * st;
      if (x < 9) { x = 9; vx = Math.abs(vx); n++; }
      if (x > W - 9) { x = W - 9; vx = -Math.abs(vx); n++; }
      if (y < 9) { y = 9; vy = Math.abs(vy); n++; }
      for (j = 0; j < stones.length; j++) {
        var s = stones[j];
        if (Math.abs(x - s.x) < s.w / 2 + 8 && Math.abs(y - s.y) < s.h / 2 + 8) { if (Math.abs(py - s.y) >= s.h / 2 + 8) vy = -vy; else vx = -vx; x = px; y = py; n++; }
      }
      for (j = 0; j < bubbles.length; j++) {
        var b = bubbles[j];
        if (Math.abs(x - b.x) < b.w / 2 + 6 && Math.abs(y - b.y) < b.h / 2 + 8) return { pts: pts, hit: b };
      }
      if (y > H + 20 || n > 7) break;
      pts.push({ x: x, y: y });
    }
    return { pts: pts, hit: null };
  }

  function stepDrop(dt) {
    var steps = 4, h = dt / steps, d = drop, i, j;
    for (i = 0; i < steps && drop; i++) {
      var px = d.x, py = d.y;
      d.x += d.vx * h; d.y += d.vy * h;
      if (d.x < 9) { d.x = 9; d.vx = Math.abs(d.vx); d.n++; sfx.bounce(); }
      if (d.x > W - 9) { d.x = W - 9; d.vx = -Math.abs(d.vx); d.n++; sfx.bounce(); }
      if (d.y < 9) { d.y = 9; d.vy = Math.abs(d.vy); d.n++; sfx.bounce(); }
      for (j = 0; j < stones.length; j++) {
        var s = stones[j];
        if (Math.abs(d.x - s.x) < s.w / 2 + 8 && Math.abs(d.y - s.y) < s.h / 2 + 8) {
          if (Math.abs(py - s.y) >= s.h / 2 + 8) d.vy = -d.vy; else d.vx = -d.vx;
          d.x = px; d.y = py; d.n++; sfx.bounce(); splash(d.x, d.y, "#9DC4AE", 4);
        }
      }
      for (j = 0; j < bubbles.length; j++) {
        var b = bubbles[j], by = b.y + Math.sin(T * 1.4 + b.ph) * 4;
        if (Math.abs(d.x - b.x) < b.w / 2 + 6 && Math.abs(d.y - by) < b.h / 2 + 6) { var bank = d.n > 0; drop = null; hit(b, bank); return; }
      }
      if (d.y > H + 20 || d.n > 7) { drop = null; splash(clamp(d.x, 0, W), Math.min(d.y, H - 60), "#6FC8FF", 6); floats.push({ x: W / 2, y: H - 150, text: "Iska! Tekrar dene", color: "#9DC4AE", t: 0 }); return; }
    }
    if (drop) { d.trail.push({ x: d.x, y: d.y }); if (d.trail.length > 9) d.trail.shift(); }
  }

  // ---------- Oturum akisi ----------
  function startSession() {
    var q = buildSession();
    if (!q.length) { toast("Bugün sulanacak bitki yok"); return; }
    Sess = { queue: q, total: q.length, done: 0, answers: 0, right: 0, combo: 0, best: 0, water: 0, log: [], cut: false };
    hideOv();
    hud();
    next();
  }

  function next() {
    cur = null; bubbles = []; stones = []; drop = null; locked = true;
    if (!Sess.queue.length) return finish();
    var it = Sess.queue.shift(); cur = it;
    if (it.isNew && !it.intro) { it.intro = true; return introCard(it); }
    ask(it);
  }

  function introCard(it) {
    var w = BYID[it.id], ex = w.x && w.x[0];
    setPrompt("Yeni tohum", "", "");
    showOv('<div class="logo">🌰</div><h2>Yeni tohum</h2><p>Önce tanı, sonra sula.</p>' + wordCard(w, ex) +
      '<button class="btn" data-act="plant">Tohumu ek</button>');
    speak(w.b || w.w);
  }
  function wordCard(w, ex) {
    return '<div class="card"><div class="card-h"><b>' + esc(w.w) + '</b><button class="say" data-act="say" data-id="' + w.i + '">🔊</button></div>' +
      (w.d !== w.w ? '<div class="forms">' + esc(w.d) + '</div>' : '') + '<div class="tr">' + esc(w.t) + '</div>' +
      (ex ? '<div class="ex">' + hi(ex) + '<i>' + esc(ex[1]) + '</i></div>' : '') + '</div>';
  }
  function hi(ex) {
    var i = ex[2] ? ex[0].indexOf(ex[2]) : -1;
    return i < 0 ? esc(ex[0]) : esc(ex[0].slice(0, i)) + "<b>" + esc(ex[2]) + "</b>" + esc(ex[0].slice(i + ex[2].length));
  }

  function ask(it) {
    var w = BYID[it.id], kind = kindFor(it), c = null, n = 2, opts;
    if (kind === "cz") { c = clozeOf(w); if (!c) kind = "tr"; }
    it.kind = kind;
    hideOv();
    if (kind === "sp") return askSpell(it, w);
    if (kind === "de") { opts = [shortTr(w.t)].concat(distract(w, n, function (o) { return shortTr(o.t); })); setPrompt("Türkçesi hangisi?", esc(w.w), ""); }
    else if (kind === "tr") { opts = [w.w].concat(distract(w, n, function (o) { return o.w; })); setPrompt("Almancası hangisi?", esc(shortTr(w.t)), ""); }
    else {
      opts = [c.c].concat(distract(w, n, function (o) { var x = clozeOf(o); return x ? x.c : (o.b || o.w); }));
      var i = c.de.indexOf(c.c);
      setPrompt("Boşluğa hangisi gelir?", esc(c.de.slice(0, i)) + "<u>&nbsp;</u>" + esc(c.de.slice(i + c.c.length)), c.tr, true);
    }
    setBubbles(opts);
    locked = false;
  }

  function askSpell(it, w) {
    var word = spellable(w), letters = shuffle(word.split(""));
    if (letters.join("") === word && word.length > 1) letters.push(letters.shift());
    setPrompt("Harflerden yaz", esc(shortTr(w.t)), w.a ? "Artikel: " + w.a : "");
    it.spell = { word: word, got: [], letters: letters };
    renderSpell();
  }
  function renderSpell() {
    var sp = cur.spell, used = {}, h = '<p>Harflere sırayla dokun. Yanlış harfi geri almak için kutuya dokun.</p><div class="slots" data-act="back">';
    for (var i = 0; i < sp.word.length; i++) h += '<span class="slot">' + (sp.got[i] != null ? esc(sp.letters[sp.got[i]]) : "") + '</span>';
    h += '</div><div class="bank">';
    sp.got.forEach(function (k) { used[k] = 1; });
    sp.letters.forEach(function (ch, k) { h += '<button class="tile' + (used[k] ? " used" : "") + '" data-act="tile" data-k="' + k + '">' + esc(ch) + '</button>'; });
    h += '</div>';
    showOv(h, true);
  }

  function hit(b, bank) {
    locked = true;
    var ok = b.ok;
    b.state = ok ? "ok" : "bad";
    bubbles.forEach(function (x) { if (x.ok) x.state = "ok"; });
    splash(b.x, b.y, ok ? "#6FC8FF" : "#FF7A8A", ok ? 26 : 12);
    answer(ok, bank, b);
  }

  function answer(ok, bank, b) {
    var it = cur, w = BYID[it.id];
    Sess.answers++; it.asked++;
    if (ok) {
      Sess.right++; Sess.combo++; if (Sess.combo > Sess.best) Sess.best = Sess.combo;
      var pts = 1 + (bank ? 1 : 0) + (Sess.combo >= 3 ? 1 : 0);
      Sess.water += pts;
      if (b) floats.push({ x: b.x, y: b.y - 20, text: (bank ? "Sekme! " : "") + "+" + pts + " 💧", color: "#8FD8FF", t: 0 });
      if (Sess.combo > 0 && Sess.combo % 5 === 0) { rain = 2.2; floats.push({ x: W / 2, y: H * 0.45, text: "Yağmur! ×" + Sess.combo + " seri", color: "#8FD8FF", t: 0 }); Sess.water += 3; }
      toast(w.w + " = " + shortTr(w.t));
      sfx.good(); speak(w.b || w.w);
      it.need--;
      var done = it.need <= 0;
      if (done) finalize(it); else requeue(it, 3);
      hud();
      setTimeout(next, done ? 1150 : 800);
    } else {
      Sess.combo = 0; it.wrong = true; it.need = 2;
      requeue(it, 2);
      sfx.bad(); hud();
      adapt();
      setTimeout(function () {
        var ex = w.x && w.x[0];
        showOv('<div class="learn-t">Bu henüz köklenmemiş</div>' + wordCard(w, ex) +
          '<p style="margin-top:10px">Birazdan tekrar gelecek; iki kez doğru bilince sulanmış sayılır.</p><button class="btn" data-act="cont">Devam</button>');
        speak(w.b || w.w);
      }, b ? 650 : 0);
    }
  }
  function requeue(it, gap) { Sess.queue.splice(Math.min(Sess.queue.length, gap), 0, it); }

  // Cok hata varsa yeni tohumlari sonraya birak
  function adapt() {
    if (Sess.cut || Sess.answers < 6 || Sess.right / Sess.answers >= 0.7) return;
    var before = Sess.queue.length;
    Sess.queue = Sess.queue.filter(function (it) { return !(it.isNew && !it.intro); });
    var cut = before - Sess.queue.length;
    if (cut) { Sess.cut = true; Sess.total -= cut; toast("Yeni tohumlar sonraya kaldı, önce bunları pekiştirelim"); }
  }

  function finalize(it) {
    var t = today(), st = S.w[it.id], from = st ? plant(st) : "🌰", w = BYID[it.id];
    if (!st) { st = S.w[it.id] = { b: 0, d: t, k: 0 }; while (S.cursor < ORDER.length && S.w[ORDER[S.cursor]]) S.cursor++; }
    if (it.wrong) { st.b = 1; st.k = 1; st.d = t + 1; }
    else { st.b = Math.min(5, (st.b || 0) + 1); st.k = 0; st.d = t + INT[st.b]; }
    save();
    Sess.done++;
    Sess.log.push({ id: it.id, from: from, to: plant(st), wrong: it.wrong, days: st.d - t });
    grow = { e: plant(st), t: 0, up: !it.wrong };
    if (!it.wrong) sfx.grow();
  }

  function finish() {
    var t = today();
    if (S.last !== t) { S.streak = S.last === t - 1 ? S.streak + 1 : 1; S.last = t; }
    S.sessions++; S.water += Sess.water; save();
    var acc = Sess.answers ? Math.round(100 * Sess.right / Sess.answers) : 0;
    var h = '<div class="logo">🌻</div><h2>Sulama bitti</h2><p>' + Sess.done + ' bitki · %' + acc + ' isabet · en uzun seri ×' + Sess.best + ' · 💧 ' + Sess.water + '<br>🔥 ' + S.streak + ' günlük seri</p><div class="panel">';
    Sess.log.forEach(function (l) {
      var w = BYID[l.id];
      h += '<div class="wrow"><span>' + l.from + ' → ' + l.to + ' <b>' + esc(w.w) + '</b></span><em>' + (l.wrong ? "yarın tekrar" : l.days + " gün sonra") + '</em></div>';
    });
    h += '</div><button class="btn" data-act="start">Bir tur daha</button><button class="btn ghost" data-act="garden">Bahçeye dön</button>';
    Sess = null; cur = null; bubbles = []; stones = [];
    setPrompt("Kelime Bahçesi", "", "");
    showOv(h);
  }

  // ---------- Bahce ekrani ----------
  function garden() {
    Sess = null; cur = null; bubbles = []; stones = []; drop = null; locked = true;
    setPrompt("Kelime Bahçesi", "", "");
    $("combo").textContent = ""; $("score").textContent = ""; $("prog").firstChild.style.width = "0%";
    var c = counts(), t = today(), need = c.wilt + c.due;
    var ids = Object.keys(S.w).map(Number).filter(function (id) { return BYID[id]; });
    ids.sort(function (a, b) { var x = S.w[a], y = S.w[b]; return (y.k || 0) - (x.k || 0) || x.d - y.d; });
    var h = '<div class="logo">🌻</div><h1>Kelime Bahçesi</h1><p>Her kelime bir bitki. Hatırladıkça büyür, unutunca solar.</p>' +
      '<button class="btn" data-act="start">' + (need ? "Bahçeyi sula · " + need + " bitki bekliyor" : c.total ? "Yeni tohum ek" : "İlk tohumları ek") + '</button>' +
      '<div class="panel"><div class="trio"><div><b>' + c.total + '</b>bitki</div><div><b>' + c.wilt + '</b>solmuş 🥀</div><div><b>' + c.due + '</b>susamış 💧</div></div>' +
      '<div class="stages">';
    for (var i = 1; i <= 5; i++) h += '<span>' + STAGE[i] + ' ' + c.st[i] + '</span>';
    h += '</div>' + (S.streak ? '<p style="margin:8px 0 0;font-size:13px;text-align:center">🔥 ' + S.streak + ' günlük seri · 💧 ' + S.water + ' damla</p>' : '') + '</div>';
    if (ids.length) {
      h += '<div class="panel"><div class="p-title">Bahçen' + (ids.length > 60 ? ' · en çok ilgi bekleyen 60 bitki' : '') + '</div><div class="grid">';
      ids.slice(0, 60).forEach(function (id) { var s = S.w[id]; h += '<button class="plant' + (s.k ? ' wilt' : s.d <= t ? ' due' : '') + '" data-act="peek" data-id="' + id + '">' + plant(s) + (!s.k && s.d <= t ? '<i>💧</i>' : '') + '</button>'; });
      h += '</div><p style="margin:8px 0 0;font-size:12px">Bir bitkiye dokun: kelimeyi gösterir.</p></div>';
    } else {
      h += '<div class="panel"><div class="p-title">Nasıl oynanır</div><ul class="how"><li>Üstte kelime yazar, cevaplar baloncuk olarak durur.</li>' +
        '<li>Ekranda parmağını <b>geriye çek</b>, nişan al, bırak: su damlası fırlar.</li><li>Süre yok, can yok. Iskalarsan tekrar atarsın.</li>' +
        '<li>Duvardan sektirerek vurmak ve seri yapmak fazladan su verir.</li><li>Bilemediğin kelime solar ve ertesi gün ilk o gelir.</li></ul></div>';
    }
    h += '<div class="row3"><button class="btn ghost small" data-act="sound">' + (S.sound ? "🔊 Ses açık" : "🔇 Ses kapalı") + '</button>' +
      '<a class="btn ghost small" href="../">🏠 Ana sayfa</a><a class="btn ghost small" href="../uzay/">Uzay</a></div>';
    showOv(h);
  }

  function peek(id) {
    var w = BYID[id], s = S.w[id], t = today(), d = s.d - t;
    showOv('<div class="logo">' + plant(s) + '</div><p>' + (s.k ? "Solmuş: bir sonraki sulamada ilk o gelecek." : STAGE_N[clamp(s.b, 0, 5)] + " · " + (d <= 0 ? "susamış, sulanmayı bekliyor" : d + " gün sonra susayacak")) + '</p>' +
      wordCard(w, w.x && w.x[0]) + '<button class="btn" data-act="garden">Bahçeye dön</button>');
  }

  // ---------- Arayuz ----------
  function hud() {
    if (!Sess) return;
    $("prog").firstChild.style.width = Math.round(100 * Sess.done / Math.max(1, Sess.total)) + "%";
    $("combo").textContent = Sess.combo > 1 ? "×" + Sess.combo + " seri" : "";
    $("score").textContent = "💧 " + Sess.water;
  }
  function setPrompt(label, html, sub, sent) {
    $("p-l").textContent = label;
    var t = $("p-t"); t.innerHTML = html; t.className = sent ? "sent" : "";
    $("p-s").textContent = sub || "";
    var p = $("prompt"); p.classList.remove("pop"); void p.offsetWidth; p.classList.add("pop");
  }
  var toastT = 0;
  function toast(t) { var e = $("toast"); e.textContent = t; e.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(function () { e.classList.remove("on"); }, 2000); }
  function showOv(h, low) { var o = $("ov"); o.classList.toggle("low", !!low); o.querySelector(".box").innerHTML = h; o.classList.remove("hidden"); o.querySelector(".box").scrollTop = 0; }
  function hideOv() { $("ov").classList.add("hidden"); }

  $("ov").addEventListener("click", function (e) {
    var el = e.target.closest("[data-act]"); if (!el) return;
    var act = el.getAttribute("data-act");
    if (act === "start") startSession();
    else if (act === "garden") garden();
    else if (act === "plant") ask(cur);
    else if (act === "cont") { hideOv(); next(); }
    else if (act === "peek") peek(el.getAttribute("data-id"));
    else if (act === "say") { var w = BYID[el.getAttribute("data-id")]; speak(w.b || w.w, true); }
    else if (act === "sound") { S.sound = !S.sound; save(); el.textContent = S.sound ? "🔊 Ses açık" : "🔇 Ses kapalı"; if (S.sound) sfx.good(); }
    else if (act === "tile") {
      var sp = cur.spell, k = +el.getAttribute("data-k");
      if (sp.got.indexOf(k) >= 0 || sp.got.length >= sp.word.length) return;
      sp.got.push(k); sfx.tap();
      if (sp.got.length === sp.word.length) {
        var typed = sp.got.map(function (i) { return sp.letters[i]; }).join("");
        renderSpell();
        var ok = typed === sp.word;
        if (ok) hideOv();
        answer(ok, false, null);
      } else renderSpell();
    }
    else if (act === "back") { if (cur && cur.spell && cur.spell.got.length) { cur.spell.got.pop(); renderSpell(); } }
  });
  $("pause").addEventListener("click", function () { if (Sess) garden(); });

  // ---------- Sapan kontrolu ----------
  cv.addEventListener("pointerdown", function (e) {
    if (locked || drop) return;
    aim = { sx: e.clientX, sy: e.clientY, dx: 0, dy: 0 };
    try { cv.setPointerCapture(e.pointerId); } catch (x) {}
    e.preventDefault();
  });
  cv.addEventListener("pointermove", function (e) { if (!aim) return; aim.dx = e.clientX - aim.sx; aim.dy = e.clientY - aim.sy; e.preventDefault(); });
  function release() {
    if (!aim) return;
    var a = aim; aim = null;
    if (Math.sqrt(a.dx * a.dx + a.dy * a.dy) < 18) return;
    fire(-a.dx, -a.dy);
  }
  cv.addEventListener("pointerup", release);
  cv.addEventListener("pointercancel", function () { aim = null; });
  window.addEventListener("resize", resize);

  // ---------- Cizim ----------
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function aimDir() {
    if (!aim) return null;
    var dx = -aim.dx, dy = -aim.dy, L = Math.sqrt(dx * dx + dy * dy);
    if (L < 18) return null;
    if (dy / L > -0.12) { dy = -0.12 * L; dx = (dx < 0 ? -1 : 1) * Math.sqrt(Math.max(0, L * L - dy * dy)); }
    return { x: dx / L, y: dy / L, pull: Math.min(L, 80) };
  }

  function draw(dt) {
    var i, p, o = origin();
    T += dt;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    var g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#0E2B22"); g.addColorStop(1, "#123A2A");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // toprak
    ctx.fillStyle = "#3A2A1C"; ctx.fillRect(0, H - 46, W, 46);
    ctx.fillStyle = "#4B3623"; ctx.fillRect(0, H - 46, W, 5);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";

    // tastan engeller
    for (i = 0; i < stones.length; i++) { p = stones[i]; ctx.fillStyle = "#6E7F78"; rr(p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, 8); ctx.fill(); ctx.fillStyle = "#8FA39A"; rr(p.x - p.w / 2 + 4, p.y - p.h / 2 + 2, p.w - 8, 4, 2); ctx.fill(); }

    // baloncuklar
    for (i = 0; i < bubbles.length; i++) {
      p = bubbles[i];
      var y = p.y + Math.sin(T * 1.4 + p.ph) * 4, x = p.x - p.w / 2;
      ctx.shadowColor = p.state === "ok" ? "#7FE0A0" : p.state === "bad" ? "#FF7A8A" : "#8FD8FF"; ctx.shadowBlur = p.state ? 18 : 8;
      rr(x, y - p.h / 2, p.w, p.h, p.h / 2);
      ctx.fillStyle = p.state === "ok" ? "#1F6B45" : p.state === "bad" ? "#7A2533" : "#17463A"; ctx.fill();
      ctx.shadowBlur = 0; ctx.lineWidth = 2; ctx.strokeStyle = p.state === "ok" ? "#7FE0A0" : p.state === "bad" ? "#FF7A8A" : "#8FD8FF"; ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.beginPath(); ctx.ellipse(x + 26, y - p.h / 2 + 11, 12, 4, -0.3, 0, 6.3); ctx.fill();
      ctx.fillStyle = "#F1FBF4"; ctx.font = "700 " + p.size + "px " + FONT;
      var lh = p.size + 3, y0 = y - (p.lines.length - 1) * lh / 2;
      for (var l = 0; l < p.lines.length; l++) ctx.fillText(p.lines[l], p.x, y0 + l * lh);
    }

    // nisan cizgisi
    var a = aimDir();
    if (a && !drop) {
      var tr = trace(a.x, a.y);
      ctx.fillStyle = "rgba(143,216,255,.85)";
      for (i = 2; i < tr.pts.length; i += 3) { ctx.beginPath(); ctx.arc(tr.pts[i].x, tr.pts[i].y, 2.6, 0, 6.3); ctx.fill(); }
      if (tr.hit) { p = tr.hit; ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 3; rr(p.x - p.w / 2 - 4, p.y + Math.sin(T * 1.4 + p.ph) * 4 - p.h / 2 - 4, p.w + 8, p.h + 8, p.h / 2 + 4); ctx.stroke(); }
    }

    // sapan
    ctx.strokeStyle = "#8B5A2B"; ctx.lineWidth = 6; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(o.x, H - 44); ctx.lineTo(o.x, o.y + 22); ctx.lineTo(o.x - 20, o.y - 4); ctx.moveTo(o.x, o.y + 22); ctx.lineTo(o.x + 20, o.y - 4); ctx.stroke();
    var hx = o.x, hy = o.y;
    if (a && !drop) { hx = o.x - a.x * a.pull * 0.6; hy = o.y - a.y * a.pull * 0.6; }
    ctx.strokeStyle = "#D9B38C"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(o.x - 20, o.y - 4); ctx.lineTo(hx, hy); ctx.lineTo(o.x + 20, o.y - 4); ctx.stroke();
    if (!drop && !locked) { ctx.fillStyle = "#6FC8FF"; ctx.shadowColor = "#6FC8FF"; ctx.shadowBlur = 10; ctx.beginPath(); ctx.arc(hx, hy, 9, 0, 6.3); ctx.fill(); ctx.shadowBlur = 0; }

    // damla
    if (drop) {
      stepDrop(dt);
      if (drop) {
        for (i = 0; i < drop.trail.length; i++) { ctx.globalAlpha = i / drop.trail.length * 0.5; ctx.fillStyle = "#6FC8FF"; ctx.beginPath(); ctx.arc(drop.trail[i].x, drop.trail[i].y, 3 + i * 0.5, 0, 6.3); ctx.fill(); }
        ctx.globalAlpha = 1; ctx.fillStyle = "#9FDcFF"; ctx.shadowColor = "#6FC8FF"; ctx.shadowBlur = 12; ctx.beginPath(); ctx.arc(drop.x, drop.y, 9, 0, 6.3); ctx.fill(); ctx.shadowBlur = 0;
      }
    }

    // sulanan bitki
    if (cur) {
      var st = S.w[cur.id], e = grow && grow.t < 1.1 ? grow.e : (st ? plant(st) : "🌰"), sc = 1;
      if (grow && grow.t < 1.1) { grow.t += dt; sc = grow.up ? 1 + Math.sin(Math.min(1, grow.t / 0.5) * Math.PI) * 0.7 : 1; }
      ctx.font = Math.round(34 * sc) + "px " + FONT; ctx.fillText(e, W - 44, H - 58 - (sc - 1) * 14);
    } else if (grow && grow.t < 1.1) { grow.t += dt; ctx.font = "40px " + FONT; ctx.fillText(grow.e, W - 44, H - 60); }

    // yagmur
    if (rain > 0) {
      rain -= dt; ctx.strokeStyle = "rgba(143,216,255,.55)"; ctx.lineWidth = 2; ctx.beginPath();
      for (i = 0; i < 40; i++) { var rx = (i * 97 + T * 60) % W, ry = (i * 53 + T * 520) % H; ctx.moveTo(rx, ry); ctx.lineTo(rx - 4, ry + 14); }
      ctx.stroke();
    }

    // efektler
    for (i = parts.length - 1; i >= 0; i--) {
      p = parts[i]; p.life += dt; if (p.life > p.max) { parts.splice(i, 1); continue; }
      p.vy += 420 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.globalAlpha = 1 - p.life / p.max; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.3); ctx.fill();
    }
    ctx.font = "800 16px " + FONT;
    for (i = floats.length - 1; i >= 0; i--) {
      p = floats[i]; p.t += dt; p.y -= 30 * dt; if (p.t > 1.3) { floats.splice(i, 1); continue; }
      ctx.globalAlpha = Math.max(0, 1 - p.t / 1.3); ctx.fillStyle = p.color; ctx.fillText(p.text, clamp(p.x, 100, W - 100), p.y);
    }
    ctx.globalAlpha = 1;
  }

  var last = 0;
  function frame(ts) { var dt = Math.min(0.034, (ts - last) / 1000 || 0); last = ts; draw(dt); requestAnimationFrame(frame); }

  // Test ve hata ayiklama icin
  window.KB = {
    state: function () { return { aim: aim && { dx: aim.dx, dy: aim.dy }, locked: locked, drop: !!drop, cur: cur && { id: cur.id, kind: cur.kind, need: cur.need, type: cur.type, wrong: cur.wrong }, sess: Sess && { left: Sess.queue.length, total: Sess.total, done: Sess.done, answers: Sess.answers, right: Sess.right, combo: Sess.combo, water: Sess.water, cut: Sess.cut, types: Sess.queue.map(function (q) { return q.type; }) }, bubbles: bubbles.map(function (b) { return { x: b.x, y: b.y, ok: b.ok, text: b.text, size: b.size }; }), stones: stones.length, origin: origin(), W: W, H: H }; },
    shootAt: function (x, y) { var o = origin(); fire(x - o.x, y - o.y); },
    step: function (n) { for (var i = 0; i < n; i++) draw(0.016); },
    build: buildSession
  };

  // ---------- Baslat ----------
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("../sw.js").catch(function () {});
  resize();
  requestAnimationFrame(frame);
  fetch("../words.json").then(function (r) { return r.json(); }).then(function (d) {
    WORDS = d.words; ORDER = d.order;
    WORDS.forEach(function (w) { BYID[w.i] = w; (BYK[w.k] || BYK.o).push(w); });
    importOthers();
    resize();
    garden();
  }).catch(function () { showOv("<h2>Kelimeler yüklenemedi</h2><p>İnternet bağlantını kontrol edip sayfayı yenile.</p>"); });
})();

(function () {
  "use strict";

  var KEY = "lid-dungeon-v1";
  var INTERVALS = [0, 1, 3, 7, 16, 35];
  var WORD_OK = /^[A-Za-zÄÖÜäöüß-]+$/;

  var app = document.getElementById("app");
  var W = {}, KIND = { n: [], v: [], o: [] }, ORDER = [], YOL = [];
  var G = load();
  if (window.LID) G.w = LID.w;
  var B = null;      // aktif savas
  var tick = 0;      // gecikmeli islerin gecerlilik sayaci

  // ---------- Tanimlar ----------
  var UPGRADES = [
    { id: "hp", e: "❤️", n: "Dayanıklılık", d: "+10 azami can", max: 5 },
    { id: "atk", e: "⚔️", n: "Kılıç ustalığı", d: "+1 saldırı", max: 5 },
    { id: "pot", e: "🧪", n: "İksir çantası", d: "Koşuya +1 iksirle başla", max: 3 },
    { id: "gold", e: "🪙", n: "Altın gözü", d: "+%15 altın", max: 4 },
    { id: "crit", e: "⚡", n: "Keskin zihin", d: "Kritik süresi +1 sn", max: 3 }
  ];
  var COSTS = [60, 120, 200, 320, 500];

  var RELICS = [
    { id: "sword", e: "🗡️", n: "Keskin Kılıç", d: "+2 saldırı" },
    { id: "fang", e: "🦷", n: "Vampir Dişi", d: "Her doğru cevapta +1 can" },
    { id: "coin", e: "🍀", n: "Şans Yoncası", d: "+%50 altın" },
    { id: "owl", e: "🦉", n: "Bilge Baykuş", d: "Her savaşa +1 ipucu" },
    { id: "thorn", e: "🌵", n: "Dikenli Zırh", d: "Yanlış cevapta düşmana 3 hasar" },
    { id: "gem", e: "💎", n: "Kombo Taşı", d: "Kombo bonusu iki kat" },
    { id: "shield", e: "🛡️", n: "Demir Kalkan", d: "Her savaşta ilk hasarı engeller" },
    { id: "heart", e: "💗", n: "Dev Kalbi", d: "+15 azami can" },
    { id: "clock", e: "⏳", n: "Kum Saati", d: "Düşman bir tur daha geç saldırır" },
    { id: "book", e: "📖", n: "Büyü Kitabı", d: "Büyü ×3 yerine ×4 vurur" }
  ];

  var MONSTERS = [
    [["🐀", "Lağım Faresi"], ["🦇", "Mağara Yarasası"], ["🕷️", "Dev Örümcek"], ["🐍", "Taş Yılanı"]],
    [["💀", "İskelet Nöbetçi"], ["🧟", "Zombi"], ["👻", "Hayalet"], ["🐺", "Gölge Kurdu"]],
    [["🧌", "Trol"], ["🧛", "Vampir"], ["😈", "İblis"], ["🦂", "Kızıl Akrep"]]
  ];
  var BOSSES = [["🐲", "Ejderha"], ["🦑", "Derinlik Canavarı"], ["👹", "Zindan Efendisi"], ["🧙‍♂️", "Kara Büyücü"]];

  var ROOMS = {
    battle: { e: "⚔️", n: "Savaş", d: "Bir canavar yolunu kesiyor" },
    elite: { e: "☠️", n: "Lanetli düşman", d: "Güçlü düşman, eşya ödülü" },
    treasure: { e: "🎁", n: "Hazine", d: "Altın ve belki bir eşya" },
    rest: { e: "🔥", n: "Kamp ateşi", d: "Dinlen ya da güçlen" },
    shop: { e: "🛒", n: "Tüccar", d: "Altınla iksir ve eşya al" },
    boss: { e: "👑", n: "Boss", d: "Katın efendisi" }
  };

  // ---------- Yardimcilar ----------
  function today() {
    var d = new Date();
    return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function rnd(n) { return Math.floor(Math.random() * n); }
  function pick(a) { return a[rnd(a.length)]; }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = rnd(i + 1), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function load() {
    var g = null;
    try { g = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* bos */ }
    if (!g || typeof g !== "object") g = {};
    g.gold = g.gold || 0;
    g.best = g.best || 0;
    g.runs = g.runs || 0;
    g.cursor = g.cursor || 0;
    g.up = g.up || {};
    g.w = g.w || {};
    if (g.sound === undefined) g.sound = true;
    return g;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(G)); } catch (e) { console.error(e); }
    if (window.LID) LID.save();
  }
  function later(ms, fn) {
    var t = tick;
    setTimeout(function () { if (t === tick) fn(); }, ms);
  }
  function has(id) { return G.run && G.run.relics.indexOf(id) >= 0; }

  // ---------- Ses ----------
  var actx = null;
  function tone(freq, dur, type, vol, slide) {
    if (!G.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      var o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
      o.type = type || "square";
      o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      g.gain.setValueAtTime(vol || 0.06, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(actx.destination);
      o.start(t); o.stop(t + dur);
    } catch (e) { /* bos */ }
  }
  var sfx = {
    hit: function () { tone(320, 0.12, "square", 0.06, 120); },
    crit: function () { tone(520, 0.1, "square", 0.07, 900); setTimeout(function () { tone(900, 0.15, "triangle", 0.07); }, 80); },
    hurt: function () { tone(140, 0.25, "sawtooth", 0.08, 60); if (navigator.vibrate) navigator.vibrate(60); },
    coin: function () { tone(880, 0.08, "triangle", 0.06); setTimeout(function () { tone(1320, 0.14, "triangle", 0.06); }, 70); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { tone(f, 0.16, "triangle", 0.07); }, i * 90); }); },
    lose: function () { [392, 330, 262, 196].forEach(function (f, i) { setTimeout(function () { tone(f, 0.25, "sawtooth", 0.06); }, i * 140); }); },
    tap: function () { tone(660, 0.04, "triangle", 0.03); }
  };
  function speak(text) {
    if (!G.sound || !window.speechSynthesis) return;
    try {
      var u = new SpeechSynthesisUtterance(text.replace(/[()]/g, ""));
      u.lang = "de-DE"; u.rate = 0.9;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) { /* bos */ }
  }

  // ---------- Baslangic ----------
  function init() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("../sw.js").catch(function () { /* bos */ });
    }
    try {
      var yol = JSON.parse(localStorage.getItem("lid-game-v1"));
      if (yol && yol.w) YOL = Object.keys(yol.w).map(Number);
    } catch (e) { /* bos */ }
    fetch("../words.json").then(function (r) {
      if (!r.ok) throw new Error("words.json");
      return r.json();
    }).then(function (data) {
      data.words.forEach(function (w) { W[w.i] = w; KIND[w.k].push(w); });
      ORDER = data.order;
      camp();
    }).catch(function (e) {
      console.error(e);
      app.innerHTML = '<div class="loading">Yükleme hatası. İnternete bağlanıp tekrar dene.</div>';
    });
  }

  // ---------- Kahraman ----------
  function maxHp() { return 50 + (G.up.hp || 0) * 10 + (has("heart") ? 15 : 0); }
  function atk() { return 6 + (G.up.atk || 0) + (G.run.atkBonus || 0) + (has("sword") ? 2 : 0); }
  function goldMult() { return 1 + (G.up.gold || 0) * 0.15 + (has("coin") ? 0.5 : 0); }
  function gain(n) { n = Math.round(n * goldMult()); G.gold += n; G.run.earned += n; return n; }
  function heal(n) { G.run.hp = Math.min(maxHp(), G.run.hp + Math.round(n)); }

  // ---------- Kamp (ana ekran) ----------
  function camp() {
    tick++; B = null;
    var cursed = 0, known = 0, seen = 0;
    Object.keys(G.w).forEach(function (id) { seen++; if (G.w[id].k) cursed++; if (G.w[id].b >= 3) known++; });
    var h = '<div class="title"><div class="logo">🏰</div><h1>Kelime Zindanı</h1><p>Kelimelerle dövüş, derine in.</p></div>' +
      '<div class="chips"><span class="chip">🪙 ' + G.gold + '</span><span class="chip">🏆 En derin: ' + G.best + '. kat</span></div>';
    if (G.run) {
      h += '<button class="btn" data-act="resume">Koşuya devam et<span class="sub">' + G.run.floor + '. kat · ❤️ ' + G.run.hp + '/' + maxHp() + '</span></button>' +
        '<button class="btn ghost" data-act="abandon">Koşuyu bırak</button>';
    } else {
      h += '<button class="btn" data-act="newrun">Zindana gir</button>';
    }
    h += '<div class="panel"><div class="p-title">Kelime defteri</div><div class="trio"><div><b>' + seen + '</b>karşılaşılan</div><div><b>' +
      known + '</b>iyi bilinen</div><div class="cursed"><b>' + cursed + '</b>lanetli</div></div>' +
      '<div class="note">Bilemediğin kelimeler lanetlenir ve güçlü düşmanlarla geri döner.</div></div>';
    h += '<div class="panel"><div class="p-title">Kalıcı güçlendirmeler</div>';
    UPGRADES.forEach(function (u) {
      var lv = G.up[u.id] || 0, full = lv >= u.max, cost = COSTS[lv];
      h += '<div class="up"><span class="up-e">' + u.e + '</span><span class="up-t"><b>' + u.n + '</b><i>' + u.d + ' · ' + lv + '/' + u.max + '</i></span>' +
        (full ? '<span class="up-max">TAM</span>' : '<button class="buy" data-act="up" data-id="' + u.id + '"' + (G.gold < cost ? " disabled" : "") + '>🪙 ' + cost + '</button>') + '</div>';
    });
    h += '</div><div class="row2"><a class="btn ghost small" href="../">🏠 Ana sayfa</a>' +
      '<button class="btn ghost small" data-act="sound">Ses: ' + (G.sound ? "Açık" : "Kapalı") + '</button></div>';
    app.className = "";
    app.innerHTML = h;
    window.scrollTo(0, 0);
  }

  function newRun() {
    G.run = { floor: 1, hp: 0, potions: 1 + (G.up.pot || 0), hints: 1, relics: [], atkBonus: 0, earned: 0, kills: 0, missed: {}, doors: ["battle"] };
    G.run.hp = maxHp();
    G.runs++;
    save();
    doors();
  }

  // ---------- Kapilar ----------
  function rollDoors(floor) {
    if (floor % 5 === 0) return ["boss"];
    var bag = ["battle", "battle", "battle", "battle", "treasure", "rest", "shop"];
    if (floor >= 3) bag.push("elite", "elite");
    var n = floor === 1 ? 1 : 2 + (Math.random() < 0.4 ? 1 : 0), out = [];
    while (out.length < n) {
      var t = pick(bag);
      if (out.indexOf(t) < 0) out.push(t);
    }
    if (floor === 1) out = ["battle"];
    return out;
  }

  function hud() {
    var r = G.run;
    return '<div class="hud"><button class="x" data-act="tocamp" aria-label="Kampa dön">☰</button><span class="chip">Kat ' + r.floor + '</span>' +
      '<span class="chip hp">❤️ ' + r.hp + '/' + maxHp() + '</span><span class="chip">🪙 ' + G.gold + '</span>' +
      '<span class="relics">' + r.relics.map(function (id) { return relic(id).e; }).join("") + '</span></div>';
  }
  function relic(id) { for (var i = 0; i < RELICS.length; i++) if (RELICS[i].id === id) return RELICS[i]; }

  function doors() {
    tick++; B = null;
    var r = G.run;
    save();
    var h = hud() + '<div class="scene"><div class="scene-t">' + (r.doors[0] === "boss" ? "Ağır bir kapı. Arkasından homurtu geliyor." :
      r.doors.length === 1 ? "Önünde tek bir geçit var." : "Yol ayrılıyor. Hangi kapı?") + '</div><div class="doors">';
    r.doors.forEach(function (t, i) {
      var d = ROOMS[t];
      h += '<button class="door ' + t + '" data-act="door" data-i="' + i + '"><span class="door-e">' + d.e + '</span><b>' + d.n + '</b><i>' + d.d + '</i></button>';
    });
    h += '</div></div><div class="bag">⚔️ ' + atk() + ' saldırı · 🧪 ' + r.potions + ' iksir · 💡 ' + r.hints + ' ipucu</div>';
    app.className = "dungeon";
    app.innerHTML = h;
    window.scrollTo(0, 0);
  }

  function advance() {
    var r = G.run;
    r.floor++;
    if (r.floor - 1 > G.best) G.best = r.floor - 1;
    r.doors = rollDoors(r.floor);
    delete r.shop;
  }
  function nextFloor() {
    var r = G.run;
    if (r.adv) delete r.adv; else advance();
    doors();
  }

  function enter(i) {
    var t = G.run.doors[i];
    sfx.tap();
    if (t === "battle" || t === "elite" || t === "boss") scout(t);
    else if (t === "treasure") treasure();
    else if (t === "rest") rest();
    else shop();
  }

  // ---------- Kelime secimi ----------
  function pickWords(n, reviewShare) {
    var t = today(), out = [], fresh = {};
    var ids = Object.keys(G.w).map(Number).filter(function (id) { return W[id]; });
    var cursed = shuffle(ids.filter(function (id) { return G.w[id].k; }));
    var due = shuffle(ids.filter(function (id) { return !G.w[id].k && G.w[id].d <= t; }));
    var yol = shuffle(YOL.filter(function (id) { return W[id] && !G.w[id]; }));
    var maxReview = Math.ceil(n * reviewShare);
    cursed.concat(due, yol).slice(0, maxReview).forEach(function (id) { out.push(id); if (!G.w[id]) fresh[id] = 2; });
    var guard = 0;
    while (out.length < n && guard++ < ORDER.length) {
      var id = ORDER[G.cursor % ORDER.length];
      G.cursor++;
      if (G.w[id] || out.indexOf(id) >= 0) continue;
      out.push(id); fresh[id] = 1;
    }
    if (out.length < n) ids.forEach(function (id) { if (out.length < n && out.indexOf(id) < 0) out.push(id); });
    return { ids: out, fresh: fresh };
  }

  // ---------- Kesif ----------
  function exHtml(x) {
    var de = esc(x[0]);
    if (x[2]) de = de.replace(esc(x[2]), "<b>" + esc(x[2]) + "</b>");
    return '<div class="ex">' + de + (x[1] ? "<i>" + esc(x[1]) + "</i>" : "") + "</div>";
  }

  function scout(type) {
    var r = G.run, f = r.floor;
    var tier = Math.min(2, Math.floor((f - 1) / 5));
    var m = type === "boss" ? BOSSES[(Math.floor(f / 5) - 1) % BOSSES.length] : pick(MONSTERS[tier]);
    var n = type === "boss" ? 6 : type === "elite" ? 4 : 3;
    var words = pickWords(n, type === "battle" ? 0.67 : 1);
    var hp = Math.round((18 + f * 6 + f * f * 0.35) * (type === "boss" ? 2.2 : type === "elite" ? 1.5 : 1));
    var dmg = Math.round((4 + f * 0.9 + f * f * 0.03) * (type === "boss" ? 1.3 : type === "elite" ? 1.2 : 1));
    B = {
      type: type, e: m[0], name: (type === "elite" ? "Lanetli " : "") + m[1],
      hp: hp, max: hp, dmg: dmg, ids: words.ids, fresh: words.fresh,
      every: 3 + (has("clock") ? 1 : 0), combo: 0, missed: {}, asked: 0, right: 0,
      shield: has("shield"), hints: r.hints + (has("owl") ? 1 : 0), phase: "scout"
    };
    B.timer = B.every;
    var h = hud() + '<div class="scout"><div class="foe-e idle">' + B.e + '</div><h2>' + esc(B.name) + '</h2>' +
      '<div class="foe-stats">❤️ ' + B.hp + ' · 🗡️ ' + B.dmg + ' hasar · ' + B.every + ' turda bir saldırır</div>' +
      '<div class="p-title">Düşmanın kelimeleri</div>';
    B.ids.forEach(function (id) {
      var w = W[id], rec = G.w[id];
      var tag = B.fresh[id] ? '<span class="tag new">yeni</span>' : rec && rec.k ? '<span class="tag cur">lanetli</span>' : '<span class="tag">tekrar</span>';
      h += '<div class="card"><div class="card-h"><b>' + esc(w.w) + '</b>' + tag + '<button class="say" data-act="say" data-id="' + id + '">🔊</button></div>' +
        (w.d !== w.w ? '<div class="forms">' + esc(w.d) + '</div>' : '') +
        (B.fresh[id] || (rec && rec.k) ? '<div class="tr">' + esc(w.t) + '</div>' + (w.x.length ? exHtml(w.x[0]) : '') : '<div class="tr hid">Hatırlıyor musun?</div>') + '</div>';
    });
    h += '</div><button class="btn sticky" data-act="fight">Savaş!</button>';
    app.className = "dungeon";
    app.innerHTML = h;
    window.scrollTo(0, 0);
  }

  // ---------- Savas ----------
  function fight() {
    var t = today();
    B.ids.forEach(function (id) { if (!G.w[id]) G.w[id] = { b: 0, d: t, k: 0 }; });
    B.phase = "choose";
    var h = hud() + '<div class="arena"><div class="foe" id="foe"><div class="foe-e idle" id="foe-e">' + B.e + '</div>' +
      '<div class="foe-n">' + esc(B.name) + '</div><div class="hpbar foe-hp"><i id="foe-hp"></i><span id="foe-hp-t"></span></div>' +
      '<div class="intent" id="intent"></div></div>' +
      '<div class="hero" id="hero"><span class="hero-e" id="hero-e">🧙</span><div class="hero-bars"><div class="hpbar hero-hp"><i id="hero-hp"></i><span id="hero-hp-t"></span></div>' +
      '<div class="hero-row"><span id="combo"></span><span class="items"><button class="item" data-act="potion" id="b-pot"></button>' +
      '<button class="item" data-act="hint" id="b-hint"></button></span></div></div></div></div><div id="act" class="act"></div>';
    app.className = "dungeon battle";
    app.innerHTML = h;
    window.scrollTo(0, 0);
    bars();
    chooseAttack();
  }

  function bars() {
    var r = G.run;
    document.getElementById("foe-hp").style.width = Math.max(0, B.hp * 100 / B.max) + "%";
    document.getElementById("foe-hp-t").textContent = Math.max(0, B.hp) + " / " + B.max;
    document.getElementById("hero-hp").style.width = Math.max(0, r.hp * 100 / maxHp()) + "%";
    document.getElementById("hero-hp-t").textContent = "❤️ " + Math.max(0, r.hp) + " / " + maxHp();
    document.getElementById("intent").innerHTML = B.timer <= 1 ? '<b class="danger">⚠️ Bu tur saldıracak (' + B.dmg + ')</b>' :
      "⏳ " + B.timer + " tur sonra saldırır (" + B.dmg + ")";
    document.getElementById("combo").innerHTML = B.combo > 1 ? '<b class="combo">🔥 Kombo ×' + B.combo + '</b>' : "";
    var p = document.getElementById("b-pot"), hb = document.getElementById("b-hint");
    p.textContent = "🧪 " + r.potions; p.disabled = !r.potions || r.hp >= maxHp();
    hb.textContent = "💡 " + B.hints; hb.disabled = !B.hints || B.phase !== "ask" || !B.q || B.q.type === "tiles" || B.q.hinted;
  }

  function floatText(targetId, text, cls) {
    var el = document.getElementById(targetId);
    if (!el) return;
    var s = document.createElement("span");
    s.className = "float " + (cls || "");
    s.textContent = text;
    el.appendChild(s);
    setTimeout(function () { s.remove(); }, 900);
  }
  function shake(id, cls) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
  }

  function chooseAttack() {
    B.phase = "choose"; B.q = null;
    var spell = has("book") ? 4 : 3;
    document.getElementById("act").innerHTML = '<div class="act-t">Saldırını seç</div><div class="attacks">' +
      '<button class="atk a1" data-act="atk" data-k="quick"><span>⚔️</span><b>Hızlı</b><i>anlam sorusu</i><em>×1</em></button>' +
      '<button class="atk a2" data-act="atk" data-k="heavy"><span>🪓</span><b>Ağır</b><i>cümlede boşluk</i><em>×2</em></button>' +
      '<button class="atk a3" data-act="atk" data-k="spell"><span>✨</span><b>Büyü</b><i>yazım / artikel</i><em>×' + spell + '</em></button></div>';
    bars();
  }

  function clozeIdx(w) {
    var out = [];
    w.x.forEach(function (x, i) { if (x[2] && WORD_OK.test(x[2]) && x[0].length < 110) out.push(i); });
    return out;
  }
  function distractors(w, field, n) {
    var pool = KIND[w.k], seen = {}, out = [], guard = 0;
    seen[w[field]] = true; seen[w.t] = true;
    while (out.length < n && guard++ < 400) {
      var c = pool[rnd(pool.length)];
      if (seen[c[field]] || seen[c.t] || c.i === w.i) continue;
      seen[c[field]] = true; seen[c.t] = true;
      out.push(c);
    }
    return out;
  }

  function ask(kind) {
    sfx.tap();
    // en az sorulan kelimeyi sec
    B.count = B.count || {};
    var ids = shuffle(B.ids).sort(function (a, b) { return (B.count[a] || 0) - (B.count[b] || 0); });
    var id = ids[0];
    if (ids.length > 1 && id === B.last) id = ids[1];
    B.last = id; B.count[id] = (B.count[id] || 0) + 1;
    var w = W[id], q = { id: id, kind: kind, mult: kind === "quick" ? 1 : kind === "heavy" ? 2 : (has("book") ? 4 : 3) };
    var ci = clozeIdx(w), h = "";

    if (kind === "spell" && w.b && w.b.length <= 12 && (!w.a || Math.random() < 0.65)) q.type = "tiles";
    else if (kind === "spell" && w.a) q.type = "art";
    else if (kind !== "quick" && ci.length) { q.type = "cloze"; q.xi = pick(ci); }
    else q.type = "mc";

    if (q.type === "mc") {
      q.dir = kind === "quick" ? (Math.random() < 0.6 ? "de" : "tr") : "tr";
      var opts = shuffle([w].concat(distractors(w, q.dir === "de" ? "t" : "w", kind === "quick" ? 3 : 5)));
      h = '<div class="q"><div class="q-l">' + (q.dir === "de" ? "Türkçesi?" : "Almancası?") + '</div><div class="q-big">' +
        esc(q.dir === "de" ? w.w : w.t) + '</div></div><div class="opts" id="opts">' + opts.map(function (o) {
          return '<button class="opt" data-act="ans" data-ok="' + (o.i === w.i ? 1 : 0) + '">' + esc(q.dir === "de" ? o.t : o.w) + '</button>';
        }).join("") + '</div>';
      if (q.dir === "de") speak(w.w);
    } else if (q.type === "cloze") {
      var x = w.x[q.xi], cap = /^[A-ZÄÖÜ]/.test(x[2]), seen = {}, forms = [], guard = 0, pool = KIND[w.k];
      seen[x[2].toLowerCase()] = true;
      while (forms.length < 3 && guard++ < 600) {
        var c = pool[rnd(pool.length)];
        if (c.i === w.i || !c.x.length) continue;
        var f = c.x[rnd(c.x.length)][2];
        if (!f || !WORD_OK.test(f) || seen[f.toLowerCase()] || /^[A-ZÄÖÜ]/.test(f) !== cap) continue;
        seen[f.toLowerCase()] = true; forms.push(f);
      }
      var parts = x[0].split(x[2]);
      h = '<div class="q"><div class="q-l">Boşluğa hangisi gelir?</div><div class="q-sent">' + esc(parts[0]) +
        '<span class="blank" id="blank">&nbsp;</span>' + esc(parts.slice(1).join(x[2])) + '</div>' +
        (x[1] ? '<div class="q-hint">' + esc(x[1]) + '</div>' : '') + '</div><div class="opts two" id="opts">' +
        shuffle([x[2]].concat(forms)).map(function (f) {
          return '<button class="opt" data-act="ans" data-ok="' + (f === x[2] ? 1 : 0) + '" data-fill="' + esc(f) + '">' + esc(f) + '</button>';
        }).join("") + '</div>';
    } else if (q.type === "art") {
      h = '<div class="q"><div class="q-l">Artikeli?</div><div class="q-big"><span class="blank" id="blank">&nbsp;</span> ' +
        esc(w.w.replace(/^(der|die|das)\s+/, "")) + '</div><div class="q-hint c">' + esc(w.t) + '</div></div><div class="opts three" id="opts">' +
        ["der", "die", "das"].map(function (a) {
          return '<button class="opt" data-act="ans" data-ok="' + (a === w.a ? 1 : 0) + '" data-fill="' + a + '">' + a + '</button>';
        }).join("") + '</div>';
    } else {
      var letters = w.b.split(""), mixed, tries = 0;
      do { mixed = shuffle(letters); } while (mixed.join("") === w.b && tries++ < 5);
      q.letters = mixed; q.pick = [];
      h = '<div class="q"><div class="q-l">Almancasını yaz</div><div class="q-big">' + esc(w.t) + '</div>' +
        (w.a ? '<div class="q-hint c">' + w.a + ' …</div>' : '') + '</div><div class="slots" id="slots"></div><div class="bank" id="bank">' +
        mixed.map(function (ch, i) { return '<button class="tile" data-act="tile" data-i="' + i + '">' + esc(ch) + '</button>'; }).join("") +
        '</div><button class="btn" id="check" data-act="check" disabled>Vur!</button>';
    }

    q.critMs = q.type === "tiles" ? 0 : (q.type === "cloze" ? 6000 : 3500) + (G.up.crit || 0) * 1000;
    q.t0 = Date.now();
    B.q = q; B.phase = "ask";
    document.getElementById("act").innerHTML = (q.critMs ? '<div class="crit"><i style="animation-duration:' + q.critMs + 'ms"></i><span>⚡ kritik</span></div>' : '') + h;
    bars();
  }

  function useHint() {
    var q = B.q;
    if (!q || B.phase !== "ask" || q.type === "tiles" || q.hinted || !B.hints) return;
    var wrong = shuffle(Array.prototype.slice.call(document.querySelectorAll('#opts [data-ok="0"]:not(.gone)')));
    var n = Math.max(1, wrong.length - 1);
    if (q.type !== "art") n = Math.min(n, Math.ceil(wrong.length * 2 / 3));
    wrong.slice(0, n).forEach(function (b) { b.classList.add("gone"); });
    q.hinted = true; B.hints--;
    if (G.run.hints > 0) G.run.hints--;
    sfx.tap(); bars();
  }
  function usePotion() {
    var r = G.run;
    if (!r.potions || r.hp >= maxHp()) return;
    r.potions--;
    heal(maxHp() * 0.4);
    floatText("hero", "+can", "heal"); sfx.coin(); bars();
  }

  function onAns(btn) {
    if (B.phase !== "ask") return;
    var ok = btn.getAttribute("data-ok") === "1";
    btn.classList.add(ok ? "ok" : "bad");
    var good = document.querySelector('#opts [data-ok="1"]');
    if (!ok && good) good.classList.add("ok");
    var blank = document.getElementById("blank");
    if (blank && good) { blank.textContent = good.getAttribute("data-fill"); blank.classList.add(ok ? "ok" : "bad"); }
    resolve(ok);
  }
  function onTile(i) {
    var q = B.q;
    if (B.phase !== "ask" || !q || q.type !== "tiles") return;
    var at = q.pick.indexOf(i);
    if (at >= 0) q.pick.splice(at, 1); else q.pick.push(i);
    sfx.tap();
    document.getElementById("slots").innerHTML = q.pick.map(function (k) {
      return '<button class="tile" data-act="tile" data-i="' + k + '">' + esc(q.letters[k]) + '</button>';
    }).join("");
    Array.prototype.forEach.call(document.querySelectorAll("#bank .tile"), function (b) {
      b.classList.toggle("used", q.pick.indexOf(+b.getAttribute("data-i")) >= 0);
    });
    document.getElementById("check").disabled = q.pick.length !== q.letters.length;
  }
  function onCheck() {
    var q = B.q;
    if (B.phase !== "ask") return;
    resolve(q.pick.map(function (k) { return q.letters[k]; }).join("") === W[q.id].b);
  }

  function hurtHero(dmg, label) {
    var r = G.run;
    if (B.shield) {
      B.shield = false;
      floatText("hero", "🛡️ engellendi", "heal");
      return;
    }
    r.hp -= dmg;
    floatText("hero", "-" + dmg, "dmg");
    shake("hero-e", "hit");
    app.classList.remove("flash"); void app.offsetWidth; app.classList.add("flash");
    sfx.hurt();
    if (label) floatText("foe", label, "info");
  }

  function resolve(ok) {
    var q = B.q, w = W[q.id], r = G.run;
    B.phase = "busy"; B.asked++;
    var critBar = document.querySelector(".crit i");
    if (critBar) critBar.style.animationPlayState = "paused";

    if (ok) {
      B.right++; B.combo++;
      var crit = q.critMs && Date.now() - q.t0 <= q.critMs && !q.hinted;
      var comboBonus = Math.min(1, (B.combo - 1) * 0.1 * (has("gem") ? 2 : 1));
      var dmg = Math.round(atk() * q.mult * (1 + comboBonus) * (crit ? 1.5 : 1));
      B.hp -= dmg;
      floatText("foe", (crit ? "KRİTİK " : "") + "-" + dmg, crit ? "dmg big" : "dmg");
      shake("foe-e", "hit");
      if (crit) sfx.crit(); else sfx.hit();
      if (has("fang")) heal(1);
      if (q.dir !== "de") speak(w.w);
      B.timer--;
    } else {
      B.combo = 0;
      B.missed[q.id] = true; r.missed[q.id] = true;
      G.w[q.id].k = 1; G.w[q.id].b = 0; G.w[q.id].d = today();
      hurtHero(B.dmg);
      if (has("thorn")) { B.hp -= 3; floatText("foe", "-3", "dmg"); }
      B.timer = B.every;
    }
    bars();

    if (B.hp <= 0) return later(650, victory);
    if (r.hp <= 0) return later(900, function () { death(w); });

    if (ok) {
      later(650, function () {
        if (B.timer <= 0) {
          hurtHero(B.dmg, "Saldırı!");
          B.timer = B.every; bars();
          if (r.hp <= 0) return later(900, function () { death(null); });
          later(700, chooseAttack);
        } else chooseAttack();
      });
    } else {
      // ogrenme ani: dogrusunu goster
      var x = w.x.length ? w.x[q.xi !== undefined ? q.xi : rnd(w.x.length)] : null;
      var act = document.getElementById("act");
      var o = document.getElementById("opts");
      if (o) o.classList.add("locked");
      var chk = document.getElementById("check");
      if (chk) chk.classList.add("hidden");
      var d = document.createElement("div");
      d.className = "learn";
      d.innerHTML = '<div class="learn-t">Lanetlendi! Doğrusu:</div><div class="learn-w">' + esc(w.d) +
        ' <button class="say" data-act="say" data-id="' + w.i + '">🔊</button></div><div class="learn-tr">' + esc(w.t) + '</div>' +
        (x ? exHtml(x) : "") + '<button class="btn" data-act="cont">Devam</button>';
      act.appendChild(d);
      d.scrollIntoView({ block: "end", behavior: "smooth" });
      speak(w.w);
    }
  }

  function settleWords() {
    var t = today();
    B.ids.forEach(function (id) {
      var rec = G.w[id];
      if (B.missed[id] || !(B.count && B.count[id])) return;
      rec.k = 0;
      rec.b = Math.min(5, rec.b + 1);
      rec.d = t + INTERVALS[rec.b];
    });
  }

  function victory() {
    var r = G.run, f = r.floor;
    settleWords();
    r.kills++;
    r.hints = Math.min(r.hints, B.hints);
    var got = gain((6 + f * 1.2) * (B.type === "boss" ? 4 : B.type === "elite" ? 2 : 1));
    if (B.type === "boss") heal(maxHp() * 0.5);
    sfx.win();
    var acc = B.asked ? Math.round(B.right * 100 / B.asked) : 100;
    var type = B.type, name = B.name, e = B.e, ids = B.ids, missed = B.missed;
    tick++;
    var h = hud() + '<div class="result"><div class="foe-e dead">' + e + '</div><h2>' + esc(name) + ' yenildi!</h2>' +
      '<div class="chips c"><span class="chip">🪙 +' + got + '</span><span class="chip">🎯 %' + acc + '</span>' +
      (type === "boss" ? '<span class="chip">❤️ yarı can yenilendi</span>' : '') + '</div><div class="panel">' +
      ids.map(function (id) {
        return '<div class="wrow"><span class="m ' + (missed[id] ? "bad" : "ok") + '">' + (missed[id] ? "☠️" : "✓") + '</span><span>' + esc(W[id].w) +
          '</span><em>' + esc(W[id].t) + '</em></div>';
      }).join("") + '</div></div>';
    B = null;
    advance(); r.adv = true;
    save();
    if (type === "battle") h += '<button class="btn" data-act="next">Daha derine</button>';
    else h += '<button class="btn" data-act="relic">Ödülünü seç</button>';
    app.className = "dungeon";
    app.innerHTML = h;
    window.scrollTo(0, 0);
  }

  function death(w) {
    var r = G.run;
    settleWords();
    sfx.lose();
    var reached = r.floor, missed = Object.keys(r.missed).map(Number);
    if (reached - 1 > G.best) G.best = reached - 1;
    var h = '<div class="result dead-s"><div class="foe-e">🪦</div><h2>Zindanda düştün</h2><p>' + reached + '. kata kadar indin · ' + r.kills +
      ' düşman yendin · 🪙 ' + r.earned + ' altın topladın</p>';
    if (missed.length) {
      h += '<div class="panel"><div class="p-title">Lanetlenen kelimeler</div>' + missed.map(function (id) {
        return '<div class="wrow"><span class="m bad">☠️</span><span>' + esc(W[id].w) + '</span><em>' + esc(W[id].t) + '</em></div>';
      }).join("") + '<div class="note">Bir sonraki koşuda karşına çıkacaklar. Bilirsen lanet kalkar.</div></div>';
    }
    h += '<button class="btn" data-act="newrun">Tekrar gir</button><button class="btn ghost" data-act="camp">Kampa dön</button></div>';
    G.run = null; B = null; tick++;
    save();
    app.className = "dungeon";
    app.innerHTML = h;
    window.scrollTo(0, 0);
  }

  // ---------- Odalar ----------
  function relicChoice(title) {
    tick++;
    var r = G.run;
    var pool = shuffle(RELICS.filter(function (x) { return r.relics.indexOf(x.id) < 0; })).slice(0, 3);
    var h = hud() + '<div class="scene"><div class="scene-t">' + (title || "Bir eşya seç") + '</div>';
    if (!pool.length) {
      var g = gain(60);
      h += '<div class="panel">Bütün eşyalar sende. Onun yerine 🪙 ' + g + ' altın buldun.</div><button class="btn" data-act="next">Devam</button>';
    } else {
      h += '<div class="relic-list">' + pool.map(function (x) {
        return '<button class="relic" data-act="take" data-id="' + x.id + '"><span>' + x.e + '</span><b>' + x.n + '</b><i>' + x.d + '</i></button>';
      }).join("") + '</div>';
    }
    h += '</div>';
    app.className = "dungeon";
    app.innerHTML = h;
    window.scrollTo(0, 0);
  }
  function takeRelic(id) {
    var r = G.run;
    if (r.relics.indexOf(id) < 0) {
      r.relics.push(id);
      if (id === "heart") r.hp += 15;
    }
    sfx.coin();
    nextFloor();
  }

  function treasure() {
    tick++;
    var r = G.run, f = r.floor;
    var g = gain(12 + f * 2 + rnd(8)), extra = "";
    var roll = Math.random();
    if (roll < 0.35) { r.potions++; extra = "🧪 Bir iksir"; }
    else if (roll < 0.65) { r.hints++; extra = "💡 Bir ipucu"; }
    sfx.coin();
    var withRelic = Math.random() < 0.35;
    app.className = "dungeon";
    app.innerHTML = hud() + '<div class="scene"><div class="big-e">🎁</div><div class="scene-t">Sandığı açtın!</div>' +
      '<div class="chips c"><span class="chip">🪙 +' + g + '</span>' + (extra ? '<span class="chip">' + extra + '</span>' : '') + '</div>' +
      (withRelic ? '<div class="note c">Dibinde parlayan bir şey daha var…</div><button class="btn" data-act="relic">Bak</button>' :
        '<button class="btn" data-act="next">Devam</button>') + '</div>';
  }

  function rest() {
    tick++;
    var r = G.run, amt = Math.round(maxHp() * 0.35);
    app.className = "dungeon";
    app.innerHTML = hud() + '<div class="scene"><div class="big-e">🔥</div><div class="scene-t">Ateşin başında bir an durdun.</div><div class="relic-list">' +
      '<button class="relic" data-act="rest" data-k="heal"><span>💤</span><b>Dinlen</b><i>+' + amt + ' can (şu an ' + r.hp + '/' + maxHp() + ')</i></button>' +
      '<button class="relic" data-act="rest" data-k="train"><span>🏋️</span><b>Antrenman yap</b><i>Bu koşu için +1 saldırı</i></button></div></div>';
  }

  function shop() {
    tick++;
    var r = G.run;
    r.shop = r.shop || { relic: (shuffle(RELICS.filter(function (x) { return r.relics.indexOf(x.id) < 0; }))[0] || {}).id, sold: {} };
    var items = [
      { k: "potion", e: "🧪", n: "İksir", d: "Azami canın %40'ını yeniler", c: 30 },
      { k: "hint", e: "💡", n: "İpucu", d: "Yanlış şıkları eler", c: 20 },
      { k: "heal", e: "❤️", n: "Şifacı", d: "Canını tamamen doldurur", c: 50 }
    ];
    if (r.shop.relic) { var x = relic(r.shop.relic); items.push({ k: "relic", e: x.e, n: x.n, d: x.d, c: 90 }); }
    var h = hud() + '<div class="scene"><div class="big-e">🛒</div><div class="scene-t">“Altının varsa malım da var.”</div><div class="relic-list">';
    items.forEach(function (it) {
      var sold = r.shop.sold[it.k] && (it.k === "relic" || it.k === "heal");
      var off = sold || G.gold < it.c || (it.k === "heal" && r.hp >= maxHp());
      h += '<button class="relic shop-i" data-act="buy" data-k="' + it.k + '" data-c="' + it.c + '"' + (off ? " disabled" : "") + '><span>' + it.e +
        '</span><b>' + it.n + '</b><i>' + it.d + '</i><em>' + (sold ? "satıldı" : "🪙 " + it.c) + '</em></button>';
    });
    h += '</div><button class="btn ghost" data-act="leave">Yola devam et</button></div>';
    app.className = "dungeon";
    app.innerHTML = h;
  }
  function buy(k, c) {
    var r = G.run;
    if (G.gold < c) return;
    G.gold -= c;
    if (k === "potion") r.potions++;
    else if (k === "hint") r.hints++;
    else if (k === "heal") r.hp = maxHp();
    else if (k === "relic") { r.relics.push(r.shop.relic); if (r.shop.relic === "heart") r.hp += 15; }
    r.shop.sold[k] = true;
    sfx.coin(); save(); shop();
  }

  // ---------- Olaylar ----------
  document.addEventListener("click", function (e) {
    var el = e.target.closest("[data-act]");
    if (!el || el.disabled) return;
    var act = el.getAttribute("data-act"), r = G.run;
    switch (act) {
      case "newrun": newRun(); break;
      case "resume": doors(); break;
      case "abandon":
        if (confirm("Koşu bırakılsın mı? Altınların ve öğrendiklerin kalır.")) { G.run = null; save(); camp(); }
        break;
      case "camp": camp(); break;
      case "tocamp":
        if (!B || B.phase === "scout" || confirm("Kampa dönersen bu savaş baştan başlar. Dönülsün mü?")) { save(); camp(); }
        break;
      case "sound": G.sound = !G.sound; save(); camp(); break;
      case "up":
        var id = el.getAttribute("data-id"), lv = G.up[id] || 0;
        if (G.gold >= COSTS[lv]) { G.gold -= COSTS[lv]; G.up[id] = lv + 1; sfx.coin(); save(); camp(); }
        break;
      case "door": enter(+el.getAttribute("data-i")); break;
      case "fight": sfx.tap(); fight(); break;
      case "atk": ask(el.getAttribute("data-k")); break;
      case "ans": onAns(el); break;
      case "tile": onTile(+el.getAttribute("data-i")); break;
      case "check": onCheck(); break;
      case "hint": useHint(); break;
      case "potion": usePotion(); break;
      case "cont":
        if (B.timer <= 0) B.timer = B.every;
        chooseAttack();
        break;
      case "say": speak(W[el.getAttribute("data-id")].w); break;
      case "next": nextFloor(); break;
      case "relic": relicChoice(); break;
      case "take": takeRelic(el.getAttribute("data-id")); break;
      case "rest":
        if (el.getAttribute("data-k") === "heal") heal(maxHp() * 0.35); else r.atkBonus++;
        sfx.coin(); nextFloor();
        break;
      case "buy": buy(el.getAttribute("data-k"), +el.getAttribute("data-c")); break;
      case "leave": nextFloor(); break;
    }
  });

  document.addEventListener("keydown", function (e) {
    if (!B) return;
    if (/^[1-6]$/.test(e.key)) {
      var list = document.querySelectorAll(B.phase === "choose" ? ".attacks .atk" : "#opts .opt");
      if (list[+e.key - 1]) list[+e.key - 1].click();
    } else if (e.key === "Enter") {
      var b = document.querySelector('.learn [data-act="cont"], #check:not([disabled]):not(.hidden), [data-act="fight"]');
      if (b) b.click();
    }
  });

  init();
})();

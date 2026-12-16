(function () {
  "use strict";

  var KEY = "lid-game-v1";
  var INTERVALS = [0, 1, 3, 7, 16, 35]; // kutu -> kac gun sonra tekrar
  var LEVEL_SIZE = 10;
  var REVIEW_SIZE = 12;

  var app = document.getElementById("app");
  var W = {};        // id -> kelime
  var ORDER = [];    // bolum sirasi
  var KIND = { n: [], v: [], o: [] };
  var S = loadState();
  if (window.LID) S.w = LID.w;
  var ses = null;    // aktif oturum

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
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = rnd(i + 1), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function loadState() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* bos */ }
    if (!s || typeof s !== "object") s = {};
    s.xp = s.xp || 0;
    s.goal = s.goal || 50;
    s.levels = s.levels || {};
    s.w = s.w || {};
    s.flags = s.flags || {};
    s.streak = s.streak || 0;
    s.lastDay = s.lastDay || 0;
    s.day = s.day || { d: 0, xp: 0 };
    if (s.sound === undefined) s.sound = true;
    return s;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { console.error(e); }
    if (window.LID) LID.save();
  }
  function speak(text) {
    if (!S.sound || !window.speechSynthesis) return;
    try {
      var u = new SpeechSynthesisUtterance(text.replace(/[()]/g, ""));
      u.lang = "de-DE";
      u.rate = 0.9;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch (e) { /* bos */ }
  }

  // ---------- Veri ----------
  function init() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("../sw.js").catch(function (e) { console.error(e); });
    }
    fetch("../words.json").then(function (r) {
      if (!r.ok) throw new Error("words.json yüklenemedi");
      return r.json();
    }).then(function (data) {
      data.words.forEach(function (w) {
        W[w.i] = w;
        KIND[w.k].push(w);
      });
      ORDER = data.order;
      migrateOld();
      home();
    }).catch(function (e) {
      console.error(e);
      app.innerHTML = '<div class="loading">Yükleme hatası. İnternete bağlanıp tekrar dene.</div>';
    });
  }

  // Eski kart uygulamasindaki ilerlemeyi tekrar listesine tasir.
  function migrateOld() {
    if (S.migrated) return;
    S.migrated = true;
    var old = null;
    try { old = JSON.parse(localStorage.getItem("lid-stats")); } catch (e) { /* bos */ }
    if (old && typeof old === "object") {
      var byOld = {};
      Object.keys(W).forEach(function (id) { if (W[id].o !== undefined) byOld[W[id].o] = W[id].i; });
      Object.keys(old).forEach(function (oid) {
        var id = byOld[oid];
        if (id === undefined || S.w[id]) return;
        S.w[id] = { b: old[oid].last === "correct" ? 2 : 1, d: today() };
      });
    }
    save();
  }

  function levelCount() { return Math.ceil(ORDER.length / LEVEL_SIZE); }
  // Tamamlanmis bolum hep ayni kelimelerle tekrar oynanir. Yeni bolum ise hicbir oyunda
  // henuz gorulmemis kelimelerden rastgele kurulur; boylece baska oyunda ogrenilenler tekrar gelmez.
  function levelWords(n) {
    if (S.lvw && S.lvw[n]) return S.lvw[n].filter(function (id) { return W[id]; });
    if (S.levels[n]) return ORDER.slice(n * LEVEL_SIZE, (n + 1) * LEVEL_SIZE);
    var ids = shuffle(ORDER.filter(function (id) { return !S.w[id]; })).slice(0, LEVEL_SIZE);
    if (ids.length < LEVEL_SIZE) {
      var weak = Object.keys(S.w).map(Number).filter(function (id) { return W[id]; })
        .sort(function (a, b) { return S.w[a].b - S.w[b].b || S.w[a].d - S.w[b].d; });
      weak.forEach(function (id) { if (ids.length < LEVEL_SIZE) ids.push(id); });
    }
    return ids;
  }
  function nextLevel() {
    for (var n = 0; n < levelCount(); n++) if (!S.levels[n]) return n;
    return -1;
  }
  function dueWords() {
    var t = today();
    return Object.keys(S.w).filter(function (id) { return S.w[id].d <= t && W[id]; })
      .sort(function (a, b) { return S.w[a].d - S.w[b].d || S.w[a].b - S.w[b].b; })
      .map(Number);
  }
  function clozeIndexes(w) {
    var out = [];
    w.x.forEach(function (x, i) { if (x[2] && /^[A-Za-zÄÖÜäöüß-]+$/.test(x[2]) && x[0].length < 110) out.push(i); });
    return out;
  }

  // ---------- Ana ekran ----------
  function home() {
    ses = null;
    var t = today();
    var due = dueWords();
    var nl = nextLevel();
    var learned = 0, strong = 0;
    Object.keys(S.w).forEach(function (id) { learned++; if (S.w[id].b >= 4) strong++; });
    var xpToday = S.day.d === t ? S.day.xp : 0;
    var streak = S.lastDay >= t - 1 ? S.streak : 0;
    var pct = Math.min(100, Math.round(xpToday * 100 / S.goal));

    var h = '<div class="top"><h1>Kelime Yolu</h1>' +
      '<span class="pill" title="Seri">🔥 ' + streak + '</span>' +
      '<span class="pill" title="Toplam puan">⭐ ' + S.xp + '</span>' +
      '<button class="icon-btn" data-act="settings" aria-label="Ayarlar">⚙︎</button></div>';

    h += '<div class="card"><div class="goal-row"><span>Günlük hedef</span><span><b>' + xpToday + '</b> / ' + S.goal + ' puan' +
      (pct >= 100 ? ' ✓' : '') + '</span></div><div class="bar gold"><i style="width:' + pct + '%"></i></div>' +
      '<div class="stats"><div><b>' + learned + '</b>görülen kelime</div><div><b>' + strong + '</b>iyi bilinen</div>' +
      '<div><b>' + ORDER.length + '</b>toplam</div></div></div>';

    if (nl >= 0) {
      h += '<button class="btn" data-act="level" data-n="' + nl + '">Bölüm ' + (nl + 1) + '’e başla' +
        '<span class="sub">' + LEVEL_SIZE + ' yeni kelime</span></button>';
    }
    if (due.length) {
      h += '<button class="btn ghost" data-act="review">Tekrar et<span class="sub">' + due.length +
        ' kelimenin tekrar zamanı geldi</span></button>';
    }

    h += '<a class="btn ghost" href="../">🏠 Ana sayfa<span class="sub">Diğer oyunlar</span></a>';

    var L = levelCount();
    for (var n = 0; n < L; n++) {
      if (n % 10 === 0) {
        if (n) h += '</div>';
        var doneIn = 0;
        for (var k = n; k < Math.min(n + 10, L); k++) if (S.levels[k]) doneIn++;
        h += '<div class="chapter"><span>Kısım ' + (n / 10 + 1) + '</span><span>' + doneIn + ' / ' + Math.min(10, L - n) + '</span></div><div class="levels">';
      }
      var st = S.levels[n] || 0;
      var cls = st ? "done" : (n === nl ? "cur" : "locked");
      h += '<button class="lv ' + cls + '" ' + (cls === "locked" ? "disabled" : 'data-act="level" data-n="' + n + '"') +
        (cls === "cur" ? ' id="cur"' : '') + '><span class="dot">' + (n + 1) + '</span><span class="st">' +
        (st ? "★★★".slice(0, st) : "") + '</span></button>';
    }
    h += '</div>';
    app.innerHTML = h;
    window.scrollTo(0, 0);
  }

  // ---------- Oturum kurma ----------
  function mcStep(id, dir) { return { t: "mc", id: id, dir: dir }; }
  function hardStep(id) {
    var c = clozeIndexes(W[id]);
    if (c.length && Math.random() < 0.75) return { t: "cloze", id: id, xi: c[rnd(c.length)] };
    return mcStep(id, "tr");
  }
  function extraStep(id) {
    var w = W[id], pool = [];
    if (w.b && w.b.length <= 12) pool.push({ t: "tiles", id: id });
    if (w.a) pool.push({ t: "art", id: id });
    if (!pool.length) return hardStep(id);
    return pool[rnd(pool.length)];
  }

  function startLevel(n) {
    var ids = levelWords(n), q = [];
    [ids.slice(0, 5), ids.slice(5)].forEach(function (h) {
      if (!h.length) return;
      // tanit, bir oncekini sor
      h.forEach(function (id, i) {
        q.push({ t: "intro", id: id });
        if (i >= 1) q.push(mcStep(h[i - 1], "de"));
      });
      q.push(mcStep(h[h.length - 1], "de"));
      if (h.length >= 3) q.push({ t: "match", ids: h });
    });
    shuffle(ids).forEach(function (id) { q.push(hardStep(id)); });
    shuffle(ids).slice(0, 5).forEach(function (id) { q.push(extraStep(id)); });
    begin({ mode: "level", n: n, ids: ids, q: q });
  }

  function startReview() {
    var ids = dueWords().slice(0, REVIEW_SIZE), q = [];
    if (!ids.length) return home();
    shuffle(ids).forEach(function (id) {
      var r = Math.random();
      q.push(r < 0.3 ? mcStep(id, "de") : r < 0.75 ? hardStep(id) : extraStep(id));
    });
    if (ids.length >= 4) q.splice(Math.ceil(q.length / 2), 0, { t: "match", ids: shuffle(ids).slice(0, 5) });
    begin({ mode: "review", ids: ids, q: q });
  }

  function begin(s) {
    s.i = 0; s.miss = {}; s.correct = 0; s.asked = 0; s.locked = false;
    ses = s;
    renderStep();
  }

  // ---------- Soru cizimi ----------
  function head() {
    var pct = Math.round(ses.i * 100 / ses.q.length);
    return '<div class="s-head"><button class="icon-btn" data-act="quit" aria-label="Kapat">✕</button>' +
      '<div class="bar"><i style="width:' + pct + '%"></i></div></div>';
  }
  function sayBtn(w) { return '<button class="icon-btn say" data-act="say" data-id="' + w.i + '" aria-label="Dinle">🔊</button>'; }
  function exHtml(x) {
    var de = esc(x[0]);
    if (x[2]) de = de.replace(esc(x[2]), "<b>" + esc(x[2]) + "</b>");
    return '<div class="ex">' + de + (x[1] ? "<i>" + esc(x[1]) + "</i>" : "") + "</div>";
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

  function renderStep() {
    var st = ses.q[ses.i];
    ses.locked = false;
    ses.step = st;
    var w = st.id !== undefined ? W[st.id] : null;
    var h = head() + '<div class="s-body">';

    if (st.t === "intro") {
      h += '<div class="q-label">Yeni kelime</div><div class="prompt">' + sayBtn(w) +
        '<div class="big">' + esc(w.w) + '</div>' +
        (w.d !== w.w ? '<div class="forms">' + esc(w.d) + '</div>' : '') +
        '<div class="tr">' + esc(w.t) + '</div>' +
        '<div class="examples">' + w.x.slice(0, 3).map(exHtml).join("") + '</div></div>' +
        '<div class="spacer"></div><button class="btn" data-act="next">Anladım</button>';
      speak(w.w);

    } else if (st.t === "mc") {
      var others = distractors(w, st.dir === "de" ? "t" : "w", 3);
      var opts = shuffle([w].concat(others));
      h += '<div class="q-label">' + (st.dir === "de" ? "Türkçesi hangisi?" : "Almancası hangisi?") + '</div>' +
        '<div class="prompt">' + (st.dir === "de" ? sayBtn(w) + '<div class="big">' + esc(w.w) + '</div>' :
          '<div class="big">' + esc(w.t) + '</div>') + '</div><div class="opts" id="opts">' +
        opts.map(function (o) {
          return '<button class="opt" data-act="pick" data-ok="' + (o.i === w.i ? 1 : 0) + '">' +
            esc(st.dir === "de" ? o.t : o.w) + '</button>';
        }).join("") + '</div>';
      if (st.dir === "de") speak(w.w);

    } else if (st.t === "cloze") {
      var x = w.x[st.xi];
      var cap = /^[A-ZÄÖÜ]/.test(x[2]);
      var seen = {}, forms = [], guard = 0, pool = KIND[w.k];
      seen[x[2].toLowerCase()] = true;
      while (forms.length < 3 && guard++ < 600) {
        var c = pool[rnd(pool.length)];
        if (c.i === w.i || !c.x.length) continue;
        var f = c.x[rnd(c.x.length)][2];
        if (!f || !/^[A-Za-zÄÖÜäöüß-]+$/.test(f) || seen[f.toLowerCase()] || /^[A-ZÄÖÜ]/.test(f) !== cap) continue;
        seen[f.toLowerCase()] = true;
        forms.push(f);
      }
      var parts = x[0].split(x[2]);
      var sent = esc(parts[0]) + '<span class="blank" id="blank">&nbsp;</span>' + esc(parts.slice(1).join(x[2]));
      h += '<div class="q-label">Boşluğa hangisi gelir?</div><div class="prompt"><div class="sentence">' + sent + '</div>' +
        (x[1] ? '<div class="hint">' + esc(x[1]) + '</div>' : '') + '</div><div class="opts two" id="opts">' +
        shuffle([x[2]].concat(forms)).map(function (f) {
          return '<button class="opt" data-act="pick" data-ok="' + (f === x[2] ? 1 : 0) + '" data-fill="' + esc(f) + '">' + esc(f) + '</button>';
        }).join("") + '</div>';

    } else if (st.t === "art") {
      var bare = w.w.replace(/^(der|die|das)\s+/, "");
      h += '<div class="q-label">Artikeli hangisi?</div><div class="prompt"><div class="big">' +
        '<span class="blank" id="blank">&nbsp;</span> ' + esc(bare) + '</div><div class="hint" style="text-align:center">' +
        esc(w.t) + '</div></div><div class="opts three" id="opts">' +
        ["der", "die", "das"].map(function (a) {
          return '<button class="opt" data-act="pick" data-ok="' + (a === w.a ? 1 : 0) + '" data-fill="' + a + '">' + a + '</button>';
        }).join("") + '</div>';

    } else if (st.t === "tiles") {
      var letters = w.b.split(""), mixed = letters, tries = 0;
      do { mixed = shuffle(letters); } while (mixed.join("") === w.b && tries++ < 5);
      st.pick = [];
      st.letters = mixed;
      h += '<div class="q-label">Harfleri sırala</div><div class="prompt"><div class="big">' + esc(w.t) + '</div>' +
        (w.a ? '<div class="forms">' + w.a + ' …</div>' : '') + '</div>' +
        '<div class="slots" id="slots"></div><div class="bank" id="bank">' +
        mixed.map(function (ch, i) { return '<button class="tile" data-act="tile" data-i="' + i + '">' + esc(ch) + '</button>'; }).join("") +
        '</div><div class="spacer"></div><button class="btn" id="check" data-act="check" disabled>Kontrol et</button>';

    } else if (st.t === "match") {
      st.left = null; st.right = null; st.done = 0; st.clean = true;
      var L = shuffle(st.ids), R = shuffle(st.ids);
      h += '<div class="q-label">Eşleştir</div><div class="match">';
      for (var i = 0; i < L.length; i++) {
        h += '<button class="opt" data-act="m" data-side="l" data-id="' + L[i] + '">' + esc(W[L[i]].w) + '</button>' +
          '<button class="opt" data-act="m" data-side="r" data-id="' + R[i] + '">' + esc(W[R[i]].t) + '</button>';
      }
      h += '</div>';
    }

    h += '<div id="fb"></div></div>';
    app.innerHTML = h;
    window.scrollTo(0, 0);
  }

  // ---------- Cevap ----------
  function answer(ok, exIndex) {
    var st = ses.step, w = W[st.id];
    ses.locked = true;
    ses.asked++;
    if (ok) {
      if (!st.retry) ses.correct++;
    } else {
      ses.miss[st.id] = (ses.miss[st.id] || 0) + 1;
      var again = { t: st.t, id: st.id, dir: st.dir, xi: st.xi, retry: true };
      ses.q.push(again);
    }
    var x = w.x.length ? w.x[exIndex !== undefined ? exIndex : rnd(w.x.length)] : null;
    var fb = document.getElementById("fb");
    fb.innerHTML = '<div class="fb ' + (ok ? "ok" : "bad") + '"><div class="fb-title">' + (ok ? "Doğru!" : "Doğrusu şöyle") + '</div>' +
      '<div class="fb-word">' + esc(w.d) + '</div><div class="fb-tr">' + esc(w.t) + '</div>' + (x ? exHtml(x) : "") +
      '<div class="fb-row"><button class="icon-btn" data-act="say" data-id="' + w.i + '" aria-label="Dinle">🔊</button>' +
      '<button class="icon-btn flag' + (S.flags[w.i] ? " on" : "") + '" data-act="flag" data-id="' + w.i + '" aria-label="Hatalı diye işaretle">⚑</button>' +
      '<button class="btn" data-act="next">Devam</button></div></div>';
    var o = document.getElementById("opts");
    if (o) o.classList.add("locked-opts");
    fb.scrollIntoView({ block: "end", behavior: "smooth" });
    if (st.t !== "mc" || st.dir !== "de") speak(w.w);
  }

  function next() {
    ses.i++;
    if (ses.i >= ses.q.length) finish(); else renderStep();
  }

  function onPick(btn) {
    if (ses.locked) return;
    var ok = btn.getAttribute("data-ok") === "1";
    btn.classList.add(ok ? "ok" : "bad");
    if (!ok) {
      var right = document.querySelector('#opts [data-ok="1"]');
      if (right) right.classList.add("ok");
    }
    var blank = document.getElementById("blank");
    if (blank) {
      var good = document.querySelector('#opts [data-ok="1"]');
      blank.textContent = good.getAttribute("data-fill");
      blank.classList.add(ok ? "ok" : "bad");
    }
    answer(ok, ses.step.t === "cloze" ? ses.step.xi : undefined);
  }

  function onTile(i) {
    var st = ses.step;
    if (ses.locked) return;
    var at = st.pick.indexOf(i);
    if (at >= 0) st.pick.splice(at, 1); else st.pick.push(i);
    drawTiles();
  }
  function drawTiles() {
    var st = ses.step;
    document.getElementById("slots").innerHTML = st.pick.map(function (i) {
      return '<button class="tile" data-act="tile" data-i="' + i + '">' + esc(st.letters[i]) + '</button>';
    }).join("");
    Array.prototype.forEach.call(document.querySelectorAll("#bank .tile"), function (b) {
      b.classList.toggle("used", st.pick.indexOf(+b.getAttribute("data-i")) >= 0);
    });
    document.getElementById("check").disabled = st.pick.length !== st.letters.length;
  }
  function onCheck() {
    var st = ses.step;
    if (ses.locked) return;
    var got = st.pick.map(function (i) { return st.letters[i]; }).join("");
    document.getElementById("check").classList.add("hidden");
    answer(got === W[st.id].b);
  }

  function onMatch(btn) {
    var st = ses.step;
    if (btn.classList.contains("gone")) return;
    var side = btn.getAttribute("data-side");
    var prev = st[side === "l" ? "left" : "right"];
    if (prev) prev.classList.remove("sel");
    btn.classList.add("sel");
    st[side === "l" ? "left" : "right"] = btn;
    if (side === "l") speak(W[btn.getAttribute("data-id")].w);
    if (!st.left || !st.right) return;
    var a = st.left, b = st.right;
    st.left = st.right = null;
    a.classList.remove("sel"); b.classList.remove("sel");
    if (a.getAttribute("data-id") === b.getAttribute("data-id")) {
      a.classList.add("ok"); b.classList.add("ok");
      setTimeout(function () { a.classList.add("gone"); b.classList.add("gone"); }, 250);
      st.done++;
      if (st.done === st.ids.length) {
        ses.asked++;
        if (st.clean) ses.correct++;
        setTimeout(next, 550);
      }
    } else {
      st.clean = false;
      var id = +a.getAttribute("data-id");
      ses.miss[id] = (ses.miss[id] || 0) + 1;
      a.classList.add("bad"); b.classList.add("bad");
      setTimeout(function () { a.classList.remove("bad"); b.classList.remove("bad"); }, 350);
    }
  }

  // ---------- Bitis ----------
  function finish() {
    var t = today();
    var mistakes = 0;
    Object.keys(ses.miss).forEach(function (id) { mistakes += ses.miss[id]; });
    var first = ses.mode === "level" && !S.levels[ses.n];

    ses.ids.forEach(function (id) {
      var missed = !!ses.miss[id], rec = S.w[id];
      if (ses.mode === "level") {
        if (!rec || first) rec = S.w[id] = { b: missed ? 1 : 2, d: 0 };
        else if (missed) rec.b = 1;
        else return;
      } else {
        rec.b = missed ? 1 : Math.min(5, rec.b + 1);
      }
      rec.d = t + INTERVALS[rec.b];
      rec.k = missed ? 1 : 0;
    });

    var stars = 0;
    if (ses.mode === "level") {
      stars = mistakes <= 1 ? 3 : mistakes <= 4 ? 2 : 1;
      S.levels[ses.n] = Math.max(S.levels[ses.n] || 0, stars);
      S.lvw = S.lvw || {};
      if (!S.lvw[ses.n]) S.lvw[ses.n] = ses.ids.slice();
    }
    var gained = ses.correct + (ses.mode === "level" ? 10 : 5);
    S.xp += gained;
    if (S.day.d !== t) S.day = { d: t, xp: 0 };
    S.day.xp += gained;
    if (S.lastDay !== t) {
      S.streak = S.lastDay === t - 1 ? S.streak + 1 : 1;
      S.lastDay = t;
    }
    save();

    var acc = ses.asked ? Math.round((ses.asked - mistakes) * 100 / ses.asked) : 100;
    var h = '<div class="result">';
    if (ses.mode === "level") {
      h += '<div class="stars">' + "★★★".slice(0, stars) + '<span class="off">' + "★★★".slice(stars) + '</span></div>' +
        '<h2>Bölüm ' + (ses.n + 1) + ' tamam!</h2>';
    } else {
      h += '<div class="stars">✓</div><h2>Tekrar tamam!</h2>';
    }
    h += '<p>' + (mistakes === 0 ? "Hiç hata yapmadın." : mistakes + " hata — bu kelimeler yarın tekrar gelecek.") + '</p>' +
      '<div class="sum"><div><b>+' + gained + '</b>puan</div><div><b>%' + Math.max(0, acc) + '</b>isabet</div><div><b>🔥 ' + S.streak + '</b>gün seri</div></div>' +
      '<div class="card wlist">' + ses.ids.map(function (id) {
        var bad = !!ses.miss[id];
        return '<div class="wrow"><div class="m ' + (bad ? "bad" : "ok") + '">' + (bad ? "✗" : "✓") + '</div><span>' +
          esc(W[id].w) + '</span><em>' + esc(W[id].t) + '</em></div>';
      }).join("") + '</div>';
    var nl = nextLevel();
    if (ses.mode === "level" && nl >= 0) h += '<button class="btn" data-act="level" data-n="' + nl + '">Sonraki bölüm</button>';
    else if (dueWords().length) h += '<button class="btn" data-act="review">Tekrara devam et</button>';
    h += '<button class="btn ghost" data-act="home">Ana ekran</button></div>';
    ses = null;
    app.innerHTML = h;
    window.scrollTo(0, 0);
  }

  // ---------- Ayarlar ----------
  function settings() {
    var flagged = Object.keys(S.flags).length;
    var d = document.createElement("div");
    d.className = "overlay";
    d.id = "overlay";
    d.innerHTML = '<div class="sheet"><h3>Ayarlar</h3>' +
      '<div class="set-row"><span>Günlük hedef</span><span class="seg">' + [30, 50, 100].map(function (g) {
        return '<button data-act="goal" data-g="' + g + '" class="' + (S.goal === g ? "on" : "") + '">' + g + '</button>';
      }).join("") + '</span></div>' +
      '<div class="set-row"><span>Sesli okuma</span><span class="seg"><button data-act="sound" data-v="1" class="' + (S.sound ? "on" : "") +
      '">Açık</button><button data-act="sound" data-v="0" class="' + (S.sound ? "" : "on") + '">Kapalı</button></span></div>' +
      '<button class="set-row" style="width:100%" data-act="export"><span>Hatalı işaretlenenleri indir</span><span>' + flagged + '</span></button>' +
      '<button class="set-row danger" style="width:100%" data-act="reset">İlerlemeyi sıfırla</button>' +
      '<button class="btn ghost" data-act="close">Kapat</button></div>';
    closeSheet();
    document.body.appendChild(d);
  }
  function closeSheet() {
    var o = document.getElementById("overlay");
    if (o) o.remove();
  }
  function exportFlags() {
    var out = Object.keys(S.flags).map(function (id) {
      var w = W[id];
      return w ? { id: w.i, de: w.d, tr: w.t, examples: w.x } : { id: id };
    });
    if (!out.length) return;
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
    a.download = "hatali_kelimeler.json";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  // ---------- Olaylar ----------
  document.addEventListener("click", function (e) {
    var el = e.target.closest("[data-act]");
    if (!el) {
      if (e.target.id === "overlay") closeSheet();
      return;
    }
    var act = el.getAttribute("data-act");
    switch (act) {
      case "level": startLevel(+el.getAttribute("data-n")); break;
      case "review": startReview(); break;
      case "home": home(); break;
      case "quit": if (confirm("Bölümden çıkılsın mı? Bu bölümdeki ilerleme kaydedilmez.")) home(); break;
      case "next": if (ses) next(); break;
      case "pick": onPick(el); break;
      case "tile": onTile(+el.getAttribute("data-i")); break;
      case "check": onCheck(); break;
      case "m": onMatch(el); break;
      case "say": speak(W[el.getAttribute("data-id")].w); break;
      case "flag":
        var id = el.getAttribute("data-id");
        if (S.flags[id]) delete S.flags[id]; else S.flags[id] = 1;
        el.classList.toggle("on", !!S.flags[id]);
        save();
        break;
      case "settings": settings(); break;
      case "close": closeSheet(); break;
      case "goal": S.goal = +el.getAttribute("data-g"); save(); settings(); home(); settings(); break;
      case "sound": S.sound = el.getAttribute("data-v") === "1"; save(); settings(); break;
      case "export": exportFlags(); break;
      case "reset":
        if (confirm("Tüm oyunlardaki kelime ilerlemesi silinsin mi? Bu geri alınamaz.")) {
          localStorage.removeItem(KEY);
          S = loadState();
          if (window.LID) { LID.reset(); S.w = LID.w; }
          S.migrated = true;
          save();
          closeSheet();
          home();
        }
        break;
    }
  });

  document.addEventListener("keydown", function (e) {
    if (!ses) return;
    if (e.key === "Enter") {
      var b = document.querySelector('.fb [data-act="next"], .s-body > [data-act="next"], #check:not([disabled]):not(.hidden)');
      if (b) { e.preventDefault(); b.click(); }
    } else if (/^[1-4]$/.test(e.key) && !ses.locked) {
      var o = document.querySelectorAll("#opts .opt")[+e.key - 1];
      if (o) o.click();
    }
  });

  init();
})();

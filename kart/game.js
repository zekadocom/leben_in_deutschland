(function () {
  "use strict";

  // ---------- Veri ve kayit ----------
  // Kelime ilerlemesi ortak kayitta (store.js / LID); burada yalnizca oyuna ozel istatistik tutulur.
  var KEY = "lid-cards-v1", INT = [0, 1, 3, 7, 16, 35], SIZE = 20;
  var WORDS = [], BYID = {}, ORDER = [];
  var S = load();
  var WM = window.LID ? LID.w : (S.w = S.w || {});
  if (S.img === undefined) S.img = true;
  S.hide = S.hide || {};

  // ---------- Gorseller ----------
  // images.json: somut isimler icin onceden secilip dogrulanmis Wikipedia gorselleri { id: { u: resim, p: makale } }.
  var IMG = {}, EMO = {};
  function emo(id) { return S.img && EMO[id] ? EMO[id] : null; }
  function emoHTML(e) { return '<div class="pic emo"><span>' + esc(e) + '</span></div>'; }
  function pic(id) {
    var m = S.img && !S.hide[id] && IMG[id];
    if (!m) return null;
    return { u: /^https?:/.test(m.u) ? m.u : "https://thumb.wikimedia.org/wikipedia/" + m.u, p: "https://de.wikipedia.org/wiki/" + m.p };
  }
  function preload(id) { var im = pic(id); if (im) new Image().src = im.u; }
  function picHTML(im, id) {
    return '<div class="pic"><img src="' + esc(im.u) + '" alt="" data-id="' + id + '" onerror="picFail(this)"><a class="src" href="' + esc(im.p) + '" target="_blank" rel="noopener">Wikipedia</a><button class="nopic" data-act="nopic">Görsel uymuyor</button></div>';
  }
  // fotograf yoksa emoji; fotograf varsa onu goster
  function visualHTML(id) { var im = pic(id); if (im) return picHTML(im, id); var e = emo(id); return e ? emoHTML(e) : ""; }
  window.picFail = function (img) {
    if (img.src.indexOf("500px-") > 0) { img.src = img.src.replace("500px-", "330px-"); return; }
    var box = img.parentNode, e = emo(+img.getAttribute("data-id"));
    if (e) box.outerHTML = emoHTML(e);
    else { box.parentNode.classList.remove("has-pic"); box.remove(); }
  };


  function load() {
    try { var s = JSON.parse(localStorage.getItem(KEY)); if (s && typeof s === "object") return s; } catch (e) {}
    return { sound: true, total: 0, best: 0, streak: 0, last: 0, sessions: 0 };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} if (window.LID) LID.save(); }
  function today() { return Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000); }
  function $(id) { return document.getElementById(id); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function shortTr(t) { var p = t.split(/[,;]\s*/), s = p[0]; if (p[1] && (s + ", " + p[1]).length <= 28) s += ", " + p[1]; return s; }

  // ---------- Ses ----------
  var AC = null;
  function tone(f, d, v, slide) {
    if (!S.sound) return;
    try {
      if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
      if (AC.state === "suspended") AC.resume();
      var o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
      o.type = "sine"; o.frequency.setValueAtTime(f, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
      g.gain.setValueAtTime(v || 0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + d);
    } catch (e) {}
  }
  function sOk(c) { tone(660 + Math.min(c, 12) * 30, 0.09, 0.06); }
  function sNo() { tone(260, 0.2, 0.06, 170); }
  function speak(text, force) {
    if ((!S.sound && !force) || !window.speechSynthesis) return;
    try { var u = new SpeechSynthesisUtterance(text); u.lang = "de-DE"; u.rate = 1; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) {}
  }
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

  // ---------- Deste kurma ----------
  // Once bilinemeyenler ve tekrar zamani gelenler; kalan yer hic gorulmemis kelimelerle dolar.
  function pools() {
    var t = today(), ids = Object.keys(WM).map(Number).filter(function (id) { return BYID[id]; });
    var wilt = ids.filter(function (id) { return WM[id].k; });
    var due = ids.filter(function (id) { return !WM[id].k && WM[id].d <= t; })
      .sort(function (a, b) { return WM[a].d - WM[b].d || WM[a].b - WM[b].b; });
    return { ids: ids, wilt: wilt, due: due };
  }
  function build() {
    var p = pools(), rev = shuffle(p.wilt).concat(p.due);
    var nNew = rev.length >= SIZE ? 4 : rev.length >= 12 ? 6 : SIZE - rev.length;
    var reviews = rev.slice(0, SIZE - nNew);
    var unseen = shuffle(ORDER.filter(function (id) { return !WM[id] && BYID[id]; })).slice(0, SIZE - reviews.length);
    var ids = reviews.concat(unseen);
    if (ids.length < SIZE) {
      p.ids.filter(function (id) { return ids.indexOf(id) < 0; })
        .sort(function (a, b) { return WM[a].d - WM[b].d; })
        .slice(0, SIZE - ids.length).forEach(function (id) { ids.push(id); });
    }
    return shuffle(ids).map(function (id) {
      var r = WM[id], dir = r && !r.k && r.b >= 3 && Math.random() < 0.4 ? "tr" : "de";
      return { id: id, dir: dir, kind: !r ? "new" : r.k ? "wilt" : "due", shows: 0, graded: false, wrong: false };
    });
  }

  // ---------- Oturum ----------
  var Q = [], cur = null, ses = null, state = "", token = 0, busy = false;

  function startSession() {
    Q = build();
    if (!Q.length) return;
    ses = { total: Q.length, done: 0, n: 0, first: 0, combo: 0, best: 0, t0: Date.now(), miss: [], news: 0 };
    Q.forEach(function (it) { if (it.kind === "new") ses.news++; });
    hideOv();
    hud();
    next();
  }

  function next() {
    token++; busy = false;
    if (!Q.length) return finish();
    cur = Q.shift(); cur.shows++;
    state = "front";
    render();
  }

  function requeue(it) { Q.splice(Math.min(Q.length, 3), 0, it); }

  function grade(know) {
    var it = cur, t = today(), r = WM[it.id];
    if (!it.graded) {
      it.graded = true; ses.done++;
      if (know) {
        ses.first++;
        if (!r) r = WM[it.id] = { b: 3, d: 0, k: 0 };
        else { r.b = Math.min(5, (r.b || 0) + 1); r.k = 0; }
        r.d = t + INT[r.b];
      } else {
        r = WM[it.id] = r || {};
        r.b = 1; r.k = 1; r.d = t;
      }
      delete r.n;
    } else if (know && it.wrong) {
      r.d = t + 1;
    }
    ses.n++; S.total++;
    if (know) {
      ses.combo++; if (ses.combo > ses.best) ses.best = ses.combo;
      sOk(ses.combo);
    } else {
      if (!it.wrong) ses.miss.push(it.id);
      it.wrong = true; ses.combo = 0;
      if (it.shows < 3) requeue(it);
      sNo(); buzz(40);
    }
    save();
    hud();
  }

  // ---------- Kullanici eylemleri ----------
  // Biliyorum: kart cevrilmeden hemen gecer.
  // Bilmiyorum: cevaba zaten baktiysan hemen gecer; bakmadiysan cevap kisa bir an gorunur ve kendiliginden gecer.
  var LEARN_MS = 1500;
  function know() {
    if (busy) return;
    if (state === "front" || state === "peek") grade(true);
    advance(1);
  }
  function dontKnow() {
    if (busy) return;
    if (state === "peek") { grade(false); return advance(-1); }
    if (state === "front") {
      grade(false); state = "learn"; flip();
      var c = document.querySelector(".card"); if (c) c.classList.add("timing");
      var tk = token;
      setTimeout(function () { if (tk === token && state === "learn") advance(-1); }, LEARN_MS);
      return;
    }
    advance(-1);
  }
  function tapCard() {
    if (busy) return;
    if (state === "front") { state = "peek"; flip(); }
    else if (state === "peek") {
      // cevaba bakip tekrar dokununca kart geri doner; karar ✓ / ✗ ile verilir
      state = "front";
      var c = document.querySelector(".card"); if (c) c.classList.remove("flipped");
    }
    else advance(1); // cevabin kisa gosterildigi anda dokunmak hemen gecirir
  }
  function advance(dir) {
    if (busy) return;
    busy = true;
    var c = document.querySelector(".card");
    if (!c) return next();
    c.classList.add("fly");
    c.style.transform = "translateX(" + (dir * 140) + "%) rotate(" + (dir * 18) + "deg)";
    c.style.opacity = "0";
    setTimeout(next, 200);
  }
  function flip() {
    var c = document.querySelector(".card");
    if (c && !c.classList.contains("flipped")) { c.classList.add("flipped"); var w = BYID[cur.id]; speak(w.b || w.w); }
  }

  // ---------- Cizim ----------
  function hi(ex) {
    var i = ex[2] ? ex[0].indexOf(ex[2]) : -1;
    return i < 0 ? esc(ex[0]) : esc(ex[0].slice(0, i)) + "<b>" + esc(ex[2]) + "</b>" + esc(ex[0].slice(i + ex[2].length));
  }
  function render() {
    var it = cur, w = BYID[it.id], ex = w.x && w.x[0];
    var tag = it.wrong ? '<span class="tag wilt">Tekrar</span>' : it.kind === "new" ? '<span class="tag new">Yeni</span>' : it.kind === "wilt" ? '<span class="tag wilt">Bilemediğin</span>' : '<span class="tag">Tekrar</span>';
    var front, back;
    if (it.dir === "de") {
      front = '<div class="' + (w.w.length > 16 ? "mid" : "big") + '">' + esc(w.w) + '</div>';
      back = '<div class="q">' + esc(w.w) + '</div><div class="ans">' + esc(w.t) + '</div>';
    } else {
      front = '<div class="q">Almancası?</div><div class="' + (w.t.length > 22 ? "mid" : "big") + '">' + esc(shortTr(w.t)) + '</div>';
      back = '<div class="q">' + esc(shortTr(w.t)) + '</div><div class="ans">' + esc(w.w) + '</div>';
    }
    var im = pic(it.id);
    var vis = visualHTML(it.id);
    if (vis) back = vis + back;
    if (w.d !== w.w) back += '<div class="forms">' + esc(w.d) + '</div>';
    if (ex) back += '<div class="ex">' + hi(ex) + '<i>' + esc(ex[1]) + '</i></div>';
    $("deck").innerHTML = '<div class="card enter" id="card"><div class="inner">' +
      '<div class="face front">' + tag + '<span class="dir">' + (it.dir === "de" ? "DE → TR" : "TR → DE") + '</span>' + front + '<div class="hint">Dokun: çevir · Sağa: biliyorum · Sola: bilmiyorum</div></div>' +
      '<div class="face back' + (vis ? ' has-pic' : '') + '">' + tag + back + '<button class="say" data-act="say">🔊</button></div>' +
      '</div><div class="stamp yes">BİLİYORUM</div><div class="stamp no">BİLMİYORUM</div></div>';
    bindCard();
    buttons();
    // siradaki kartin gorselini onceden yukle
    if (Q[0]) preload(Q[0].id);
    if (Q[1]) preload(Q[1].id);
  }
  function buttons() {
    var f = $("btns"), h;
    h = '<button class="b no" data-act="no">✗ Bilmiyorum</button><button class="b yes" data-act="yes">✓ Biliyorum</button>';
    f.className = "";
    if (f.innerHTML !== h) f.innerHTML = h;
  }
  function hud() {
    if (!ses) return;
    $("bar").firstChild.style.width = Math.round(100 * ses.done / ses.total) + "%";
    $("count").textContent = ses.done + "/" + ses.total;
    var c = $("combo");
    c.textContent = ses.combo >= 3 ? "🔥" + ses.combo : "";
    c.classList.remove("pop"); void c.offsetWidth; if (ses.combo >= 3) c.classList.add("pop");
  }

  // ---------- Kaydirma ----------
  function bindCard() {
    var c = $("card"), sx = 0, sy = 0, dx = 0, down = false, moved = false;
    var yes = c.querySelector(".stamp.yes"), no = c.querySelector(".stamp.no");
    c.addEventListener("pointerdown", function (e) {
      if (e.target.closest("[data-act]") || busy) return;
      down = true; moved = false; sx = e.clientX; sy = e.clientY; dx = 0;
      c.style.transition = "none";
      try { c.setPointerCapture(e.pointerId); } catch (x) {}
    });
    c.addEventListener("pointermove", function (e) {
      if (!down) return;
      dx = e.clientX - sx;
      if (Math.abs(dx) > 6 || Math.abs(e.clientY - sy) > 6) moved = true;
      c.style.transform = "translateX(" + dx + "px) rotate(" + (dx / 18) + "deg)";
      var a = Math.min(1, Math.abs(dx) / 90);
      yes.style.opacity = dx > 0 && state !== "learn" ? a : 0;
      no.style.opacity = dx < 0 && state !== "learn" ? a : 0;
    });
    function end() {
      if (!down) return;
      down = false;
      yes.style.opacity = 0; no.style.opacity = 0;
      if (dx > 85) return know();
      if (dx < -85) return dontKnow();
      c.style.transition = "transform .18s"; c.style.transform = "";
      if (!moved) tapCard();
    }
    c.addEventListener("pointerup", end);
    c.addEventListener("pointercancel", function () { down = false; c.style.transform = ""; yes.style.opacity = 0; no.style.opacity = 0; });
  }

  // ---------- Ekranlar ----------
  function menu() {
    ses = null; cur = null; Q = []; token++;
    $("deck").innerHTML = ""; $("btns").innerHTML = "";
    $("bar").firstChild.style.width = "0"; $("count").textContent = ""; $("combo").textContent = "";
    var p = pools(), good = 0;
    p.ids.forEach(function (id) { if (WM[id].b >= 3 && !WM[id].k) good++; });
    var wait = p.wilt.length + p.due.length;
    showOv('<div class="logo">⚡</div><h1>Hızlı Kartlar</h1><p>Bildiğini geç, bilmediğini öğren. Her kart bir saniye.</p>' +
      '<button class="btn" data-act="start">Başla · ' + SIZE + ' kart<span class="sub">' +
      (wait ? Math.min(wait, SIZE - 4) + " tekrar + yeni kelimeler" : "Yeni kelimeler") + '</span></button>' +
      '<div class="panel"><div class="trio"><div><b>' + p.ids.length + '</b>görülen</div><div><b>' + good + '</b>iyi bilinen</div><div><b>' + wait + '</b>tekrar bekleyen</div></div>' +
      (S.streak ? '<p style="margin:8px 0 0;font-size:13px;text-align:center">🔥 ' + S.streak + ' günlük seri · toplam ' + S.total + ' kart</p>' : '') + '</div>' +
      '<div class="panel"><div class="p-title">Nasıl oynanır</div><ul class="how">' +
      '<li><b>Biliyorsan</b> sağa kaydır ya da ✓: kart hemen geçer.</li>' +
      '<li><b>Bilmiyorsan</b> sola kaydır ya da ✗: cevap bir an görünür, kart kendiliğinden geçer. Dokunursan hemen geçer.</li>' +
      '<li>Emin değilsen önce karta dokunup cevaba bak, sonra karar ver.</li>' +
      '<li>Bilemediğin kart birkaç kart sonra tekrar gelir. İyi bildiklerin günler sonra.</li>' +
      '<li>Kartın arkasında bir görsel çıkar: mümkünse Wikipedia fotoğrafı, değilse anlamı çağrıştıran bir emoji. Uymayanı tek dokunuşla kaldırabilirsin.</li>' +
      '<li>İlerleme diğer oyunlarla ortaktır.</li></ul></div>' +
      '<div class="row3"><button class="btn ghost small" data-act="sound">' + (S.sound ? "🔊 Ses açık" : "🔇 Ses kapalı") + '</button>' +
      '<button class="btn ghost small" data-act="img">' + (S.img ? "🖼️ Görsel açık" : "🖼️ Görsel kapalı") + '</button>' +
      '<a class="btn ghost small" href="../">🏠 Ana sayfa</a></div>');
  }

  function finish() {
    var t = today();
    if (S.last !== t) { S.streak = S.last === t - 1 ? S.streak + 1 : 1; S.last = t; }
    S.sessions++; if (ses.best > S.best) S.best = ses.best;
    save();
    var mins = Math.max(0.25, (Date.now() - ses.t0) / 60000), speed = Math.round(ses.n / mins);
    var acc = Math.round(100 * ses.first / Math.max(1, ses.total));
    var h = '<div class="logo">⚡</div><h2>Deste bitti</h2><div class="stat">' + acc + '%</div><p>ilk seferde bilinen · ' + ses.total + ' kart · dakikada ' + speed + ' kart<br>en uzun seri 🔥' + ses.best + ' · ' + S.streak + ' günlük seri</p>';
    if (ses.miss.length) {
      h += '<div class="panel"><div class="p-title">Bilemediklerin · yarın tekrar gelecek</div>';
      ses.miss.forEach(function (id) { var w = BYID[id]; h += '<div class="wrow"><span><b>' + esc(w.w) + '</b></span><em>' + esc(shortTr(w.t)) + '</em></div>'; });
      h += '</div>';
    }
    h += '<button class="btn" data-act="start">' + SIZE + ' kart daha</button><div class="row2"><button class="btn ghost small" data-act="menu">Menü</button><a class="btn ghost small" href="../">🏠 Ana sayfa</a></div>';
    ses = null; cur = null;
    $("deck").innerHTML = ""; $("btns").innerHTML = "";
    showOv(h);
  }

  function showOv(h) { var o = $("ov"); o.querySelector(".box").innerHTML = h; o.classList.remove("hidden"); o.querySelector(".box").scrollTop = 0; }
  function hideOv() { $("ov").classList.add("hidden"); }

  document.addEventListener("click", function (e) {
    var el = e.target.closest("[data-act]"); if (!el) return;
    var act = el.getAttribute("data-act");
    if (act === "start") startSession();
    else if (act === "menu") menu();
    else if (act === "yes") know();
    else if (act === "no") dontKnow();
    else if (act === "say") { var w = BYID[cur.id]; speak(w.b || w.w, true); }
    else if (act === "img") { S.img = !S.img; save(); el.textContent = S.img ? "🖼️ Görsel açık" : "🖼️ Görsel kapalı"; }
    else if (act === "nopic") {
      S.hide[cur.id] = 1; save();
      var pp = el.closest(".pic"), e = emo(cur.id);
      if (pp && e) pp.outerHTML = emoHTML(e);
      else { if (pp) pp.remove(); var bk = document.querySelector(".back"); if (bk) bk.classList.remove("has-pic"); }
    }
    else if (act === "sound") { S.sound = !S.sound; save(); el.textContent = S.sound ? "🔊 Ses açık" : "🔇 Ses kapalı"; }
  });
  $("x").addEventListener("click", function () { menu(); });
  window.addEventListener("keydown", function (e) {
    if (!ses || !cur) { if ((e.key === "Enter" || e.key === " ") && document.querySelector('[data-act="start"]')) { e.preventDefault(); startSession(); } return; }
    if (e.key === "ArrowRight") know();
    else if (e.key === "ArrowLeft") dontKnow();
    else if (e.key === " " || e.key === "Enter" || e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); tapCard(); }
  });

  // Test icin
  window.KK = { state: function () { return { state: state, cur: cur && { id: cur.id, dir: cur.dir, kind: cur.kind, shows: cur.shows, graded: cur.graded, wrong: cur.wrong }, left: Q.length, ses: ses && { total: ses.total, done: ses.done, n: ses.n, first: ses.first, combo: ses.combo, news: ses.news, miss: ses.miss.length } }; }, build: build };

  // ---------- Baslat ----------
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("../sw.js").catch(function () {});
  fetch("../words.json").then(function (r) { return r.json(); }).then(function (d) {
    WORDS = d.words; ORDER = d.order;
    WORDS.forEach(function (w) { BYID[w.i] = w; });
    menu();
    fetch("images.json").then(function (r) { return r.ok ? r.json() : {}; }).then(function (m) { IMG = m || {}; }).catch(function () {});
    fetch("emoji.json").then(function (r) { return r.ok ? r.json() : {}; }).then(function (m) { EMO = m || {}; }).catch(function () {});

  }).catch(function () { showOv("<h2>Kelimeler yüklenemedi</h2><p>İnternet bağlantını kontrol edip sayfayı yenile.</p>"); });
})();

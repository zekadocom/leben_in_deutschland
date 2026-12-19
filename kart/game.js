(function () {
  "use strict";

  // ---------- Veri ve kayit ----------
  // Kelime ilerlemesi ortak kayitta (store.js / LID); burada yalnizca oyuna ozel istatistik tutulur.
  var KEY = "lid-cards-v1", INT = [0, 1, 3, 7, 16, 35];
  // Bilinemeyen kelime kac kart sonra tekrar gelsin (iki adim dogru bilinince ertesi gune birakilir)
  var STEPS = [3, 12];
  var MAX_LEARN = 12;   // ayni anda "ogreniliyor" durumunda en fazla bu kadar kelime; fazlasi yeni kelimeyi bekletir
  // tekrar beklerken bile kartlarin bir kismi yeni kelime olur; tekrar yigini buyudukce bu pay kuculur
  function newShare(due) { return due < 30 ? 0.35 : due < 100 ? 0.2 : due < 200 ? 0.1 : 0.03; }
  // Cevaplar: 0 = bilmiyorum, 1 = biraz biliyorum, 2 = kesin biliyorum
  var WORDS = [], BYID = {}, ORDER = [];
  var S = load();
  var WM = window.LID ? LID.w : (S.w = S.w || {});
  if (S.img === undefined) S.img = true;
  S.hide = S.hide || {};
  S.learn = S.learn || {};   // ogrenilmekte olan kelimeler: { id: { step, at } }, "at" = S.cnt sayacina gore
  S.cnt = S.cnt || 0;        // simdiye kadar cevaplanan toplam kart (kart sirasi icin saat)
  S.recent = S.recent || [];
  var DAY_SHIFT = 0;         // yalnizca test/simulasyon icin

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
  function today() { return Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000) + DAY_SHIFT; }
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

  // ---------- Kesintisiz akis ----------
  // Plan yok: tempo senin. Her kartta "simdi en cok hangi kelimeye ihtiyac var" sorusuna gore secilir.
  // 1) ogrenilmekte olup sirasi gelenler  2) tekrar zamani gelenler (bilinemeyenler once)
  // 3) yeni kelimeler: tekrarlarin arasina serpistirilir; ayni anda cok kelime ogreniliyorsa beklerler
  // 4) yapacak bir sey kalmadiysa: en uzun suredir gorulmeyen, en zayif kelimelerle ek tekrar
  // "Kesin biliyorum" denen kelime (m=1) bir daha sorulmaz.
  function seenIds() { return Object.keys(WM).map(Number).filter(function (id) { return BYID[id]; }); }
  function activeIds() { return seenIds().filter(function (id) { return !WM[id].m; }); }
  function unseenIds() { return ORDER.filter(function (id) { return !WM[id] && BYID[id]; }); }
  function dueIds(ex) {
    var t = today();
    return activeIds().filter(function (id) { var r = WM[id]; return !S.learn[id] && !ex[id] && r.d <= t; })
      .sort(function (a, b) { var x = WM[a], y = WM[b]; return (y.k || 0) - (x.k || 0) || x.d - y.d || x.b - y.b; });
  }
  function newDay() {
    var t = today();
    if (S.day && S.day.d === t) return;
    if (S.day && S.day.n) { S.hist = S.hist || {}; S.hist[S.day.d] = S.day.nNew; } // tempo tahmini icin
    S.day = { d: t, n: 0, ok: 0, nNew: 0, nMast: 0 };
    Object.keys(S.learn).forEach(function (id) { S.learn[id].n = 1; }); // yeni gunde gosterim sayaci sifirlanir
  }
  function excl() { var e = {}; S.recent.forEach(function (id) { e[id] = 1; }); if (cur) e[cur.id] = 1; return e; }
  function mk(id, kind) {
    var r = WM[id], dir = r && !r.k && r.b >= 2 && kind !== "learn" && kind !== "new" && Math.random() < 0.35 ? "tr" : "de";
    return { id: id, dir: dir, kind: kind };
  }
  function counts() {
    var t = today(), c = { seen: 0, mast: 0, due: 0, learn: Object.keys(S.learn).length, strong: 0 };
    seenIds().forEach(function (id) { var r = WM[id]; c.seen++; if (r.m) c.mast++; else { if (r.b >= 3) c.strong++; if (r.d <= t && !S.learn[id]) c.due++; } });
    return c;
  }
  function randomNew() { var un = unseenIds(); return un.length ? un[Math.floor(Math.random() * un.length)] : null; }
  function pick() {
    newDay();
    var ex = excl(), c = S.cnt;
    var L = Object.keys(S.learn).map(Number).filter(function (id) { return BYID[id] && !ex[id]; })
      .sort(function (a, b) { return S.learn[a].at - S.learn[b].at; });
    if (L.length && S.learn[L[0]].at <= c) return mk(L[0], "learn");
    var due = dueIds(ex), canNew = Object.keys(S.learn).length < MAX_LEARN, nid;
    if (canNew && (!due.length || Math.random() < newShare(due.length)) && (nid = randomNew()) !== null) return mk(nid, "new");
    if (due.length) return mk(due[0], WM[due[0]].k ? "wilt" : "due");
    if (L.length) return mk(L[0], "learn"); // ogrenilenleri biraz erken getir
    if ((nid = randomNew()) !== null) return mk(nid, "new");
    var pool = activeIds().filter(function (id) { return !ex[id]; })
      .sort(function (a, b) { var x = WM[a], y = WM[b]; return ((x.s || 0) + (x.b || 0) * 2) - ((y.s || 0) + (y.b || 0) * 2); })
      .slice(0, 12);
    return pool.length ? mk(pool[Math.floor(Math.random() * pool.length)], "extra") : null;
  }

  // Bir kartin sonucunu ortak kayda yaz (g: 0 bilmiyorum, 1 biraz, 2 kesin). UI'dan ve simulasyondan cagrilir.
  function record(it, g) {
    var t = today(), id = it.id, r = WM[id], L = S.learn[id];
    S.cnt++; S.day.n++; S.total = (S.total || 0) + 1;
    if (g > 0) S.day.ok++;
    if (it.kind === "new") S.day.nNew++;
    it.prev = r ? JSON.parse(JSON.stringify(r)) : null; it.prevL = L ? JSON.parse(JSON.stringify(L)) : null;
    if (r && r.m && g < 2) { delete r.m; r.b = 2; r.d = t; } // yoklamada bilinemeyen "kesin" kelime geri doner
    if (g === 2) {
      // kesin biliyorum: emekliye ayir, bir daha sorma
      if (!(r && r.m)) S.day.nMast++;
      r = WM[id] = r || {};
      r.b = 5; r.k = 0; r.m = 1; r.d = t + 3650;
      delete S.learn[id];
    } else if (L) {
      if (g > 0) {
        L.step++; L.n = (L.n || 1) + 1;
        if (L.step >= STEPS.length) { delete S.learn[id]; r.b = Math.max(1, r.b || 1); r.k = 0; r.d = t + 1; }
        else L.at = S.cnt + STEPS[L.step];
      } else {
        // yanlista adim sifirlanmaz; ayni gun 3 kez gosterildiyse yarina birakilir (k=1 ile oncelikli gelir)
        L.n = (L.n || 1) + 1;
        if (L.n >= 3) { delete S.learn[id]; r.k = 1; r.b = 1; r.d = t + 1; }
        else L.at = S.cnt + STEPS[L.step];
      }
    } else if (g === 1) {
      if (!r) { r = WM[id] = { b: 1, d: t + 1, k: 0 }; S.learn[id] = { step: 1, at: S.cnt + STEPS[1] }; } // yeni + biraz: bir kez daha, sonra yarin
      else { r.b = (r.b || 0) >= 2 ? 2 : (r.b || 0) + 1; r.k = 0; r.d = t + INT[r.b]; }                  // biraz: en fazla 3 gunde bir sorulur
    } else {
      r = WM[id] = r || {};
      r.b = 1; r.k = 1; r.d = t;
      S.learn[id] = { step: 0, at: S.cnt + STEPS[0] };
    }
    r = WM[id]; r.s = t; delete r.n;
    S.recent.push(id); if (S.recent.length > 4) S.recent.shift();
  }
  // son "kesin" cevabini geri al
  function undoLast() {
    var it = S.lastMast; if (!it) return;
    var r = WM[it.id];
    if (it.prev) { WM[it.id] = it.prev; } else delete WM[it.id];
    if (it.prevL) S.learn[it.id] = it.prevL;
    if (S.day.nMast) S.day.nMast--;
    S.lastMast = null; save(); hud();
    hideUndo();
  }
  function unmaster(id) { var r = WM[id]; if (!r) return; delete r.m; r.b = 2; r.k = 0; r.d = today(); save(); }

  // ---------- Oturum ----------
  var cur = null, ses = null, state = "", token = 0, busy = false, undoT = 0;

  function startSession(check) {
    newDay();
    ses = { n: 0, ok: 0, combo: 0, best: 0, t0: Date.now(), miss: [], check: null };
    if (check) ses.check = shuffle(seenIds().filter(function (id) { return WM[id].m; })).slice(0, 20); // her kelime bir kez
    hideOv();
    hud();
    next();
  }

  function next() {
    token++; busy = false;
    if (!ses) return;
    if (ses.check) {
      // yoklama turu: kesin bilinenlerden rastgele 20 kart
      if (!ses.check.length) { var lost = ses.miss.length; menu(); return toast(lost ? lost + " kelime yeniden çalışılacak" : "Hepsini hatırladın 👏"); }
      cur = mk(ses.check.shift(), "check");
    } else cur = pick();
    if (!cur) return menu();
    state = "front";
    render();
    if (S.day.n && S.day.n % 50 === 0) toast("🔥 Bugün " + S.day.n + " kart");
  }

  function grade(g) {
    var it = cur;
    if (it.graded) return;
    it.graded = true;
    record(it, g);
    ses.n++;
    if (g > 0) {
      ses.ok++; ses.combo++; if (ses.combo > ses.best) ses.best = ses.combo;
      sOk(ses.combo + (g === 2 ? 4 : 0));
    } else {
      if (ses.miss.indexOf(it.id) < 0) ses.miss.push(it.id);
      ses.combo = 0;
      sNo(); buzz(40);
    }
    if (g === 2) { S.lastMast = { id: it.id, prev: it.prev, prevL: it.prevL }; showUndo(); }
    save();
    hud();
  }

  // ---------- Kullanici eylemleri ----------
  // Biraz / Kesin: kart cevrilmeden hemen gecer.
  // Bilmiyorum: cevaba zaten baktiysan hemen gecer; bakmadiysan cevap kisa bir an gorunur ve kendiliginden gecer.
  var LEARN_MS = 1500;
  function answer(g) {
    if (busy) return;
    if (state === "learn") return advance(g === 0 ? -1 : 1);
    if (g > 0) { grade(g); return advance(g === 2 ? 0 : 1); }
    if (state === "peek") { grade(0); return advance(-1); }
    grade(0); state = "learn"; flip();
    var c = document.querySelector(".card"); if (c) c.classList.add("timing");
    var tk = token;
    setTimeout(function () { if (tk === token && state === "learn") advance(-1); }, LEARN_MS);
  }
  function tapCard() {
    if (busy) return;
    if (state === "front") { state = "peek"; flip(); }
    else if (state === "peek") {
      // cevaba bakip tekrar dokununca kart geri doner; karar butonlarla verilir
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
    c.style.transform = dir === 0 ? "translateY(-130%) scale(.9)" : "translateX(" + (dir * 140) + "%) rotate(" + (dir * 18) + "deg)";
    c.style.opacity = "0";
    setTimeout(next, 200);
  }
  function flip() {
    var c = document.querySelector(".card");
    if (c && !c.classList.contains("flipped")) { c.classList.add("flipped"); var w = BYID[cur.id]; speak(w.b || w.w); }
  }
  function showUndo() {
    var u = $("undo"); u.classList.add("on");
    clearTimeout(undoT); undoT = setTimeout(hideUndo, 4000);
  }
  function hideUndo() { $("undo").classList.remove("on"); }
  var toastT = 0;
  function toast(t) { var e = $("toast"); e.textContent = t; e.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(function () { e.classList.remove("on"); }, 1800); }

  // ---------- Cizim ----------
  function hi(ex) {
    var i = ex[2] ? ex[0].indexOf(ex[2]) : -1;
    return i < 0 ? esc(ex[0]) : esc(ex[0].slice(0, i)) + "<b>" + esc(ex[2]) + "</b>" + esc(ex[0].slice(i + ex[2].length));
  }
  function render() {
    var it = cur, w = BYID[it.id], ex = w.x && w.x[0];
    var TAGS = { "new": ['new', 'Yeni'], learn: ['wilt', 'Öğreniliyor'], wilt: ['wilt', 'Bilemediğin'], due: ['', 'Tekrar'], extra: ['', 'Ek tekrar'], check: ['new', 'Yoklama'] };
    var tg = TAGS[it.kind] || TAGS.due, tag = '<span class="tag ' + tg[0] + '">' + tg[1] + '</span>';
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
      '<div class="face front">' + tag + '<span class="dir">' + (it.dir === "de" ? "DE → TR" : "TR → DE") + '</span>' + front + '<div class="hint">Dokun: çevir · ← bilmiyorum · → biraz · ↑ kesin</div></div>' +
      '<div class="face back' + (vis ? ' has-pic' : '') + '">' + tag + back + '<button class="say" data-act="say">🔊</button></div>' +
      '</div><div class="stamp yes">BİRAZ</div><div class="stamp no">BİLMİYORUM</div><div class="stamp up">KESİN</div></div>';
    bindCard();
    buttons();
    // siradaki kartin gorselini onceden yukle
  }
  function buttons() {
    var f = $("btns"), h;
    h = '<button class="b no" data-act="g0">✗<small>Bilmiyorum</small></button><button class="b mid" data-act="g1">≈<small>Biraz</small></button><button class="b yes" data-act="g2">✓<small>Kesin</small></button>';
    f.className = "";
    if (f.innerHTML !== h) f.innerHTML = h;
  }
  function hud() {
    if (!ses || !S.day) return;
    var c = counts();
    // ust cubuk: tum kelimeler icinde "kesin" ya da saglam bilinenlerin orani
    $("bar").firstChild.style.width = Math.round(100 * (c.mast + c.strong) / Math.max(1, ORDER.length)) + "%";
    $("count").textContent = S.day.n + " bugün";
    var cb = $("combo");
    cb.textContent = ses.combo >= 3 ? "🔥" + ses.combo : "";
    cb.classList.remove("pop"); void cb.offsetWidth; if (ses.combo >= 3) cb.classList.add("pop");
  }

  // ---------- Kaydirma ----------
  function bindCard() {
    var c = $("card"), sx = 0, sy = 0, dx = 0, dy = 0, down = false, moved = false;
    var yes = c.querySelector(".stamp.yes"), no = c.querySelector(".stamp.no"), up = c.querySelector(".stamp.up");
    function clear() { yes.style.opacity = 0; no.style.opacity = 0; up.style.opacity = 0; }
    c.addEventListener("pointerdown", function (e) {
      if (e.target.closest("[data-act]") || busy) return;
      down = true; moved = false; sx = e.clientX; sy = e.clientY; dx = 0; dy = 0;
      c.style.transition = "none";
      try { c.setPointerCapture(e.pointerId); } catch (x) {}
    });
    c.addEventListener("pointermove", function (e) {
      if (!down) return;
      dx = e.clientX - sx; dy = e.clientY - sy;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) moved = true;
      var vert = dy < 0 && -dy > Math.abs(dx);
      c.style.transform = vert ? "translateY(" + dy + "px)" : "translateX(" + dx + "px) rotate(" + (dx / 18) + "deg)";
      clear();
      if (state === "learn") return;
      if (vert) up.style.opacity = Math.min(1, -dy / 90);
      else if (dx > 0) yes.style.opacity = Math.min(1, dx / 90);
      else no.style.opacity = Math.min(1, -dx / 90);
    });
    function end() {
      if (!down) return;
      down = false; clear();
      if (dy < -85 && -dy > Math.abs(dx)) return answer(2);
      if (dx > 85) return answer(1);
      if (dx < -85) return answer(0);
      c.style.transition = "transform .18s"; c.style.transform = "";
      if (!moved) tapCard();
    }
    c.addEventListener("pointerup", end);
    c.addEventListener("pointercancel", function () { down = false; c.style.transform = ""; clear(); });
  }

  // ---------- Ekranlar ----------
  // son 7 gunun ortalamasina gore tempo tahmini
  function pace() {
    var h = S.hist || {}, t = today(), sum = 0, days = 0;
    for (var d = t - 7; d < t; d++) if (h[d] !== undefined) { sum += h[d]; days++; } // yalnizca tamamlanmis gunler
    return days ? sum / days : 0;
  }
  function menu() {
    ses = null; cur = null; token++;
    $("deck").innerHTML = ""; $("btns").innerHTML = ""; hideUndo();
    $("bar").firstChild.style.width = "0"; $("count").textContent = ""; $("combo").textContent = "";
    newDay(); save();
    var c = counts(), unseen = unseenIds().length, p = pace();
    var next = c.due + c.learn ? (c.due + c.learn) + " tekrar bekliyor, araya yeni kelimeler" : unseen ? "Yeni kelimeler" : "Ek tekrar";
    var paceLine = unseen ? (p >= 1 ? 'Son günlerde günde ~' + Math.round(p) + ' yeni kelime. Bu hızla kalan ' + unseen + ' kelime ~' + Math.ceil(unseen / p) + ' günde biter.' : 'Kalan ' + unseen + ' kelime. Ne kadar çok çalışırsan o kadar çok yeni kelime gelir.') : 'Tüm kelimeleri gördün; artık yalnızca tekrar.';
    showOv('<div class="logo">⚡</div><h1>Hızlı Kartlar</h1><p>Sürekli yeni kelime, bildiklerini pekiştirir. Tempo senin.</p>' +
      '<button class="btn" data-act="start">' + (S.day.n ? "Devam et" : "Başla") + '<span class="sub">' + next + '</span></button>' +
      '<div class="panel"><div class="trio"><div><b>' + c.mast + '</b>kesin biliyorum</div><div><b>' + (c.seen - c.mast) + '</b>çalışılıyor</div><div><b>' + unseen + '</b>görülmemiş</div></div>' +
      '<p style="margin:10px 0 0;font-size:13px;text-align:center">Bugün ' + S.day.n + ' kart · ' + S.day.nNew + ' yeni · ' + S.day.nMast + ' kesin' +
      (S.day.n ? ' · %' + Math.round(100 * S.day.ok / S.day.n) + ' bilinen' : '') + '</p>' +
      '<p style="margin:6px 0 0;font-size:13px;text-align:center">' + paceLine + '</p></div>' +
      '<div class="panel"><div class="p-title">Üç cevap</div><ul class="how">' +
      '<li><b>✗ Bilmiyorum</b> (sola): cevap bir an görünür; kelime 3 ve 12 kart sonra tekrar gelir, iki kez bilince ertesi gün.</li>' +
      '<li><b>≈ Biraz</b> (sağa): tanıdık ama emin değilsin. Sık sorulur: ertesi gün, sonra en fazla 3 günde bir.</li>' +
      '<li><b>✓ Kesin</b> (yukarı): bir daha sorulmaz. Yanlışlıkla bastıysan üstteki ↩ ile geri al.</li>' +
      '<li>Emin değilsen karta dokunup cevaba bak; tekrar dokunursan kart geri döner.</li>' +
      '<li>Yeni kelimeler tekrarların arasına serpiştirilir. Aynı anda 12\'den fazla kelime öğreniliyorsa yeni kelime biraz bekler.</li></ul></div>' +
      (c.mast ? '<div class="row2"><button class="btn ghost small" data-act="check">Kesin bildiklerimi yokla<span class="sub">20 kart</span></button><button class="btn ghost small" data-act="mastlist">Kesin bildiklerim<span class="sub">' + c.mast + ' kelime</span></button></div>' : '') +
      '<div class="row3"><button class="btn ghost small" data-act="sound">' + (S.sound ? "🔊 Ses açık" : "🔇 Ses kapalı") + '</button>' +
      '<button class="btn ghost small" data-act="img">' + (S.img ? "🖼️ Görsel açık" : "🖼️ Görsel kapalı") + '</button>' +
      '<a class="btn ghost small" href="../">🏠 Ana sayfa</a></div>');
  }

  function mastList() {
    var ids = seenIds().filter(function (id) { return WM[id].m; }).sort(function (a, b) { return (WM[b].s || 0) - (WM[a].s || 0); });
    var h = '<h2>Kesin bildiklerim</h2><p>' + ids.length + ' kelime bir daha sorulmuyor. Tekrar sorulmasını istediğine dokun.</p><div class="panel">';
    ids.slice(0, 400).forEach(function (id) { var w = BYID[id]; h += '<button class="wrow mrow" data-act="unmast" data-id="' + id + '"><span><b>' + esc(w.w) + '</b></span><em>' + esc(shortTr(w.t)) + '</em><i>↩</i></button>'; });
    h += '</div><button class="btn" data-act="menu">Geri</button>';
    showOv(h);
  }

  function showOv(h) { var o = $("ov"); o.querySelector(".box").innerHTML = h; o.classList.remove("hidden"); o.querySelector(".box").scrollTop = 0; }
  function hideOv() { $("ov").classList.add("hidden"); }

  document.addEventListener("click", function (e) {
    var el = e.target.closest("[data-act]"); if (!el) return;
    var act = el.getAttribute("data-act");
    if (act === "start") startSession();
    else if (act === "check") startSession(true);
    else if (act === "menu") menu();
    else if (act === "g0") answer(0);
    else if (act === "g1") answer(1);
    else if (act === "g2") answer(2);
    else if (act === "mastlist") mastList();
    else if (act === "unmast") { unmaster(+el.getAttribute("data-id")); el.remove(); }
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
  $("undo").addEventListener("click", undoLast);
  window.addEventListener("keydown", function (e) {
    if (!ses || !cur) { if ((e.key === "Enter" || e.key === " ") && document.querySelector('[data-act="start"]')) { e.preventDefault(); startSession(); } return; }
    if (e.key === "ArrowLeft" || e.key === "1") answer(0);
    else if (e.key === "ArrowRight" || e.key === "2") answer(1);
    else if (e.key === "ArrowUp" || e.key === "3") { e.preventDefault(); answer(2); }
    else if (e.key === " " || e.key === "Enter" || e.key === "ArrowDown") { e.preventDefault(); tapCard(); }
  });

  // Test icin
  window.KK = {
    state: function () { return { state: state, cur: cur && { id: cur.id, dir: cur.dir, kind: cur.kind }, day: S.day, learn: Object.keys(S.learn).length, counts: counts(), ses: ses && { n: ses.n, ok: ses.ok, combo: ses.combo } }; },
    // simulasyon: gunu kaydir, UI olmadan kart sec ve cevapla (fn 0/1/2 dondurur)
    shift: function (n) { DAY_SHIFT = n; },
    simCard: function (fn) { newDay(); var it = pick(); if (!it) return null; var g = fn(it, WM[it.id]); cur = it; record(it, g); cur = null; return { id: it.id, kind: it.kind, g: g }; },
    counts: function () { newDay(); return counts(); },
    raw: function () { return { S: S, WM: WM, today: today() }; }
  };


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

(function () {
  "use strict";

  // ---------- Veri ve kayit ----------
  // Kelime ilerlemesi ortak kayitta (store.js / LID); burada yalnizca oyuna ozel istatistik tutulur.
  var KEY = "lid-cards-v1", INT = [0, 1, 3, 7, 16, 35];
  // Bilinemeyen kelime kac kart sonra tekrar gelsin (iki adim dogru bilinince ertesi gune birakilir)
  var STEPS = [3, 12];
  var PLAN_DAYS = 60;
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
  // Deste yok: her kartta "simdi en cok hangi kelimeye ihtiyac var" sorusuna gore secilir.
  // 1) ogrenilmekte olup sirasi gelenler  2) tekrar zamani gelenler / bilinemeyenler
  // 3) gunluk kotadan yeni kelimeler (tekrarlarin arasina serpistirilir)
  // 4) hepsi bittiyse: en uzun suredir gorulmeyen, en zayif kelimelerle ek tekrar
  function seenIds() { return Object.keys(WM).map(Number).filter(function (id) { return BYID[id]; }); }
  function unseenIds() { return ORDER.filter(function (id) { return !WM[id] && BYID[id]; }); }
  function dueIds(excl) {
    var t = today();
    return seenIds().filter(function (id) { var r = WM[id]; return !S.learn[id] && !excl[id] && r.d <= t; })
      .sort(function (a, b) { var x = WM[a], y = WM[b]; return (y.k || 0) - (x.k || 0) || x.d - y.d || x.b - y.b; });
  }
  function planEnd() { if (!S.planEnd) S.planEnd = today() + PLAN_DAYS - 1; return S.planEnd; }
  function newDay() {
    var t = today();
    if (S.day && S.day.d === t) return;
    // son hafta pekistirmeye kalsin diye yeni kelimeler bitisten 7 gun once bitecek sekilde dagitilir
    var unseen = unseenIds().length, span = planEnd() - t + 1, left = Math.max(1, span > 14 ? span - 7 : span);
    var quota = Math.ceil(unseen / left), backlog = dueIds({}).length;
    if (backlog > 200) quota = Math.ceil(quota / 3); else if (backlog > 100) quota = Math.ceil(quota * 0.6);
    S.day = { d: t, quota: Math.min(quota, unseen), nNew: 0, n: 0, ok: 0, goal: false };
    Object.keys(S.learn).forEach(function (id) { S.learn[id].n = 1; }); // yeni gunde gosterim sayaci sifirlanir
  }
  function excl() { var e = {}; S.recent.forEach(function (id) { e[id] = 1; }); if (cur) e[cur.id] = 1; return e; }
  function mk(id, kind) {
    var r = WM[id], dir = r && !r.k && r.b >= 3 && kind !== "learn" && Math.random() < 0.4 ? "tr" : "de";
    return { id: id, dir: dir, kind: kind };
  }
  function remaining() {
    var ex = {}, due = dueIds(ex).length;
    return { due: due, learn: Object.keys(S.learn).length, fresh: Math.max(0, S.day.quota - S.day.nNew) };
  }
  function pick() {
    newDay();
    var ex = excl(), c = S.cnt;
    var L = Object.keys(S.learn).map(Number).filter(function (id) { return BYID[id] && !ex[id]; })
      .sort(function (a, b) { return S.learn[a].at - S.learn[b].at; });
    if (L.length && S.learn[L[0]].at <= c) return mk(L[0], "learn");
    var due = dueIds(ex), fresh = S.day.quota - S.day.nNew;
    if (fresh > 0 && (!due.length || Math.random() < fresh / (fresh + due.length))) {
      var un = unseenIds();
      if (un.length) return mk(un[Math.floor(Math.random() * un.length)], "new");
    }
    if (due.length) return mk(due[0], WM[due[0]].k ? "wilt" : "due");
    if (L.length) return mk(L[0], "learn"); // kotada is kalmadiysa ogrenilenleri biraz erken getir
    // gunun plani bitti: yarisi yeni kelime (plan oneden gitsin), yarisi ek tekrar
    var un0 = unseenIds();
    if (un0.length && Math.random() < 0.5) return mk(un0[Math.floor(Math.random() * un0.length)], "new");
    // ek tekrar: en uzun suredir gorulmeyen ve en zayif kelimeler
    var pool = seenIds().filter(function (id) { return !ex[id]; })
      .sort(function (a, b) { var x = WM[a], y = WM[b]; return ((x.s || 0) + (x.b || 0) * 2) - ((y.s || 0) + (y.b || 0) * 2); })
      .slice(0, 12);
    if (pool.length) return mk(pool[Math.floor(Math.random() * pool.length)], "extra");
    var un2 = unseenIds();
    return un2.length ? mk(un2[0], "new") : null;
  }

  // Bir kartin sonucunu ortak kayda yaz. UI'dan ve simulasyondan cagrilir.
  function record(it, know) {
    var t = today(), id = it.id, r = WM[id], L = S.learn[id];
    S.cnt++; S.day.n++; S.total++;
    if (know) S.day.ok++;
    if (it.kind === "new") S.day.nNew++;
    if (L) {
      if (know) {
        L.step++; L.n = (L.n || 1) + 1;
        if (L.step >= STEPS.length) { delete S.learn[id]; r.b = Math.max(1, r.b || 1); r.k = 0; r.d = t + 1; }
        else L.at = S.cnt + STEPS[L.step];
      } else {
        // yanlista adim sifirlanmaz; ayni gun 3 kez gosterildiyse yarina birakilir (k=1 ile oncelikli gelir)
        L.n = (L.n || 1) + 1;
        if (L.n >= 3) { delete S.learn[id]; r.k = 1; r.b = 1; r.d = t + 1; }
        else L.at = S.cnt + STEPS[L.step];
      }
    } else if (know) {
      if (!r) r = WM[id] = { b: 2, d: t + INT[2], k: 0 };       // ilk gorusten bilinen yeni kelime: 3 gun sonra
      else if (it.kind === "extra") { r.k = 0; }                 // ek tekrar takvimi bozmaz
      else { r.b = Math.min(5, (r.b || 0) + 1); r.k = 0; r.d = t + INT[r.b]; }
    } else {
      r = WM[id] = r || {};
      r.b = 1; r.k = 1; r.d = t;
      S.learn[id] = { step: 0, at: S.cnt + STEPS[0] };
    }
    r = WM[id]; r.s = t; delete r.n;
    S.recent.push(id); if (S.recent.length > 4) S.recent.shift();
  }

  // ---------- Oturum ----------
  var cur = null, ses = null, state = "", token = 0, busy = false;

  function startSession() {
    newDay();
    ses = { n: 0, ok: 0, combo: 0, best: 0, t0: Date.now(), miss: [] };
    hideOv();
    hud();
    next();
  }

  function next() {
    token++; busy = false;
    if (!ses) return;
    // gunluk hedef ilk kez tamamlandiysa kisa bir kutlama goster, sonra ek tekrarla devam
    var rm = remaining();
    if (!S.day.goal && S.day.n > 0 && rm.due === 0 && rm.fresh === 0 && !Object.keys(S.learn).some(function (id) { return S.learn[id].at <= S.cnt; })) {
      S.day.goal = true; save();
      return goalScreen();
    }
    cur = pick();
    if (!cur) return menu();
    state = "front";
    render();
  }

  function grade(know) {
    var it = cur;
    if (it.graded) return;
    it.graded = true;
    record(it, know);
    ses.n++;
    if (know) {
      ses.ok++; ses.combo++; if (ses.combo > ses.best) ses.best = ses.combo;
      sOk(ses.combo);
    } else {
      if (ses.miss.indexOf(it.id) < 0) ses.miss.push(it.id);
      ses.combo = 0;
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
    var TAGS = { "new": ['new', 'Yeni'], learn: ['wilt', 'Öğreniliyor'], wilt: ['wilt', 'Bilemediğin'], due: ['', 'Tekrar'], extra: ['', 'Ek tekrar'] };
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
      '<div class="face front">' + tag + '<span class="dir">' + (it.dir === "de" ? "DE → TR" : "TR → DE") + '</span>' + front + '<div class="hint">Dokun: çevir · Sağa: biliyorum · Sola: bilmiyorum</div></div>' +
      '<div class="face back' + (vis ? ' has-pic' : '') + '">' + tag + back + '<button class="say" data-act="say">🔊</button></div>' +
      '</div><div class="stamp yes">BİLİYORUM</div><div class="stamp no">BİLMİYORUM</div></div>';
    bindCard();
    buttons();
    // siradaki kartin gorselini onceden yukle
  }
  function buttons() {
    var f = $("btns"), h;
    h = '<button class="b no" data-act="no">✗ Bilmiyorum</button><button class="b yes" data-act="yes">✓ Biliyorum</button>';
    f.className = "";
    if (f.innerHTML !== h) f.innerHTML = h;
  }
  function hud() {
    if (!ses || !S.day) return;
    var rm = remaining(), left = rm.due + rm.fresh + rm.learn, done = S.day.n;
    $("bar").firstChild.style.width = (S.day.goal ? 100 : Math.round(100 * done / Math.max(1, done + left))) + "%";
    $("count").textContent = S.day.goal ? "✓ ek tekrar" : left + " kaldı";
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
  function fmtDay(d) {
    var dt = new Date((d - DAY_SHIFT) * 86400000);
    return dt.getUTCDate() + " " + ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"][dt.getUTCMonth()];
  }
  function menu() {
    ses = null; cur = null; token++;
    $("deck").innerHTML = ""; $("btns").innerHTML = "";
    $("bar").firstChild.style.width = "0"; $("count").textContent = ""; $("combo").textContent = "";
    newDay(); save();
    var ids = seenIds(), good = 0, t = today();
    ids.forEach(function (id) { if (WM[id].b >= 3 && !WM[id].k) good++; });
    var rm = remaining(), unseen = unseenIds().length, end = planEnd(), daysLeft = Math.max(0, end - t + 1);
    var todayLine = S.day.goal ? "plan tamam · ek tekrar" : (rm.due + rm.learn) + " tekrar + " + rm.fresh + " yeni kelime";
    showOv('<div class="logo">⚡</div><h1>Hızlı Kartlar</h1><p>Tüm kelimeler tek akışta. Bildiğin seyrek, bilmediğin sık gelir.</p>' +
      '<button class="btn" data-act="start">' + (S.day.n ? "Devam et" : "Başla") + '<span class="sub">Bugün: ' + todayLine + '</span></button>' +
      '<div class="panel"><div class="trio"><div><b>' + ids.length + '</b>görülen</div><div><b>' + good + '</b>iyi bilinen</div><div><b>' + unseen + '</b>görülmemiş</div></div>' +
      '<p style="margin:10px 0 0;font-size:13px;text-align:center">Bugün ' + S.day.n + ' kart' + (S.day.n ? ' · %' + Math.round(100 * S.day.ok / S.day.n) + ' doğru' : '') +
      (S.streak ? ' · 🔥 ' + S.streak + ' gün' : '') + '</p></div>' +
      '<div class="panel"><div class="p-title">Plan</div><p style="margin:0;font-size:14px;color:var(--ink)">' +
      (unseen ? 'Kalan ' + unseen + ' kelime. Bugün ' + S.day.quota + ' yeni kelime. Yeni kelimelerin bitişi: ' + fmtDay(Math.max(t, end - 7)) + ', sonrası bir hafta pekiştirme. Plan sonu: ' + fmtDay(end) + '.' : 'Tüm kelimeleri gördün. Artık yalnızca tekrar.') +
      '</p><div class="row3" style="margin-top:4px">' +
      [30, 60, 90].map(function (n) { return '<button class="btn ghost small" data-act="plan" data-n="' + n + '">' + n + ' gün</button>'; }).join('') +
      '</div><p style="margin:6px 0 0;font-size:12px">Bitişi bugünden itibaren yeniden ayarlar. Tekrar birikirse yeni kelime azalır; günün planı bitince devam edersen fazladan yeni kelime de gelir.</p></div>' +
      '<div class="panel"><div class="p-title">Nasıl çalışır</div><ul class="how">' +
      '<li><b>Biliyorsan</b> sağa kaydır ya da ✓. <b>Bilmiyorsan</b> sola ya da ✗: cevap bir an görünür.</li>' +
      '<li>Emin değilsen karta dokun, cevaba bak; tekrar dokunursan kart geri döner.</li>' +
      '<li>Bilemediğin kelime 3 kart sonra, sonra 12 kart sonra tekrar gelir; iki kez bilince ertesi güne kalır.</li>' +
      '<li>Bildiklerin 1, 3, 7, 16, 35 gün arayla geri gelir. Günün planı bitince en uzun süredir görmediğin kelimelerle devam eder.</li>' +
      '<li>Kartın arkasında fotoğraf ya da emoji çıkar. İlerleme diğer oyunlarla ortaktır.</li></ul></div>' +
      '<div class="row3"><button class="btn ghost small" data-act="sound">' + (S.sound ? "🔊 Ses açık" : "🔇 Ses kapalı") + '</button>' +
      '<button class="btn ghost small" data-act="img">' + (S.img ? "🖼️ Görsel açık" : "🖼️ Görsel kapalı") + '</button>' +
      '<a class="btn ghost small" href="../">🏠 Ana sayfa</a></div>');
  }

  function goalScreen() {
    var t = today();
    if (S.last !== t) { S.streak = S.last === t - 1 ? (S.streak || 0) + 1 : 1; S.last = t; }
    S.sessions = (S.sessions || 0) + 1; if (ses && ses.best > (S.best || 0)) S.best = ses.best;
    save();
    $("deck").innerHTML = ""; $("btns").innerHTML = "";
    var h = '<div class="logo">🎉</div><h2>Bugünkü plan tamam</h2><div class="stat">' + S.day.n + '</div><p>kart · %' + Math.round(100 * S.day.ok / Math.max(1, S.day.n)) + ' doğru · ' + S.day.nNew + ' yeni kelime · 🔥 ' + S.streak + ' gün</p>';
    if (ses && ses.miss.length) {
      h += '<div class="panel"><div class="p-title">Bugün zorlandıkların</div>';
      ses.miss.slice(-12).forEach(function (id) { var w = BYID[id]; h += '<div class="wrow"><span><b>' + esc(w.w) + '</b></span><em>' + esc(shortTr(w.t)) + '</em></div>'; });
      h += '</div>';
    }
    h += '<button class="btn" data-act="go">Ek tekrarla devam et<span class="sub">En uzun süredir görmediğin kelimeler</span></button><div class="row2"><button class="btn ghost small" data-act="menu">Menü</button><a class="btn ghost small" href="../">🏠 Ana sayfa</a></div>';
    showOv(h);
  }

  function showOv(h) { var o = $("ov"); o.querySelector(".box").innerHTML = h; o.classList.remove("hidden"); o.querySelector(".box").scrollTop = 0; }
  function hideOv() { $("ov").classList.add("hidden"); }

  document.addEventListener("click", function (e) {
    var el = e.target.closest("[data-act]"); if (!el) return;
    var act = el.getAttribute("data-act");
    if (act === "start") startSession();
    else if (act === "go") { hideOv(); next(); }
    else if (act === "plan") { S.planEnd = today() + (+el.getAttribute("data-n")) - 1; S.day = null; newDay(); save(); menu(); }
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
  window.KK = {
    state: function () { return { state: state, cur: cur && { id: cur.id, dir: cur.dir, kind: cur.kind }, day: S.day, learn: Object.keys(S.learn).length, rem: S.day && remaining(), ses: ses && { n: ses.n, ok: ses.ok, combo: ses.combo } }; },
    // simulasyon: gunu kaydir, UI olmadan kart sec ve cevapla
    shift: function (n) { DAY_SHIFT = n; },
    simCard: function (fn) { newDay(); var it = pick(); if (!it) return null; var k = fn(it, WM[it.id]); cur = it; record(it, k); cur = null; return { id: it.id, kind: it.kind, know: k }; },
    remaining: function () { newDay(); return remaining(); },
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

// Ortak kelime ilerlemesi: dort oyun da ayni kaydi okur ve yazar.
// Her kelime icin { b: seviye 0-5, d: bir sonraki tekrar gunu, k: 1 ise bilinemedi }.
(function () {
  "use strict";
  var KEY = "lid-words-v1";
  function read(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  var st = read(KEY);
  if (!st || typeof st.w !== "object" || !st.w) {
    // Ilk acilis: oyunlarin ayri tuttugu eski kayitlari birlestir.
    st = { w: {} };
    ["lid-game-v1", "lid-dungeon-v1", "lid-space-v1", "lid-garden-v1"].forEach(function (k) {
      var o = read(k);
      if (!o || !o.w) return;
      Object.keys(o.w).forEach(function (id) {
        var r = o.w[id], cur = st.w[id];
        if (!r || r.n) return;
        if (!cur) { st.w[id] = { b: r.b || 0, d: r.d || 0, k: r.k ? 1 : 0 }; return; }
        if (r.k || cur.k) { cur.k = 1; cur.b = Math.min(cur.b, r.b || 0); cur.d = Math.min(cur.d, r.d || 0); }
        else if ((r.b || 0) > cur.b) { cur.b = r.b; cur.d = r.d || 0; }
      });
    });
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {}
  }
  window.LID = {
    w: st.w,
    save: function () { try { localStorage.setItem(KEY, JSON.stringify({ w: this.w })); } catch (e) {} },
    reset: function () { var w = this.w; Object.keys(w).forEach(function (id) { delete w[id]; }); this.save(); }
  };
})();

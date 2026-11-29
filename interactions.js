/* KEYSTONE interactions — restrained industrial control room.
   Removed: meteors, 3D tilt/glare, magnetic buttons, number ticker.
   Kept: scroll reveal. Respects prefers-reduced-motion. */
(function () {
  "use strict";
  var reduce = window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ── Scroll reveal ──────────────────────────────────────── */
  function reveal() {
    var sel = ".section, .operations, .twin-section, .demo-band, " +
      ".company-block, .field-cards, .field-card, .about-card";
    var els = document.querySelectorAll(sel);
    els.forEach(function (el) {
      el.classList.add("g-reveal");
      observeOnce(el, function () { el.classList.add("g-in"); });
    });
  }

  function observeOnce(el, cb) {
    if (reduce || !("IntersectionObserver" in window)) { cb(); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { cb(); io.unobserve(en.target); }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -8% 0px" });
    io.observe(el);
  }

  function init() { reveal(); }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else { init(); }
})();

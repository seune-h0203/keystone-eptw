/* KEYSTONE interactions v2 — cinematic industrial control room */
(function () {
  "use strict";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ── IntersectionObserver helper ─────────────────────── */
  function observeOnce(el, cb, opts) {
    if (!el) return;
    if (reduce || !("IntersectionObserver" in window)) { cb(); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { cb(); io.unobserve(en.target); }
      });
    }, Object.assign({ threshold: 0.1, rootMargin: "0px 0px -6% 0px" }, opts || {}));
    io.observe(el);
  }

  /* ── Scroll reveal ──────────────────────────────────── */
  function setupReveal() {
    var sels = [
      ".section", ".operations", ".twin-section", ".demo-band",
      ".field-cards", ".solutions-section", ".ab", ".overview-bar"
    ];
    document.querySelectorAll(sels.join(",")).forEach(function (el) {
      if (el.classList.contains("g-reveal")) return;
      el.classList.add("g-reveal");
      observeOnce(el, function () { el.classList.add("g-in"); });
    });
  }

  /* ── Staggered card grids ─────────────────────────── */
  function setupStagger() {
    var grids = [
      ".field-grid", ".solution-grid",
      ".ab-values-grid", ".ab-contact-grid", ".flow-steps"
    ];
    document.querySelectorAll(grids.join(",")).forEach(function (grid) {
      grid.classList.add("g-stagger-grid");
      Array.from(grid.children).forEach(function (card, i) {
        card.style.setProperty("--si", i);
        card.classList.add("g-stagger-item");
      });
      observeOnce(grid, function () { grid.classList.add("g-in"); }, { threshold: 0.08 });
    });

    // Feature point list items
    document.querySelectorAll(".feature-points").forEach(function (ul) {
      Array.from(ul.children).forEach(function (li, i) {
        li.classList.add("g-feat-item");
        li.style.setProperty("--fi", i);
      });
      observeOnce(ul, function () { ul.classList.add("g-in"); }, { threshold: 0.2 });
    });

    // ab-* sections
    document.querySelectorAll(".ab-ceo-inner, .ab-brand-layout").forEach(function (el) {
      el.classList.add("g-reveal");
      observeOnce(el, function () { el.classList.add("g-in"); });
    });
  }

  /* ── Animated number counter ─────────────────────── */
  function animCount(el, target, duration) {
    if (reduce) { el.textContent = target; return; }
    var start = performance.now();
    function step(now) {
      var p = Math.min((now - start) / duration, 1);
      var ease = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(ease * target);
      if (p < 1) requestAnimationFrame(step);
      else el.textContent = target;
    }
    requestAnimationFrame(step);
  }

  function setupCounters() {
    document.querySelectorAll(
      ".rail-stat b, .overview-inner b, [data-count]"
    ).forEach(function (el) {
      var target = parseInt(el.dataset.count || el.textContent, 10);
      if (isNaN(target) || target === 0) return;
      el.textContent = "0";
      observeOnce(el, function () { animCount(el, target, 1400); }, { threshold: 0.5 });
    });
  }

  /* ── Typewriter on hero sub ─────────────────────── */
  function setupTypewriter() {
    var el = document.querySelector(".hero-sub");
    if (!el || reduce) return;
    var text = el.textContent.trim();
    el.textContent = "";
    el.style.opacity = "1";
    el.style.borderRight = "2px solid rgba(56,169,142,0.7)";
    var i = 0;
    function type() {
      if (i < text.length) {
        el.textContent += text[i++];
        setTimeout(type, 42);
      } else {
        setTimeout(function () { el.style.borderRight = ""; }, 600);
      }
    }
    setTimeout(type, 2000);
  }

  /* ── 3D card tilt ───────────────────────────────── */
  function setupTilt() {
    if (reduce) return;
    var TILT_MAX = 5;
    function applyTilt(card, e) {
      var r = card.getBoundingClientRect();
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      var dx = (e.clientX - cx) / (r.width / 2);
      var dy = (e.clientY - cy) / (r.height / 2);
      card.style.transform =
        "perspective(700px) rotateY(" + (dx * TILT_MAX) + "deg) rotateX(" + (-dy * TILT_MAX) + "deg) translateZ(8px)";
    }
    document.querySelectorAll(".field-card, .solution-card").forEach(function (card) {
      card.addEventListener("mousemove", function (e) { applyTilt(card, e); });
      card.addEventListener("mouseleave", function () { card.style.transform = ""; });
    });
  }

  /* ── Command panel entrance ─────────────────────── */
  function setupCommandEntrance() {
    var shell = document.querySelector(".command-shell");
    if (!shell) return;
    shell.classList.add("g-reveal");
    observeOnce(shell, function () {
      shell.classList.add("g-in", "g-cmd-entered");
    }, { threshold: 0.15 });
  }

  /* ── Scan line always on ────────────────────────── */
  function setupScanLine() {
    document.querySelectorAll(".scan-line").forEach(function (el) {
      el.style.display = "block";
    });
  }

  /* ── Incident items stagger ─────────────────────── */
  function setupIncidentStagger() {
    var list = document.querySelector(".incident-list");
    if (!list) return;
    Array.from(list.children).forEach(function (item, i) {
      item.classList.add("g-incident-item");
      item.style.setProperty("--ii", i);
    });
    observeOnce(list, function () { list.classList.add("g-in"); }, { threshold: 0.4 });
  }

  /* ── Hero signal card entrance ──────────────────── */
  function setupHeroSignal() {
    var sig = document.querySelector(".hero-signal");
    if (!sig || reduce) return;
    sig.style.opacity = "0";
    sig.style.transform = "translateY(20px)";
    setTimeout(function () {
      sig.style.transition = "opacity 0.7s ease, transform 0.7s ease";
      sig.style.opacity = "";
      sig.style.transform = "";
    }, 2400);
  }

  /* ── Twin iframe glow on scroll ─────────────────── */
  function setupTwinGlow() {
    var twin = document.querySelector(".twin-preview-v2");
    if (!twin) return;
    observeOnce(twin, function () {
      twin.classList.add("g-twin-active");
    }, { threshold: 0.3 });
  }

  /* ── Eyebrow labels animated underline ──────────── */
  function setupEyebrows() {
    if (reduce) return;
    document.querySelectorAll(".eyebrow").forEach(function (el) {
      el.classList.add("g-eyebrow");
      observeOnce(el, function () { el.classList.add("g-in"); }, { threshold: 0.5 });
    });
  }

  /* ── Init ───────────────────────────────────────── */
  function init() {
    setupReveal();
    setupStagger();
    setupCounters();
    setupTypewriter();
    setupTilt();
    setupCommandEntrance();
    setupScanLine();
    setupIncidentStagger();
    setupHeroSignal();
    setupTwinGlow();
    setupEyebrows();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else { init(); }
})();

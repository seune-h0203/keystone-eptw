/* KEYSTONE story layer — headline, image and chapter transitions for the landing page */
(function () {
  "use strict";
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function onEnter(el, cb, threshold) {
    if (!("IntersectionObserver" in window)) { cb(); return; }
    var io = new IntersectionObserver(function (es) {
      if (es[0].isIntersecting) { io.disconnect(); cb(); }
    }, { threshold: threshold || 0.25 });
    io.observe(el);
  }

  /* hero title: letter by letter */
  function heroTitle() {
    var h = document.getElementById("hero-title");
    if (!h || reduce) return;
    var text = h.textContent.trim();
    h.setAttribute("aria-label", text);
    h.textContent = "";
    text.split("").forEach(function (c, i) {
      var s = document.createElement("span");
      s.className = "st-char";
      s.setAttribute("aria-hidden", "true");
      s.style.setProperty("--i", i);
      s.textContent = c;
      h.appendChild(s);
    });
  }

  /* section headlines: each line rises out of a mask */
  function headlines() {
    if (reduce) return;
    $$("main section h2").forEach(function (h) {
      var lines = h.innerHTML.split(/<br\s*\/?>/i);
      h.innerHTML = lines.map(function (l, i) {
        return '<span class="st-line"><span style="--i:' + i + '">' + l.trim() + "</span></span>";
      }).join(" ");
      h.classList.add("st-head");
      onEnter(h, function () { h.classList.add("st-in"); }, 0.4);
    });
    $$("main section h2 ~ p, .ab p").forEach(function (p) {
      p.classList.add("st-copy");
      onEnter(p, function () { p.classList.add("st-in"); }, 0.2);
    });
  }

  /* photos: curtain reveal, then a slow scroll parallax */
  var parallax = [];
  function photos() {
    if (reduce) return;
    $$(".field-card-img, .ab img").forEach(function (el) {
      if (el.tagName === "IMG" && /logo/.test(el.getAttribute("src"))) return;
      var frame = el.tagName === "IMG" ? el : el.querySelector("img");
      if (!frame) return;
      el.classList.add("st-photo");
      onEnter(el.parentElement, function () { el.classList.add("st-in"); }, 0.2);
      if (el !== frame) parallax.push({ box: el, img: frame });
    });
  }

  /* chapters: progress bar, side rail, next-chapter button and a title wipe */
  function chapters() {
    var defs = [
      [".hero", "처음"], [".field-cards", "적용 현장"], [".operations", "실시간 대조"],
      ["#workflow", "재허가 흐름"], ["#digital-twin", "디지털 트윈"], ["#emap", "e-MAP · 열화상"],
      [".demo-band", "데모"], ["#about", "회사소개"]
    ];
    var list = defs.map(function (d) { return { el: document.querySelector(d[0]), name: d[1] }; })
      .filter(function (c) { return c.el && c.el.offsetHeight > 0; });
    if (list.length < 2) return;

    var bar = document.createElement("div");
    bar.className = "st-progress";
    bar.setAttribute("aria-hidden", "true");
    bar.innerHTML = "<i></i>";

    var rail = document.createElement("nav");
    rail.className = "st-rail";
    rail.setAttribute("aria-label", "챕터 이동");

    var next = document.createElement("button");
    next.type = "button";
    next.className = "st-next";
    next.innerHTML = '<span><small></small><b></b></span><i aria-hidden="true"></i>';

    var wipe = document.createElement("div");
    wipe.className = "st-wipe";
    wipe.setAttribute("aria-hidden", "true");
    wipe.innerHTML = "<b></b>";

    function headerH() { var h = document.querySelector(".header"); return h ? h.offsetHeight : 0; }
    function jump(i) {
      var target = list[i];
      function go(behavior) {
        var y = i === 0 ? 0 : target.el.getBoundingClientRect().top + scrollY - headerH();
        scrollTo({ top: y, behavior: behavior });
      }
      if (reduce) { go("instant"); return; }
      wipe.querySelector("b").textContent = target.name;
      wipe.classList.remove("go");
      void wipe.offsetWidth;
      wipe.classList.add("go");
      /* the page moves while the curtain covers it */
      setTimeout(function () { go("instant"); }, 430);
    }

    list.forEach(function (c, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.innerHTML = "<span></span><i></i>";
      b.querySelector("span").textContent = c.name;
      b.setAttribute("aria-label", c.name + " 챕터로 이동");
      b.addEventListener("click", function () { jump(i); });
      rail.appendChild(b);
      c.dot = b;
    });

    var current = -1;
    next.addEventListener("click", function () { jump(current >= list.length - 1 ? 0 : current + 1); });
    document.body.appendChild(bar);
    document.body.appendChild(rail);
    document.body.appendChild(next);
    document.body.appendChild(wipe);

    var queued = false;
    function update() {
      queued = false;
      var max = document.documentElement.scrollHeight - innerHeight;
      var p = max > 0 ? Math.min(scrollY / max, 1) : 0;
      bar.firstChild.style.transform = "scaleX(" + p + ")";
      next.style.setProperty("--p", p);

      var line = innerHeight * 0.45, idx = 0;
      list.forEach(function (c, i) { if (c.el.getBoundingClientRect().top <= line) idx = i; });
      if (p > 0.995) idx = list.length - 1;
      if (idx !== current) {
        current = idx;
        list.forEach(function (c, i) {
          c.dot.classList.toggle("on", i === idx);
          if (i === idx) c.dot.setAttribute("aria-current", "step"); else c.dot.removeAttribute("aria-current");
        });
        var last = idx === list.length - 1;
        next.querySelector("small").textContent = last ? "맨 위로" : "다음 챕터";
        next.querySelector("b").textContent = last ? "처음" : list[idx + 1].name;
        next.classList.toggle("up", last);
        next.classList.remove("swap");
        void next.offsetWidth;
        next.classList.add("swap");
        if (idx > 0) list[idx].el.classList.add("st-chapter-in");
      }
      parallax.forEach(function (o) {
        var r = o.box.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight) return;
        var k = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
        o.img.style.translate = "0 " + (k * -22).toFixed(1) + "px";
      });
      var hero = list[0].el;
      if (!reduce && scrollY < hero.offsetHeight) hero.style.setProperty("--sy", scrollY);
    }
    function queue() { if (!queued) { queued = true; requestAnimationFrame(update); } }
    addEventListener("scroll", queue, { passive: true });
    addEventListener("resize", queue);
    list.forEach(function (c) { c.el.classList.add("st-chapter"); });
    update();
  }

  function init() { heroTitle(); headlines(); photos(); chapters(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();

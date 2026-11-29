/* KEYSTONE — Thermal IR camera overlay for the digital twin.
   Additive: toggles a CSS overlay on #viewport, does not touch the
   Three.js scene or app.bundle.js. Simulates hotspot detection. */
(function () {
  "use strict";
  var reduce = window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function boot() {
    var btn = document.getElementById("thermalToggle");
    var viewport = document.getElementById("viewport");
    var layer = document.getElementById("thermalLayer");
    var spotsEl = document.getElementById("thermalSpots");
    var clockEl = document.getElementById("thermalClock");
    var alertEl = document.getElementById("thermalAlert");
    var alertTitle = document.getElementById("thermalAlertTitle");
    var alertDesc = document.getElementById("thermalAlertDesc");
    if (!btn || !viewport || !spotsEl) return;

    /* Simulated IR hotspots, positioned over the 3D orbit view (% of canvas).
       base = resting surface temp, drift = how much it wanders. */
    /* positions aligned to the live 3D-label coordinates (viewport %),
       nudged down ~5% so the marker sits on the equipment body, not the tag */
    var SPOTS = [
      { id: "STACK-01", x: 44, y: 31, base: 96, drift: 10, zone: "굴뚝 배기" },
      { id: "V-203", x: 46, y: 36, base: 74, drift: 14, zone: "공정 용기" },
      { id: "E-401", x: 33, y: 43, base: 63, drift: 11, zone: "열교환기" },
      { id: "TK-105", x: 56, y: 53, base: 48, drift: 8, zone: "저장 탱크" },
      { id: "TK-104", x: 60, y: 61, base: 31, drift: 4, zone: "저장 탱크" },
      { id: "TK-101", x: 57, y: 73, base: 26, drift: 3, zone: "저장 탱크" }
    ];
    var WARN = 70, CRIT = 90;   /* °C thresholds */
    var nodes = [];

    SPOTS.forEach(function (s) {
      var el = document.createElement("div");
      el.className = "thermal-spot";
      el.style.left = s.x + "%";
      el.style.top = s.y + "%";
      el.innerHTML = '<span class="ring"></span><span class="lbl"></span>';
      spotsEl.appendChild(el);
      nodes.push({ cfg: s, el: el, lbl: el.querySelector(".lbl"), temp: s.base });
    });

    function level(t) { return t >= CRIT ? "crit" : t >= WARN ? "warn" : "ok"; }

    var on = false, timer = null, clockTimer = null, lastAlert = 0;

    function tick() {
      var now = Date.now();
      var hottest = null;
      nodes.forEach(function (n) {
        var wobble = Math.sin(now / 1400 + n.cfg.x) * n.cfg.drift;
        n.temp = Math.round(n.cfg.base + wobble + (Math.random() * 3 - 1.5));
        var lv = level(n.temp);
        n.el.className = "thermal-spot " + lv;
        n.lbl.textContent = n.cfg.id + " · " + n.temp + "°C";
        if (!hottest || n.temp > hottest.temp) hottest = n;
      });
      /* critical alert banner, throttled */
      if (hottest && hottest.temp >= CRIT && now - lastAlert > 4000) {
        lastAlert = now;
        if (alertTitle) alertTitle.textContent = "고온 감지 · " + hottest.temp + "°C";
        if (alertDesc) alertDesc.textContent =
          hottest.cfg.id + " (" + hottest.cfg.zone + ") 표면 온도 임계 초과";
        if (alertEl) alertEl.hidden = false;
      } else if (hottest && hottest.temp < WARN && alertEl) {
        alertEl.hidden = true;
      }
    }

    function clock() {
      if (!clockEl) return;
      var d = new Date();
      var p = function (n) { return String(n).padStart(2, "0"); };
      clockEl.textContent = p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
    }

    function enable() {
      on = true;
      viewport.classList.add("thermal-on");
      btn.setAttribute("aria-pressed", "true");
      tick(); clock();
      if (!reduce) {
        timer = setInterval(tick, 900);
        clockTimer = setInterval(clock, 1000);
      }
    }
    function disable() {
      on = false;
      viewport.classList.remove("thermal-on");
      btn.setAttribute("aria-pressed", "false");
      if (alertEl) alertEl.hidden = true;
      clearInterval(timer); clearInterval(clockTimer);
    }

    btn.addEventListener("click", function () { on ? disable() : enable(); });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else { boot(); }
})();

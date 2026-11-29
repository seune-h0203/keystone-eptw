/* KEYSTONE — LWIR thermal imaging mode for the process-unit CAD model.
   Swaps every CAD mesh to a radiometric shader (jet palette) driven by
   equipment heat sources placed at the model's real coordinates. */
(function () {
  "use strict";

  function boot() {
    var P = window.__PU;
    if (!P || boot.done) return;
    boot.done = true;

    var THREE = P.THREE, scene = P.scene, camera = P.camera, renderer = P.renderer;
    var M = P.M, state = P.state, canvas = renderer.domElement;
    var params = new URLSearchParams(location.search);
    var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    var mode = params.get("mode") || "visible";
    var T_MIN = 20, T_SPAN = 280, WARN = 110, CRIT = 150;

    /* ── emissivity-weighted resting heat per CAD material ───────── */
    var BASE = new Map([
      [M.accent, 0.80], [M.pipe2, 0.62], [M.pipe, 0.44], [M.steel, 0.30],
      [M.light, 0.34], [M.dark, 0.26], [M.frame, 0.20], [M.floor, 0.16],
      [M.concrete, 0.02], [M.glass, 0.22]
    ]);
    if (P.flame) BASE.set(P.flame.material, 1.05);

    /* ── heat sources at real equipment coordinates ───────────────── */
    var SPOTS = [
      { id: "F-201", name: "가열로", p: [10, 22, 5], r: 20, h: 0.62 },
      { id: "R-201", name: "반응기", p: [54, 34, 2], r: 16, h: 0.30 },
      { id: "C-104", name: "증류탑 리보일러", p: [-8, 10, 5], r: 10, h: 0.26 },
      { id: "R-301", name: "반응기", p: [3, 24, 77], r: 14, h: 0.28 },
      { id: "R-401", name: "반응기", p: [-6, 24, 136], r: 14, h: 0.24 },
      { id: "UTILITY-BOILER", name: "보일러", p: [92, 30, 198], r: 24, h: 0.44 },
      { id: "FLARE-501", name: "플레어 스택", p: [188, 130, 175], r: 14, h: 0.62 },
      { id: "P-407", name: "원심 펌프 베어링", p: [29, 5.2, -7], r: 6, h: 0.1, anomaly: "pump", base: 0.26 },
      { id: "V-303", name: "분리 용기 플랜지", p: [47, 4.5, -18], r: 4.5, h: 0.1, anomaly: "flange", base: 0.30 }
    ];
    SPOTS.forEach(function (s) { s.v = new THREE.Vector3(s.p[0], s.p[1], s.p[2]); s.screen = new THREE.Vector3(); });
    var N = SPOTS.length;

    var shared = {
      uTime: { value: 0 },
      uCam: { value: new THREE.Vector3() },
      uSpots: { value: SPOTS.map(function (s) { return new THREE.Vector4(s.p[0], s.p[1], s.p[2], s.r); }) },
      uHeat: { value: SPOTS.map(function (s) { return s.h; }) },
      uAlarm: { value: (CRIT - T_MIN) / T_SPAN }
    };

    var VERT = [
      "varying vec3 vW; varying vec3 vN;",
      "void main(){",
      "  vec4 w = modelMatrix * vec4(position, 1.0);",
      "  vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);",
      "  gl_Position = projectionMatrix * viewMatrix * w;",
      "}"
    ].join("\n");

    var FRAG = [
      "precision highp float;",
      "#define N " + N,
      "uniform float uBase; uniform float uTime; uniform vec3 uCam; uniform float uAlarm;",
      "uniform vec4 uSpots[N]; uniform float uHeat[N];",
      "varying vec3 vW; varying vec3 vN;",
      "vec3 jet(float t){ t = clamp(t, 0.0, 1.0);",
      "  return clamp(vec3(1.5 - abs(4.0*t - 3.0), 1.5 - abs(4.0*t - 2.0), 1.5 - abs(4.0*t - 1.0)), 0.0, 1.0); }",
      "float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }",
      "void main(){",
      "  float h = uBase;",
      "  for (int i = 0; i < N; i++) { vec3 d = vW - uSpots[i].xyz; float r = uSpots[i].w; h += uHeat[i] * exp(-dot(d, d) / (r * r)); }",
      "  vec3 V = normalize(uCam - vW);",
      "  float rim = pow(1.0 - abs(dot(normalize(vN), V)), 2.2);",
      "  h += rim * 0.16 * (0.35 + uBase);",
      "  h -= max(dot(normalize(vN), vec3(0.0, -1.0, 0.0)), 0.0) * 0.05;",
      "  h += (hash(floor(vW * 1.3) + floor(uTime * 9.0)) - 0.5) * 0.022;",
      "  vec3 c = jet(h);",
      "  if (h > uAlarm && uBase < 0.6) { float pulse = 0.5 + 0.5 * sin(uTime * 7.0); c = mix(c, vec3(1.0, 0.96, 0.85), 0.35 + 0.4 * pulse); }",
      "  gl_FragColor = vec4(c, 1.0);",
      "}"
    ].join("\n");

    var cache = new Map();
    function thermalFor(orig) {
      var m = cache.get(orig);
      if (m) return m;
      var base = BASE.has(orig) ? BASE.get(orig) : 0.12;
      m = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, side: orig.side,
        uniforms: {
          uBase: { value: base }, uTime: shared.uTime, uCam: shared.uCam,
          uSpots: shared.uSpots, uHeat: shared.uHeat, uAlarm: shared.uAlarm
        }
      });
      m.userData.base = base;
      cache.set(orig, m);
      return m;
    }

    var meshes = [];
    scene.traverse(function (o) { if (o.isMesh) { o.userData.vis = o.material; o.userData.ir = thermalFor(o.material); meshes.push(o); } });

    var visBg = scene.background, visFog = scene.fog, irBg = new THREE.Color(0x000060);
    var irOn = null;
    function setIR(on) {
      if (irOn === on) return;
      irOn = on;
      for (var i = 0; i < meshes.length; i++) meshes[i].material = on ? meshes[i].userData.ir : meshes[i].userData.vis;
      scene.background = on ? irBg : visBg;
      scene.fog = on ? null : visFog;
      if (P.grid) P.grid.visible = !on;
    }

    /* ── radiometry: same model as the shader, evaluated on the CPU ── */
    function heatAt(v, base) {
      var h = base;
      for (var i = 0; i < N; i++) {
        var s = SPOTS[i], dx = v.x - s.p[0], dy = v.y - s.p[1], dz = v.z - s.p[2];
        h += shared.uHeat.value[i] * Math.exp(-(dx * dx + dy * dy + dz * dz) / (s.r * s.r));
      }
      return h;
    }
    function toC(h) { return T_MIN + Math.min(h, 1) * T_SPAN; }
    function level(t) { return t >= CRIT ? "crit" : t >= WARN ? "warn" : "ok"; }

    /* ── overlay DOM ─────────────────────────────────────────────── */
    var viewer = document.querySelector(".viewer");
    var ui = document.createElement("div");
    ui.className = "ir-ui";
    ui.innerHTML =
      '<div class="ir-modes" role="group" aria-label="영상 모드">' +
        '<button data-ir="visible">가시광</button><button data-ir="thermal">열화상 IR</button><button data-ir="split">분할 비교</button>' +
      '</div>' +
      '<div class="ir-fx"><i class="ir-grain"></i><i class="ir-vignette"></i><i class="ir-sweep"></i>' +
        '<b class="ir-corner tl"></b><b class="ir-corner tr"></b><b class="ir-corner bl"></b><b class="ir-corner br"></b></div>' +
      '<div class="ir-hud">' +
        '<div class="ir-hud-row"><span class="ir-rec"></span><b>THERMAL · LWIR 7.5–14 μm</b></div>' +
        '<div class="ir-hud-row dim"><span>ε 0.95</span><span>대기 18.4°C</span><span>RH 62%</span><span id="irClock">--:--:--</span></div>' +
      '</div>' +
      '<div class="ir-scale" aria-hidden="true"><span>300°C</span><i></i><span>20°C</span>' +
        '<em style="top:20%">244</em><em style="top:40%">188</em><em style="top:60%">132</em><em style="top:80%">76</em></div>' +
      '<div class="ir-spots"></div>' +
      '<div class="ir-probe" aria-hidden="true"><i></i><span class="ir-probe-t">--.-°C</span><small class="ir-probe-n"></small></div>' +
      '<div class="ir-stats">' +
        '<div><small>MAX</small><b id="irMax">--</b><em id="irMaxId"></em></div>' +
        '<div><small>MIN</small><b id="irMin">--</b><em>지면</em></div>' +
        '<div><small>경보</small><b id="irAlarmN">0</b><em>임계 ' + CRIT + '°C</em></div>' +
      '</div>' +
      '<div class="ir-alarm" id="irAlarm" hidden><span class="ir-alarm-dot"></span><div><b id="irAlarmT"></b><small id="irAlarmD"></small></div></div>' +
      '<div class="ir-divider"><span class="ir-tag l">VISIBLE</span><span class="ir-handle"><i></i></span><span class="ir-tag r">THERMAL IR</span></div>';
    viewer.appendChild(ui);

    var spotsEl = ui.querySelector(".ir-spots");
    SPOTS.forEach(function (s) {
      var el = document.createElement("div");
      el.className = "ir-spot";
      el.innerHTML = '<span class="ir-box"></span><span class="ir-lbl"><b></b><em></em></span>';
      spotsEl.appendChild(el);
      s.el = el; s.lb = el.querySelector("b"); s.le = el.querySelector("em");
      s.lb.textContent = s.id;
    });

    var probe = ui.querySelector(".ir-probe"), probeT = ui.querySelector(".ir-probe-t"), probeN = ui.querySelector(".ir-probe-n");
    var divider = ui.querySelector(".ir-divider");
    var $ = function (id) { return document.getElementById(id); };

    /* ── modes ───────────────────────────────────────────────────── */
    var split = 0.5, splitAnim = null;
    function setMode(m) {
      mode = m;
      viewer.dataset.ir = m;
      ui.querySelectorAll("[data-ir]").forEach(function (b) {
        var on = b.dataset.ir === m;
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", on);
      });
      if (m === "visible") { setIR(false); window.__puRender = null; }
      else if (m === "thermal") { setIR(true); window.__puRender = null; }
      else {
        window.__puRender = renderSplit;
        if (!reduce) { split = 1; splitAnim = performance.now(); }
      }
    }
    ui.querySelectorAll("[data-ir]").forEach(function (b) {
      b.addEventListener("click", function () { setMode(b.dataset.ir); });
    });

    var size = new THREE.Vector2();
    function renderSplit() {
      renderer.getSize(size);
      var w = size.x, h = size.y, sx = Math.round(w * split);
      renderer.setScissorTest(true);
      setIR(false);
      renderer.setScissor(0, 0, sx, h);
      renderer.render(scene, camera);
      setIR(true);
      renderer.shadowMap.autoUpdate = false;
      renderer.setScissor(sx, 0, w - sx, h);
      renderer.render(scene, camera);
      renderer.shadowMap.autoUpdate = true;
      renderer.setScissorTest(false);
    }

    /* divider drag */
    var dragging = false;
    divider.addEventListener("pointerdown", function (e) { dragging = true; divider.setPointerCapture(e.pointerId); splitAnim = null; e.stopPropagation(); });
    divider.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      var r = viewer.getBoundingClientRect();
      split = Math.min(0.94, Math.max(0.06, (e.clientX - r.left) / r.width));
    });
    divider.addEventListener("pointerup", function () { dragging = false; });

    /* ── spot meter: raycast the hovered surface ─────────────────── */
    var ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), hover = null, probeQueued = false;
    viewer.addEventListener("pointermove", function (e) {
      var r = viewer.getBoundingClientRect();
      hover = { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
      probeQueued = true;
    });
    viewer.addEventListener("pointerleave", function () { hover = null; probe.classList.remove("on"); });

    function updateProbe() {
      if (!probeQueued || !hover) return;
      probeQueued = false;
      var inIR = mode === "thermal" || (mode === "split" && hover.x > hover.w * split);
      if (!inIR) { probe.classList.remove("on"); return; }
      mouse.set(hover.x / hover.w * 2 - 1, -(hover.y / hover.h) * 2 + 1);
      ray.setFromCamera(mouse, camera);
      var hit = ray.intersectObjects(meshes, false)[0];
      probe.style.transform = "translate(" + hover.x + "px," + hover.y + "px)";
      probe.classList.add("on");
      if (!hit) { probeT.textContent = "—"; probeN.textContent = "배경"; probe.className = "ir-probe on"; return; }
      var base = hit.object.userData.ir.userData.base;
      var t = toC(heatAt(hit.point, base));
      probeT.textContent = t.toFixed(1) + "°C";
      var root = hit.object.userData.root;
      probeN.textContent = root ? root.userData.name : "구조물";
      probe.className = "ir-probe on " + level(t);
    }

    /* ── idle auto-orbit ─────────────────────────────────────────── */
    var lastInput = performance.now();
    ["pointerdown", "wheel"].forEach(function (ev) { canvas.addEventListener(ev, function () { lastInput = performance.now(); }, { passive: true }); });

    /* ── per-frame update ────────────────────────────────────────── */
    var t0 = performance.now(), lastTick = 0, lastMsg = 0, lastFrame = t0, alarmShown = "";
    function frame() {
      var now = performance.now(), t = (now - t0) / 1000, dt = Math.min(now - lastFrame, 50);
      lastFrame = now;
      shared.uTime.value = t;
      shared.uCam.value.copy(camera.position);

      /* anomalies: bearing heat climbs and relaxes in a slow cycle; flange drifts */
      SPOTS.forEach(function (s, i) {
        if (s.anomaly === "pump") shared.uHeat.value[i] = 0.06 + 0.36 * Math.pow(0.5 + 0.5 * Math.sin(t * 0.32 - 1.2), 1.6);
        else if (s.anomaly === "flange") shared.uHeat.value[i] = 0.10 + 0.16 * (0.5 + 0.5 * Math.sin(t * 0.21 + 2.0));
        else shared.uHeat.value[i] = s.h * (1 + 0.04 * Math.sin(t * 0.8 + i));
      });

      if (!reduce && state.mode === "iso" && !state.drag && now - lastInput > 3500) {
        state.yaw += 0.00009 * dt;
        P.updateCamera();
      }

      if (splitAnim) {
        var k = Math.min((now - splitAnim) / 1700, 1), e = 1 - Math.pow(1 - k, 3);
        split = 1 - 0.5 * e;
        if (k >= 1) splitAnim = null;
      }

      var irVisible = mode !== "visible";
      ui.classList.toggle("ir-active", irVisible);
      if (mode === "split") {
        divider.style.left = (split * 100) + "%";
        viewer.style.setProperty("--split", (split * 100) + "%");
      }

      /* project hotspot markers each frame */
      var vw = viewer.clientWidth, vh = viewer.clientHeight;
      SPOTS.forEach(function (s) {
        s.screen.copy(s.v).project(camera);
        var x = (s.screen.x * 0.5 + 0.5) * vw, y = (-s.screen.y * 0.5 + 0.5) * vh;
        var show = irVisible && s.screen.z < 1 && x > 0 && x < vw && y > 0 && y < vh && (mode !== "split" || x > vw * split);
        s.el.style.display = show ? "block" : "none";
        if (show) s.el.style.transform = "translate(" + x + "px," + y + "px)";
      });

      updateProbe();

      if (now - lastTick > 450) {
        lastTick = now;
        var max = null, alarms = [];
        SPOTS.forEach(function (s) {
          s.temp = toC(heatAt(s.v, s.base != null ? s.base : 0.3));
          s.level = level(s.temp);
          s.le.textContent = s.temp.toFixed(1) + "°C";
          s.el.className = "ir-spot " + s.level + (s.anomaly ? " anomaly" : "") + (s.anomaly || s.temp >= 200 ? " labeled" : "");
          if (s.anomaly && s.level === "crit") alarms.push(s);
          if (!s.anomaly && (!max || s.temp > max.temp)) max = s;
        });
        $("irMax").textContent = max.temp.toFixed(1) + "°C";
        $("irMaxId").textContent = max.id;
        $("irMin").textContent = toC(0.02).toFixed(1) + "°C";
        $("irAlarmN").textContent = alarms.length;
        var a = alarms[0], al = $("irAlarm");
        if (a && irVisible) {
          al.hidden = false;
          $("irAlarmT").textContent = a.id + " " + a.name + " 과열 · " + a.temp.toFixed(1) + "°C";
          $("irAlarmD").textContent = "인접 화기작업 PTW-2026-0001 일시 중지 권고 — 최종 판단은 안전관리자";
          if (alarmShown !== a.id) { al.classList.remove("pop"); void al.offsetWidth; al.classList.add("pop"); alarmShown = a.id; }
        } else { al.hidden = true; alarmShown = ""; }

        if (now - lastMsg > 900 && window.parent !== window) {
          lastMsg = now;
          window.parent.postMessage({
            source: "keystone-thermal",
            mode: mode,
            max: { id: max.id, name: max.name, temp: +max.temp.toFixed(1) },
            spots: SPOTS.map(function (s) { return { id: s.id, name: s.name, temp: +s.temp.toFixed(1), level: s.level, anomaly: !!s.anomaly }; })
          }, location.origin);
        }
      }
    }
    window.__puFrame = frame;

    var clockEl = $("irClock");
    function clock() {
      var d = new Date(), p = function (n) { return String(n).padStart(2, "0"); };
      clockEl.textContent = p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
    }
    clock(); setInterval(clock, 1000);

    window.addEventListener("message", function (e) {
      if (e.origin !== location.origin || !e.data || e.data.source !== "keystone-host") return;
      if (e.data.mode) setMode(e.data.mode);
    });

    setMode(["visible", "thermal", "split"].indexOf(mode) >= 0 ? mode : "visible");
  }

  if (window.__PU) boot();
  else window.addEventListener("pu-ready", boot);
})();

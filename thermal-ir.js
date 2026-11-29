/* KEYSTONE — CAD view engine shared by the 3D models.
   Every view is rendered from the same CAD scene so 3D, plan drawing,
   aerial and thermal IR always line up:
     visible · thermal · split (visible|IR) · plan (drawing) · aerial
   Each model supplies window.IR_CONFIG (root, orbitMode, topMode, base,
   planKinds, plan, spots, permits, workers, drawing, alarmDesc). */
(function () {
  "use strict";

  function boot() {
    var P = window.__PU, cfg = window.IR_CONFIG;
    if (!P || !cfg || boot.done) return;
    boot.done = true;

    var THREE = P.THREE, scene = P.scene, camera = P.camera, renderer = P.renderer;
    var M = P.M, state = P.state, canvas = renderer.domElement;
    var V3 = THREE.Vector3;
    var params = new URLSearchParams(location.search);
    var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    var showUI = params.get("ui") !== "0";
    var T_MIN = 20, T_SPAN = 280, WARN = 110, CRIT = 150;
    var GY = cfg.groundY || 1, UNIT = cfg.unitM || 1;
    var LABEL = { visible: "3D", thermal: "열화상", split: "분할 비교", plan: "평면도", aerial: "항공", cam: "작업자 CAM" };
    var MODES = (cfg.modes || ["visible", "thermal", "split", "plan", "aerial"]).slice();
    var hasCams = !!(cfg.cameras && window.KSWorkerCams);
    if (hasCams) MODES.push("cam");
    var TOP = { plan: true, aerial: true };
    var FIXED = { plan: true, aerial: true, cam: true };
    var IR = { thermal: true, split: true };
    var mode = MODES.indexOf(params.get("mode")) >= 0 ? params.get("mode") : "visible";

    var BASE = new Map(cfg.base(M, P));
    var KIND = new Map(cfg.planKinds ? cfg.planKinds(M) : []);
    var SPOTS = cfg.spots || [];
    SPOTS.forEach(function (s) { s.v = new V3(s.p[0], s.p[1], s.p[2]); s.screen = new V3(); });
    var N = Math.max(SPOTS.length, 1);

    /* ── shaders ─────────────────────────────────────────────────── */
    var shared = {
      uTime: { value: 0 },
      uCam: { value: new V3() },
      uSpots: { value: SPOTS.map(function (s) { return new THREE.Vector4(s.p[0], s.p[1], s.p[2], s.r); }) },
      uHeat: { value: SPOTS.map(function (s) { return s.h; }) },
      uAlarm: { value: (CRIT - T_MIN) / T_SPAN }
    };
    if (!SPOTS.length) { shared.uSpots.value = [new THREE.Vector4(0, -999, 0, 1)]; shared.uHeat.value = [0]; }

    var VERT = [
      "varying vec3 vW; varying vec3 vN;",
      "void main(){",
      "  vec4 w = modelMatrix * vec4(position, 1.0);",
      "  vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);",
      "  gl_Position = projectionMatrix * viewMatrix * w;",
      "}"
    ].join("\n");

    var IR_FRAG = [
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

    var PLAN_FRAG = [
      "precision highp float;",
      "uniform float uKind; uniform float uMaxH;",
      "varying vec3 vW; varying vec3 vN;",
      "float gridLine(vec2 p, float s){ vec2 q = p / s; vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q); return 1.0 - min(min(g.x, g.y), 1.0); }",
      "void main(){",
      "  vec3 bg = vec3(0.027, 0.10, 0.18);",
      "  if (uKind > 1.5) {",
      "    float hatch = step(0.82, fract((vW.x + vW.z) / 7.0));",
      "    gl_FragColor = vec4(mix(vec3(0.02, 0.07, 0.13), vec3(0.10, 0.30, 0.46), hatch * 0.7), 1.0); return; }",
      "  if (uKind > 0.5) {",
      "    vec3 c = bg + gridLine(vW.xz, 10.0) * vec3(0.03, 0.08, 0.12) + gridLine(vW.xz, 50.0) * vec3(0.07, 0.17, 0.24);",
      "    gl_FragColor = vec4(c, 1.0); return; }",
      "  float up = max(dot(normalize(vN), vec3(0.0, 1.0, 0.0)), 0.0);",
      "  float hgt = clamp(vW.y / uMaxH, 0.0, 1.0);",
      "  vec3 c = mix(vec3(0.05, 0.16, 0.27), vec3(0.13, 0.36, 0.54), hgt) * (0.55 + 0.45 * up);",
      "  gl_FragColor = vec4(c, 1.0);",
      "}"
    ].join("\n");

    var EDGE_FRAG = [
      "precision highp float;",
      "uniform float uReveal; uniform vec2 uC;",
      "varying vec3 vW;",
      "void main(){",
      "  float d = length(vW.xz - uC);",
      "  float a = 1.0 - smoothstep(uReveal - 4.0, uReveal, d);",
      "  if (a <= 0.0) discard;",
      "  float front = smoothstep(uReveal - 34.0, uReveal, d) * a;",
      "  vec3 c = mix(vec3(0.58, 0.86, 1.0), vec3(1.0, 1.0, 1.0), front);",
      "  gl_FragColor = vec4(c, 0.72 * a + 0.28 * front);",
      "}"
    ].join("\n");

    var irCache = new Map(), planCache = new Map();
    function irFor(orig) {
      var m = irCache.get(orig);
      if (m) return m;
      var base = BASE.has(orig) ? BASE.get(orig) : 0.12;
      m = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: IR_FRAG, side: orig.side,
        uniforms: { uBase: { value: base }, uTime: shared.uTime, uCam: shared.uCam, uSpots: shared.uSpots, uHeat: shared.uHeat, uAlarm: shared.uAlarm }
      });
      m.userData.base = base;
      irCache.set(orig, m);
      return m;
    }
    var uMaxH = { value: (cfg.plan && cfg.plan.maxH) || 100 };
    function planFor(orig) {
      var m = planCache.get(orig);
      if (m) return m;
      m = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: PLAN_FRAG, side: orig.side,
        polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
        uniforms: { uKind: { value: KIND.get(orig) || 0 }, uMaxH: uMaxH }
      });
      planCache.set(orig, m);
      return m;
    }

    var camLayer = document.createElement("div");
    camLayer.className = "cam-layer";
    var crew = hasCams ? window.KSWorkerCams({ THREE: THREE, scene: scene, cfg: cfg, ui: camLayer, reduce: reduce }) : null;
    var HUMAN_HEAT = 0.2;

    var meshes = [];
    scene.traverse(function (o) {
      if (!o.isMesh || o.userData.noSwap) return;
      if (o.userData.dynamic) BASE.set(o.material, HUMAN_HEAT);
      o.userData.vis = o.material; o.userData.ir = irFor(o.material); o.userData.plan = planFor(o.material);
      meshes.push(o);
    });

    /* ── drawing edges, extracted once from the CAD meshes ───────── */
    var edges = null, edgeMat = null, edgeMax = 1;
    function buildEdges() {
      var cache = new Map(), arr = [], v = new V3(), cx = cfg.plan.cx, cz = cfg.plan.cz;
      meshes.forEach(function (m) {
        if (KIND.get(m.userData.vis) || m.userData.dynamic) return;
        var e = cache.get(m.geometry);
        if (!e) { e = new THREE.EdgesGeometry(m.geometry, 28); cache.set(m.geometry, e); }
        m.updateWorldMatrix(true, false);
        var a = e.attributes.position;
        for (var i = 0; i < a.count; i++) {
          v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld);
          arr.push(v.x, v.y, v.z);
          var d = Math.hypot(v.x - cx, v.z - cz);
          if (d > edgeMax) edgeMax = d;
        }
      });
      cache.forEach(function (e) { e.dispose(); });
      var geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
      edgeMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { uReveal: { value: 0 }, uC: { value: new THREE.Vector2(cx, cz) } },
        vertexShader: "varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }",
        fragmentShader: EDGE_FRAG
      });
      edges = new THREE.LineSegments(geo, edgeMat);
      edges.frustumCulled = false; edges.renderOrder = 2; edges.visible = false;
      scene.add(edges);
    }

    var visBg = scene.background, visFog = scene.fog;
    var irBg = new THREE.Color(0x000060), planBg = new THREE.Color(0x071a2e);
    var matMode = null;
    function setMats(m) {
      if (matMode === m) return;
      matMode = m;
      for (var i = 0; i < meshes.length; i++) meshes[i].material = meshes[i].userData[m];
      scene.background = m === "ir" ? irBg : m === "plan" ? planBg : visBg;
      scene.fog = m === "vis" ? visFog : null;
      if (P.grid) P.grid.visible = m === "vis";
      if (edges) edges.visible = m === "plan";
    }

    /* ── radiometry on the CPU (same model as the shader) ────────── */
    function heatAt(v, base) {
      var h = base;
      for (var i = 0; i < SPOTS.length; i++) {
        var s = SPOTS[i], dx = v.x - s.p[0], dy = v.y - s.p[1], dz = v.z - s.p[2];
        h += shared.uHeat.value[i] * Math.exp(-(dx * dx + dy * dy + dz * dz) / (s.r * s.r));
      }
      return h;
    }
    function toC(h) { return T_MIN + Math.min(h, 1) * T_SPAN; }
    function level(t) { return t >= CRIT ? "crit" : t >= WARN ? "warn" : "ok"; }

    /* ── overlay DOM ─────────────────────────────────────────────── */
    var viewer = document.querySelector(cfg.root);
    viewer.classList.add("ir-root");
    var dwg = cfg.drawing || {};
    var today = new Date().toISOString().slice(0, 10);
    var ui = document.createElement("div");
    ui.className = "ir-ui";
    ui.innerHTML =
      (showUI ? '<div class="ir-modes" role="group" aria-label="화면 모드">' +
        MODES.map(function (m) { return '<button data-ir="' + m + '">' + LABEL[m] + "</button>"; }).join("") + "</div>" : "") +
      '<svg class="cad-svg" aria-hidden="true"></svg>' +
      '<div class="cad-nodes"></div>' +
      '<div class="cad-north" aria-hidden="true"><svg viewBox="0 0 40 52"><path d="M20 4 L31 36 L20 29 L9 36 Z"/><text x="20" y="50">N</text></svg></div>' +
      '<div class="cad-scale" aria-hidden="true"><i></i><span>50 m</span></div>' +
      '<div class="cad-title" aria-hidden="true">' +
        '<div class="cad-title-main"><small>DRAWING</small><b>' + (dwg.title || "배치 평면도") + '</b></div>' +
        '<div class="cad-title-row"><span>DWG No.<b>' + (dwg.no || "KS-A101") + '</b></span><span>SCALE<b>' + (dwg.scale || "1:1000") + '</b></span><span>REV<b>03</b></span><span>DATE<b>' + today + '</b></span></div>' +
        '<div class="cad-title-row"><span>KEYSTONE e-PTW</span><span>CAD 모델 자동 생성 · 허가 구역 연동</span></div>' +
      "</div>" +
      '<div class="cad-aerial-tag" aria-hidden="true">AERIAL · ' + (dwg.site || "PLANT") + "</div>" +
      '<div class="ir-fx"><i class="ir-grain"></i><i class="ir-vignette"></i><i class="ir-sweep"></i>' +
        '<b class="ir-corner tl"></b><b class="ir-corner tr"></b><b class="ir-corner bl"></b><b class="ir-corner br"></b></div>' +
      '<div class="ir-hud">' +
        '<div class="ir-hud-row"><span class="ir-rec"></span><b>THERMAL · LWIR 7.5–14 μm</b></div>' +
        '<div class="ir-hud-row dim"><span>ε 0.95</span><span>대기 18.4°C</span><span>RH 62%</span><span class="irClock">--:--:--</span></div>' +
      "</div>" +
      '<div class="ir-scale" aria-hidden="true"><span>300°C</span><i></i><span>20°C</span>' +
        '<em style="top:20%">244</em><em style="top:40%">188</em><em style="top:60%">132</em><em style="top:80%">76</em></div>' +
      '<div class="ir-spots"></div>' +
      '<div class="ir-probe" aria-hidden="true"><i></i><span class="ir-probe-t">--.-°C</span><small class="ir-probe-n"></small></div>' +
      '<div class="ir-stats">' +
        '<div><small>MAX</small><b data-k="max">--</b><em data-k="maxId"></em></div>' +
        '<div><small>MIN</small><b data-k="min">--</b><em>지면</em></div>' +
        '<div><small>경보</small><b data-k="alarmN">0</b><em>임계 ' + CRIT + "°C</em></div>" +
      "</div>" +
      '<div class="ir-alarm" hidden><span class="ir-alarm-dot"></span><div><b data-k="alarmT"></b><small data-k="alarmD"></small></div></div>' +
      '<div class="ir-divider"><span class="ir-tag l">VISIBLE</span><span class="ir-handle"><i></i></span><span class="ir-tag r">THERMAL IR</span></div>' +
      '<div class="cad-flash" aria-hidden="true"></div>';
    viewer.appendChild(ui);
    ui.insertBefore(camLayer, ui.querySelector(".cad-flash"));
    var K = function (k) { return ui.querySelector('[data-k="' + k + '"]'); };

    var spotsEl = ui.querySelector(".ir-spots");
    SPOTS.forEach(function (s) {
      var el = document.createElement("div");
      el.className = "ir-spot";
      el.innerHTML = '<span class="ir-box"></span><span class="ir-lbl"><b></b><em></em></span>';
      spotsEl.appendChild(el);
      s.el = el; s.le = el.querySelector("em");
      el.querySelector("b").textContent = s.id;
    });

    /* permit zones + workers, at model coordinates */
    var SVGNS = "http://www.w3.org/2000/svg";
    var svg = ui.querySelector(".cad-svg"), nodes = ui.querySelector(".cad-nodes");
    var PERMITS = (cfg.permits || []).map(function (z) {
      var poly = document.createElementNS(SVGNS, "polygon");
      poly.setAttribute("class", "cad-zone-poly");
      svg.appendChild(poly);
      var lb = document.createElement("div");
      lb.className = "cad-zone-lbl";
      lb.innerHTML = "<b></b><em></em>";
      lb.querySelector("b").textContent = z.id;
      lb.querySelector("em").textContent = z.kind;
      nodes.appendChild(lb);
      return { cfg: z, poly: poly, lb: lb, pts: [] };
    });
    var WORKERS = (cfg.workers || []).map(function (w, i) {
      var line = null;
      if (w.out) { line = document.createElementNS(SVGNS, "line"); line.setAttribute("class", "cad-link"); svg.appendChild(line); }
      var el = document.createElement("div");
      el.className = "cad-worker" + (w.out ? " out" : "");
      el.innerHTML = '<i></i><span></span>';
      nodes.appendChild(el);
      return { cfg: w, el: el, txt: el.querySelector("span"), line: line, v: new V3(), i: i };
    });

    var probe = ui.querySelector(".ir-probe"), probeT = ui.querySelector(".ir-probe-t"), probeN = ui.querySelector(".ir-probe-n");
    var divider = ui.querySelector(".ir-divider"), flash = ui.querySelector(".cad-flash");
    var scaleBar = ui.querySelector(".cad-scale i");

    /* ── camera: orbit ⇄ top-down fly ────────────────────────────── */
    var baseFov = camera.fov, baseFar = camera.far, saved = null, tween = null;
    function capture() {
      var dir = new V3();
      camera.getWorldDirection(dir);
      return { pos: camera.position.clone(), look: camera.position.clone().add(dir.multiplyScalar(300)), up: camera.up.clone(), fov: camera.fov };
    }
    function topPose(m) {
      var pl = cfg.plan, aspect = camera.aspect || 1.6;
      var zoom = saved ? state.radius / saved.radius : 1;
      var dx = saved ? state.target.x - saved.target.x : 0;
      var dz = saved ? (state.target.z - saved.target.z) - (state.target.y - saved.target.y) * 1.5 : 0;
      var halfV = Math.max(pl.sz / 2, pl.sx / 2 / aspect) * (aspect < 1.2 ? 1.24 : 1.08) * zoom;
      var cx = pl.cx + dx, cz = pl.cz + dz;
      if (m === "plan") {
        var H = 3200;
        return { pos: new V3(cx, H, cz + 0.001), look: new V3(cx, 0, cz), up: new V3(0, 0, -1), fov: 2 * Math.atan(halfV / H) * 180 / Math.PI };
      }
      var H2 = halfV * 2.3, off = H2 * 0.45, D = Math.hypot(H2, off);
      return { pos: new V3(cx, H2, cz + off), look: new V3(cx, 0, cz + off * 0.06), up: new V3(0, 1, 0), fov: 2 * Math.atan(halfV * 0.95 / D) * 180 / Math.PI };
    }
    /* narrow viewports get a wider lens so the whole plant stays in frame */
    var designFov = baseFov;
    function frameLens() {
      var aspect = innerWidth / Math.max(innerHeight, 1);
      baseFov = aspect < 1.4 ? 2 * Math.atan(Math.tan(designFov * Math.PI / 360) * 1.4 / Math.max(aspect, 0.6)) * 180 / Math.PI : designFov;
      if (!FIXED[current] && !tween) { camera.fov = baseFov; camera.updateProjectionMatrix(); }
    }
    addEventListener("resize", frameLens);
    setTimeout(frameLens, 0);
    function zoomFactor() { return saved ? state.radius / saved.radius : 1; }
    function fixedPose(m, t) { return m === "cam" ? crew.pose(zoomFactor(), t) : topPose(m); }
    function orbitPose() {
      P.updateCamera();
      return { pos: camera.position.clone(), look: state.target.clone(), up: camera.up.clone(), fov: baseFov };
    }
    function applyPose(p, far) {
      camera.position.copy(p.pos);
      camera.up.copy(p.up);
      camera.lookAt(p.look);
      camera.fov = p.fov;
      camera.far = far;
      camera.updateProjectionMatrix();
    }
    function lerpPose(a, b, e) {
      return {
        pos: new V3().lerpVectors(a.pos, b.pos, e), look: new V3().lerpVectors(a.look, b.look, e),
        up: new V3().lerpVectors(a.up, b.up, e).normalize(), fov: a.fov + (b.fov - a.fov) * e
      };
    }
    function easeInOut(k) { return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; }

    /* ── modes ───────────────────────────────────────────────────── */
    var split = 0.5, splitAnim = null, revealT0 = 0, current = null;
    function setMode(m) {
      if (MODES.indexOf(m) < 0) return;
      var prev = current, now = performance.now();
      if (prev === m) return;
      current = mode = m;
      var wasTop = !!FIXED[prev], isTop = !!FIXED[m];
      if (isTop && !wasTop) {
        saved = { target: state.target.clone(), radius: state.radius, mode: state.mode };
        state.mode = cfg.topMode || "top";
      } else if (!isTop && wasTop && saved) {
        state.target.copy(saved.target); state.radius = saved.radius; state.mode = saved.mode; saved = null;
      }
      if (isTop && wasTop && saved) { state.target.copy(saved.target); state.radius = saved.radius; }
      if (prev !== null && (isTop || wasTop)) tween = { from: capture(), t0: now, dur: reduce ? 1 : 1400 };
      if (m === "cam") crew.restart();

      if (m === "plan") {
        if (!edges) buildEdges();
        setMats("plan");
        revealT0 = now + (prev !== null && !reduce ? 500 : 0);
        edgeMat.uniforms.uReveal.value = reduce ? edgeMax * 1.1 : 0;
      } else if (m === "thermal") setMats("ir");
      else if (m !== "split") setMats("vis");

      window.__puRender = m === "split" ? renderSplit : m === "cam" ? renderCam : null;
      if (m === "split" && !reduce) { split = 1; splitAnim = now; }

      viewer.dataset.ir = m;
      ui.querySelectorAll("[data-ir]").forEach(function (b) {
        var on = b.dataset.ir === m;
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", on);
      });
      if (prev !== null && !reduce) { flash.classList.remove("go"); void flash.offsetWidth; flash.classList.add("go"); }
    }
    ui.querySelectorAll("[data-ir]").forEach(function (b) {
      b.addEventListener("click", function () { setMode(b.dataset.ir); });
    });

    var clockT = 0;
    function renderCam() {
      if (crew.isGrid() && !tween) crew.renderGrid(renderer, clockT);
      else renderer.render(scene, camera);
    }
    if (crew) crew.onChange(function () {
      if (current !== "cam") return;
      if (saved) state.radius = saved.radius;
      tween = { from: capture(), t0: performance.now(), dur: reduce || crew.isGrid() ? 1 : 900 };
      if (!reduce) { flash.classList.remove("go"); void flash.offsetWidth; flash.classList.add("go"); }
    });

    var size = new THREE.Vector2();
    function renderSplit() {
      renderer.getSize(size);
      var w = size.x, h = size.y, sx = Math.round(w * split);
      renderer.setScissorTest(true);
      setMats("vis");
      renderer.setScissor(0, 0, sx, h);
      renderer.render(scene, camera);
      setMats("ir");
      renderer.shadowMap.autoUpdate = false;
      renderer.setScissor(sx, 0, w - sx, h);
      renderer.render(scene, camera);
      renderer.shadowMap.autoUpdate = true;
      renderer.setScissorTest(false);
    }

    var dragging = false;
    divider.addEventListener("pointerdown", function (e) { dragging = true; divider.setPointerCapture(e.pointerId); splitAnim = null; e.stopPropagation(); });
    divider.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      var r = viewer.getBoundingClientRect();
      split = Math.min(0.94, Math.max(0.06, (e.clientX - r.left) / r.width));
    });
    divider.addEventListener("pointerup", function () { dragging = false; });

    /* ── spot meter ──────────────────────────────────────────────── */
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
      if (!hit) { probeT.textContent = "—"; probeN.textContent = "배경"; probe.className = "ir-probe on"; return; }
      var t = toC(heatAt(hit.point, hit.object.userData.ir.userData.base));
      probeT.textContent = t.toFixed(1) + "°C";
      var root = hit.object.userData.root;
      probeN.textContent = root ? root.userData.name : "구조물";
      probe.className = "ir-probe on " + level(t);
    }

    var lastInput = performance.now();
    ["pointerdown", "wheel"].forEach(function (ev) { canvas.addEventListener(ev, function () { lastInput = performance.now(); }, { passive: true }); });

    /* ── projection helpers ──────────────────────────────────────── */
    var pv = new V3();
    function project(x, y, z, vw, vh) {
      pv.set(x, y, z).project(camera);
      return { x: (pv.x * 0.5 + 0.5) * vw, y: (-pv.y * 0.5 + 0.5) * vh, front: pv.z < 1 };
    }

    /* ── per-frame ───────────────────────────────────────────────── */
    var t0 = performance.now(), lastTick = 0, lastMsg = 0, lastFrame = t0, alarmShown = "";
    var alarmEl = ui.querySelector(".ir-alarm");
    function frame() {
      var now = performance.now(), t = (now - t0) / 1000, dt = Math.min(now - lastFrame, 50);
      lastFrame = now;
      clockT = t;
      if (crew) crew.step(t, mode === "cam");
      shared.uTime.value = t;
      shared.uCam.value.copy(camera.position);

      SPOTS.forEach(function (s, i) {
        if (s.anomaly === "pump") shared.uHeat.value[i] = 0.06 + 0.36 * Math.pow(0.5 + 0.5 * Math.sin(t * 0.32 - 1.2), 1.6);
        else if (s.anomaly === "flange") shared.uHeat.value[i] = 0.10 + 0.16 * (0.5 + 0.5 * Math.sin(t * 0.21 + 2.0));
        else shared.uHeat.value[i] = s.h * (1 + 0.04 * Math.sin(t * 0.8 + i));
      });

      /* camera */
      var inTop = !!FIXED[mode];
      if (tween) {
        var k = Math.min((now - tween.t0) / tween.dur, 1);
        applyPose(lerpPose(tween.from, inTop ? fixedPose(mode, t) : orbitPose(), easeInOut(k)), 8000);
        if (k >= 1) {
          tween = null;
          if (!inTop) { camera.far = baseFar; camera.fov = baseFov; camera.updateProjectionMatrix(); P.updateCamera(); }
        }
      } else if (inTop) {
        applyPose(fixedPose(mode, t), 8000);
      } else if (!reduce && state.mode === cfg.orbitMode && !state.drag && now - lastInput > 3500) {
        state.yaw += 0.00009 * dt;
        P.updateCamera();
      }

      if (mode === "plan" && edgeMat && !reduce) {
        var rk = Math.max(0, Math.min((now - revealT0) / 2000, 1));
        edgeMat.uniforms.uReveal.value = edgeMax * 1.1 * (1 - Math.pow(1 - rk, 3));
      }

      if (splitAnim) {
        var sk = Math.min((now - splitAnim) / 1700, 1);
        split = 1 - 0.5 * (1 - Math.pow(1 - sk, 3));
        if (sk >= 1) splitAnim = null;
      }

      var irOn = !!IR[mode];
      ui.classList.toggle("ir-active", irOn);
      if (mode === "split") {
        divider.style.left = (split * 100) + "%";
        viewer.style.setProperty("--split", (split * 100) + "%");
      }

      var vw = viewer.clientWidth, vh = viewer.clientHeight;
      svg.setAttribute("viewBox", "0 0 " + vw + " " + vh);

      SPOTS.forEach(function (s) {
        s.screen.copy(s.v).project(camera);
        var x = (s.screen.x * 0.5 + 0.5) * vw, y = (-s.screen.y * 0.5 + 0.5) * vh;
        var show = irOn && s.screen.z < 1 && x > 0 && x < vw && y > 0 && y < vh && (mode !== "split" || x > vw * split);
        s.el.style.display = show ? "block" : "none";
        if (show) s.el.style.transform = "translate(" + x + "px," + y + "px)";
      });

      /* permit zones and workers on the ground plane */
      var siteOn = !irOn;
      PERMITS.forEach(function (z) {
        var c = z.cfg, pts = [], ok = siteOn;
        for (var a = 0; a < 36 && ok; a++) {
          var ang = a / 36 * Math.PI * 2, q = project(c.p[0] + Math.cos(ang) * c.r, GY + 0.3, c.p[1] + Math.sin(ang) * c.r, vw, vh);
          if (!q.front) ok = false;
          pts.push(q.x.toFixed(1) + "," + q.y.toFixed(1));
        }
        z.poly.style.display = ok ? "" : "none";
        z.lb.style.display = ok ? "" : "none";
        if (!ok) return;
        z.poly.setAttribute("points", pts.join(" "));
        var top = project(c.p[0], GY + 0.3, c.p[1] - c.r, vw, vh);
        z.lb.style.transform = "translate(" + top.x + "px," + top.y + "px)";
      });
      WORKERS.forEach(function (w) {
        var c = w.cfg;
        var at = crew && crew.positionOf(c.id);
        var x = at ? at[0] : c.p[0] + Math.sin(t * 0.37 + w.i * 1.7) * 1.6, zz = at ? at[1] : c.p[1] + Math.cos(t * 0.29 + w.i) * 1.6;
        var q = project(x, GY + 0.5, zz, vw, vh), show = siteOn && q.front;
        w.el.style.display = show ? "" : "none";
        if (w.line) w.line.style.display = show ? "" : "none";
        if (!show) return;
        w.el.style.transform = "translate(" + q.x + "px," + q.y + "px)";
        if (w.line) {
          var zc = PERMITS[c.zone || 0].cfg, zq = project(zc.p[0], GY + 0.3, zc.p[1], vw, vh);
          w.line.setAttribute("x1", q.x); w.line.setAttribute("y1", q.y);
          w.line.setAttribute("x2", zq.x); w.line.setAttribute("y2", zq.y);
          var dist = Math.max(0, Math.hypot(x - zc.p[0], zz - zc.p[1]) - zc.r) * UNIT;
          w.txt.textContent = c.id + " · 구역 이탈 " + dist.toFixed(0) + "m";
        } else {
          w.txt.textContent = c.id;
        }
      });

      if (TOP[mode]) {
        var pc = cfg.plan, a1 = project(pc.cx, GY, pc.cz, vw, vh), a2 = project(pc.cx + 50 / UNIT, GY, pc.cz, vw, vh);
        scaleBar.style.width = Math.max(20, Math.min(240, Math.hypot(a2.x - a1.x, a2.y - a1.y))) + "px";
      }

      if (mode === "cam") crew.overlay(camera, vw, vh, !tween);

      updateProbe();

      if (now - lastTick > 450 && SPOTS.length) {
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
        K("max").textContent = max.temp.toFixed(1) + "°C";
        K("maxId").textContent = max.id;
        K("min").textContent = toC(cfg.minBase || 0).toFixed(1) + "°C";
        K("alarmN").textContent = alarms.length;
        var al = alarms[0];
        if (al && irOn) {
          alarmEl.hidden = false;
          K("alarmT").textContent = al.id + " " + al.name + " 과열 · " + al.temp.toFixed(1) + "°C";
          K("alarmD").textContent = cfg.alarmDesc;
          if (alarmShown !== al.id) { alarmEl.classList.remove("pop"); void alarmEl.offsetWidth; alarmEl.classList.add("pop"); alarmShown = al.id; }
        } else { alarmEl.hidden = true; alarmShown = ""; }

        if (now - lastMsg > 900 && window.parent !== window) {
          lastMsg = now;
          window.parent.postMessage({
            source: "keystone-thermal", mode: mode,
            max: { id: max.id, name: max.name, temp: +max.temp.toFixed(1) },
            spots: SPOTS.map(function (s) { return { id: s.id, name: s.name, temp: +s.temp.toFixed(1), level: s.level, anomaly: !!s.anomaly }; })
          }, location.origin);
        }
      }
    }
    window.__puFrame = frame;

    var clockEl = ui.querySelector(".irClock");
    function clock() {
      var d = new Date(), p = function (n) { return String(n).padStart(2, "0"); };
      clockEl.textContent = p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
    }
    clock(); setInterval(clock, 1000);

    window.addEventListener("message", function (e) {
      if (e.origin !== location.origin || !e.data || e.data.source !== "keystone-host") return;
      if (crew && typeof e.data.cam === "number") crew.select(e.data.cam);
      if (e.data.mode) {
        if (e.data.mode === current && e.data.mode === "split" && !reduce) { split = 1; splitAnim = performance.now(); }
        setMode(e.data.mode);
      }
    });

    setMode(mode);
  }

  if (window.__PU) boot();
  else window.addEventListener("pu-ready", boot);
})();

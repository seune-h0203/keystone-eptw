/* KEYSTONE — 3D workers and multi-camera (CCTV) view for the CAD engine.
   Workers are real figures in the CAD scene, so the camera feeds, the plan
   drawing and the permit-zone distance all read the same coordinates. */
(function () {
  "use strict";

  window.KSWorkerCams = function (ctx) {
    var THREE = ctx.THREE, scene = ctx.scene, cfg = ctx.cfg, ui = ctx.ui, reduce = ctx.reduce;
    var V3 = THREE.Vector3, GY = cfg.groundY || 1, UNIT = cfg.unitM || 1;
    var CAMS = cfg.cameras;

    /* ── figures ─────────────────────────────────────────────────── */
    var std = function (color, rough) { return new THREE.MeshStandardMaterial({ color: color, roughness: rough == null ? 0.7 : rough }); };
    var MATS = {
      pants: std(0x1f2f4a), boot: std(0x14181d), vestOk: std(0xff7a1a, 0.6), vestOut: std(0xe8202e, 0.6),
      band: new THREE.MeshStandardMaterial({ color: 0xdfe8ee, roughness: 0.3, metalness: 0.4, emissive: 0x55606a }),
      skin: std(0xc99777), helmetW: std(0xf4f6f7, 0.35), helmetY: std(0xffc414, 0.35), helmetR: std(0xe53935, 0.35),
      visor: std(0x10151a, 0.2), red: std(0xc62828, 0.4), steel: std(0x8a979d, 0.4), device: std(0xffd21f, 0.5)
    };
    var boxG = new THREE.BoxGeometry(1, 1, 1);
    function box(parent, w, h, d, x, y, z, mat) {
      var m = new THREE.Mesh(boxG, mat);
      m.scale.set(w, h, d); m.position.set(x, y, z); m.castShadow = true;
      parent.add(m); return m;
    }
    function cyl(parent, r, h, x, y, z, mat) {
      var m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 14), mat);
      m.position.set(x, y, z); m.castShadow = true;
      parent.add(m); return m;
    }
    function pivot(parent, x, y, z) { var g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

    function figure(w) {
      var root = new THREE.Group();
      var body = pivot(root, 0, 0, 0);
      var legs = [-0.2, 0.2].map(function (x) {
        var hip = pivot(body, x, 1.05, 0);
        var thigh = pivot(hip, 0, 0, 0);
        box(thigh, 0.27, 0.56, 0.29, 0, -0.28, 0, MATS.pants);
        var knee = pivot(thigh, 0, -0.54, 0);
        box(knee, 0.24, 0.48, 0.26, 0, -0.23, 0, MATS.pants);
        box(knee, 0.27, 0.15, 0.42, 0, -0.45, 0.07, MATS.boot);
        return { hip: hip, knee: knee };
      });
      var torso = pivot(body, 0, 1.05, 0);
      var vest = w.out ? MATS.vestOut : MATS.vestOk;
      box(torso, 0.72, 0.82, 0.42, 0, 0.42, 0, vest);
      box(torso, 0.74, 0.08, 0.44, 0, 0.3, 0, MATS.band);
      box(torso, 0.74, 0.08, 0.44, 0, 0.56, 0, MATS.band);
      var head = pivot(torso, 0, 0.98, 0);
      var skull = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 14), MATS.skin);
      skull.position.y = 0.08; skull.castShadow = true; head.add(skull);
      var helmet = new THREE.Mesh(new THREE.SphereGeometry(0.265, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2),
        w.role === "welder" ? MATS.helmetR : w.out ? MATS.helmetY : MATS.helmetW);
      helmet.position.y = 0.14; helmet.castShadow = true; head.add(helmet);
      cyl(head, 0.3, 0.04, 0, 0.15, 0, helmet.material);
      if (w.role === "welder") box(head, 0.34, 0.3, 0.07, 0, 0.04, 0.23, MATS.visor);
      var arms = [-0.47, 0.47].map(function (x) {
        var sh = pivot(torso, x, 0.74, 0);
        box(sh, 0.19, 0.44, 0.21, 0, -0.2, 0, vest);
        var el = pivot(sh, 0, -0.42, 0);
        box(el, 0.16, 0.4, 0.17, 0, -0.18, 0, vest);
        box(el, 0.17, 0.15, 0.18, 0, -0.43, 0, MATS.boot);
        return { sh: sh, el: el };
      });
      if (w.role === "watch") {
        cyl(root, 0.2, 0.85, 0.85, 0.43, 0.25, MATS.red);
        cyl(root, 0.07, 0.16, 0.85, 0.93, 0.25, MATS.boot);
        box(arms[1].el, 0.2, 0.28, 0.12, 0, -0.5, 0.1, MATS.device);
      }
      root.scale.setScalar(1.18);
      root.traverse(function (o) { if (o.isMesh) o.userData.dynamic = true; });
      scene.add(root);
      return { root: root, body: body, torso: torso, head: head, legs: legs, arms: arms };
    }

    var workers = (cfg.workers || []).map(function (w, i) {
      var f = figure(w);
      f.cfg = w; f.i = i; f.pos = [w.p[0], w.p[1]]; f.heading = 0;
      if (w.face) f.heading = Math.atan2(w.face[0] - w.p[0], w.face[1] - w.p[1]);
      return f;
    });
    var byId = {};
    workers.forEach(function (w) { byId[w.cfg.id] = w; });

    /* ── welding station: work piece, sparks, arc light ──────────── */
    var welder = workers.filter(function (w) { return w.cfg.role === "welder"; })[0];
    var sparks = [], arc = null, tip = new V3();
    if (welder) {
      var dir = new V3(Math.sin(welder.heading), 0, Math.cos(welder.heading));
      tip.set(welder.cfg.p[0], GY + 0.95, welder.cfg.p[1]).addScaledVector(dir, 1.35);
      var pipe = cyl(scene, 0.22, 2.6, tip.x, tip.y - 0.22, tip.z, MATS.steel);
      pipe.rotation.z = Math.PI / 2; pipe.rotation.y = welder.heading; pipe.userData.dynamic = true;
      [-0.95, 0.95].forEach(function (o) {
        var stand = box(scene, 0.14, 0.62, 0.14, tip.x + Math.cos(welder.heading) * o, GY + 0.31, tip.z - Math.sin(welder.heading) * o, MATS.boot);
        stand.userData.dynamic = true;
      });
      var sparkG = new THREE.BoxGeometry(0.055, 0.055, 0.055);
      var colors = [0xfff6c8, 0xffd34d, 0xff8a1f].map(function (c) { return new THREE.MeshBasicMaterial({ color: c, toneMapped: false }); });
      for (var s = 0; s < 70; s++) {
        var m = new THREE.Mesh(sparkG, colors[s % 3]);
        m.userData.noSwap = true; m.visible = false; scene.add(m);
        sparks.push({ m: m, v: new V3(), life: 0 });
      }
      arc = new THREE.PointLight(0xbfe3ff, 0, 18, 2);
      arc.position.copy(tip); arc.position.y += 0.25; scene.add(arc);
    }

    /* ── DOM: strip, info card, per-cell worker boxes ────────────── */
    var wrap = document.createElement("div");
    wrap.className = "cam-ui";
    wrap.innerHTML =
      '<i class="cam-lines" aria-hidden="true"></i>' +
      '<div class="cam-cells"></div>' +
      '<div class="cam-head"><span class="cam-rec"></span><b class="cam-name"></b><small class="cam-time"></small><em>시뮬레이션 영상</em></div>' +
      '<div class="cam-info"><div class="cam-info-top"><b class="cam-who"></b><span class="cam-state"></span></div><p class="cam-task"></p><dl><div><dt>허가서</dt><dd class="cam-permit"></dd></div><div><dt>허가 구역까지</dt><dd class="cam-dist"></dd></div></dl></div>' +
      '<div class="cam-strip" role="group" aria-label="작업자 카메라 선택">' +
        CAMS.map(function (c, i) { return '<button data-cam="' + i + '"><i></i><b>CAM ' + (i + 1) + "</b><span></span></button>"; }).join("") +
        '<button data-cam="grid" class="cam-opt">4분할</button><button data-cam="auto" class="cam-opt">자동 순환</button>' +
      "</div>";
    ui.appendChild(wrap);
    var q = function (s) { return wrap.querySelector(s); };
    var cellsEl = q(".cam-cells");

    var cells = CAMS.map(function (c, i) {
      var el = document.createElement("div");
      el.className = "cam-cell";
      el.innerHTML = '<div class="cam-cell-tag"><b>CAM ' + (i + 1) + "</b><span></span></div>";
      el.querySelector("span").textContent = c.name;
      cellsEl.appendChild(el);
      var boxes = workers.map(function (w) {
        var b = document.createElement("div");
        b.className = "cam-box" + (w.cfg.out ? " out" : "");
        b.innerHTML = "<span></span>";
        el.appendChild(b);
        return b;
      });
      el.addEventListener("click", function () { if (grid) { select(i); setGrid(false); } });
      return { el: el, boxes: boxes, cam: new THREE.PerspectiveCamera(c.fov || 34, 1.6, 0.5, 1800) };
    });
    wrap.querySelectorAll(".cam-strip [data-cam] span").forEach(function (sp, i) { sp.textContent = CAMS[i].short; });
    CAMS.forEach(function (c, i) {
      if (c.worker && byId[c.worker] && byId[c.worker].cfg.out) q('[data-cam="' + i + '"]').classList.add("out");
    });

    var current = 0, grid = false, auto = !reduce, since = performance.now(), listeners = [];
    function emit() { listeners.forEach(function (fn) { fn(); }); }
    function paint() {
      wrap.querySelectorAll(".cam-strip button").forEach(function (b) {
        var k = b.dataset.cam;
        var on = k === "grid" ? grid : k === "auto" ? auto : !grid && +k === current;
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", on);
      });
      wrap.classList.toggle("grid", grid);
      wrap.classList.toggle("auto", auto && !grid);
      var c = CAMS[current];
      q(".cam-name").textContent = grid ? "전체 카메라 · 4분할" : "CAM " + (current + 1) + " · " + c.name;
    }
    function select(i) { if (i === current) return; current = i; since = performance.now(); paint(); emit(); }
    function setGrid(v) { if (v === grid) return; grid = v; since = performance.now(); paint(); emit(); }
    wrap.querySelectorAll(".cam-strip button").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.dataset.cam;
        if (k === "grid") setGrid(!grid);
        else if (k === "auto") { auto = !auto; since = performance.now(); if (auto) setGrid(false); paint(); }
        else { auto = false; setGrid(false); select(+k); paint(); }
      });
    });
    ["pointerdown", "pointerup"].forEach(function (ev) { wrap.addEventListener(ev, function (e) { e.stopPropagation(); }); });
    paint();

    /* ── per-frame animation ─────────────────────────────────────── */
    var lastT = 0, welding = false;
    function step(t, active) {
      var dt = Math.min(Math.max(t - lastT, 0), 0.05); lastT = t;
      workers.forEach(function (w) {
        var c = w.cfg, calm = reduce ? 0 : 1;
        w.legs.forEach(function (l) { l.hip.rotation.x = 0; l.knee.rotation.x = 0; });
        w.body.position.y = 0; w.torso.rotation.set(0, 0, 0); w.head.rotation.set(0, 0, 0);
        w.arms.forEach(function (a) { a.sh.rotation.set(0, 0, 0); a.el.rotation.set(0, 0, 0); });
        if (c.walk) {
          var phase = t * 0.42 * calm, u = Math.sin(phase), du = Math.cos(phase);
          w.pos[0] = c.p[0] + c.walk[0] * u; w.pos[1] = c.p[1] + c.walk[1] * u;
          var sgn = du >= 0 ? 1 : -1;
          w.heading = Math.atan2(c.walk[0] * sgn, c.walk[1] * sgn);
          var stride = Math.min(1, Math.abs(du) * 2.2) * calm, gait = t * 5.2;
          w.legs.forEach(function (l, k) {
            var s = Math.sin(gait + k * Math.PI);
            l.hip.rotation.x = s * 0.55 * stride; l.knee.rotation.x = Math.max(0, -Math.cos(gait + k * Math.PI)) * 0.7 * stride;
            w.arms[k].sh.rotation.x = -s * 0.45 * stride; w.arms[k].el.rotation.x = -0.25;
          });
          w.body.position.y = Math.abs(Math.cos(gait)) * 0.05 * stride;
        } else if (c.role === "welder") {
          var jitter = welding ? Math.sin(t * 23) * 0.025 : 0;
          w.legs[0].hip.rotation.x = -1.25; w.legs[0].knee.rotation.x = 1.4;
          w.legs[1].hip.rotation.x = 0.15; w.legs[1].knee.rotation.x = 1.45;
          w.body.position.y = -0.42;
          w.torso.rotation.x = 0.34;
          w.head.rotation.x = 0.28;
          w.arms[0].sh.rotation.x = -1.0; w.arms[0].el.rotation.x = -0.45;
          w.arms[1].sh.rotation.x = -1.12 + jitter; w.arms[1].el.rotation.x = -0.35 + jitter;
        } else {
          w.head.rotation.y = Math.sin(t * 0.55 + w.i) * 0.55 * calm;
          w.torso.rotation.y = Math.sin(t * 0.27 + w.i) * 0.12 * calm;
          w.arms[1].sh.rotation.x = -0.55; w.arms[1].el.rotation.x = -1.05;
          w.arms[0].sh.rotation.z = -0.08;
        }
        w.root.position.set(w.pos[0], GY + 0.02, w.pos[1]);
        w.root.rotation.y = w.heading;
      });

      /* welding runs in bursts */
      welding = !!welder && !reduce && (t % 6) < 4.4;
      if (arc) arc.intensity = welding && active ? 26 + Math.random() * 40 : 0;
      var emitN = welding && active ? 4 : 0;
      sparks.forEach(function (p) {
        if (p.life <= 0 && emitN > 0) {
          emitN--;
          p.life = 0.25 + Math.random() * 0.6;
          p.m.position.copy(tip);
          p.v.set((Math.random() - 0.5) * 6, Math.random() * 4.5, (Math.random() - 0.5) * 6);
        }
        if (p.life > 0) {
          p.life -= dt; p.v.y -= 14 * dt;
          p.m.position.addScaledVector(p.v, dt);
          if (p.m.position.y < GY + 0.05) { p.m.position.y = GY + 0.05; p.v.y *= -0.35; p.v.x *= 0.7; p.v.z *= 0.7; }
        }
        p.m.visible = active && p.life > 0;
      });

      if (active && auto && !grid && performance.now() - since > 5000) select((current + 1) % CAMS.length);
    }

    /* camera i tracks its worker like a pan-tilt CCTV */
    function poseOf(i, zoom, t) {
      var c = CAMS[i], look;
      if (c.worker && byId[c.worker]) { var w = byId[c.worker]; look = new V3(w.pos[0], GY + 1.45, w.pos[1]); }
      else look = new V3(c.look[0], c.look[1], c.look[2]);
      var pos = new V3(c.pos[0], c.pos[1], c.pos[2]);
      if (!reduce) { look.x += Math.sin(t * 0.31 + i) * 0.16; look.y += Math.sin(t * 0.47 + i * 2) * 0.08; }
      return { pos: pos, look: look, up: new V3(0, 1, 0), fov: (c.fov || 34) * Math.max(0.45, Math.min(1.7, zoom)) };
    }

    var size = new THREE.Vector2();
    function cellRect(i, vw, vh) {
      if (!grid) return { x: 0, y: 0, w: vw, h: vh };
      return { x: (i % 2) * vw / 2, y: Math.floor(i / 2) * vh / 2, w: vw / 2, h: vh / 2 };
    }
    function renderGrid(renderer, t) {
      renderer.getSize(size);
      renderer.setScissorTest(true);
      cells.forEach(function (cell, i) {
        var r = cellRect(i, size.x, size.y), p = poseOf(i, 1, t), cam = cell.cam;
        cam.position.copy(p.pos); cam.up.copy(p.up); cam.lookAt(p.look);
        cam.fov = p.fov; cam.aspect = r.w / r.h; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
        renderer.setViewport(r.x, size.y - r.y - r.h, r.w, r.h);
        renderer.setScissor(r.x, size.y - r.y - r.h, r.w, r.h);
        renderer.shadowMap.autoUpdate = i === 0;
        renderer.render(scene, cam);
      });
      renderer.shadowMap.autoUpdate = true;
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, size.x, size.y);
    }

    function zoneDistance(w) {
      var z = cfg.permits[w.cfg.zone || 0];
      return Math.max(0, Math.hypot(w.pos[0] - z.p[0], w.pos[1] - z.p[1]) - z.r) * UNIT;
    }

    /* detection boxes: project each figure's bounds into every visible cell */
    var pv = new V3();
    function overlay(mainCamera, vw, vh, showBoxes) {
      cells.forEach(function (cell, i) {
        var visible = grid || i === current;
        cell.el.style.display = visible ? "block" : "none";
        if (!visible) return;
        var r = cellRect(i, vw, vh), cam = grid ? cell.cam : mainCamera;
        cell.el.style.left = r.x + "px"; cell.el.style.top = r.y + "px";
        cell.el.style.width = r.w + "px"; cell.el.style.height = r.h + "px";
        cam.updateMatrixWorld();
        workers.forEach(function (w, k) {
          var el = cell.boxes[k], x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, ok = showBoxes;
          var top = w.cfg.role === "welder" ? 2.35 : 2.9;
          for (var n = 0; n < 8 && ok; n++) {
            pv.set(w.pos[0] + (n & 1 ? 0.65 : -0.65), GY + (n & 2 ? top : 0), w.pos[1] + (n & 4 ? 0.65 : -0.65)).project(cam);
            if (pv.z > 1 || pv.z < -1) { ok = false; break; }
            var px = (pv.x * 0.5 + 0.5) * r.w, py = (-pv.y * 0.5 + 0.5) * r.h;
            x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
          }
          ok = ok && x1 > 0 && x0 < r.w && y1 > 0 && y0 < r.h && y1 - y0 > 14;
          el.style.display = ok ? "block" : "none";
          if (!ok) return;
          el.style.left = x0 + "px"; el.style.top = y0 + "px";
          el.style.width = (x1 - x0) + "px"; el.style.height = (y1 - y0) + "px";
          el.firstChild.textContent = w.cfg.out ? w.cfg.id + " 구역 이탈 " + zoneDistance(w).toFixed(0) + "m" : w.cfg.id + " " + w.cfg.title;
        });
      });

      var c = CAMS[current], who = c.worker && byId[c.worker];
      var d = new Date(), p2 = function (n) { return String(n).padStart(2, "0"); };
      q(".cam-time").textContent = d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) + " " + p2(d.getHours()) + ":" + p2(d.getMinutes()) + ":" + p2(d.getSeconds());
      var info = q(".cam-info"), permit = cfg.permits[0];
      var outN = workers.filter(function (w) { return w.cfg.out; }).length;
      var bad = who ? who.cfg.out : outN > 0;
      info.classList.toggle("out", !!bad);
      q(".cam-who").textContent = who ? who.cfg.id + " · " + who.cfg.title : permit.kind + " 구역";
      q(".cam-state").textContent = who ? (who.cfg.out ? "구역 이탈" : who.cfg.role === "welder" ? (welding ? "용접 중" : "용접 대기") : "감시 중") : "작업자 " + workers.length + "명";
      q(".cam-task").textContent = who ? who.cfg.task : outN + "명이 허가 구역 밖에 있습니다. 해당 카메라에서 위치를 확인하세요.";
      q(".cam-permit").textContent = permit.id;
      var dist = who ? zoneDistance(who) : 0;
      q(".cam-dist").textContent = !who ? "—" : dist < 0.5 ? "구역 안" : dist.toFixed(0) + " m 밖";
    }

    return {
      pose: function (zoom, t) { return poseOf(current, zoom, t); },
      step: step,
      overlay: overlay,
      renderGrid: renderGrid,
      isGrid: function () { return grid; },
      positionOf: function (id) { return byId[id] && byId[id].pos; },
      onChange: function (fn) { listeners.push(fn); },
      select: function (i) { auto = false; setGrid(false); select(i); paint(); },
      restart: function () { since = performance.now(); }
    };
  };
})();

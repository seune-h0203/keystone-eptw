/* KEYSTONE field work — draws registered zones, alarms and tagged-in workers on the
   coastal plant CAD (same-origin iframe) and moves its camera per zone. */
(function () {
  "use strict";
  var frame, win, P, layer, marks = {}, pending = null, onPick = function () {};
  var camZone = null, camAngle = "a", rotating = false, rotateT = 0;
  var ANGLES = { a: [-2.3, 0.55, 118], b: [-0.7, 0.42, 108], c: [1.15, 0.5, 128], top: [-1.57, 1.33, 150] };
  var COLORS = { idle: 0x38d9b0, work: 0x4fb3ff, alarm: 0xff4d55 };
  var viewMode = "visible", showNames = false, nameStyle = null;

  function init(iframe, pick) {
    frame = iframe;
    onPick = pick || onPick;
    frame.addEventListener("load", connect);
  }

  /* 3D / plan / aerial come from the shared CAD engine inside the iframe */
  function view(mode) {
    var back = viewMode !== "visible" && mode === "visible";
    viewMode = mode;
    if (win && P) win.postMessage({ source: "keystone-host", mode: mode }, location.origin);
    if (back && P) setTimeout(function () { if (camZone) focus(camZone, camAngle); else overview(); }, 60);
  }

  function names(on) {
    showNames = on;
    if (nameStyle) nameStyle.textContent = on ? "" : "#labels{display:none!important}";
  }

  function ensure() {
    if (!frame.getAttribute("src")) frame.setAttribute("src", frame.dataset.src);
  }

  function connect() {
    var tries = 0;
    (function wait() {
      win = frame.contentWindow;
      if (win && win.__PU) return ready();
      if (++tries < 100) setTimeout(wait, 100);
    })();
  }

  function ready() {
    P = win.__PU;
    var doc = win.document;
    var style = doc.createElement("style");
    style.textContent =
      ".fz-layer{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:6}" +
      ".fz{position:absolute;left:0;top:0}" +
      ".fz-box{position:absolute;transform:translate(-50%,-100%);display:grid;justify-items:center;gap:3px}" +
      ".fz-tag{pointer-events:auto;cursor:pointer;padding:5px 10px;border-radius:6px;border:1px solid #38d9b0;background:rgba(4,18,22,.9);color:#fff;font:700 12px/1.35 Pretendard,sans-serif;white-space:nowrap;text-align:center}" +
      ".fz-tag small{display:block;font-weight:500;font-size:11px;color:#bfe8dc}" +
      ".fz.work .fz-tag{border-color:#4fb3ff}" +
      ".fz.alarm .fz-tag{border-color:#ff4d55;background:rgba(110,6,14,.94);animation:fzBlink .9s ease-in-out infinite}" +
      ".fz.alarm .fz-tag small{color:#ffd6d6}" +
      ".app-shell-embed .toolbar,.app-shell-embed .help,.app-shell-embed .scene-status,.view-actions #resetView,.ir-root .cad-title{display:none!important}" +
      ".fz-who{display:flex;gap:4px;flex-wrap:wrap;justify-content:center;max-width:240px}" +
      ".fz-who span{padding:2px 8px;border-radius:10px;background:#eef8ff;color:#06202f;font:700 11px/1.5 Pretendard,sans-serif;white-space:nowrap}" +
      ".fz-stem{width:2px;height:22px;background:linear-gradient(#fff,transparent)}" +
      "@keyframes fzBlink{50%{box-shadow:0 0 0 7px rgba(255,77,85,.3),0 0 24px rgba(255,77,85,.8)}}";
    doc.head.appendChild(style);
    nameStyle = doc.createElement("style");
    doc.head.appendChild(nameStyle);
    names(showNames);
    layer = doc.createElement("div");
    layer.className = "fz-layer";
    (doc.querySelector("#viewport") || doc.body).appendChild(layer);
    marks = {};
    /* run after the CAD engine's own per-frame step, not instead of it */
    var engineFrame = win.__puFrame;
    win.__puFrame = function () { if (engineFrame) engineFrame(); tick(); };
    if (pending) update(pending);
    if (viewMode !== "visible") win.postMessage({ source: "keystone-host", mode: viewMode }, location.origin);
    if (camZone) focus(camZone, camAngle); else overview();
  }

  function boxOf(name) {
    var root = P.equipment.filter(function (o) { return o.userData.name === name; })[0];
    if (!root) return null;
    return new P.THREE.Box3().setFromObject(root);
  }

  /* zones: [{zone, state, title, sub, workers:[name]}] */
  function update(zones) {
    pending = zones;
    if (!P) return;
    var keep = {};
    zones.forEach(function (z) {
      var m = marks[z.zone];
      if (!m) {
        var box = boxOf(z.zone);
        if (!box) return;
        var c = box.getCenter(new P.THREE.Vector3()), s = box.getSize(new P.THREE.Vector3());
        var r = Math.min(Math.max(Math.max(s.x, s.z) / 2 + 2.5, 5), 40);
        var mat = new P.THREE.MeshBasicMaterial({ color: COLORS.idle, transparent: true, opacity: 0.3, depthWrite: false, side: P.THREE.DoubleSide });
        var area = new P.THREE.Mesh(new P.THREE.CylinderGeometry(r, r, 3, 40, 1, false), mat);
        area.position.set(c.x, box.min.y + 1.6, c.z);
        var ringMat = new P.THREE.MeshBasicMaterial({ color: COLORS.idle });
        var ring = new P.THREE.Mesh(new P.THREE.TorusGeometry(r, 0.55, 8, 64), ringMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(c.x, box.min.y + 3.3, c.z);
        P.scene.add(area, ring);
        var el = win.document.createElement("div");
        el.innerHTML = '<div class="fz-box"><div class="fz-who"></div><button type="button" class="fz-tag"><b></b><small></small></button><div class="fz-stem"></div></div>';
        el.querySelector(".fz-tag").addEventListener("click", function () { onPick(z.zone); });
        layer.appendChild(el);
        m = marks[z.zone] = { area: area, ring: ring, el: el, anchor: new P.THREE.Vector3(c.x, box.max.y + 3, c.z), center: c, v: new P.THREE.Vector3() };
      }
      keep[z.zone] = true;
      m.state = z.state;
      m.el.className = "fz " + z.state;
      m.el.querySelector("b").textContent = z.title;
      m.el.querySelector("small").textContent = z.sub;
      var who = m.el.querySelector(".fz-who");
      who.textContent = "";
      (z.workers || []).forEach(function (n) {
        var chip = win.document.createElement("span");
        chip.textContent = n;
        who.appendChild(chip);
      });
      m.area.material.color.setHex(COLORS[z.state]);
      m.ring.material.color.setHex(COLORS[z.state]);
    });
    Object.keys(marks).forEach(function (k) {
      if (keep[k]) return;
      P.scene.remove(marks[k].area, marks[k].ring);
      marks[k].el.remove();
      delete marks[k];
    });
  }

  function tick() {
    var now = performance.now();
    if (rotating && camZone && !P.state.drag) {
      P.state.yaw += Math.min(now - rotateT, 50) * 0.00022;
      P.updateCamera();
    }
    rotateT = now;
    var vp = layer.parentNode, w = vp.clientWidth, h = vp.clientHeight;
    P.camera.updateMatrixWorld();
    var placed = [];
    Object.keys(marks).sort().forEach(function (k) {
      var m = marks[k];
      var pulse = m.state === "alarm" ? 0.5 + 0.5 * Math.sin(now / 150) : 0;
      m.area.material.opacity = m.state === "alarm" ? 0.25 + 0.4 * pulse : 0.28;
      m.ring.scale.setScalar(1 + pulse * 0.12);
      m.v.copy(m.anchor).project(P.camera);
      var on = m.v.z < 1 && Math.abs(m.v.x) < 1.15 && Math.abs(m.v.y) < 1.15 && (!camZone || k === camZone);
      m.el.style.display = on ? "block" : "none";
      if (!on) return;
      var x = (m.v.x * 0.5 + 0.5) * w, y = (-m.v.y * 0.5 + 0.5) * h;
      /* nearby zones: lengthen the stem so labels stack instead of covering each other */
      var card = m.el.firstChild, bw = card.offsetWidth, bh = card.offsetHeight - card.lastChild.offsetHeight, lift = 0, moved = true;
      while (moved) {
        moved = false;
        placed.forEach(function (r) {
          var top = y - lift - 22 - bh, bottom = y - lift - 22;
          if (Math.abs(r.x - x) < (r.w + bw) / 2 && top < r.bottom && bottom > r.top) { lift += bottom - r.top + 4; moved = true; }
        });
      }
      placed.push({ x: x, w: bw, top: y - lift - 22 - bh, bottom: y - lift - 22 });
      card.lastChild.style.height = (22 + lift) + "px";
      m.el.style.transform = "translate(" + x + "px," + y + "px)";
    });
  }

  function focus(zone, angle) {
    camZone = zone;
    camAngle = angle || camAngle;
    if (!P) return;
    var box = boxOf(zone);
    if (!box) return;
    var c = box.getCenter(new P.THREE.Vector3()), a = ANGLES[camAngle];
    var size = box.getSize(new P.THREE.Vector3());
    P.state.mode = "orbit";
    P.state.target.copy(c);
    P.state.target.y += size.y * 0.18;
    P.state.yaw = a[0];
    P.state.pitch = a[1];
    P.state.radius = Math.max(a[2], Math.max(size.x, size.y, size.z) * 2.6);
    P.updateCamera();
  }

  function overview() {
    camZone = null;
    rotating = false;
    if (!P) return;
    P.state.mode = "orbit";
    P.state.target.set(20, 12, 5);
    P.state.yaw = -2.25;
    P.state.pitch = 0.72;
    P.state.radius = 330;
    P.updateCamera();
  }

  window.KSCad = {
    init: init, ensure: ensure, update: update, focus: focus, overview: overview, view: view, names: names,
    rotate: function (v) { rotating = v; }
  };
})();

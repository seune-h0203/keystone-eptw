/* KEYSTONE field work — draws registered zones, alarms and tagged-in workers on the
   coastal plant CAD (same-origin iframe) and moves its camera per zone. */
(function () {
  "use strict";
  var frame, win, P, layer, marks = {}, pending = null, onPick = function () {};
  var camZone = null, camAngle = "a", rotating = false, rotateT = 0;
  /* zone cameras: [yaw, pitch, minimum distance, distance per equipment size] */
  var ANGLES = { a: [-2.3, 0.5, 105, 2.4], b: [-0.75, 0.22, 66, 1.5], c: [1.0, 0.7, 250, 4.6], top: [-1.57, 1.45, 150, 3] };
  /* worker cameras differ in distance, height and side: close-up, side mount, wide CCTV, overhead */
  var WORKER_CAMS = { a: { turn: 0, pitch: 0.14, radius: 19 }, b: { turn: -1.15, pitch: 0.6, radius: 40 }, c: { turn: -0.8, pitch: 0.66, radius: 125 }, top: { turn: 0, pitch: 1.45, radius: 46 } };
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
      ".fz-person{position:absolute;left:0;top:0;padding:3px 10px;border-radius:11px;background:rgba(8,20,30,.9);border:1px solid #8aa3b6;color:#fff;font:700 12px/1.4 Pretendard,sans-serif;white-space:nowrap}" +
      ".fz-person.on{border-color:#4fb3ff;background:rgba(10,54,100,.94)}" +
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
    people = {};
    setPeople(peopleList);
    /* run after the CAD engine's own per-frame step, not instead of it */
    var engineFrame = win.__puFrame;
    win.__puFrame = function () { if (engineFrame) engineFrame(); tick(); };
    if (pending) update(pending);
    if (viewMode !== "visible") win.postMessage({ source: "keystone-host", mode: viewMode }, location.origin);
    if (camWorker) focusWorker(camWorker, camAngle); else if (camZone) focus(camZone, camAngle); else overview();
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
    Object.keys(people).forEach(function (id) {
      var m = people[id];
      placeFigure(m);
      m.v.set(m.base.x, m.base.y + 6.6, m.base.z).project(P.camera);
      var seen = m.mesh.visible && !!camZone && m.zone === camZone && m.v.z < 1;
      m.tag.style.display = seen ? "block" : "none";
      if (seen) m.tag.style.transform = "translate(" + ((m.v.x * 0.5 + 0.5) * w) + "px," + ((-m.v.y * 0.5 + 0.5) * h) + "px) translate(-50%,-100%)";
    });
    var placed = [];
    Object.keys(marks).sort().forEach(function (k) {
      var m = marks[k];
      var pulse = m.state === "alarm" ? 0.5 + 0.5 * Math.sin(now / 150) : 0;
      m.area.material.opacity = m.state === "alarm" ? 0.25 + 0.4 * pulse : 0.28;
      m.ring.scale.setScalar(1 + pulse * 0.12);
      m.v.copy(m.anchor).project(P.camera);
      var on = !camWorker && m.v.z < 1 && Math.abs(m.v.x) < 1.15 && Math.abs(m.v.y) < 1.15 && (!camZone || k === camZone);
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
    camWorker = null;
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
    P.state.radius = Math.max(a[2], Math.max(size.x, size.y, size.z) * a[3]);
    P.updateCamera();
  }

  /* ── workers on the model ───────────────────────────────── */
  var people = {}, peopleList = [], camWorker = null;

  /* people: [{id, name, zone, avatar, onSite}] — avatar is the user's own cut-out image */
  function setPeople(list) {
    peopleList = list;
    if (!P) return;
    var keep = {}, perZone = {};
    list.forEach(function (p) {
      var box = boxOf(p.zone);
      if (!box) return;
      var index = perZone[p.zone] || 0;
      perZone[p.zone] = index + 1;
      keep[p.id] = true;
      var m = people[p.id];
      var skin = (p.avatar || "") + "|" + p.name + "|" + p.onSite;
      if (!m || m.skin !== skin) {
        if (m) drop(p.id);
        m = people[p.id] = makeFigure(p);
        m.skin = skin;
      }
      var c = box.getCenter(new P.THREE.Vector3()), s = box.getSize(new P.THREE.Vector3());
      var yaw = ANGLES.a[0], reach = Math.min(Math.max(s.x, s.z) / 2, 24) + 5;
      var side = (index % 2 ? -1 : 1) * Math.ceil(index / 2) * 4.2;
      m.base.set(c.x + Math.sin(yaw) * reach + Math.cos(yaw) * side, box.min.y + 0.1, c.z + Math.cos(yaw) * reach - Math.sin(yaw) * side);
      m.zone = p.zone;
      m.tag.textContent = p.name + (p.onSite ? " · 작업 중" : " · 태그 전");
      m.tag.className = "fz-person" + (p.onSite ? " on" : "");
    });
    Object.keys(people).forEach(function (id) { if (!keep[id]) drop(id); });
  }

  function drop(id) {
    var m = people[id];
    P.scene.remove(m.mesh);
    m.mesh.geometry.dispose();
    m.mesh.material.dispose();
    m.tag.remove();
    delete people[id];
  }

  function makeFigure(p) {
    var height = 6;
    var canvas = win.document.createElement("canvas");
    canvas.width = 256; canvas.height = 512;
    var g = canvas.getContext("2d");
    var texture = new P.THREE.Texture(canvas);
    texture.colorSpace = P.THREE.SRGBColorSpace;
    var material = new P.THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.08, side: P.THREE.DoubleSide, toneMapped: false });
    var geometry = new P.THREE.PlaneGeometry(height / 2, height);
    geometry.translate(0, height / 2, 0);
    var mesh = new P.THREE.Mesh(geometry, material);
    /* position marker until the user supplies a picture of this worker */
    function marker() {
      var color = p.onSite ? "#2f9bff" : "#8aa3b6";
      g.clearRect(0, 0, 256, 512);
      g.strokeStyle = "#ffffff"; g.lineWidth = 8;
      g.beginPath(); g.moveTo(128, 330); g.lineTo(128, 500); g.stroke();
      g.fillStyle = color;
      g.beginPath(); g.arc(128, 252, 88, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = "#ffffff"; g.font = "800 88px Pretendard, 'Malgun Gothic', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(p.name.slice(0, 1), 128, 256);
      texture.needsUpdate = true;
    }
    marker();
    if (p.avatar) {
      var img = new Image();
      img.onload = function () {
        var k = Math.min(256 / img.width, 512 / img.height), w = img.width * k, h = img.height * k;
        g.clearRect(0, 0, 256, 512);
        g.drawImage(img, (256 - w) / 2, 512 - h, w, h);
        texture.needsUpdate = true;
      };
      img.src = p.avatar;
    }
    P.scene.add(mesh);
    var tag = win.document.createElement("div");
    layer.appendChild(tag);
    return { mesh: mesh, tag: tag, base: new P.THREE.Vector3(), v: new P.THREE.Vector3() };
  }

  function focusWorker(id, angle) {
    camWorker = id;
    camAngle = angle || camAngle;
    var m = people[id];
    if (!P || !m) return;
    camZone = m.zone;
    var shot = WORKER_CAMS[camAngle] || WORKER_CAMS.a;
    P.state.mode = "orbit";
    P.state.target.set(m.base.x, m.base.y + 3.4, m.base.z);
    P.state.yaw = ANGLES.a[0] + shot.turn;
    P.state.pitch = shot.pitch;
    P.state.radius = shot.radius;
    P.updateCamera();
  }

  function placeFigure(m) {
    m.mesh.position.copy(m.base);
    /* the picture faces the camera; seen from overhead it tilts toward the lens too */
    if (P.state.pitch > 1) m.mesh.quaternion.copy(P.camera.quaternion);
    else m.mesh.rotation.set(0, Math.atan2(P.camera.position.x - m.base.x, P.camera.position.z - m.base.z), 0);
    /* wider shots draw the person larger so they stay identifiable */
    m.mesh.scale.setScalar(Math.min(2.6, Math.max(1, P.state.radius / 40)));
    m.mesh.renderOrder = 5;
    /* on the wide and overhead shots the marker stays visible behind equipment */
    m.mesh.material.depthTest = P.state.pitch <= 1 && P.state.radius < 90;
    m.mesh.visible = viewMode === "visible" || viewMode === "aerial";
  }

  /* still image of the current camera view */
  function snapshot() {
    if (!P) return "";
    P.camera.updateMatrixWorld();
    Object.keys(people).forEach(function (id) { placeFigure(people[id]); });
    P.renderer.render(P.scene, P.camera);
    var src = P.renderer.domElement;
    if (!src.width) return "";
    var out = document.createElement("canvas");
    out.width = 480; out.height = Math.round(480 * src.height / src.width);
    out.getContext("2d").drawImage(src, 0, 0, out.width, out.height);
    return out.toDataURL("image/jpeg", 0.62);
  }

  function overview() {
    camZone = null;
    camWorker = null;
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
    setPeople: setPeople, focusWorker: focusWorker, snapshot: snapshot,
    ready: function () { return !!P; },
    rotate: function (v) { rotating = v; }
  };
})();

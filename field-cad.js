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
      placeFigure(m, now);
      m.v.set(m.base.x, m.base.y + 6.6, m.base.z).project(P.camera);
      var seen = m.mesh.visible && !!camZone && m.zone === camZone && m.v.z < 1;
      m.tag.style.display = seen ? "block" : "none";
      if (seen) m.tag.style.transform = "translate(" + ((m.v.x * 0.5 + 0.5) * w) + "px," + (((-m.v.y * 0.5 + 0.5) * h) - (m.slot || 0) * 27) + "px) translate(-50%,-100%)";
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
        m = people[p.id] = p.avatar ? makePicture(p) : makeFigure(p);
        m.skin = skin;
      }
      var c = box.getCenter(new P.THREE.Vector3()), s = box.getSize(new P.THREE.Vector3());
      var yaw = ANGLES.a[0], reach = Math.min(Math.max(s.x, s.z) / 2, 24) + 5;
      var side = (index % 2 ? -1 : 1) * Math.ceil(index / 2) * 4.2;
      m.base.set(c.x + Math.sin(yaw) * reach + Math.cos(yaw) * side, box.min.y + 0.1, c.z + Math.cos(yaw) * reach - Math.sin(yaw) * side);
      m.zone = p.zone;
      m.slot = index;
      m.tag.textContent = p.name + (p.role ? " · " + p.role : "") + (p.preview ? " · 미리보기" : p.onSite ? " · 작업 중" : " · 태그 전");
      m.tag.className = "fz-person" + (p.onSite ? " on" : "");
    });
    Object.keys(people).forEach(function (id) { if (!keep[id]) drop(id); });
  }

  function drop(id) {
    var m = people[id];
    P.scene.remove(m.mesh);
    m.mesh.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        var list = Array.isArray(o.material) ? o.material : [o.material];
        list.forEach(function (x) { if (x && x.dispose) x.dispose(); });
      }
    });
    m.tag.remove();
    delete people[id];
  }

  /* the worker's own cut-out picture, standing in the model and turned to the camera */
  function makePicture(p) {
    var T = P.THREE, mesh = new T.Group();
    var canvas = win.document.createElement("canvas");
    canvas.width = 256; canvas.height = 512;
    var texture = new T.Texture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    var geometry = new T.PlaneGeometry(3, 6);
    geometry.translate(0, 3, 0);
    var plane = new T.Mesh(geometry, new T.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.08, side: T.DoubleSide, toneMapped: false }));
    plane.renderOrder = 5;
    mesh.add(plane);
    var img = new Image();
    img.onload = function () {
      var k = Math.min(256 / img.width, 512 / img.height), w = img.width * k, h = img.height * k;
      canvas.getContext("2d").drawImage(img, (256 - w) / 2, 512 - h, w, h);
      texture.needsUpdate = true;
    };
    img.src = p.avatar;
    P.scene.add(mesh);
    var tag = win.document.createElement("div");
    layer.appendChild(tag);
    /* stand-ins for the joints the idle motion moves on the 3D figure */
    var still = function () { return { rotation: { x: 0 }, scale: { y: 1 } }; };
    return { mesh: mesh, tag: tag, base: new T.Vector3(), v: new T.Vector3(), phase: 0, armL: still(), armR: still(), legL: still(), legR: still(), torso: still(), role: p.role };
  }

  function makeFigure(p) {
    var T = P.THREE, mesh = new T.Group();
    var n = String(p.id || p.name || "").split("").reduce(function (a, c) { return a + c.charCodeAt(0); }, 0);
    var role = p.role || (["안전관리", "가스측정", "정비점검"][n % 3]);
    var variant = role.indexOf("가스") >= 0 ? 1 : role.indexOf("정비") >= 0 ? 2 : 0;
    var looks = [
      { suit: 0x173b67, vest: 0xf2b134, helmet: 0xf5f6f2, hair: 0x241916, accent: 0x49a6ff },
      { suit: 0x234b45, vest: 0xe66d36, helmet: 0xf4d35e, hair: 0x171719, accent: 0x69d6b5 },
      { suit: 0x493450, vest: 0xd9e2e8, helmet: 0xf6f7fa, hair: 0x4b2d24, accent: 0xe985b6 }
    ];
    var look = looks[variant], skin = [0xe4b18e, 0xd99a74, 0xf0c3a0][variant];
    function mat(color, rough, metal) { return new T.MeshStandardMaterial({ color: color, roughness: rough === undefined ? 0.72 : rough, metalness: metal || 0 }); }
    var M = { suit: mat(look.suit), dark: mat(0x10171d), vest: mat(look.vest, 0.58), reflect: mat(0xdff6ff, 0.3, 0.15), skin: mat(skin, 0.8), helmet: mat(look.helmet, 0.38), hair: mat(look.hair, 0.92), accent: mat(look.accent, 0.45), tool: mat(0x303942, 0.35, 0.45) };
    function part(geometry, material, x, y, z, parent) {
      var o = new T.Mesh(geometry, material); o.position.set(x || 0, y || 0, z || 0); o.castShadow = true; o.receiveShadow = true; (parent || mesh).add(o); return o;
    }
    function limb(radius, length, material, x, y, z) {
      return part(new T.CapsuleGeometry(radius, length, 4, 8), material, x, y, z);
    }

    /* boots, legs and a slightly wider hip give each worker a readable game silhouette */
    part(new T.BoxGeometry(0.62, 0.32, 0.92), M.dark, -0.43, 0.2, 0.12);
    part(new T.BoxGeometry(0.62, 0.32, 0.92), M.dark, 0.43, 0.2, 0.12);
    var legL = limb(0.29, 1.48, M.suit, -0.42, 1.22, 0), legR = limb(0.29, 1.48, M.suit, 0.42, 1.22, 0);
    var hips = part(new T.CapsuleGeometry(0.68, 0.45, 4, 10), M.suit, 0, 2.33, 0);
    hips.rotation.z = Math.PI / 2;
    var torso = part(new T.CylinderGeometry(0.66, 0.52, 1.72, 10), M.suit, 0, 3.35, 0);
    var vest = part(new T.CylinderGeometry(0.7, 0.58, 1.2, 10, 1, true), M.vest, 0, 3.42, 0);
    var band1 = part(new T.TorusGeometry(0.66, 0.055, 5, 18), M.reflect, 0, 3.2, 0); band1.rotation.x = Math.PI / 2;
    var band2 = part(new T.TorusGeometry(0.67, 0.055, 5, 18), M.reflect, 0, 3.68, 0); band2.rotation.x = Math.PI / 2;
    var shoulder = part(new T.SphereGeometry(0.22, 10, 8), M.vest, -0.7, 3.9, 0);
    var shoulderR = part(new T.SphereGeometry(0.22, 10, 8), M.vest, 0.7, 3.9, 0);
    var armL = limb(0.2, 1.17, M.suit, -0.83, 3.13, 0), armR = limb(0.2, 1.17, M.suit, 0.83, 3.13, 0);
    var handL = part(new T.SphereGeometry(0.22, 10, 8), M.skin, -0.83, 2.4, 0), handR = part(new T.SphereGeometry(0.22, 10, 8), M.skin, 0.83, 2.4, 0);

    /* face, tied-back hair, helmet shell and brim */
    var neck = part(new T.CylinderGeometry(0.2, 0.22, 0.34, 10), M.skin, 0, 4.44, 0);
    var head = part(new T.SphereGeometry(0.48, 16, 12), M.skin, 0, 4.91, 0);
    head.scale.set(0.88, 1.06, 0.92);
    var hair = part(new T.SphereGeometry(0.5, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), M.hair, 0, 5.02, -0.04);
    var bun = part(new T.SphereGeometry(0.22, 10, 8), M.hair, 0, 5.05, -0.46);
    var helmet = part(new T.SphereGeometry(0.57, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), M.helmet, 0, 5.19, 0);
    var brim = part(new T.CylinderGeometry(0.64, 0.64, 0.1, 24), M.helmet, 0, 5.17, 0.06);
    var badge = part(new T.BoxGeometry(0.2, 0.23, 0.04), M.accent, 0, 5.27, 0.55);
    part(new T.SphereGeometry(0.035, 6, 5), M.dark, -0.16, 4.96, 0.43);
    part(new T.SphereGeometry(0.035, 6, 5), M.dark, 0.16, 4.96, 0.43);
    var visorMat = new T.MeshPhysicalMaterial({ color: 0xaed8e7, transparent: true, opacity: 0.38, roughness: 0.18, metalness: 0.05 });
    var visor = part(new T.BoxGeometry(0.58, 0.17, 0.045), visorMat, 0, 5.01, 0.48);
    if (variant === 1) {
      bun.position.set(0.38, 5.02, -0.34);
      part(new T.CapsuleGeometry(0.11, 0.42, 3, 7), M.hair, 0.42, 4.72, -0.36).rotation.z = -0.2;
    } else if (variant === 2) {
      bun.scale.set(1.35, 0.85, 0.9);
      part(new T.CapsuleGeometry(0.12, 0.5, 3, 7), M.hair, -0.4, 4.75, -0.2).rotation.z = 0.1;
      part(new T.CapsuleGeometry(0.12, 0.5, 3, 7), M.hair, 0.4, 4.75, -0.2).rotation.z = -0.1;
    }

    /* role gear: tablet / gas detector / maintenance pouch */
    if (role.indexOf("가스") >= 0) {
      var detector = part(new T.BoxGeometry(0.34, 0.58, 0.18), M.accent, -0.55, 2.75, 0.52);
      part(new T.SphereGeometry(0.055, 6, 5), M.dark, -0.55, 3.04, 0.58);
      armL.rotation.z = -0.42; armR.rotation.z = 0.18;
    } else if (role.indexOf("정비") >= 0) {
      var pouch = part(new T.BoxGeometry(0.68, 0.48, 0.28), M.tool, 0.58, 2.22, 0.25);
      part(new T.CylinderGeometry(0.08, 0.08, 0.72, 8), M.reflect, 0.77, 2.38, 0.4).rotation.z = 0.45;
      armL.rotation.z = -0.18; armR.rotation.z = 0.28;
    } else {
      var tablet = part(new T.BoxGeometry(0.92, 0.68, 0.12), M.tool, 0, 2.72, 0.58);
      part(new T.BoxGeometry(0.78, 0.54, 0.02), M.accent, 0, 2.72, 0.65);
      armL.rotation.z = -0.38; armR.rotation.z = 0.38;
    }
    part(new T.BoxGeometry(0.16, 0.42, 0.1), M.dark, 0.58, 3.96, 0.48); /* radio */

    var ringMat = new T.MeshBasicMaterial({ color: p.onSite ? look.accent : 0x7d8b95, transparent: true, opacity: 0.72, depthWrite: false });
    var ring = part(new T.RingGeometry(0.95, 1.12, 32), ringMat, 0, 0.035, 0); ring.rotation.x = -Math.PI / 2; ring.castShadow = false;
    mesh.scale.setScalar(1.08);
    P.scene.add(mesh);
    var tag = win.document.createElement("div");
    layer.appendChild(tag);
    return { mesh: mesh, tag: tag, base: new T.Vector3(), v: new T.Vector3(), phase: (n % 10) * 0.43, armL: armL, armR: armR, legL: legL, legR: legR, torso: torso, role: role };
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

  function placeFigure(m, now) {
    m.mesh.position.copy(m.base);
    /* NPCs keep their volume but turn toward the active camera like game characters. */
    m.mesh.rotation.set(0, Math.atan2(P.camera.position.x - m.base.x, P.camera.position.z - m.base.z), 0);
    var t = (now || performance.now()) * 0.001 + m.phase;
    var idle = Math.sin(t * 1.8) * 0.035;
    m.torso.scale.y = 1 + idle;
    m.armL.rotation.x = Math.sin(t * 1.15) * 0.035;
    m.armR.rotation.x = -Math.sin(t * 1.15) * 0.035;
    m.mesh.position.y += Math.max(0, Math.sin(t * 1.8)) * 0.025;
    /* keep the crew identifiable in CCTV-wide shots without turning them into giants */
    m.mesh.scale.setScalar(Math.min(1.75, Math.max(1.08, P.state.radius / 85)));
    m.mesh.renderOrder = 5;
    m.mesh.visible = viewMode === "visible" || viewMode === "aerial";
  }

  /* still image of the current camera view */
  function snapshot() {
    if (!P) return "";
    P.camera.updateMatrixWorld();
    Object.keys(people).forEach(function (id) { placeFigure(people[id], performance.now()); });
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

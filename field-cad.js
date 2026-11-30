/* KEYSTONE field work — draws registered zones, alarms and tagged-in workers on the
   coastal plant CAD (same-origin iframe) and moves its camera per zone. */
(function () {
  "use strict";
  var frame, win, P, layer, marks = {}, pending = null, onPick = function () {};
  var camZone = null, camAngle = "a", rotating = false, rotateT = 0;
  /* zone cameras: [yaw, pitch, minimum distance, distance per equipment size] */
  var ANGLES = { a: [-2.3, 0.5, 105, 2.4], b: [-0.75, 0.22, 66, 1.5], c: [1.0, 0.7, 250, 4.6], top: [-1.57, 1.45, 150, 3] };
  /* worker cameras differ in distance, height and side: close-up, side mount, wide CCTV, overhead */
  var WORKER_CAMS = { a: { turn: 0, pitch: 0.2, radius: 25 }, b: { turn: -1.15, pitch: 0.6, radius: 40 }, c: { turn: -0.8, pitch: 0.66, radius: 125 }, top: { turn: 0, pitch: 1.45, radius: 46 } };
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
      ".fz.alarm .fz-tag{border-color:#ff4d55;background:rgba(110,6,14,.94);box-shadow:0 0 0 3px rgba(255,77,85,.3)}" +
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
    showRooms();
    var vp = layer.parentNode, w = vp.clientWidth, h = vp.clientHeight;
    P.camera.updateMatrixWorld();
    Object.keys(people).forEach(function (id) {
      var m = people[id];
      placeFigure(m, now);
      var spot = homeOf(m);
      m.v.set(spot.x, spot.y + 6.6, spot.z).project(P.camera);
      var seen = m.mesh.visible && !!camZone && m.zone === camZone && m.v.z < 1;
      m.tag.style.display = seen ? "block" : "none";
      if (seen) m.tag.style.transform = "translate(" + ((m.v.x * 0.5 + 0.5) * w) + "px," + (((-m.v.y * 0.5 + 0.5) * h) - (solo ? 0 : m.slot || 0) * 27) + "px) translate(-50%,-100%)";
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
    solo = null;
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

  /* ── separate work spaces for the camera ────────────────── */
  /* The camera shows one worker at a time. Indoor spaces are stage sets built away from the plant model;
     outdoor work is shown on the plant model itself. */
  var solo = null, rooms = {};
  var ROOM_AT = { basement: [0, -3000, 0], indoor: [0, -3800, 0] };
  var ROOM_CAMS = { a: { turn: 0, pitch: 0.2, radius: 24 }, b: { turn: -0.7, pitch: 0.4, radius: 28 }, c: { turn: 0.45, pitch: 0.5, radius: 37 }, top: { turn: 0, pitch: 1.1, radius: 30 } };

  function inRoom(m) { return !!solo && m.id === solo && !!ROOM_AT[m.space]; }
  function homeOf(m) {
    if (!inRoom(m)) return m.base;
    var at = ROOM_AT[m.space];
    return new P.THREE.Vector3(at[0], at[1] + 0.1, at[2]);
  }
  function showRooms() {
    var current = solo && people[solo] && ROOM_AT[people[solo].space] ? people[solo].space : "";
    if (current && !rooms[current]) rooms[current] = buildRoom(current);
    Object.keys(rooms).forEach(function (k) { rooms[k].visible = k === current; });
  }

  function buildRoom(kind) {
    var T = P.THREE, room = new T.Group(), low = kind === "basement";
    function mat(color, rough, metal) { return new T.MeshStandardMaterial({ color: color, roughness: rough === undefined ? 0.8 : rough, metalness: metal || 0 }); }
    function glow(color) { return new T.MeshBasicMaterial({ color: color, toneMapped: false }); }
    function add(geometry, material, x, y, z) { var o = new T.Mesh(geometry, material); o.position.set(x, y, z); o.receiveShadow = true; room.add(o); return o; }
    function box(w, h, d, material, x, y, z) { return add(new T.BoxGeometry(w, h, d), material, x, y, z); }
    function pipe(r, length, material, x, y, z, axis) {
      var o = add(new T.CylinderGeometry(r, r, length, 20), material, x, y, z);
      if (axis === "x") o.rotation.z = Math.PI / 2; else if (axis === "z") o.rotation.x = Math.PI / 2;
      return o;
    }
    /* walls face inward only, so a camera moved outside still sees into the room */
    function wall(w, h, material, x, y, z, turn) { var o = add(new T.PlaneGeometry(w, h), material, x, y, z); o.rotation.y = turn || 0; return o; }
    var floor = add(new T.PlaneGeometry(52, 60), mat(low ? 0x3b3f40 : 0x9aa6ad, low ? 0.95 : 0.55), 0, 0, 14); floor.rotation.x = -Math.PI / 2;
    var shell = mat(low ? 0x4d4a43 : 0xd7dee3, 0.95);
    wall(52, 30, shell, 0, 15, -12);
    wall(60, 30, shell, -23, 15, 14, Math.PI / 2);
    wall(60, 30, shell, 23, 15, 14, -Math.PI / 2);

    if (low) {
      var rust = mat(0x8a4b2a, 0.65, 0.35), steel = mat(0x7d878c, 0.4, 0.65), teal = mat(0x2f6d6a, 0.5, 0.4), dark = mat(0x23272a, 0.6, 0.4), yellow = mat(0xd9a520, 0.5, 0.2);
      [[3.1, 0.55, rust], [8.6, 0.4, steel], [10.1, 0.4, teal], [14.5, 0.75, steel]].forEach(function (row) {
        pipe(row[1], 46, row[2], 0, row[0], -11, "x");
        [-16, -6, 6, 16].forEach(function (x) { pipe(row[1] * 1.35, 0.32, dark, x, row[0], -11, "x"); });
      });
      [-19, -12.5, 12.5, 19].forEach(function (x, i) { pipe(0.42, 18, i % 2 ? rust : steel, x, 9, -10.2); });
      [-9.5, 10].forEach(function (x) {
        box(5.4, 0.5, 3, dark, x, 0.25, -7);
        pipe(1.25, 2.6, teal, x - 0.9, 1.9, -7, "x"); pipe(0.9, 1.8, yellow, x + 1.5, 1.9, -7, "x");
        pipe(0.42, 4.2, steel, x - 1.2, 4.6, -7);
        add(new T.TorusGeometry(0.85, 0.11, 8, 24), mat(0xc23b30, 0.45, 0.25), x - 1.2, 5.2, -6.45);
      });
      [-15, 0, 15].forEach(function (x) { box(1.1, 1.2, 24, dark, x, 18, 1); });
      [-13, 13].forEach(function (x) { box(1.8, 0.7, 0.4, glow(0xffc978), x, 12.2, -11.5); });
      [[-14, 11, -6], [12, 11, -4]].forEach(function (at) { var lamp = new T.PointLight(0xffb45e, 260, 60, 2); lamp.position.set(at[0], at[1], at[2]); room.add(lamp); });
      [-5.6, 5.6].forEach(function (x) { box(0.28, 0.04, 16, yellow, x, 0.03, 2); });
    } else {
      var cabinet = mat(0x8d9aa4, 0.5, 0.35), trim = mat(0x5d6a74, 0.5, 0.4), tray = mat(0xaab4bb, 0.45, 0.6);
      for (var i = 0; i < 9; i++) {
        var x = -17.6 + i * 4.4;
        box(4.1, 10.5, 2.2, cabinet, x, 5.25, -10.7);
        box(0.12, 9.6, 0.08, trim, x, 5.25, -9.55);
        box(2.3, 1.3, 0.1, trim, x - 0.2, 8.4, -9.55);
        [0, 1, 2].forEach(function (k) { add(new T.SphereGeometry(0.17, 10, 8), glow([0x4ee08a, 0x4ee08a, i % 4 === 1 ? 0xffb02e : 0x4ee08a][k]), x - 1 + k * 0.55, 8.4, -9.4); });
        box(0.18, 1.1, 0.16, mat(0x1d2429, 0.4, 0.5), x + 0.6, 5.2, -9.5);
      }
      [13.2, 15.4].forEach(function (y) { box(46, 0.22, 1.5, tray, 0, y, -11); for (var j = -22; j <= 22; j += 2.4) box(0.14, 0.7, 1.5, tray, j, y + 0.35, -11); });
      for (var gx = -20; gx <= 20; gx += 5) box(0.06, 0.02, 34, trim, gx, 0.02, 4);
      for (var gz = -10; gz <= 20; gz += 5) box(46, 0.02, 0.06, trim, 0, 0.02, gz);
      [-13, 0, 13].forEach(function (lx) { box(8, 0.5, 0.3, glow(0xf4fbff), lx, 18.4, -11.7); });
      [[-10, 14, 2], [10, 14, 2]].forEach(function (at) { var lamp = new T.PointLight(0xe8f4ff, 240, 70, 2); lamp.position.set(at[0], at[1], at[2]); room.add(lamp); });
    }
    var sheet = win.document.createElement("canvas"); sheet.width = 512; sheet.height = 128;
    var ctx = sheet.getContext("2d");
    ctx.fillStyle = low ? "#f2c230" : "#17415c"; ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = low ? "#1b1b18" : "#ffffff"; ctx.font = "800 56px Pretendard, 'Malgun Gothic', sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(low ? "B1 지하 펌프실" : "1F 실내 설비실", 256, 68);
    var print = new T.CanvasTexture(sheet); print.colorSpace = T.SRGBColorSpace;
    add(new T.PlaneGeometry(9, 2.25), new T.MeshBasicMaterial({ map: print, toneMapped: false }), 0, low ? 11.9 : 11.7, low ? -10.35 : -9.4);

    var at = ROOM_AT[kind];
    room.position.set(at[0], at[1], at[2]);
    P.scene.add(room);
    return room;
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
      var skin = (p.avatar || "") + "|" + p.name + "|" + p.onSite + "|" + (p.task ? p.task.kind : "");
      if (!m || m.skin !== skin) {
        if (m) drop(p.id);
        m = people[p.id] = p.avatar ? makePicture(p) : makeFigure(p);
        m.skin = skin;
      }
      var c = box.getCenter(new P.THREE.Vector3()), s = box.getSize(new P.THREE.Vector3());
      /* each person in a zone gets their own side of the equipment */
      var yaw = ANGLES.a[0] + [0, 2.09, -2.09, 1.05, -1.05, 3.14][index % 6], reach = Math.min(Math.max(s.x, s.z) / 2, 24) + 6;
      m.base.set(c.x + Math.sin(yaw) * reach, box.min.y + 0.1, c.z + Math.cos(yaw) * reach);
      m.spot = yaw;
      m.zone = p.zone;
      m.slot = index;
      m.id = p.id;
      m.space = p.space || "outdoor";
      var job = p.task ? p.task.label : p.role;
      m.tag.textContent = p.name + (job ? " · " + job : "") + (p.preview ? " · 미리보기" : p.onSite ? " · 작업 중" : " · 태그 전");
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

    /* toy-brick minifigure: flat blocks in glossy plastic, yellow head and claw hands */
    var plastic = { skin: mat(0xf6c445, 0.34) };
    M.skin = plastic.skin;
    [M.suit, M.vest, M.helmet, M.hair, M.dark, M.accent].forEach(function (x) { x.roughness = 0.34; });
    function block(w, h, d, material, x, y, z, parent) { return part(new T.BoxGeometry(w, h, d), material, x, y, z, parent); }
    function peg(r, h, material, x, y, z, parent) { return part(new T.CylinderGeometry(r, r, h, 22), material, x, y, z, parent); }
    function leg(side) {
      var joint = new T.Group(); joint.position.set(side * 0.39, 2.1, 0); mesh.add(joint);
      block(0.68, 1.5, 0.74, M.suit, 0, -0.76, 0, joint);
      block(0.68, 0.46, 1.06, M.dark, 0, -1.77, 0.16, joint);
      return joint;
    }
    var legL = leg(-1), legR = leg(1);
    block(1.5, 0.3, 0.8, M.dark, 0, 2.2, 0);
    /* trapezoid chest: a four-sided cylinder turned square and flattened */
    function chest(top, bottom, height, depth, material, y) {
      var geometry = new T.CylinderGeometry(top * 1.4142, bottom * 1.4142, height, 4, 1);
      geometry.rotateY(Math.PI / 4);
      geometry.scale(1, 1, depth / (bottom * 2));
      var face = material.clone(); face.flatShading = true;
      return part(geometry, face, 0, y, 0);
    }
    var torso = chest(0.6, 0.76, 1.7, 0.86, M.vest, 3.2);
    block(0.24, 1.66, 0.04, M.suit, 0, 3.2, 0.41);
    [2.86, 3.24].forEach(function (y) { block(1.36, 0.13, 0.9, M.reflect, 0, y, 0); });
    block(0.34, 0.3, 0.06, M.accent, -0.36, 3.64, 0.38);
    /* each arm turns at the shoulder and carries its hand and tool with it */
    function arm(side) {
      var joint = new T.Group(); joint.position.set(side * 0.84, 3.82, 0); mesh.add(joint);
      part(new T.SphereGeometry(0.25, 16, 12), M.suit, 0, 0, 0, joint);
      block(0.34, 0.76, 0.42, M.suit, side * 0.03, -0.4, 0, joint);
      var lower = block(0.32, 0.62, 0.38, M.suit, side * 0.03, -0.96, 0.07, joint); lower.rotation.x = -0.22;
      peg(0.13, 0.16, M.skin, 0, -1.31, 0.14, joint);
      var claw = part(new T.TorusGeometry(0.19, 0.095, 10, 20, Math.PI * 1.5), M.skin, 0, -1.54, 0.14, joint);
      claw.rotation.y = Math.PI / 2; claw.rotation.x = Math.PI * 0.75;
      return joint;
    }
    var armL = arm(-1), armR = arm(1);

    peg(0.25, 0.2, M.skin, 0, 4.14, 0);
    var head = peg(0.5, 0.8, M.skin, 0, 4.63, 0);
    peg(0.52, 0.06, M.skin, 0, 4.27, 0);
    part(new T.SphereGeometry(0.065, 10, 8), M.dark, -0.18, 4.7, 0.48);
    part(new T.SphereGeometry(0.065, 10, 8), M.dark, 0.18, 4.7, 0.48);
    var smile = part(new T.TorusGeometry(0.19, 0.033, 6, 20, Math.PI * 0.8), M.dark, 0, 4.57, 0.49); smile.rotation.z = Math.PI * 1.1;
    if (variant > 0) { /* moulded hair piece */
      block(0.98, 0.7, 0.3, M.hair, 0, 4.68, -0.4);
      block(0.16, 0.6, 0.5, M.hair, -0.5, 4.66, -0.14); block(0.16, 0.6, 0.5, M.hair, 0.5, 4.66, -0.14);
      if (variant === 2) peg(0.17, 0.62, M.hair, 0, 4.3, -0.62).rotation.x = 0.35;
    }
    part(new T.SphereGeometry(0.62, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), M.helmet, 0, 4.97, 0);
    peg(0.7, 0.09, M.helmet, 0, 4.98, 0.04);
    block(0.16, 0.1, 1.02, M.helmet, 0, 5.55, 0);
    block(0.24, 0.2, 0.07, M.accent, 0, 5.2, 0.6);

    var kind = p.task ? p.task.kind : role.indexOf("가스") >= 0 ? "gas" : role.indexOf("정비") >= 0 ? "wrench" : "inspect";
    part(new T.BoxGeometry(0.16, 0.42, 0.1), M.dark, 0.58, 3.96, 0.48); /* radio */
    function glow(color) { return new T.MeshBasicMaterial({ color: color, toneMapped: false }); }
    function pose(joint, x, z) { joint.rotation.x = x; joint.rotation.z = z || 0; }
    function box(w, h, d, material, x, y, z, parent) { return part(new T.BoxGeometry(w, h, d), material, x, y, z, parent); }
    function tube(r, length, material, x, y, z, parent) { return part(new T.CylinderGeometry(r, r, length, 14), material, x, y, z, parent); }
    var work;
    if (kind === "weld") {
      box(0.8, 0.72, 0.12, M.dark, 0, 4.98, 0.56); /* welding mask */
      box(0.42, 0.13, 0.03, glow(0x7fd4ff), 0, 5.02, 0.64);
      /* crouch: everything above the legs comes down */
      mesh.children.slice(2).forEach(function (o) { o.position.y -= 0.75; });
      legL.scale.y = 0.69; legR.scale.y = 0.69; legL.position.y = 1.38; legR.position.y = 1.38;
      pose(armL, -0.95, 0.38); pose(armR, -0.95, -0.38);
      tube(0.1, 0.62, M.tool, 0, -1.72, 0, armR);
      tube(0.3, 3.4, M.reflect, 0, 1.55, 1.55).rotation.z = Math.PI / 2;
      box(0.22, 1.3, 0.5, M.tool, -1.35, 0.65, 1.55); box(0.22, 1.3, 0.5, M.tool, 1.35, 0.65, 1.55);
      var flare = part(new T.SphereGeometry(0.17, 10, 8), glow(0xfff2b0), 0.08, 1.9, 1.38);
      var sparks = [0, 1, 2, 3, 4, 5, 6, 7].map(function () { return part(new T.SphereGeometry(0.065, 6, 5), glow(0xffa62b), 0.08, 1.9, 1.38); });
      work = function (t) {
        pose(armL, -0.95, 0.38); pose(armR, -0.95 + Math.sin(t * 2.1) * 0.06, -0.38);
        flare.scale.setScalar(0.85 + 0.25 * Math.abs(Math.sin(t * 6)));
        sparks.forEach(function (s, i) {
          var f = (t * 1.1 + i / sparks.length) % 1;
          s.position.set(0.08 + Math.cos(i * 1.7) * f * 1.1, 1.9 + f * 0.9 - f * f * 1.9, 1.38 + Math.sin(i * 2.3) * f * 0.8);
          s.scale.setScalar(1.1 - f);
        });
      };
    } else if (kind === "gas") {
      box(0.46, 0.72, 0.24, mat(0xf4d35e, 0.5), 0, -1.78, 0.05, armR);
      tube(0.05, 0.9, M.tool, 0, -2.4, 0.05, armR);
      var lamp = part(new T.SphereGeometry(0.09, 8, 6), glow(0x59ff9c), 0, -1.58, 0.22, armR);
      tube(0.34, 2.3, mat(0xb9c4cc, 0.35, 0.6), 1.9, 1.15, 1.9);
      work = function (t) {
        pose(armL, -0.15, -0.12); pose(armR, -1.3 + Math.sin(t * 0.7) * 0.3, -0.12 + Math.sin(t * 0.9) * 0.42);
        lamp.scale.setScalar(0.8 + 0.35 * (0.5 + 0.5 * Math.sin(t * 2.4)));
      };
    } else if (kind === "wrench") {
      tube(0.17, 3.2, M.tool, 0, 1.6, 1.72);
      tube(0.34, 3.2, M.reflect, 0, 0.95, 1.72).rotation.z = Math.PI / 2;
      var wheel = new T.Group(); wheel.position.set(0, 3.2, 1.55); mesh.add(wheel);
      var red = mat(0xd9453d, 0.45, 0.2);
      part(new T.TorusGeometry(0.72, 0.09, 8, 28), red, 0, 0, 0, wheel);
      box(1.4, 0.11, 0.1, red, 0, 0, 0, wheel); box(0.11, 1.4, 0.1, red, 0, 0, 0, wheel);
      box(0.68, 0.48, 0.28, M.tool, 0.58, 2.22, 0.25); /* tool pouch */
      work = function (t) {
        var turn = Math.sin(t * 1.1);
        wheel.rotation.z = turn * 0.95;
        pose(armL, -1.2 + turn * 0.24, 0.2); pose(armR, -1.2 - turn * 0.24, -0.2);
      };
    } else if (kind === "radio") {
      box(0.32, 0.62, 0.2, M.dark, 0, -1.72, 0.14, armR);
      tube(0.045, 0.55, M.dark, 0.08, -2.22, 0.14, armR);
      var talk = part(new T.SphereGeometry(0.06, 8, 6), glow(0x59ff9c), -0.08, -1.62, 0.27, armR);
      pose(armR, -2.15, -0.34);
      work = function (t) {
        pose(armR, -2.15 + Math.sin(t * 1.3) * 0.05, -0.34);
        pose(armL, -0.75 + Math.sin(t * 1.7) * 0.28, -0.28);
        talk.visible = Math.sin(t * 2.6) > -0.2;
      };
    } else if (kind === "carry") {
      box(1.5, 0.95, 0.9, mat(0xb98a52, 0.85), 0, 2.85, 1.12);
      pose(armL, -1.0, 0.1); pose(armR, -1.0, -0.1);
      work = function (t) {
        var step = Math.sin(t * 0.55), heading = Math.cos(t * 0.55) >= 0 ? 1 : -1, yaw = m0.heading;
        m0.mesh.position.x += Math.cos(yaw) * step * 2.6; m0.mesh.position.z -= Math.sin(yaw) * step * 2.6;
        m0.mesh.rotation.y = yaw + heading * 1.45;
        legL.rotation.x = Math.sin(t * 4) * 0.28; legR.rotation.x = -Math.sin(t * 4) * 0.28;
      };
    } else {
      /* tablet: checking records, or keeping watch beside an extinguisher */
      box(0.92, 0.68, 0.12, M.tool, 0, 2.95, 1.02); box(0.78, 0.54, 0.02, glow(0x9fe6ff), 0, 2.95, 1.09);
      pose(armL, -0.78, 0.3); pose(armR, -0.78, -0.3);
      if (kind === "watch") {
        var extinguisher = mat(0xd9453d, 0.4, 0.25);
        tube(0.34, 1.35, extinguisher, 1.75, 0.72, 0.35); tube(0.1, 0.3, M.dark, 1.75, 1.53, 0.35);
      }
      work = function (t) {
        if (kind === "watch") m0.mesh.rotation.y += Math.sin(t * 0.5) * 0.7;
        pose(armL, -0.78, 0.3); pose(armR, -0.78 + Math.max(0, Math.sin(t * 1.4)) * 0.16, -0.3);
      };
    }

    var ringMat = new T.MeshBasicMaterial({ color: p.onSite ? look.accent : 0x7d8b95, transparent: true, opacity: 0.72, depthWrite: false });
    var ring = part(new T.RingGeometry(0.95, 1.12, 32), ringMat, 0, 0.035, 0); ring.rotation.x = -Math.PI / 2; ring.castShadow = false;
    mesh.scale.setScalar(1.08);
    P.scene.add(mesh);
    var tag = win.document.createElement("div");
    layer.appendChild(tag);
    var m0 = { mesh: mesh, tag: tag, base: new T.Vector3(), v: new T.Vector3(), phase: (n % 10) * 0.43, armL: armL, armR: armR, legL: legL, legR: legR, torso: torso, role: role, work: work };
    return m0;
  }

  function focusWorker(id, angle) {
    camWorker = id;
    solo = id;
    camAngle = angle || camAngle;
    var m = people[id];
    if (!P || !m) return;
    camZone = m.zone;
    var indoors = inRoom(m), cams = indoors ? ROOM_CAMS : WORKER_CAMS, shot = cams[camAngle] || cams.a, here = homeOf(m);
    showRooms();
    P.state.mode = "orbit";
    P.state.target.set(here.x, here.y + 3.4, here.z);
    P.state.yaw = (indoors ? 0 : m.spot === undefined ? ANGLES.a[0] : m.spot) + shot.turn;
    P.state.pitch = shot.pitch;
    P.state.radius = shot.radius;
    P.updateCamera();
  }

  function placeFigure(m, now) {
    var here = homeOf(m), facing = inRoom(m) ? 0 : m.spot;
    m.mesh.position.copy(here);
    /* NPCs keep their volume but turn toward the active camera like game characters. */
    m.mesh.rotation.set(0, Math.atan2(P.camera.position.x - m.base.x, P.camera.position.z - m.base.z), 0);
    /* a worker with a job faces the work, turned part way so it can be seen from the camera */
    if (m.work) m.mesh.rotation.y = facing + [0.75, -0.7, 0.65][(m.slot || 0) % 3];
    m.heading = facing;
    var t = (now || performance.now()) * 0.001 + m.phase;
    var idle = Math.sin(t * 1.8) * 0.035;
    m.torso.scale.y = 1 + idle;
    if (!m.work) {
      m.armL.rotation.x = Math.sin(t * 1.15) * 0.035;
      m.armR.rotation.x = -Math.sin(t * 1.15) * 0.035;
    }
    m.mesh.position.y += Math.max(0, Math.sin(t * 1.8)) * 0.025;
    /* keep the crew identifiable in CCTV-wide shots without turning them into giants */
    m.mesh.scale.setScalar(Math.min(1.75, Math.max(1.08, P.state.radius / 85)));
    if (m.work) m.work(t);
    m.mesh.renderOrder = 5;
    m.mesh.visible = (viewMode === "visible" || viewMode === "aerial") && (!solo || m.id === solo);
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
    solo = null;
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

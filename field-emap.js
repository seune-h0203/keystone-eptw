/* Console "현장 E-Map": the coastal plant CAD showing the work registered in the field screen. */
(function () {
  "use strict";
  var F = window.KSField, C = window.KSCad;
  var heading = document.getElementById("mapHeading");
  if (!F || !C || !heading) return;
  var panel = heading.closest(".panel");
  var esc = function (v) { return String(v === null || v === undefined ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var pad = function (n) { return ("0" + n).slice(-2); };
  var when = function (t) { if (!t) return "-"; var d = new Date(t); return (d.getMonth() + 1) + "/" + d.getDate() + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); };

  /* the old schematic keeps rendering for the simulator, but is no longer shown */
  Array.prototype.forEach.call(panel.children, function (el) { if (!el.classList.contains("map-title")) el.style.display = "none"; });
  var code = document.getElementById("floorCode");
  if (code) code.hidden = true;
  heading.parentNode.querySelector("p").textContent = "현장 업무에서 등록한 작업을 CAD 설비 위치에 표시합니다.";

  var box = document.createElement("div");
  box.className = "fe";
  box.innerHTML =
    '<div class="fe-bar"><div class="fe-seg" role="group" aria-label="화면"><button type="button" data-v="visible" class="on">3D CAD</button><button type="button" data-v="plan">2D 평면도</button><button type="button" data-v="aerial">항공</button></div>' +
    '<button type="button" class="fe-btn" data-names aria-pressed="false">설비명</button><button type="button" class="fe-btn" data-all>전체 보기</button>' +
    '<a class="fe-link" href="./field.html#monitor">현장 업무에서 입력 →</a></div>' +
    '<div class="fe-stage"><iframe title="현장 E-Map — 해안 플랜트 CAD" data-src="./plant3d/index.html?embed=1&ui=0&v=f3"></iframe></div>' +
    '<div class="fe-legend"><span><i style="background:#38d9b0"></i>등록 구역</span><span><i style="background:#4fb3ff"></i>작업 중</span><span><i style="background:#ff4d55"></i>이상 감지</span></div>' +
    '<div class="fe-zones"></div><div class="fe-detail" aria-live="polite"></div>';
  panel.appendChild(box);

  var style = document.createElement("style");
  style.textContent =
    ".fe{padding:14px 16px 16px;color:#E6EEF4}" +
    ".fe-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px}" +
    ".fe-seg{display:flex;gap:2px;padding:3px;border:1px solid #293C4B;border-radius:9px;background:#050C13}" +
    ".fe button{font:600 12px/1.2 Pretendard,Inter,sans-serif;color:#A9BFD0;background:none;border:1px solid transparent;border-radius:7px;min-height:32px;padding:6px 12px;cursor:pointer}" +
    ".fe-seg button.on,.fe-btn[aria-pressed=true]{background:#143A50;border-color:#4B91B8;color:#fff}" +
    ".fe .fe-btn{border-color:#293C4B}" +
    ".fe-link{margin-left:auto;font-size:12px;font-weight:700;color:#4DBFA6;text-decoration:none}" +
    ".fe-stage{height:clamp(380px,62vh,640px);border:1px solid #293C4B;border-radius:10px;overflow:hidden;background:#0b1119}" +
    ".fe-stage iframe{width:100%;height:100%;border:0;display:block}" +
    ".fe-legend{display:flex;gap:16px;flex-wrap:wrap;margin:9px 0;font-size:12px;color:#8FA8BA}.fe-legend i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:5px}" +
    ".fe-zones{display:flex;gap:8px;flex-wrap:wrap}" +
    ".fe .fe-zones button{border:1px solid #2B4A52;border-left:4px solid #38d9b0;text-align:left;color:#fff}" +
    ".fe .fe-zones button.work{border-left-color:#4fb3ff}.fe .fe-zones button.alarm{border-color:#D4544D;border-left-color:#ff4d55}" +
    ".fe .fe-zones button.on{background:#142232}" +
    ".fe-empty{padding:12px 14px;border:1px dashed #31485C;border-radius:9px;font-size:13px;color:#8FA8BA}" +
    ".fe-detail:not(:empty){margin-top:10px;padding:13px 15px;border:1px solid #293C4B;border-radius:10px;background:#0A1622;font-size:13px}" +
    ".fe-detail dl{display:grid;grid-template-columns:88px 1fr;gap:5px 12px;margin:8px 0 0}.fe-detail dt{color:#7F98AB}.fe-detail dd{margin:0;white-space:pre-line}";
  document.head.appendChild(style);

  var frame = box.querySelector("iframe"), selected = null;

  function render() {
    var db = F.load();
    F.scan(db, Date.now()); /* read-only here: the field screen owns saving detections */
    var zones = F.zoneModels(db);
    C.update(zones);
    if (!zones.some(function (z) { return z.zone === selected; })) selected = null;
    box.querySelector(".fe-zones").innerHTML = zones.length ? zones.map(function (z) {
      return '<button type="button" data-zone="' + esc(z.zone) + '" class="' + z.state + (z.zone === selected ? " on" : "") + '">' + esc(z.title) + " · " + z.workers.length + "명</button>";
    }).join("") : '<div class="fe-empty">등록된 작업이 없습니다. 현장 업무에서 작업자와 공정을 등록하면 이 CAD에 구역이 표시됩니다.</div>';
    var z = zones.filter(function (x) { return x.zone === selected; })[0];
    var detail = box.querySelector(".fe-detail");
    if (!z) { detail.innerHTML = ""; return; }
    var names = function (ids) { return ids.map(function (i) { var w = F.byId(db.workers, i); return w ? w.name : ""; }).filter(Boolean).join(", "); };
    var permits = db.permits.filter(function (k) { return z.procs.some(function (p) { return p.id === k.processId; }); });
    var readings = F.latestReadings(db).filter(function (r) { return r.zone === z.zone; });
    var logs = db.logs.filter(function (l) { return l.zone === z.zone; }).slice(-3).reverse();
    var row = function (t, v) { return "<dt>" + t + "</dt><dd>" + esc(v || "없음") + "</dd>"; };
    detail.innerHTML = "<b>" + esc(z.title) + "</b><dl>" +
      row("등록 작업", z.procs.map(function (p) { return p.name + " (" + p.workType + ") · " + when(F.ms(p.start)) + " ~ " + when(F.ms(p.end)) + "\n투입: " + names(p.workerIds); }).join("\n")) +
      row("태그 인원", z.workers.join(", ")) +
      row("최근 측정", readings.map(function (r) { return F.METRICS[r.metric].name + " " + r.value + F.METRICS[r.metric].unit + " (" + when(r.at) + ")"; }).join("\n")) +
      row("이상 감지", z.alarms.map(function (e) { return when(e.at) + " " + e.text; }).join("\n")) +
      row("허가서", permits.map(function (k) { return k.no + " · " + (k.resumedAt ? "승인 · 작업 재개" : k.status); }).join("\n")) +
      row("작업 내역", logs.map(function (l) { return when(l.at) + " " + names(l.workerIds) + " · " + l.content; }).join("\n")) + "</dl>";
  }

  function pick(zone) { selected = zone; C.focus(zone, "a"); render(); }

  box.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.v) {
      box.querySelectorAll("[data-v]").forEach(function (x) { x.classList.toggle("on", x === b); });
      return C.view(b.dataset.v);
    }
    if (b.hasAttribute("data-names")) {
      var on = b.getAttribute("aria-pressed") !== "true";
      b.setAttribute("aria-pressed", on); return C.names(on);
    }
    if (b.hasAttribute("data-all")) { selected = null; C.overview(); return render(); }
    if (b.dataset.zone) pick(b.dataset.zone);
  });

  C.init(frame, pick);
  C.ensure();
  render();
  window.addEventListener("storage", function (e) { if (e.key === F.KEY) render(); });
  window.addEventListener("pageshow", render);
  setInterval(render, 5000);
})();

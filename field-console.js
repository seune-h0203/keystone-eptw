/* Shows the permits created in the field-work screen inside the console's permit view. */
(function () {
  "use strict";
  var F = window.KSField, view = document.getElementById("view-permits");
  if (!F || !view) return;
  var esc = function (v) { return String(v === null || v === undefined ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var pad = function (n) { return ("0" + n).slice(-2); };
  var when = function (t) { if (!t) return "-"; var d = new Date(t); return (d.getMonth() + 1) + "/" + d.getDate() + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); };

  var box = document.createElement("section");
  box.id = "fieldPermits";
  box.style.cssText = "margin:0 0 18px;padding:16px 18px;border:1px solid #38A98E;border-radius:12px;background:#0E1B28;color:#E6EEF4";
  view.insertBefore(box, view.children[1] || null);

  function render() {
    var db = F.load();
    db.permits = db.permits.filter(function (k) { return k.status !== "폐기"; });
    var head = '<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:10px"><b style="font-size:15px">현장 업무에서 등록한 허가서 ' + db.permits.length + '건</b><a href="./field.html#deliver" style="color:#4DBFA6;font-weight:700">현장 업무에서 검토·전달 →</a></div>';
    if (!db.permits.length) { box.innerHTML = head + '<div style="font-size:13px;color:#8FA8BA">아직 없습니다. 현장 업무에서 공정을 등록하면 여기에 표시됩니다.</div>'; return; }
    var color = { "작성": "#FFC57A", "원청 전달": "#9AD3F0", "승인": "#7FE0C8", "반려": "#FFB0AC" };
    box.innerHTML = head + '<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr>' +
      ["허가번호", "구분", "작업", "구역", "원청사", "작업 시간", "상태", "처리 내역"].map(function (h) { return '<th style="text-align:left;padding:7px 9px;border-bottom:1px solid #293C4B;color:#8FA8BA;font-size:11px;white-space:nowrap">' + h + "</th>"; }).join("") + "</tr></thead><tbody>" +
      db.permits.slice().reverse().map(function (k) {
        var last = db.history.filter(function (h) { return !h.scope && h.permitNo === k.no; }).slice(-1)[0];
        var status = k.resumedAt ? "승인 · 작업 재개" : k.status === "작성" ? "작성 (전달 전)" : k.status === "원청 전달" ? "원청 승인 대기" : k.status;
        return "<tr>" + [
          "<b>" + esc(k.no) + "</b>", k.kind === "rework" ? "재작업" : "작업허가", esc(k.fields.title), esc(k.fields.zone), esc(k.fields.client),
          esc(when(F.ms(k.fields.start))) + " ~ " + esc(when(F.ms(k.fields.end))),
          '<b style="color:' + color[k.status] + '">' + esc(status) + "</b>",
          last ? esc(when(last.at) + " " + last.action + " · " + last.by) : "-"
        ].map(function (c) { return '<td style="padding:8px 9px;border-bottom:1px solid #1D2F3E;vertical-align:top">' + c + "</td>"; }).join("") + "</tr>";
      }).join("") + "</tbody></table></div>";
  }
  render();
  window.addEventListener("storage", function (e) { if (e.key === F.KEY) render(); });
  window.addEventListener("pageshow", render);
  /* console.html?module=permits opens straight on this view */
  if (new URLSearchParams(location.search).get("module") === "permits") {
    var tab = document.querySelector('.nav-item[data-view="permits"]');
    if (tab) setTimeout(function () { tab.click(); }, 0);
  }
})();

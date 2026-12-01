/* KEYSTONE field work — screens. All lists render from the saved data. */
(function () {
  "use strict";
  var F = window.KSField, C = window.KSCad, S = window.KSSync;
  /* Demo behaviour: reloading or reopening starts over. A window opened while another KEYSTONE window is
     still open (the alert window, a second screen) joins it instead, so nothing is wiped mid-demo.
     localStorage "ks.field.keep" = "1" keeps data across reloads. */
  function startsFresh() {
    try {
      var KEY = "ks.field.tabs", me = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      var read = function () { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { return {}; } };
      var beat = function () { var all = read(); all[me] = Date.now(); localStorage.setItem(KEY, JSON.stringify(all)); };
      var open = read(), others = false;
      /* hidden tabs may only tick once a minute, so an entry counts for a little longer than that */
      Object.keys(open).forEach(function (id) { if (Date.now() - open[id] > 75000) delete open[id]; else others = true; });
      localStorage.setItem(KEY, JSON.stringify(open));
      beat();
      setInterval(beat, 15000);
      window.addEventListener("pagehide", function () { var all = read(); delete all[me]; localStorage.setItem(KEY, JSON.stringify(all)); });
      window.addEventListener("pageshow", beat);
      return !others && localStorage.getItem("ks.field.keep") !== "1";
    } catch (e) { return false; }
  }
  if (startsFresh()) { try { localStorage.removeItem(F.KEY); } catch (e) {} }
  var db = F.load();
  if (F.seedRoster(db)) { try { F.save(db); } catch (e) {} }
  /* three separate screens over the same saved data */
  var ROLES = {
    site: { name: "현장 업무", groups: [["작업 준비", ["workers"]], ["작업 당일", ["tbm", "change"]], ["감시·기록", ["monitor", "record", "camera"]]] },
    manager: { name: "현장 관리자", groups: [["처리할 일", ["alerts", "change", "judge"]], ["전달·기록", ["deliver", "docs", "trail"]], ["현장 보기", ["monitor"]]] },
    client: { name: "원청", groups: [["허용 조건", ["process", "client"]], ["검토·승인", ["change", "deliver"]]] }
  };
  Object.keys(ROLES).forEach(function (r) { ROLES[r].steps = [].concat.apply([], ROLES[r].groups.map(function (g) { return g[1]; })); });
  var STEP_NAMES = {
    site: { change: "변경 요청 현황" },
    manager: { change: "변경 요청 검토", deliver: "원청 전달" },
    client: { process: "계약 작업범위 등록", change: "변경 최종 승인", deliver: "허가서 검토·승인" }
  };
  var HEADINGS = {
    site: { change: ["변경 요청 현황", "TBM에서 범위를 벗어난 작업은 변경 요청이 관리자에게 자동으로 전달됩니다. 관리자가 검토해 재허가 여부를 정한 뒤 원청에 전달하고, 원청이 최종 승인하면 관리자가 작업 재개를 기록합니다."] },
    manager: {
      change: ["변경 요청 검토", "현장에서 올라온 변경 요청을 검토하고 재허가 여부를 정합니다. 필요하면 재허가서를 작성해 함께 보냅니다. 원청이 최종 승인해야 작업범위가 바뀌고, 작업 재개는 현장을 확인한 책임자가 따로 기록합니다."],
      deliver: ["원청 전달", "책임자가 검토한 허가서만 원청에 전달합니다. 승인 결과가 여기에 돌아오며, 작업 재개는 현장을 확인한 책임자가 실행합니다."]
    },
    client: { change: ["변경 최종 승인", "현장 관리자가 검토해 전달한 작업범위 변경 요청입니다. 원청이 최종 승인해야 작업범위가 바뀝니다. 같은 브라우저 안의 시연 화면이며 실제로 전송되지는 않습니다."], deliver: ["허가서 검토·승인", "현장에서 전달한 허가서를 확인하고 승인하거나 반려합니다. 같은 브라우저 안의 시연 화면이며 실제로 전송되지는 않습니다."] }
  };
  function roleOwning(step) { return ["site", "manager", "client"].filter(function (r) { return ROLES[r].steps.indexOf(step) >= 0; })[0]; }
  var asked = new URLSearchParams(location.search).get("role");
  var role = ROLES[asked] ? asked : roleOwning(location.hash.slice(1)) || "site";
  function applyRole() {
    var nav = $(".steps"), tools = $(".data-tools", nav);
    $$(":scope > [data-step]", nav).forEach(function (b) { b.hidden = true; });
    $$(":scope > .step-group", nav).forEach(function (x) { x.remove(); });
    ROLES[role].steps.forEach(function (step, i) {
      var group = ROLES[role].groups.filter(function (g) { return g[1][0] === step; })[0];
      if (group && group[0]) {
        var title = document.createElement("p");
        title.className = "step-group"; title.textContent = group[0];
        nav.insertBefore(title, tools);
      }
      var b = $(':scope > [data-step="' + step + '"]', nav), label = $("span", b);
      if (!label.dataset.name) label.dataset.name = label.textContent;
      label.textContent = (STEP_NAMES[role] || {})[step] || label.dataset.name;
      $("i", b).textContent = i + 1;
      b.hidden = false; nav.insertBefore(b, tools);
    });
    document.body.dataset.role = role;
    $("#roleName").textContent = ROLES[role].name;
    document.title = "KEYSTONE " + ROLES[role].name;
    $$(".roles [data-role-link]").forEach(function (a) { var on = a.dataset.roleLink === role; a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  }
  function setRole(next, step) {
    role = next; applyRole();
    history.replaceState(null, "", "?role=" + role + location.hash);
    go(step || ROLES[role].steps[0]);
  }
  function clientLink(text) { return '<a class="screen-link" href="./field.html?role=client#process" target="ks-client">' + text + "</a>"; }
  function roleLink(to, step, text) { return '<a class="screen-link" href="./field.html?role=' + to + '#' + step + '" target="ks-' + to + '">' + text + "</a>"; }
  function managerLink(step, text) { return '<a class="screen-link" href="./field.html?role=manager#' + step + '" target="ks-manager">' + text + "</a>"; }

  var current = "workers", camZone = null, camWorker = null, editingPermit = null, stream = null, recordSource = "직접 입력", autoReading = false;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(v) { return String(v === null || v === undefined ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function pad(n) { return ("0" + n).slice(-2); }
  function when(t) { if (!t) return "-"; var d = new Date(t); return (d.getMonth() + 1) + "/" + d.getDate() + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function localInput(t) { var d = new Date(t); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function worker(id) { return F.byId(db.workers, id); }
  function names(ids) { return (ids || []).map(function (i) { var w = worker(i); return w ? w.name : "(삭제된 작업자)"; }).join(", "); }
  function proc(id) { return F.byId(db.processes, id); }
  function empty(t) { return '<div class="empty">' + esc(t) + "</div>"; }
  function table(heads, rows) {
    return '<div class="table-wrap"><table><thead><tr>' + heads.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") + "</tr></thead><tbody>" + rows.join("") + "</tbody></table></div>";
  }
  var toastTimer;
  function toast(msg) {
    var t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2800);
  }
  function save() {
    try { F.save(db); } catch (e) { toast("브라우저 저장 공간에 저장하지 못했습니다."); }
    S.queue(db);
  }
  /* values of a form + list of missing required fields */
  function read(form) {
    var data = {}, missing = [];
    $$("input[name],select[name],textarea[name]", form).forEach(function (el) {
      if (el.type === "radio" && !el.checked) return;
      if (el.type === "checkbox") return;
      data[el.name] = el.value.trim();
    });
    $$("[data-required]", form).forEach(function (el) {
      var bad = !el.value.trim();
      el.classList.toggle("invalid", bad);
      if (bad) missing.push(el.closest("label").childNodes[0].textContent.replace("*", "").trim());
    });
    return { data: data, missing: missing };
  }
  function fail(form, list) {
    $(".errors", form).textContent = list.join("\n");
    var first = $(".invalid", form);
    if (first) first.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  function ok(form) { $(".errors", form).textContent = ""; $$(".invalid", form).forEach(function (e) { e.classList.remove("invalid"); }); }

  /* ── selects ───────────────────────────────────────────── */
  function options(list, placeholder, selected) {
    return (placeholder === null ? "" : '<option value="">' + esc(placeholder) + "</option>") +
      list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === selected ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("");
  }
  function zoneOptions(placeholder) {
    return '<option value="">' + placeholder + "</option>" + F.ZONES.map(function (g) {
      return '<optgroup label="' + g.group + '">' + g.items.map(function (z) { return "<option>" + z + "</option>"; }).join("") + "</optgroup>";
    }).join("");
  }
  function keepFill(sel, html) { var v = sel.value; sel.innerHTML = html; sel.value = v; if (sel.selectedIndex < 0) sel.selectedIndex = 0; }

  function initSelects() {
    $("#processForm [name=zone]").innerHTML = zoneOptions("구역 선택");
    $("#readerZone").innerHTML = zoneOptions("구역 선택");
    $("#readingForm [name=zone]").innerHTML = zoneOptions("구역 선택");
    $("#tbmForm [name=zone]").innerHTML = zoneOptions("구역 선택");
    $("#tbmForm [name=workType]").innerHTML = options(F.WORK_TYPES.map(function (w) { return [w, w]; }), "작업 종류 선택");
    $("#recordForm [name=zone]").innerHTML = zoneOptions("구역 선택");
    $("#processForm [name=workType]").innerHTML = options(F.WORK_TYPES.map(function (w) { return [w, w]; }), "작업 종류 선택");
    $("#reqForm [name=workType]").innerHTML = options(F.WORK_TYPES.map(function (w) { return [w, w]; }), "전체 작업");
    $("#reqForm [name=criterion]").innerHTML = options(Object.keys(F.CRITERIA).map(function (k) { return [k, F.CRITERIA[k].name]; }), "항목 선택");
    $("#readingForm [name=metric]").innerHTML = options(Object.keys(F.METRICS).map(function (k) { return [k, F.METRICS[k].name + " (" + F.METRICS[k].unit + ")"]; }), "항목 선택");
  }
  function workerChecks(box, selected) {
    var sel = selected || $$("input:checked", box).map(function (i) { return i.value; });
    box.innerHTML = db.workers.length ? db.workers.map(function (w) {
      return '<label><input type="checkbox" value="' + esc(w.id) + '"' + (sel.indexOf(w.id) >= 0 ? " checked" : "") + ">" + esc(w.name) + " · " + esc(w.trade || "직종 미입력") + "</label>";
    }).join("") : empty("먼저 작업자 등록에서 작업자를 등록하세요.");
  }
  function checked(box) { return $$("input:checked", box).map(function (i) { return i.value; }); }

  /* ── derived status ────────────────────────────────────── */
  function liveEvents(zone) { return F.liveEvents(db, zone); }
  function permitsOf(pid) { return db.permits.filter(function (x) { return x.processId === pid; }); }
  function stopped(p) { return F.stopped(db, p); }
  function processState(p) {
    if (p.closed) return ["", p.closeStatus ? "종료 · " + p.closeStatus : "종료"];
    if (p.changeHold) return ["warn", "변경 승인됨 · 작업 재개 대기"];
    if (scopeDeviation(p.id).length) return ["bad", "범위 이탈 · 착수 보류 권고"];
    if (stopped(p)) {
      var rw = permitsOf(p.id).filter(function (x) { return x.kind === "rework" && x.status !== "폐기"; }).slice(-1)[0];
      if (rw && rw.status === "승인" && !rw.resumedAt) return ["warn", "승인됨 · 작업 재개 대기"];
      return ["bad", "재허가 진행 · 작업 재개 전"];
    }
    if (F.needsReview(db, p)) return ["bad", "이탈 감지 · 책임자 검토 대기"];
    var last = permitsOf(p.id).filter(function (x) { return x.status !== "폐기"; }).slice(-1)[0];
    if (!last) return ["", "허가서 없음"];
    if (last.status === "승인") return ["ok", "허가 승인"];
    if (last.status === "반려") return ["bad", "허가 반려"];
    if (last.status === "원청 전달") return ["info", "원청 승인 대기"];
    return ["warn", "허가서 전달 전"];
  }
  function zoneModels() { return F.zoneModels(db); }

  /* ── renderers ─────────────────────────────────────────── */
  function renderWorkers() {
    $("#workerList").innerHTML = db.workers.length ? table(["이름", "소속", "직종", "자격·교육", "연락처", "사원증", ""], db.workers.map(function (w) {
      return "<tr><td><b>" + esc(w.name) + "</b></td><td>" + esc(w.company || "미입력") + "</td><td>" + esc(w.trade || "미입력") + "</td><td>" + esc(w.quals || "미입력") + "</td><td>" + esc(w.phone || "미입력") + "</td><td>" + esc(w.card) +
        '</td><td><div class="row"><button data-act="edit-worker" data-id="' + w.id + '">수정</button><button class="danger" data-act="del-worker" data-id="' + w.id + '">삭제</button></div></td></tr>';
    })) : empty("등록된 작업자가 없습니다. 위 양식에 입력해 저장하세요.");
  }

  var closingId = null;
  function closeForm() {
    var p = closingId && proc(closingId);
    if (!p || p.closed) return "";
    return '<div class="close-box"><h3>' + esc(p.name) + ' · 공정 종료</h3><p class="sub">종료하면 감시 대상에서 제외됩니다.</p><div class="grid">' +
      '<label>작업 완료 여부 *<select data-close="status"><option value="">선택</option><option>작업 완료</option><option>일부 완료</option><option>작업 중지</option></select></label>' +
      '<label>종료 확인자 이름 *<input data-close="by"></label><label class="wide">종료 사유·남은 조치 *<input data-close="reason"></label></div>' +
      '<div class="actions"><button type="button" class="primary" data-act="close-confirm" data-id="' + p.id + '">종료 확정</button><button type="button" data-act="close-cancel">취소</button></div></div>';
  }
  function renderProcesses() {
    var typed = {};
    $$("#processList [data-close]").forEach(function (el) { if (!el.classList.contains("eg")) typed[el.dataset.close] = el.value; });
    $("#processList").innerHTML = db.processes.length ? table(["공정", "구역", "작업 시간", "투입", "상태", ""], db.processes.map(function (p) {
      var s = processState(p);
      return "<tr><td><b>" + esc(p.name) + "</b><br>" + esc(p.workType) + " · " + esc(p.client) + "</td><td>" + esc(p.zone) + "</td><td>" + when(F.ms(p.start)) + "<br>~ " + when(F.ms(p.end)) + "</td><td>" + esc(names(p.workerIds)) +
        '</td><td><span class="pill ' + s[0] + '">' + s[1] + '</span>' + (p.closedBy ? "<br><small>" + esc(p.closeReason + " · " + p.closedBy + " · " + when(p.closedAt)) + "</small>" : "") + '</td><td><div class="row"><button data-act="edit-process" data-id="' + p.id + '">수정</button>' +
        (p.closed ? "" : '<button data-act="close-process" data-id="' + p.id + '">종료</button>') + '<button class="danger" data-act="del-process" data-id="' + p.id + '">삭제</button></div></td></tr>';
    })) : empty("등록된 공정이 없습니다.");
    $("#processList").insertAdjacentHTML("beforeend", closeForm());
    $$("#processList [data-close]").forEach(function (el) { if (typed[el.dataset.close]) el.value = typed[el.dataset.close]; });
  }

  function processDraft() {
    var f = $("#processForm"), d = read0(f);
    d.workerIds = checked($("#processWorkers"));
    d.limits = {};
    ["h2s", "lel", "co", "o2min", "o2max", "temp"].forEach(function (k) { d.limits[k] = d[k] || ""; delete d[k]; });
    return d;
  }
  function read0(form) {
    var d = {};
    $$("input[name],select[name],textarea[name]", form).forEach(function (el) { d[el.name] = el.value.trim(); });
    return d;
  }
  function renderHints() {
    var d = processDraft();
    var reqs = F.reqsFor(db, d, "허가").concat(F.reqsFor(db, d, "재작업"));
    var gaps = F.permitGaps(db, d).map(function (g) { return g.reqId; });
    $("#clientHints").innerHTML = d.workType && reqs.length ? "<h3>적용되는 원청 요건</h3>" + reqs.map(function (r) {
      var unmet = gaps.indexOf(r.id) >= 0;
      return '<div class="' + (r.category === "허가" && !unmet ? "met" : "") + '"><b>[' + esc(r.category) + "] " + esc(F.CRITERIA[r.criterion].name) + (r.value ? " " + esc(r.value) : "") + "</b> — " + esc(r.note) +
        (r.category === "허가" ? (unmet ? " · 미충족" : " · 충족 또는 감시 기준에 적용") : "") + "</div>";
    }).join("") : "";
  }

  function renderRequirements() {
    [["허가", "#reqPermit"], ["재작업", "#reqRework"]].forEach(function (pair) {
      var list = db.requirements.filter(function (r) { return r.category === pair[0]; });
      $(pair[1]).innerHTML = list.length ? table(["원청사", "적용 작업", "기준", "설명", ""], list.map(function (r) {
        var c = F.CRITERIA[r.criterion];
        return "<tr><td>" + esc(r.client) + "</td><td>" + esc(r.workType || "전체") + "</td><td><b>" + esc(c.name) + "</b> " + esc(r.value) + " " + esc(c.unit || "") + "</td><td>" + esc(r.note) +
          '</td><td><div class="row"><button data-act="edit-req" data-id="' + r.id + '">수정</button><button class="danger" data-act="del-req" data-id="' + r.id + '">삭제</button></div></td></tr>';
      })) : empty(pair[0] === "허가" ? "등록된 작업허가 요건이 없습니다." : "등록된 재작업 요건이 없습니다. 이상이 감지되면 요건 표시 없이 책임자 검토 대상으로 남습니다.");
    });
  }
  function reqValueMode() {
    var k = $("#reqForm [name=criterion]").value, c = F.CRITERIA[k], label = $("#reqValueLabel"), input = $("input", label);
    label.hidden = !!c && c.kind === "flag";
    label.childNodes[0].textContent = !c ? "기준값" : c.kind === "text" ? "필수로 포함할 문구 *" : "기준값 (" + c.unit + ") *";
    input.type = c && (c.kind === "max" || c.kind === "min") ? "number" : "text";
    input.step = "any";
  }

  function renderMonitor() {
    var models = zoneModels();
    $("#zoneBoard").innerHTML = models.length ? models.map(function (z) {
      return '<button class="zone-card ' + z.state + '" data-act="pick-zone" data-zone="' + esc(z.zone) + '"><b>' + esc(z.title) + "</b><small>" + esc(z.sub) + "</small><small>현재 태그 인원: " + esc(z.workers.join(", ") || "없음") + "</small></button>";
    }).join("") : empty("원청 화면에서 공정을 등록하면 구역이 여기와 CAD에 표시됩니다.");
    $("#virtualTags").innerHTML = db.workers.map(function (w) { return '<button type="button" data-act="vtag" data-card="' + esc(w.card) + '">' + esc(w.name) + " 사원증</button>"; }).join("") +
      '<button type="button" data-act="vtag" data-card="UNKNOWN-0000">미등록 카드</button>';
    var latest = F.latestReadings(db).sort(function (a, b) { return b.at - a.at; });
    $("#readingList").innerHTML = latest.length ? '<p class="sub">구역별 최근 측정값</p>' + table(["구역", "항목", "값", "측정자·측정기", "시각"], latest.map(function (r) {
      return "<tr><td>" + esc(r.zone) + "</td><td>" + F.METRICS[r.metric].name + "</td><td><b>" + r.value + F.METRICS[r.metric].unit + "</b></td><td>" + esc((r.by || "미입력") + " · " + (r.device || "미입력")) + "</td><td>" + when(r.at) + "</td></tr>";
    })) : "";
    var evs = db.events.slice().reverse();
    $("#eventList").innerHTML = evs.length ? table(["감지 시각", "구역", "내용", "근거 기준", "상태"], evs.map(function (e) {
      var s = e.resolvedBy ? ["ok", e.resolvedBy + " 처리"] : e.active ? ["bad", "발생 중"] : ["warn", "현재 해소 · 기록 유지"];
      return "<tr><td>" + when(e.at) + "</td><td>" + esc(e.zone) + "</td><td>" + esc(e.text) + "</td><td>" + esc(e.basis) + '</td><td><span class="pill ' + s[0] + '">' + esc(s[1]) + "</span></td></tr>";
    })) : empty("감지된 이상이 없습니다.");
  }

  function renderRecordSide() {
    workerChecks($("#recordWorkers"));
  }

  /* ── judge + permit ────────────────────────────────────── */
  var CHOICE = { repermit: "재허가 필요", keep: "재허가 불필요" };
  function awaitingDecision(pid) { return db.changes.some(function (x) { return x.processId === pid && x.status === "요청"; }); }
  /* what the re-permit screen has to decide. TBM deviations with an unreviewed change request are decided there. */
  function openItems(j, pid) { return (awaitingDecision(pid) ? j.pending.filter(function (e) { return e.type !== "scope"; }).length : j.pending.length) + j.pendingGaps.length; }
  function changeOf(k) { return k && k.changeId ? F.byId(db.changes, k.changeId) : null; }
  function openRework(pid) { return permitsOf(pid).filter(function (x) { return x.kind === "rework" && x.status !== "승인" && x.status !== "폐기"; })[0]; }
  /* written automatically, and nobody has decided yet whether a re-permit is needed */
  function unconfirmed(k) { return !!k && !!k.auto && !k.confirmed && k.status === "작성"; }
  function discardDraft(k, by, why) {
    k.status = "폐기"; k.discardReason = why;
    F.addHistory(db, k.no, "재허가 초안 폐기", by, why, Date.now());
    if (editingPermit === k.id) editingPermit = null;
  }
  /* Writes the re-permit draft as soon as something differs from the permitted conditions and keeps it
     current. It never decides, stops work or sends anything. */
  function syncDrafts() {
    var changed = false;
    db.processes.forEach(function (p) {
      if (p.closed) return;
      var j = F.judge(db, p.id), open = openRework(p.id);
      if (open && !unconfirmed(open)) return; /* a person has taken it over */
      if (!openItems(j, p.id)) {
        if (open) { discardDraft(open, "자동", awaitingDecision(p.id) ? "변경 요청 검토에서 결정" : "확인할 이탈이 남아 있지 않음"); changed = true; }
        return;
      }
      var next = buildPermit(p, "rework");
      if (!open) {
        next.auto = true; db.permits.push(next);
        F.addHistory(db, next.no, "재허가 초안 자동 작성", "자동", p.name, Date.now()); changed = true;
      } else if (JSON.stringify([open.fields, open.eventIds]) !== JSON.stringify([next.fields, next.eventIds])) {
        open.fields = next.fields; open.eventIds = next.eventIds; changed = true;
      }
    });
    return changed;
  }
  function requirementLine(r) { return esc(r.client) + " [" + esc(r.category) + "] " + esc(F.CRITERIA[r.criterion].name) + " " + esc(r.value) + " — " + esc(r.note); }
  function typedKey(el) { return el.dataset.who ? "who " + el.dataset.who : "why " + el.dataset.why; }
  function renderJudge() {
    var list = db.processes.filter(function (p) { return !p.closed; }), typed = {};
    var inputs = "#judgeList [data-who], #judgeList [data-why]";
    /* a new detection redraws this list: keep what the person is typing */
    $$(inputs).forEach(function (el) { typed[typedKey(el)] = el.value; });
    $("#judgeList").innerHTML = list.length ? list.map(function (p) {
      var j = F.judge(db, p.id), waiting = j.pending.length + j.pendingGaps.length, last = j.reviews[j.reviews.length - 1];
      var logs = db.logs.filter(function (l) { return l.zone === p.zone; });
      var open = openRework(p.id), items = j.matched.length + j.unmatched.length + j.gaps.length;
      var pill = waiting && !openItems(j, p.id) ? ["info", "변경 요청 검토에서 결정"] : waiting ? ["warn", "책임자 검토 대기 · " + waiting + "건"] : p.stopped ? ["bad", "재허가 진행 · 책임자 결정"] : items && last ? ["info", "책임자 결정 · " + CHOICE[last.choice]] : items ? ["info", "재허가 진행 기록 있음"] : ["ok", "검토할 이탈 없음"];
      var html = '<article class="card verdict ' + (waiting ? "review" : p.stopped ? "required" : "none") + '"><header><h2>' + esc(p.name) + " · " + esc(p.zone) + '</h2><span class="pill ' + pill[0] + '">' + pill[1] + "</span></header>";
      function state(e) {
        var v = e.reviewId && F.byId(db.reviews, e.reviewId);
        return v ? "<small>결정: " + CHOICE[v.choice] + " · " + esc(v.by) + "</small>" : j.pending.indexOf(e) >= 0 ? "<small>검토 전</small>" : "<small>재허가 허가서에 포함</small>";
      }
      function eventRow(e, requirements) {
        return '<div class="reason">' + esc(when(e.at)) + " " + esc(e.text) + "<small>대조 근거: " + esc(e.basis || "없음") + "</small>" +
          (requirements.length ? requirements.map(function (r) { return "<small>관련 원청 요건: " + requirementLine(r) + "</small>"; }).join("") : "<small>해당하는 원청 재작업 요건 없음</small>") + state(e) + "</div>";
      }
      j.matched.forEach(function (m) { html += eventRow(m.event, m.requirements); });
      j.unmatched.forEach(function (e) { html += eventRow(e, []); });
      j.gaps.forEach(function (g) {
        var r = F.byId(db.requirements, g.reqId), key = F.gapKey(g);
        var open1 = j.pendingGaps.some(function (x) { return F.gapKey(x) === key; });
        html += '<div class="reason">' + esc(g.text) + "<small>관련 원청 요건: " + requirementLine(r) + "</small><small>" + (open1 ? "검토 전" : "검토함") + "</small></div>";
      });
      html += '<p class="sub">이 구역의 작업 기록 ' + logs.length + "건 · 등록된 원청 재작업 요건 " + F.reqsFor(db, p, "재작업").length + "건</p>";
      if (j.reviews.length) html += "<h3>책임자 결정 기록</h3>" + j.reviews.map(function (v) {
        return '<p class="sub">' + esc(when(v.at)) + " · " + esc(v.by) + " · <b>" + CHOICE[v.choice] + "</b> · " + esc(v.reason) + " (이탈 " + (v.eventIds.length + v.gapKeys.length) + "건)</p>";
      }).join("");
      if (waiting && !openItems(j, p.id)) {
        html += '<div class="result">TBM 이탈의 재허가 여부는 <b>변경 요청 검토</b>에서 결정합니다.</div><div class="actions"><button type="button" data-go="change">변경 요청 검토하기</button></div>';
      } else if (waiting) {
        var rv = "rv-" + p.id;
        var auto = unconfirmed(open);
        html += (auto ? '<div class="result">재허가 초안 <b>' + esc(open.no) + "</b> 이(가) 자동으로 작성되었습니다.</div>" : "") +
          '<h3>재허가 여부를 선택하세요</h3><p class="sub">이탈이 감지되면 재허가 초안은 자동으로 작성합니다. 재허가가 필요한지는 책임자가 현장과 원청 절차를 확인해 정합니다.</p>' +
          '<div class="grid"><label>결정하는 책임자 이름 *<input data-who="' + rv + '"></label><label>판단 사유 *<input data-why="' + rv + '"></label></div>' +
          '<div class="actions"><button data-act="review-repermit" data-id="' + p.id + '">재허가 필요 · ' + (auto ? "초안 검토하기" : open ? esc(open.no) + "에 반영" : "허가서 작성") + '</button><button data-act="review-keep" data-id="' + p.id + '">재허가 불필요' + (auto ? " · 초안 폐기" : "") + "</button></div>";
      }
      if (open) html += '<div class="actions"><button class="primary" data-act="open-permit" data-id="' + open.id + '">' + esc(open.no) + (unconfirmed(open) ? " 초안 보기" : " 열기") + "</button></div>";
      return html + "</article>";
    }).join("") : empty("검토할 공정이 없습니다.");
    $$(inputs).forEach(function (el) { el.value = typed[typedKey(el)] || ""; });
  }

  function decide(pid, choice) {
    var p = proc(pid), rv = "rv-" + pid, n = who(rv); if (!n) return;
    var whyBox = $('[data-why="' + rv + '"]'), why = whyBox.value.trim();
    if (!why) { whyBox.classList.add("invalid"); whyBox.focus(); return toast("판단 사유를 입력해야 처리됩니다."); }
    var open = openRework(pid), review = F.addReview(db, pid, choice, n, why, Date.now());
    if (!review) return refresh();
    trail(ref(p), "재허가 검토: " + CHOICE[choice], n, why + " (이탈 " + (review.eventIds.length + review.gapKeys.length) + "건)");
    $$('[data-who="' + rv + '"], [data-why="' + rv + '"]').forEach(function (el) { el.value = ""; });
    if (choice === "keep") {
      if (unconfirmed(open)) discardDraft(open, n, "재허가 불필요 결정");
      return commit("재허가 불필요 결정을 기록했습니다. 감지 기록과 발생 중인 알림은 그대로 남습니다.");
    }
    p.stopped = true;
    if (unconfirmed(open)) {
      var latest = buildPermit(p, "rework");
      open.fields = latest.fields; open.eventIds = latest.eventIds; open.confirmed = true;
      F.addHistory(db, open.no, "재허가 결정 · 초안 검토 시작", n, p.name, Date.now()); save();
      editingPermit = open.id; refresh(); return renderEditor(true);
    }
    if (!open) {
      var k = buildPermit(p, "rework"); db.permits.push(k);
      F.addHistory(db, k.no, "재작업 허가서 초안 작성", n, p.name, Date.now()); save();
      editingPermit = k.id; refresh(); return renderEditor(true);
    }
    if (open.status === "원청 전달") return commit("결정을 기록했습니다. " + open.no + " 는 이미 원청에 전달되어 내용은 바뀌지 않습니다.");
    var added = review.eventIds.map(function (i) { var e = F.byId(db.events, i); return when(e.at) + " " + e.text; })
      .concat(review.gapKeys.map(function (g) { return g.slice(g.indexOf("|") + 1); }));
    open.eventIds = open.eventIds.concat(review.eventIds);
    open.fields.reason = [open.fields.reason].concat(added).filter(Boolean).join("\n");
    open.reviewed = false; editingPermit = open.id; save(); refresh(); renderEditor(false);
    toast(open.no + " 의 재허가 사유에 추가했습니다. 다시 검토해 저장하세요.");
  }

  var PERMIT_FIELDS = [
    ["title", "허가서 제목", "공정 등록"], ["client", "원청사", "공정 등록"], ["zone", "작업 구역", "공정 등록"], ["workType", "작업 종류", "공정 등록"],
    ["start", "작업 시작", "공정 등록", "datetime-local"], ["end", "작업 종료", "공정 등록", "datetime-local"], ["manager", "작업 책임자", "공정 등록"],
    ["workers", "투입 작업자 (자격·연락처)", "작업자 등록", "area"], ["content", "작업 내용", "공정 등록", "area"], ["hazards", "위험요인", "공정 등록", "area"],
    ["measures", "안전조치", "공정 등록", "area"], ["ppe", "보호구", "공정 등록", "area"], ["isolation", "격리·차단 (LOTO)", "공정 등록", "area"], ["workOrder", "작업지시 번호", "공정 등록"], ["equipment", "설비·장치 번호", "공정 등록"], ["tools", "사용 공구·장비", "공정 등록", "area"], ["affected", "영향받는 구역·작업", "공정 등록", "area"], ["watcher", "감시인·입회자", "공정 등록"], ["emergency", "비상연락처", "공정 등록"], ["limits", "감시 기준", "공정 기준값과 원청 요건", "area"],
    ["reason", "재허가 사유", "감지 기록", "area"], ["basis", "관련 원청 요건", "원청 요건", "area"], ["records", "현장 작업 기록", "카메라·문서·작업 내역·가스 측정", "area"],
    ["actions", "재개 전 조치 사항 (담당자 작성)", "담당자 직접 입력", "area"]
  ];

  function buildPermit(p, kind) {
    var count = permitsOf(p.id).filter(function (x) { return x.kind === kind; }).length + 1;
    var base = p.permitNo;
    var j = F.judge(db, p.id);
    var limits = Object.keys(F.CRITERIA).filter(function (k) { return F.CRITERIA[k].kind === "max" || F.CRITERIA[k].kind === "min"; }).map(function (k) {
      var l = F.limitFor(db, p, k); return l ? F.CRITERIA[k].name + " " + l.value + F.CRITERIA[k].unit + " (" + l.source + ")" : "";
    }).filter(Boolean).join("\n");
    /* leave out what a person already decided needs no re-permit */
    var keptGaps = [];
    j.reviews.forEach(function (v) { if (v.choice === "keep") keptGaps = keptGaps.concat(v.gapKeys); });
    var evs = db.events.filter(function (e) { var v = e.reviewId && F.byId(db.reviews, e.reviewId); return e.processId === p.id && !e.resolvedBy && !(v && v.choice === "keep"); });
    var gaps = j.gaps.filter(function (g) { return keptGaps.indexOf(F.gapKey(g)) < 0; });
    var basis = [];
    j.matched.filter(function (m) { return evs.indexOf(m.event) >= 0; }).forEach(function (m) { m.requirements.forEach(function (r) { var t = r.client + " [재작업] " + F.CRITERIA[r.criterion].name + " " + r.value + " — " + r.note; if (basis.indexOf(t) < 0) basis.push(t); }); });
    gaps.forEach(function (g) { var r = F.byId(db.requirements, g.reqId); basis.push(r.client + " [" + r.category + "] " + r.note + " — " + g.text); });
    var records = db.logs.filter(function (l) { return l.zone === p.zone; }).map(function (l) { return when(l.at) + " " + names(l.workerIds) + " · " + l.content + " (" + l.source + ")"; }).join("\n");
    records = [records].concat(db.readings.filter(function (m) { return m.zone === p.zone; }).slice(-5).map(function (m) {
      return when(m.at) + " 측정 " + F.METRICS[m.metric].name + " " + m.value + F.METRICS[m.metric].unit + " (측정자 " + (m.by || "미입력") + " · 측정기 " + (m.device || "미입력") + ")";
    })).filter(Boolean).join("\n");
    var fields = {
      title: p.name + (kind === "rework" ? " 재작업 허가서" : " 작업허가서"), client: p.client, zone: p.zone, workType: p.workType,
      start: kind === "rework" ? "" : p.start, end: kind === "rework" ? "" : p.end, manager: p.manager,
      workers: p.workerIds.map(function (i) { var w = worker(i); return w ? [w.name, w.company || "소속 미입력", w.trade || "직종 미입력", w.quals || "자격 미입력", w.phone || "연락처 미입력"].join(" / ") : ""; }).filter(Boolean).join("\n"),
      content: p.content, hazards: p.hazards, measures: p.measures, ppe: p.ppe || "", isolation: [p.isolation, p.isolationNote].filter(Boolean).join(" · "), workOrder: p.workOrder || "", equipment: p.equipment || "", tools: p.tools || "", affected: p.affected || "", watcher: p.watcher || "", emergency: p.emergency || "", limits: limits,
      reason: kind === "rework" ? evs.map(function (e) { return when(e.at) + " " + e.text; }).concat(gaps.map(function (g) { return g.text; })).join("\n") : "",
      basis: kind === "rework" ? basis.join("\n") : "", records: kind === "rework" ? records : "", actions: ""
    };
    return {
      id: F.uid(db, "K"), no: kind === "rework" ? base + "-R" + count : base, kind: kind, processId: p.id, status: "작성",
      fields: fields, eventIds: kind === "rework" ? evs.map(function (e) { return e.id; }) : [], createdAt: Date.now()
    };
  }

  function renderEditor(animate) {
    var box = $("#permitEditor"), k = editingPermit && F.byId(db.permits, editingPermit);
    if (!k) { box.innerHTML = ""; return; }
    var locked = k.status === "원청 전달" || k.status === "승인" || k.status === "폐기" || unconfirmed(k);
    var fields = PERMIT_FIELDS.filter(function (f) { return k.kind === "rework" || ["reason", "basis", "records", "actions"].indexOf(f[0]) < 0; });
    box.innerHTML = '<form id="permitForm" class="card doc" novalidate><div class="permit-meta"><h2>' + esc(k.no) + " " + (k.kind === "rework" ? "재작업 허가서" : "작업허가서") + '</h2><span class="pill info">' + esc(unconfirmed(k) ? "자동 초안 · 결정 전" : k.status) + "</span></div>" +
      (unconfirmed(k) ? '<div class="result">자동으로 작성한 초안입니다. 위에서 <b>재허가 필요</b>를 선택하면 고치고 저장할 수 있습니다.</div>' : "") +
      (k.kind === "rework" && !locked ? '<p class="sub">점선으로 표시한 새 작업 시간과 재개 전 조치 사항은 예시입니다. 담당자가 확인해 실제 내용으로 고친 뒤 저장하세요.</p>' : "") +
      (changeOf(k) ? '<div class="result">작업범위 변경 요청 <b>' + esc(changeOf(k).no) + "</b> 을(를) 반영한 재허가서입니다. 저장한 뒤 <b>원청 전달</b>에서 보내면 원청이 변경과 재허가를 함께 승인합니다.</div>" : "") +
      (k.rejectReason && k.status === "반려" ? '<div class="result bad">반려 사유: ' + esc(k.rejectReason) + "</div>" : "") +
      '<div class="grid">' + fields.map(function (f) {
        var v = k.fields[f[0]] || "", attrs = 'data-field="' + f[0] + '"' + (locked ? " disabled" : "");
        var control = f[3] === "area" ? "<textarea rows=\"" + Math.min(6, Math.max(2, v.split("\n").length)) + '" ' + attrs + ">" + esc(v) + "</textarea>" : '<input type="' + (f[3] || "text") + '" value="' + esc(v) + '" ' + attrs + ">";
        return '<label class="' + (f[3] === "area" ? "wide" : "") + '">' + f[1] + control + "<small>" + (f[2] === "담당자 직접 입력" ? f[2] : "자동 작성 출처: " + f[2]) + "</small></label>";
      }).join("") + '</div><p class="errors" aria-live="polite"></p>' +
      (locked ? "" : '<div class="actions"><button class="primary">검토 내용 저장 · 원청 전달 단계로</button></div>') + "</form>";
    if (animate) box.scrollIntoView({ behavior: "smooth", block: "start" });
    var p = proc(k.processId), linked = changeOf(k);
    if (k.kind === "rework" && !locked && p) {
      var times = linked ? Object.assign({}, p, linked.after) : p;
      example($('[data-field="start"]', box), times.start);
      example($('[data-field="end"]', box), times.end);
      example($('[data-field="actions"]', box), "예시: 환기 후 가스 재측정, 작업구역 재확인");
    }
  }

  function permitCard(k, side) {
    var p = proc(k.processId);
    var pill = { "작성": "warn", "원청 전달": "info", "승인": "ok", "반려": "bad", "폐기": "" }[k.status];
    var html = '<div class="permit-item"><b>' + esc(k.no) + "</b> " + esc(k.fields.title) + ' <span class="pill ' + pill + '">' + esc(unconfirmed(k) ? "자동 초안 · 결정 전" : k.status) + "</span><dl><dt>구역·시간</dt><dd>" + esc(k.fields.zone) + " · " + when(F.ms(k.fields.start)) + " ~ " + when(F.ms(k.fields.end)) + "</dd>" +
      (k.fields.reason ? "<dt>사유</dt><dd>" + esc(k.fields.reason) + "</dd>" : "") + (k.sentBy ? "<dt>전달</dt><dd>" + esc(k.sentBy) + " · " + when(k.sentAt) + "</dd>" : "") +
      (k.decidedBy ? "<dt>원청 처리</dt><dd>" + esc(k.decidedBy) + " · " + when(k.decidedAt) + (k.rejectReason ? " · " + esc(k.rejectReason) : "") + "</dd>" : "") +
      (k.resumedBy ? "<dt>작업 재개</dt><dd>" + esc(k.resumedBy) + " · " + when(k.resumedAt) + "</dd>" : "") + "</dl>";
    var linked = changeOf(k);
    if (linked) {
      var wait = k.status === "원청 전달" && side !== "out" ? F.changeBlocker(db, linked) : "";
      html += '<div class="result"><b>작업범위 변경 ' + esc(linked.no) + " 포함</b> · 승인하면 아래 변경이 함께 반영됩니다.</div>" +
        (linked.status === "승인" || !p ? "" : diffTable(Object.assign({}, p, linked.before), Object.assign({}, p, linked.after))) + (wait ? '<div class="result bad">지금은 승인할 수 없습니다. ' + esc(wait) + "</div>" : "");
    }
    if (side === "out") {
      if (unconfirmed(k)) {
        html += '<p class="sub">재허가 여부를 결정해야 전달할 수 있습니다.</p><button data-act="open-permit" data-id="' + k.id + '">초안 보기 · 재허가 여부 결정</button>';
      } else if (k.status === "작성" || k.status === "반려") {
        html += '<button data-act="open-permit" data-id="' + k.id + '">검토·수정</button>';
        if (k.reviewed) html += '<input data-who="' + k.id + '" placeholder="전달하는 책임자 이름"><div class="actions"><button class="primary" data-act="send" data-id="' + k.id + '">원청에 전달</button></div>';
        else html += '<p class="sub">검토 내용을 저장해야 전달할 수 있습니다.</p>';
      }
      if (k.kind === "rework" && k.status === "승인" && !k.resumedAt && p && !p.closed)
        html += '<input data-who="' + k.id + '" placeholder="작업 재개를 확인하는 책임자 이름"><div class="actions"><button class="primary" data-act="resume" data-id="' + k.id + '">현장 확인 후 작업 재개</button></div>';
    } else if (k.status === "원청 전달") {
      html += '<details><summary>허가서 전체 내용</summary><dl>' + PERMIT_FIELDS.filter(function (f) { return k.fields[f[0]]; }).map(function (f) { return "<dt>" + f[1] + "</dt><dd>" + esc(k.fields[f[0]]) + "</dd>"; }).join("") + "</dl></details>" +
        '<input data-who="' + k.id + '" placeholder="원청 담당자 이름"><input data-why="' + k.id + '" placeholder="반려할 경우 사유"><div class="actions"><button class="primary" data-act="approve" data-id="' + k.id + '">승인</button><button class="danger" data-act="reject" data-id="' + k.id + '">반려</button></div>';
    }
    return html + "</div>";
  }
  function renderDeliver() {
    var out = db.permits.slice().reverse();
    var inb = out.filter(function (k) { return k.sentAt; });
    $("#outbox").innerHTML = out.length ? out.map(function (k) { return permitCard(k, "out"); }).join("") : empty("작성된 허가서가 없습니다.");
    $("#outbox").closest(".card").hidden = role !== "manager";
    $("#inbox").closest(".card").hidden = role !== "client";
    $("#inbox").innerHTML = inb.length ? inb.map(function (k) { return permitCard(k, "in"); }).join("") : empty("전달받은 허가서가 없습니다.");
    var handover = db.history.filter(function (h) { return !h.scope; }).reverse();
    $("#historyList").innerHTML = handover.length ? table(["시각", "허가번호", "처리", "처리자", "비고"], handover.map(function (h) {
      return "<tr><td>" + when(h.at) + "</td><td>" + esc(h.permitNo) + "</td><td>" + esc(h.action) + "</td><td>" + esc(h.by) + "</td><td>" + esc(h.note) + "</td></tr>";
    })) : empty("이력이 없습니다.");
  }

  /* ── pictures ──────────────────────────────────────────── */
  var IMAGE = /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+\/=]+$/;
  function safeImage(v) { return typeof v === "string" && IMAGE.test(v) ? v : ""; }

  var JOBS = [["weld", /용접|화기|절단/], ["gas", /가스|측정/], ["radio", /무전|연락|교신/], ["watch", /화재 ?감시|감시|안전|관리/], ["carry", /운반|자재|하역|반입/], ["wrench", /밸브|배관|정비|체결|보수/], ["inspect", /점검|검사|확인|기록/]];
  var EXAMPLE_JOBS = [["wrench", "밸브·압력계 점검"], ["gas", "가스 측정"], ["radio", "무전 연락"], ["weld", "배관 용접"], ["carry", "자재 운반"]];
  /* made-for-the-demo footage of a kind of job. It is not a recording of the registered worker or the site. */
  var CLIPS = { wrench: "valve-check", inspect: "valve-check", gas: "gas-measure", radio: "radio-call" };
  var camMode = "video", wallKey = "", focused = "";
  /* the space each kind of job is staged in; the permit zone stays whatever the process says */
  var SPACES = { basement: "지하 펌프실", indoor: "실내 설비실", outdoor: "옥외 배관 구역" };
  var SPACE_OF = { wrench: "basement", inspect: "basement", gas: "indoor", carry: "indoor", radio: "outdoor", watch: "outdoor", weld: "outdoor" };
  function staged(person) { person.space = SPACE_OF[person.task.kind] || "outdoor"; return person; }
  function placeOf(person) { return SPACES[person.space]; }
  function clipOf(person) { return person && person.task ? CLIPS[person.task.kind] || "" : ""; }
  function clipSrc(name, ext) { return "./assets/videos/" + name + "." + ext; }
  function statusOf(person) { return person.preview ? "공정 미배정 · 미리보기" : (person.onSite ? "작업 중 (태그 기준)" : "시작 태그 전") + " · 허가 구역 " + person.zone; }
  function videoTag(name) { return '<video muted loop playsinline autoplay preload="metadata" poster="' + clipSrc(name, "jpg") + '" src="' + clipSrc(name, "mp4") + '"></video>'; }
  function play(video) { var wait = video && video.play(); if (wait && wait.catch) wait.catch(function () {}); }

  function renderWall(crew, me) {
    var on = current === "camera" && camMode === "video" && !!me;
    $("#camWall").hidden = !on;
    $("#stage").classList.toggle("video", on);
    $("#camAngles").hidden = camMode === "video" && !!me;
    $$("#camMode [data-cammode]").forEach(function (b) { b.classList.toggle("on", b.dataset.cammode === (on ? "video" : "3d")); });
    if (!on) { $$("#camWall video").forEach(function (v) { v.pause(); }); return; }
    $("#camHud").hidden = true;
    /* the players are rebuilt only when the people or their jobs change, so footage does not restart */
    var key = crew.map(function (x) { return x.id + ":" + clipOf(x); }).join("|");
    if (key !== wallKey) {
      wallKey = key;
      $("#cwStrip").innerHTML = crew.map(function (x) {
        var clip = clipOf(x);
        return '<button type="button" class="cw-tile" data-act="cam-worker" data-id="' + esc(x.id) + '">' + (clip ? videoTag(clip) : '<span class="cw-empty">영상 없음</span>') + '<span class="cw-cap"><b></b><small></small></span></button>';
      }).join("");
    }
    $$("#cwStrip .cw-tile").forEach(function (tile) {
      var x = crew.filter(function (c) { return c.id === tile.dataset.id; })[0]; if (!x) return;
      tile.classList.toggle("on", x.id === me.id);
      tile.setAttribute("aria-pressed", x.id === me.id ? "true" : "false");
      $("b", tile).textContent = x.name + " · " + placeOf(x);
      $("small", tile).textContent = x.task.label;
      play($("video", tile));
    });
    var clip = clipOf(me), main = $("#cwMain");
    if (main.dataset.clip !== clip) {
      main.dataset.clip = clip;
      main.innerHTML = clip ? videoTag(clip) : '<div class="cw-none"><b>이 작업의 영상은 없습니다</b><span>위의 "3D 위치"에서 작업자의 위치와 동작을 확인하세요.</span></div>';
    }
    play($("video", main));
    $("#cwName").textContent = me.name + " · " + placeOf(me);
    $("#cwTask").textContent = me.task.label;
    $("#cwState").textContent = statusOf(me);
    $("#cwState").className = me.onSite ? "live" : "";
    $("#cwNote").hidden = !clip;
    tickClock();
  }
  function tickClock() { var d = new Date(); $("#cwClock").textContent = pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()); }
  setInterval(function () { if (current === "camera" && !$("#camWall").hidden) tickClock(); }, 1000);
  function taskOf(w) {
    var log = db.logs.filter(function (l) { return l.workerIds.indexOf(w.id) >= 0; }).sort(function (a, b) { return b.at - a.at; })[0];
    var sources = [log && log.content, w.trade];
    for (var i = 0; i < sources.length; i++) {
      var text = String(sources[i] || "").replace(/\s*\(예시\)/g, "").trim();
      var hit = text && JOBS.filter(function (j) { return j[1].test(text); })[0];
      if (hit) return { kind: hit[0], label: text.length > 14 ? text.slice(0, 13) + "…" : text };
    }
    var pick = EXAMPLE_JOBS[Math.max(0, db.workers.indexOf(w)) % EXAMPLE_JOBS.length];
    return { kind: pick[0], label: pick[1] + "(예시)" };
  }

  function people(onlyOnSite) {
    var crew = db.workers.map(function (w) {
      var at = F.workerZone(db, w.id);
      return at && (!onlyOnSite || at.onSite) ? { id: w.id, name: w.name, zone: at.zone, onSite: at.onSite, avatar: safeImage(w.avatar), role: w.trade || "", task: taskOf(w) } : null;
    }).filter(Boolean).map(staged);
    /* before anyone is assigned to work, the camera previews the registered team and says so */
    if (!crew.length && !onlyOnSite) crew = db.workers.slice(0, 3).map(function (w) {
      return { id: w.id, name: w.name, zone: "V-203", onSite: false, preview: true, avatar: safeImage(w.avatar), role: w.trade || "", task: taskOf(w) };
    }).map(staged);
    return crew;
  }

  /* ── worker / zone camera ──────────────────────────────── */
  function renderCamera(refocus) {
    var models = zoneModels(), crew = people(false);
    if (camWorker && !crew.some(function (p) { return p.id === camWorker; })) camWorker = null;
    if (!camWorker && crew.length) camWorker = (crew.filter(function (p) { return p.onSite; })[0] || crew[0]).id;
    var me = crew.filter(function (p) { return p.id === camWorker; })[0];
    if (me) camZone = me.zone;
    else if (!models.some(function (z) { return z.zone === camZone; })) camZone = models[0] ? models[0].zone : null;
    $("#camWorkers").innerHTML = crew.length ? '<span class="row-label">작업자 캠</span>' + crew.map(function (p) {
      return '<button type="button" class="' + (p.id === camWorker ? "on" : "") + '" data-act="cam-worker" data-id="' + esc(p.id) + '">' + esc(p.name) + " · " + placeOf(p) + (p.onSite ? " · 작업 중" : "") + "</button>";
    }).join("") : "";
    $("#camZones").innerHTML = crew.length ? "" : empty("작업자를 등록하면 카메라가 생깁니다.");
    var open = F.openSessions(db).filter(function (t) { return t.zone === camZone; });
    var m = models.filter(function (z) { return z.zone === camZone; })[0];
    $("#camHud").hidden = current !== "camera" || !camZone;
    $("#camHud b").textContent = "CAM · " + (me ? me.name + " · " + placeOf(me) : camZone || "");
    $("#camHud span").textContent = me ? statusOf(me) : "태그 인원: " + ((m && m.workers.join(", ")) || "없음");
    $("#camTags").innerHTML = me && !me.preview ?'<button type="button" class="' + (me.onSite ? "" : "primary") + '" data-act="cam-tag" data-id="' + esc(me.id) + '">' + esc(me.name) + (me.onSite ? " 작업 종료 태그" : " 작업 시작 태그") + " (화면·시연)</button>" : "";
    var allowed = db.workers.slice().sort(function (a, b) {
      var on = function (w) { return open.some(function (t) { return t.workerId === w.id; }) ? 0 : 1; };
      return on(a) - on(b);
    });
    keepFill($("#logForm [name=workerId]"), options(allowed.map(function (w) { return [w.id, w.name + " · " + (w.trade || "직종 미입력") + (open.some(function (t) { return t.workerId === w.id; }) ? " (이 구역 작업 중)" : "")]; }), "작업자 선택"));
    var logs = db.logs.filter(function (l) { return l.zone === camZone; }).map(function (l) { return { at: l.at, who: names(l.workerIds), what: l.content + (l.until ? " (~" + l.until + ")" : ""), src: l.source }; })
      .concat(db.tags.filter(function (t) { return t.zone === camZone; }).map(function (t) { var w = t.workerId && worker(t.workerId); return { at: t.at, who: w ? w.name : "미등록 " + t.card, what: t.action === "in" ? "작업 시작 태그" : "작업 종료 태그", src: t.source }; }))
      .concat(db.events.filter(function (e) { return e.zone === camZone; }).map(function (e) { return { at: e.at, who: "감지", what: e.text, src: "자동 감지" }; }))
      .sort(function (a, b) { return b.at - a.at; });
    $("#zoneLogs").innerHTML = logs.length ? table(["시각", "작업자", "내역", "등록 방식"], logs.map(function (l) { return "<tr><td>" + when(l.at) + "</td><td>" + esc(l.who) + "</td><td>" + esc(l.what) + "</td><td>" + esc(l.src) + "</td></tr>"; })) : empty("이 구역의 작업 내역이 없습니다.");
    if (me && lastLogWorker !== me.id) { $("#logForm [name=workerId]").value = me.id; lastLogWorker = me.id; }
    C.setPeople(crew);
    renderWall(crew, me);
    /* also move the camera when a new job puts the selected worker in another space */
    var seat = me ? me.id + ":" + me.space : "";
    if (refocus || seat !== focused) { if (me) C.focusWorker(me.id); else if (camZone) C.focus(camZone); }
    focused = seat;
    renderSaved();
    renderDoc();
  }

  /* ── the record that writes itself beside the camera ───── */
  var lastLogWorker = null, docKey = null, docSeen = {}, viewingDoc = null, shotTimer = null;

  function hm(t) { var d = new Date(t); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function docRows(d) {
    var i = d.info;
    return [
      ["작업자", i.name], ["소속·직종", [i.company, i.trade].filter(Boolean).join(" · ") || "미입력"], ["자격·교육", i.quals || "미입력"],["작업명", i.work], ["허가번호", i.permit], ["작업 위치", i.zone],
      ["허가 시간", i.allowed.map(function (a) { return when(a.start) + " ~ " + when(a.end); }).join(", ")],
      ["작업 시작", i.first ? when(i.first) : ""], ["작업 종료", i.last ? when(i.last) : d.onSite ? "작업 중" : ""],
      ["작업 시간", i.first ? Math.floor(i.minutes / 60) + "시간 " + (i.minutes % 60) + "분" : ""], ["작업 내용", i.content]
    ];
  }

  /* fresh = keys that were not on screen before; they are written in one after another */
  function docHtml(d, shots, meta, fresh) {
    function cls(key) { return fresh && fresh[key] ? ' class="writing"' : ""; }
    var html = "<h2>작업기록서</h2><p class=\"doc-no\">" + esc(meta.no) + "</p><table><tbody>" + docRows(d).map(function (r) {
      return "<tr" + cls("f:" + r[0] + "=" + r[1]) + "><th>" + r[0] + "</th><td>" + (r[1] ? esc(r[1]) : '<span style="color:#667885">기록 대기</span>') + "</td></tr>";
    }).join("") + "</tbody></table><h4>작업 경과 " + d.lines.length + "건 · 이상 감지 " + d.alarms + "건</h4>" +
      (d.lines.length ? d.lines.map(function (l) {
        var c = fresh && fresh["l:" + l.key];
        return '<div class="doc-line' + (l.alarm ? " alarm" : "") + (c ? " writing" : "") + '"' + "><time>" + hm(l.at) + "</time><span>" + esc(l.text) + "<small>" + esc(l.source) + "</small></span></div>";
      }).join("") : '<p style="color:#71838F">사원증 태그, 작업 내역, 측정값이 입력되면 여기에 시간순으로 작성됩니다.</p>') +
      ((meta.tagShots || []).length ? '<h4>태그 순간 웹캠 화면</h4><div class="doc-shots">' + meta.tagShots.map(function (s) {
        return '<figure' + cls("w:" + s.id) + '><img alt="태그 순간 웹캠 화면" src="' + safeImage(s.img) + '"><figcaption>' + esc(captionOf(s)) + "</figcaption></figure>";
      }).join("") + "</div>" : "") +
      "<h4>가상 카메라 화면 (CAD)</h4>" + (shots.length ? '<div class="doc-shots">' + shots.map(function (s) {
        return "<figure" + cls("s:" + s.id) + '><img alt="CAD 가상 카메라 화면" src="' + safeImage(s.img) + '"><figcaption>' + esc(s.caption) + "</figcaption></figure>";
      }).join("") + "</div>" : '<p style="color:#71838F">새 기록이 생기면 그 시점의 카메라 화면이 첨부됩니다.</p>') +
      '<div class="doc-sign"><div>작업자 확인</div><div>책임자 확인' + (meta.by ? "<br><b>" + esc(meta.by) + "</b> · " + when(meta.at) : "") + "</div></div>" +
      '<p style="margin-top:10px;font-size:10.5px;color:#71838F">등록·태그·입력 데이터로 자동 작성한 시연용 문서입니다. 카메라 화면은 CAD 가상 화면이며 영상 분석 결과가 아닙니다.</p>';
    return html;
  }

  function renderDoc() {
    var box = $("#liveDoc");
    if (current !== "camera") return;
    var saved = viewingDoc && F.byId(db.docs, viewingDoc);
    var d = saved ? saved.data : camWorker ? F.workDoc(db, camWorker, Date.now()) : null;
    if (!d) {
      docKey = null;
      box.innerHTML = '<div class="doc-empty">작업자 캠을 선택하면<br>작업 기록서가 자동으로 작성됩니다.</div>';
      return;
    }
    var key = saved ? saved.id : d.workerId;
    if (docKey !== key) { docKey = key; docSeen = {}; }
    var shots = saved ? saved.shots : db.shots.filter(function (s) { return s.workerId === d.workerId; }).slice(-4);
    var tagShots = saved ? saved.tagShots || [] : tagShotsOf(d.workerId);
    var keys = docRows(d).map(function (r) { return "f:" + r[0] + "=" + r[1]; }).concat(d.lines.map(function (l) { return "l:" + l.key; }), shots.map(function (s) { return "s:" + s.id; }), tagShots.map(function (s) { return "w:" + s.id; }));
    var fresh = {};
    keys.forEach(function (k) { if (!docSeen[k]) { fresh[k] = true; docSeen[k] = true; } });
    var scroller = $(".doc-body", box), top = scroller ? scroller.scrollTop : 0;
    var today = new Date(), stamp = "" + today.getFullYear() + pad(today.getMonth() + 1) + pad(today.getDate());
    var name = box.querySelector("[name=docBy]"), typed = name ? name.value : "";
    box.innerHTML = '<div class="doc-bar">' + (saved
      ? '<b>저장본</b><button type="button" data-act="doc-live">실시간 보기</button>'
      : '<b>● 자동 작성 중</b><input name="docBy" placeholder="확인자 이름" aria-label="확인자 이름" style="width:110px;min-height:30px;background:#fff;color:#17232D;border-color:#B8C6D2;font-size:12px"><button type="button" class="primary" data-act="doc-save">확인 후 저장</button>') +
      '<button type="button" data-act="doc-print">인쇄·PDF</button></div><div class="doc-body">' +
      docHtml(d, shots, saved ? { no: saved.no, by: saved.by, at: saved.at, tagShots: tagShots } : { no: "WR-" + stamp + "-" + d.workerId, tagShots: tagShots }, fresh) + "</div>";
    if (!saved && typed) box.querySelector("[name=docBy]").value = typed;
    if (!saved) example(box.querySelector("[name=docBy]"), typed || "예시 확인자");
    var body = $(".doc-body", box);
    var newLine = Object.keys(fresh).filter(function (k) { return k.indexOf("l:") === 0; });
    body.scrollTop = top;
    if (newLine.length && top > 0) { var el = $$(".doc-line.writing", body).slice(-1)[0]; if (el) body.scrollTop = el.offsetTop - body.offsetTop - 80; }
    if (!saved && d.lines.length) scheduleShot(d);
  }

  /* attaches one camera frame per newest record line, once the CAD camera has settled */
  function scheduleShot(d) {
    var last = d.lines[d.lines.length - 1];
    var mark = d.workerId + "|" + d.lines.length + "|" + last.key;
    if (db.shots.some(function (s) { return s.mark === mark; })) return;
    clearTimeout(shotTimer);
    var tries = 0;
    shotTimer = setTimeout(function take() {
      if (current !== "camera" || camWorker !== d.workerId || viewingDoc) return;
      if (!C.ready()) { if (++tries < 40) shotTimer = setTimeout(take, 400); return; }
      var img = safeImage(C.snapshot());
      if (!img) return;
      var angle = $("#camAngles .on");
      db.shots.push({ id: F.uid(db, "S"), workerId: d.workerId, mark: mark, img: img, caption: when(Date.now()) + " · " + d.zone + " · " + (angle ? angle.textContent : "CAM A") });
      while (db.shots.length > 12) db.shots.shift();
      save(); renderDoc();
    }, 1100);
  }

  function autoRecord(workerId) {
    var data = F.workDoc(db, workerId, Date.now()); if (!data) return null;
    var d = new Date(), no = "WR-" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + workerId + "-" + (db.docs.filter(function (x) { return x.data.workerId === workerId; }).length + 1);
    db.docs.push({ id: F.uid(db, "D"), no: no, by: "", at: Date.now(), auto: true, data: data, tagShots: tagShotsOf(workerId), shots: db.shots.filter(function (s) { return s.workerId === workerId; }).slice(-4) });
    while (db.docs.length > 10) db.docs.shift();
    trail(data.info.permit || no, "작업 기록서 자동 작성", "시스템", no + " · " + data.info.name);
    return no;
  }
  function renderDocs() {
    var typed = {};
    $$("#docList [data-who]").forEach(function (i) { typed[i.dataset.who] = i.value; });
    $("#docList").innerHTML = db.docs.length ? db.docs.slice().reverse().map(function (x) {
      return '<article class="card"><header class="permit-meta"><h2>' + esc(x.no) + " · " + esc(x.data.info.name) + '</h2><span class="pill ' + (x.by ? "ok" : "warn") + '">' + (x.by ? "확인 " + esc(x.by) : "확인 대기") + "</span></header>" +
        '<p class="sub">' + when(x.at) + (x.auto ? " · 작업 종료 시 자동 작성" : " · 현장에서 저장") + "</p>" +
        '<details><summary>기록서 내용 보기</summary><div class="live-doc doc-static"><div class="doc-body">' + docHtml(x.data, x.shots || [], { no: x.no, by: x.by, at: x.checkedAt || x.at, tagShots: x.tagShots }) + "</div></div></details>" +
        (x.by ? "" : '<div class="grid"><label>확인하는 책임자 이름 *<input data-who="doc-' + x.id + '"></label></div><div class="actions"><button type="button" class="primary" data-act="doc-check" data-id="' + x.id + '">내용 확인</button></div>') + "</article>";
    }).join("") : empty("작업 기록서가 없습니다. 작업 종료 태그가 기록되면 자동으로 작성됩니다.");
    $$("#docList [data-who]").forEach(function (i) { if (typed[i.dataset.who]) i.value = typed[i.dataset.who]; });
  }

  function renderSaved() {
    $("#savedDocs").innerHTML = db.docs.length ? table(["문서번호", "작업자", "저장 시각", "확인자", ""], db.docs.slice().reverse().map(function (x) {
      return "<tr><td>" + esc(x.no) + "</td><td>" + esc(x.data.info.name) + "</td><td>" + when(x.at) + "</td><td>" + esc(x.by || "확인 대기") + '</td><td><div class="row"><button data-act="doc-open" data-id="' + esc(x.id) + '">보기</button></div></td></tr>';
    })) : empty("저장한 작업 기록서가 없습니다.");
  }

  /* ═══ work scope: TBM comparison, change requests, supervisor alerts, history ═══ */
  /* scope entries are kept apart from the permit hand-over history */
  function trail(ref, action, by, note) { db.history.push({ at: Date.now(), permitNo: ref || "-", action: action, by: by, note: note || "", scope: true }); }
  function ref(p) { return p ? p.permitNo || p.name : "-"; }
  function activeProcesses() { return db.processes.filter(function (p) { return !p.closed; }); }
  function scopeDeviation(pid) { return liveEvents().filter(function (e) { return e.processId === pid && e.type === "scope"; }); }
  function pendingChange(pid) { return db.changes.filter(function (c) { return c.processId === pid && (c.status === "요청" || c.status === "허가서 작성" || c.status === "원청 전달"); })[0] || null; }
  function dl(rows) { return "<dl>" + rows.map(function (r) { return "<dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1] || "미등록") + "</dd>"; }).join("") + "</dl>"; }

  function scopeSummary(p) {
    return '<div class="scope-box"><b>허용 작업범위 · ' + esc(ref(p)) + "</b>" + dl([
      ["계약", [p.contractNo, p.contractor].filter(Boolean).join(" · ")], ["구역 · 종류", p.zone + " · " + p.workType],
      ["시간", when(F.ms(p.start)) + " ~ " + when(F.ms(p.end))], ["투입", names(p.workerIds) + (p.maxPeople ? " (최대 " + p.maxPeople + "명)" : "")],
      ["허용 작업 항목", p.includes], ["계약 제외 작업", p.excludes], ["보호구", p.ppe], ["격리·차단", [p.isolation, p.isolationNote].filter(Boolean).join(" · ")],
      ["작업지시·설비", [p.workOrder, p.equipment].filter(Boolean).join(" · ")], ["공구·장비", p.tools], ["영향받는 구역·작업", p.affected], ["감시인·입회자", p.watcher], ["비상연락처", p.emergency], ["계약 근거", p.clause], ["관리감독자", p.supervisor || p.manager]
    ]) + "</div>";
  }

  function compareHtml(cmp) {
    return table(["대조 항목", "허용 범위", "오늘 TBM", "결과"], cmp.rows.map(function (r) {
      var s = r.ok === null ? ["", "대조 안 함"] : r.ok ? ["ok", "범위 안"] : ["bad", "범위 이탈"];
      return '<tr class="' + (r.ok === false ? "out" : "") + '"><td><b>' + esc(r.label) + "</b></td><td>" + esc(r.allowed) + "</td><td>" + esc(r.actual) +
        (r.note && r.note !== r.actual ? "<small>" + esc(r.note) + "</small>" : "") + '</td><td><span class="pill ' + s[0] + '">' + s[1] + "</span></td></tr>";
    }));
  }

  var tbmSampleFor = null;
  /* switching to another process drops the example made for the previous one */
  function dropTbmExample(p) {
    if (!tbmSampleFor || (p ? p.id === tbmSampleFor : tbmSampleFor === "preview")) return;
    $$("#tbmForm .eg").forEach(function (el) { el.value = ""; });
    unmark($("#tbmForm"));
    $$("#tbmWorkers input").forEach(function (i) { i.checked = false; });
    tbmSampleFor = null;
  }

  function addChange(p, t, by, why, auto) {
    var count = db.changes.filter(function (c) { return c.processId === p.id; }).length + 1;
    var c = Object.assign({ id: F.uid(db, "C"), no: ref(p) + "-C" + count, processId: p.id, tbmId: t.id, status: "요청", by: by, reason: why, auto: auto, at: Date.now() }, F.proposeChange(db, p, t));
    db.changes.push(c);
    trail(c.no, auto ? "작업범위 변경 요청 (자동 전달)" : "작업범위 변경 요청", by, why + " / " + F.diffText(F.scopeDiff(db, p, Object.assign({}, p, c.after))));
    return c;
  }
  function changeable(p, t) { return F.scopeDiff(db, p, Object.assign({}, p, F.proposeChange(db, p, t).after)).length > 0; }

  /* compares what is in the TBM inputs right now; nothing is recorded until it is submitted */
  function previewTbm() {
    var f = $("#tbmForm"), box = $("#tbmPreview"), d = read0(f), p = d.processId && proc(d.processId);
    d.workerIds = checked($("#tbmWorkers"));
    var ready = p && d.workerIds.length && ["date", "start", "end", "zone", "workType", "items"].every(function (k) { return d[k]; }) && d.end > d.start;
    if (!ready) { box.className = "result"; box.textContent = activeProcesses().length ? "오늘 작업을 입력하면 작업범위와 자동으로 대조합니다." : "원청이 작업범위를 저장하면 아래 입력 내용을 자동으로 대조합니다."; return; }
    var cmp = F.compareScope(db, p, d), n = cmp.deviations.length;
    box.className = "result" + (n ? " bad" : "");
    box.textContent = n
      ? "자동 대조(제출 전): 범위 이탈 " + n + "건 — " + cmp.deviations.map(function (x) { return x.label; }).join(", ") + ". 제출하면 관리자에게 알림" + (!pendingChange(p.id) && changeable(p, d) ? "과 변경 요청" : "") + "이 자동으로 전달됩니다."
      : "자동 대조(제출 전): 대조한 항목은 모두 범위 안입니다.";
  }
  function tbmNext(p, t) {
    var c = pendingChange(p.id);
    if (c) return '<div class="result">변경 요청 <b>' + esc(c.no) + "</b> 이(가) " + (c.status === "원청 전달" ? "관리자 검토를 거쳐 원청의 최종 승인을 기다립니다." : c.status === "허가서 작성" ? "관리자 검토를 마쳐 재허가서를 작성 중입니다." : "관리자에게 " + (c.auto ? "자동으로 " : "") + "전달되었습니다. 재허가 여부는 관리자가 검토하며 결정합니다.") + " 원청 승인 전까지 작업범위는 그대로입니다." +
      (c.tbmId !== t.id ? " 이번 TBM보다 먼저 보낸 요청이므로, 처리된 뒤 남은 이탈은 다시 요청해야 합니다." : "") + " " + (c.status === "원청 전달" ? roleLink("client", "change", "원청 화면 열기") : managerLink("change", "관리자 화면 열기")) + "</div>";
    if (!changeable(p, t)) return '<div class="result bad">작업범위를 바꿔 해결할 수 있는 이탈이 아닙니다. 작업자와 TBM 내용을 확인하세요.</div>';
    return '<div class="actions"><button type="button" data-go="change">변경 요청 다시 작성</button></div>';
  }

  function renderTbm() {
    var list = activeProcesses(), sel = $("#tbmForm [name=processId]");
    var before = sel.value;
    sel.innerHTML = options(list.map(function (p) { return [p.id, p.name + " · " + ref(p)]; }), list.length ? "작업범위(공정) 선택" : "원청이 공정을 저장하면 선택됩니다");
    sel.value = before; if (sel.selectedIndex < 0) sel.selectedIndex = 0;
    if (!sel.value && list.length) sel.value = list[0].id;
    var p = sel.value ? proc(sel.value) : null;
    $("#tbmScope").innerHTML = p ? scopeSummary(p) : (list.length ? empty("대조할 작업범위를 선택하세요.") : empty("원청이 작업범위를 먼저 등록해야 합니다.") + '<p class="sub">' + clientLink("원청 화면에서 등록하기") + "</p>");
    workerChecks($("#tbmWorkers"));
    dropTbmExample(p);
    var t = p && F.latestTbm(db, p.id);
    if (!t) { $("#tbmResult").innerHTML = ""; }
    else {
      var cmp = F.compareScope(db, p, t), n = cmp.deviations.length;
      $("#tbmResult").innerHTML = '<article class="card verdict ' + (n ? "required" : "none") + '"><header><h2>' + (n ? "범위 이탈 " + n + "건 · 해당 작업 착수 보류 권고" : "대조한 항목은 모두 범위 안입니다") +
        '</h2><span class="pill ' + (n ? "bad" : "ok") + '">' + esc(t.date + " TBM") + "</span></header>" +
        '<p class="sub">' + esc(t.by) + " 입력 · " + when(t.at) + (cmp.skipped.length ? " · 작업범위에 등록하지 않아 대조하지 않은 항목 " + cmp.skipped.length + "개" : "") + " · 착수 여부는 책임자가 결정합니다.</p>" +
        compareHtml(cmp) + (n ? tbmNext(p, t) : "") +
        (n && unconfirmed(openRework(p.id)) ? '<div class="result">재허가 초안 <b>' + esc(openRework(p.id).no) + "</b> 도 자동으로 작성했습니다. 재허가 여부는 관리자가 결정합니다. " + managerLink("judge", "초안 확인") + "</div>" : "") + "</article>";
    }
    $("#tbmList").innerHTML = db.tbms.length ? table(["입력 시각", "작업범위", "작업 일시", "구역", "작업 항목", "입력자", "제출 당시 결과"], db.tbms.slice().reverse().map(function (x) {
      return "<tr><td>" + when(x.at) + "</td><td>" + esc(ref(proc(x.processId))) + "</td><td>" + esc(x.date + " " + x.start + "~" + x.end) + "</td><td>" + esc(x.zone) + "</td><td>" + esc(x.items) + "</td><td>" + esc(x.by) +
        '</td><td><span class="pill ' + (x.outCount ? "bad" : "ok") + '">' + (x.outCount ? "이탈 " + x.outCount + "건" : "범위 안") + "</span></td></tr>";
    })) : empty("제출한 TBM이 없습니다.");
  }

  function diffTable(before, after) {
    var diff = F.scopeDiff(db, before, after);
    return diff.length ? table(["변경 항목", "현재 허용 범위", "요청하는 범위"], diff.map(function (d) {
      return "<tr><td><b>" + esc(d.label) + "</b></td><td>" + esc(d.before) + "</td><td><b>" + esc(d.after) + "</b></td></tr>";
    })) : empty("작업범위 항목을 바꿔서 해결할 수 있는 차이가 없습니다. TBM 또는 작업자 자격을 확인하세요.");
  }

  var CHANGE_PILL = { "허가서 작성": "warn", "요청": "info", "원청 전달": "info", "승인": "ok", "반려": "bad" };
  var CHANGE_LABEL = { "허가서 작성": "재허가서 작성 중", "요청": "관리자 검토 대기", "원청 전달": "원청 승인 대기", "승인": "원청 승인", "반려": "반려" };
  function renderChange() {
    var drafts = role !== "site" ? [] : activeProcesses().map(function (p) {
      var t = F.latestTbm(db, p.id);
      return t && !pendingChange(p.id) && F.compareScope(db, p, t).deviations.length ? { p: p, t: t } : null;
    }).filter(Boolean);
    var typed = {};
    $$("[data-view=change] input[data-key]").forEach(function (i) { typed[i.dataset.key] = i.value; });
    $("#changeNew").innerHTML = drafts.length ? drafts.map(function (x) {
      var proposal = F.proposeChange(db, x.p, x.t);
      return '<article class="card verdict review"><header><h2>' + esc(x.p.name) + ' · 변경 요청 작성</h2><span class="pill warn">아직 보내지 않음</span></header>' +
        '<p class="sub">' + esc(x.t.date) + " TBM을 기준으로 필요한 변경 내용을 정리했습니다. 원청 승인 전에는 작업범위가 바뀌지 않습니다.</p>" +
        diffTable(x.p, Object.assign({}, x.p, proposal.after)) +
        '<div class="grid req"><label>요청자 이름 *<input data-key="who-' + x.p.id + '"></label><label>변경 사유 *<input data-key="why-' + x.p.id + '"></label></div>' +
        (F.scopeDiff(db, x.p, Object.assign({}, x.p, proposal.after)).length ? '<div class="actions"><button type="button" class="primary" data-act="change-send" data-id="' + x.p.id + '">관리감독자에게 변경 요청</button></div>' : "") + "</article>";
    }).join("") : "";
    /* the client only sees what a manager has passed on */
    var shown = role === "client" ? db.changes.filter(function (c) { return c.reviewedBy && c.status !== "허가서 작성" && !c.stoppedByManager; }) : db.changes;
    $("#changeList").innerHTML = shown.length ? shown.slice().reverse().map(function (c) {
      var p = proc(c.processId);
      var base = Object.assign({}, p || {}, c.before), next = Object.assign({}, p || {}, c.after);
      var html = '<article class="change-item"><header><b>' + esc(c.no) + "</b> " + esc(p ? p.name : "(삭제된 공정)") + ' <span class="pill ' + CHANGE_PILL[c.status] + '">' + CHANGE_LABEL[c.status] + (c.resumedAt ? " · 작업 재개" : "") + "</span></header>" +
        dl([["요청", c.by + " · " + when(c.at)], ["사유", c.reason]].concat(c.reviewedBy ? [["관리자 검토", c.reviewedBy + " · " + when(c.reviewedAt)], ["재허가 결정", (c.repermit ? "재허가 필요" : "재허가 불필요") + (c.reviewNote ? " · " + c.reviewNote : "")]] : [], c.decidedBy ? [[c.status === "승인" ? "원청 최종 승인" : "반려", c.decidedBy + " · " + when(c.decidedAt) + (c.rejectReason ? " · " + c.rejectReason : "")]] : [], c.resumedBy ? [["작업 재개", c.resumedBy + " · " + when(c.resumedAt)]] : [])) +
        diffTable(base, next);
      var blocker = c.status === "요청" || c.status === "원청 전달" ? F.changeBlocker(db, c) : "";
      var blocked = blocker ? '<div class="result bad">지금은 진행할 수 없습니다. ' + esc(blocker) + "</div>" : "";
      var decide = function (key, label, act, text) {
        return blocked + '<div class="grid req"><label>' + label + ' *<input data-key="' + key + "-" + c.id + '"></label><label>반려 사유<input data-key="reject-' + c.id + '"></label></div>' +
          '<div class="actions"><button type="button" class="primary" data-act="' + act + '" data-id="' + c.id + '"' + (blocker ? " disabled" : "") + ">" + text + '</button><button type="button" class="danger" data-act="change-reject" data-id="' + c.id + '">반려</button></div>';
      };
      if (c.status === "요청" && role !== "manager") {
        html += '<div class="result">관리자 확인을 기다리고 있습니다. ' + managerLink("change", "관리자 화면 열기") + "</div>";
      } else if (c.status === "요청") {
        html += blocked + '<h3>검토하고 재허가 여부를 결정하세요</h3><div class="grid req"><label>검토하는 관리자 이름 *<input data-key="reviewer-' + c.id + '"></label><label>판단 사유 *<input data-key="judge-' + c.id + '"></label><label>반려 사유<input data-key="reject-' + c.id + '"></label></div>' +
          '<div class="actions"><button type="button" class="primary" data-act="change-repermit" data-id="' + c.id + '"' + (blocker ? " disabled" : "") + '>재허가 필요 · 재허가서 작성</button><button type="button" data-act="change-forward" data-id="' + c.id + '"' + (blocker ? " disabled" : "") + '>재허가 불필요 · 원청에 전달</button><button type="button" class="danger" data-act="change-reject" data-id="' + c.id + '">반려</button></div>';
      } else if (c.status === "허가서 작성") {
        var made = F.byId(db.permits, c.permitId);
        html += '<div class="result">재허가서 <b>' + esc(made ? made.no : "") + "</b> 초안을 자동으로 작성했습니다. 확인·저장한 뒤 원청 전달에서 보내면 변경 요청도 함께 전달됩니다.</div>" + (role !== "manager" ? "" :
          '<div class="actions"><button type="button" class="primary" data-act="open-permit" data-id="' + c.permitId + '">재허가서 검토하기</button><button type="button" data-go="deliver">원청 전달로 이동</button></div>' +
          '<div class="grid req"><label>반려하는 관리자 이름<input data-key="reviewer-' + c.id + '"></label><label>반려 사유<input data-key="reject-' + c.id + '"></label></div><div class="actions"><button type="button" class="danger" data-act="change-reject" data-id="' + c.id + '">변경 반려</button></div>');
      } else if (c.status === "원청 전달" && c.repermit) {
        html += '<div class="result">원청이 변경과 재허가서를 함께 검토합니다.</div><div class="actions"><button type="button" ' + (role === "client" || role === "manager" ? 'data-go="deliver">' + (role === "client" ? "허가서 검토·승인으로 이동" : "원청 전달 화면 보기") : 'hidden>') + "</button></div>";
      } else if (c.status === "원청 전달" && role !== "client") {
        html += '<div class="result">원청의 최종 승인을 기다리고 있습니다. ' + roleLink("client", "change", "원청 화면 열기") + "</div>";
      } else if (c.status === "원청 전달") {
        html += decide("decider", "원청 담당자 이름", "change-approve", "최종 승인");
      } else if (c.status === "승인" && c.repermit && !c.resumedAt && p && !p.closed && role === "manager") {
        html += '<div class="result">원청이 변경과 재허가서를 승인했습니다. 작업 재개는 원청 전달 화면의 재허가서에서 현장 확인 후 기록합니다.</div><div class="actions"><button type="button" data-go="deliver">작업 재개하러 가기</button></div>';
      } else if (c.status === "승인" && !c.resumedAt && p && !p.closed && role === "manager") {
        html += '<div class="result">원청이 최종 승인해 작업범위에 반영했습니다. 전자작업허가서는 기존 절차로 갱신하세요. 작업 재개는 아래에서 따로 기록합니다.</div>' +
          '<div class="grid req"><label>현장을 확인한 책임자 이름 *<input data-key="resume-' + c.id + '"></label></div><div class="actions"><button type="button" class="primary" data-act="change-resume" data-id="' + c.id + '">현장 확인 후 작업 재개</button></div>';
      }
      return html + "</article>";
    }).join("") : empty(role === "client" ? "원청에 전달된 변경 요청이 없습니다." : "보낸 변경 요청이 없습니다.");
    $$("[data-view=change] input[data-key]").forEach(function (i) { if (typed[i.dataset.key]) i.value = typed[i.dataset.key]; });
  }
  function entry(key, message) {
    var el = $('[data-view=change] input[data-key="' + key + '"]'), v = el ? el.value.trim() : "";
    if (!v) { if (el) { el.classList.add("invalid"); el.focus(); } toast(message); }
    return v;
  }

  function renderAlerts() {
    var who = $("#alertWho"), chosen = who.value;
    var list = db.events.map(function (e) { return F.supervisorOf(db, e); }).concat(db.processes.map(function (p) { return p.supervisor || p.manager; }))
      .filter(function (v, i, all) { return v && all.indexOf(v) === i; });
    who.innerHTML = options(list.map(function (v) { return [v, v]; }), "전체 관리감독자");
    who.value = chosen; if (who.selectedIndex < 0) who.selectedIndex = 0;
    var evs = db.events.filter(function (e) { return !who.value || F.supervisorOf(db, e) === who.value; }).reverse();
    var waiting = evs.filter(function (e) { return !e.ackAt && !e.resolvedBy; }).length;
    $("#alertCount").textContent = "확인 필요 " + waiting + "건 · 전체 " + evs.length + "건";
    $("#alertList").innerHTML = evs.length ? evs.map(function (e) {
      var p = e.processId && proc(e.processId), open = !e.ackAt && !e.resolvedBy;
      return '<article class="alert-item' + (open ? " open" : "") + '"><header><b>' + esc(e.zone) + (p ? " · " + esc(p.name) : "") + "</b><time>" + when(e.at) + "</time></header><p>" + esc(e.text) + "</p><small>받는 사람: " + esc(F.supervisorOf(db, e) || "지정된 관리감독자 없음") +
        (e.basis ? " · 근거: " + esc(e.basis) : "") + "</small><footer>" + '<span class="pill ' + (e.resolvedBy ? "ok" : e.active ? "bad" : "warn") + '">' + (e.resolvedBy ? esc(e.resolvedBy) + " 처리" : e.active ? "발생 중" : "현재 해소 · 기록 유지") + "</span>" +
        (e.ackAt ? "<span>확인 " + esc(e.ackBy) + " · " + when(e.ackAt) + "</span>" : open ? '<button type="button" class="primary" data-act="ack" data-id="' + e.id + '">알림 확인</button>' : "") + "</footer></article>";
    }).join("") : empty("받은 알림이 없습니다.");
    renderNotifyButton();
  }
  function renderNotifyButton() {
    var b = $("#notifyBtn"), state = window.Notification ? Notification.permission : "unsupported";
    b.disabled = state !== "default";
    b.textContent = state === "granted" ? "브라우저 알림 켜짐" : state === "denied" ? "브라우저 알림 차단됨" : state === "unsupported" ? "브라우저 알림 미지원" : "브라우저 알림 켜기";
  }
  var seenEvents = {};
  db.events.forEach(function (e) { seenEvents[e.id + "|" + e.at] = true; });
  /* new alerts since the last look; shows a system notification only if the person turned it on */
  function notifyNew() {
    var fresh = db.events.filter(function (e) { return !seenEvents[e.id + "|" + e.at]; });
    fresh.forEach(function (e) { seenEvents[e.id + "|" + e.at] = true; });
    if (!fresh.length || !window.Notification || Notification.permission !== "granted") return fresh;
    try { new Notification("KEYSTONE 알림 " + fresh.length + "건", { body: fresh[0].zone + " · " + fresh[0].text, tag: "ks-" + fresh[0].id }); } catch (e) { /* some mobile browsers only allow service-worker notifications */ }
    return fresh;
  }

  function renderTrail() {
    var sel = $("#trailRef"), chosen = sel.value;
    var refs = db.history.map(function (h) { return h.permitNo; }).filter(function (v, i, all) { return all.indexOf(v) === i; });
    sel.innerHTML = options(refs.map(function (v) { return [v, v]; }), "전체 번호");
    sel.value = chosen; if (sel.selectedIndex < 0) sel.selectedIndex = 0;
    var rows = db.history.filter(function (h) { return !sel.value || h.permitNo === sel.value; }).slice().reverse();
    $("#trailList").innerHTML = rows.length ? table(["시각", "번호", "처리", "처리자", "내용"], rows.map(function (h) {
      return "<tr><td>" + when(h.at) + "</td><td>" + esc(h.permitNo) + "</td><td><b>" + esc(h.action) + "</b></td><td>" + esc(h.by) + "</td><td>" + esc(h.note) + "</td></tr>";
    })) : empty("기록된 이력이 없습니다.");
  }

  function applyChange(c, by) {
    var p = proc(c.processId), old = Object.assign({}, p);
    Object.assign(p, JSON.parse(JSON.stringify(c.after)));
    p.changeHold = true;
    var draft = permitsOf(p.id).filter(function (k) { return k.kind === "work" && (k.status === "작성" || k.status === "반려"); })[0];
    if (draft) { draft.fields = buildPermit(p, "work").fields; draft.reviewed = false; }
    c.status = "승인"; c.decidedBy = by; c.decidedAt = Date.now();
    trail(c.no, "작업범위 변경 원청 최종 승인", by, F.diffText(F.scopeDiff(db, old, p)));
  }
  var SCOPE_ACT = {
    "ack": function (id) {
      var input = $("#ackName"), by = input.value.trim();
      if (!by) { input.classList.add("invalid"); input.focus(); return toast("확인하는 관리감독자 이름을 먼저 입력하세요."); }
      input.classList.remove("invalid");
      var e = F.byId(db.events, id); if (!e) return;
      e.ackBy = by; e.ackAt = Date.now();
      trail(ref(e.processId && proc(e.processId)), "알림 확인", by, e.zone + " · " + e.text);
      commit("알림 확인을 기록했습니다.");
    },
    "doc-check": function (id) {
      var x = F.byId(db.docs, id), n = who("doc-" + id); if (!x || !n) return;
      x.by = n; x.checkedAt = Date.now();
      trail(x.data.info.permit || x.no, "작업 기록서 확인", n, x.no); commit("작업 기록서를 확인했습니다.");
    },
    "change-send": function (pid) {
      var p = proc(pid), t = F.latestTbm(db, pid);
      var by = entry("who-" + pid, "요청자 이름을 입력하세요."); if (!by) return;
      var why = entry("why-" + pid, "변경 사유를 입력하세요."); if (!why) return;
      addChange(p, t, by, why, false);
      commit("변경 요청을 보냈습니다. 원청 승인 전까지 작업범위는 그대로입니다.");
    },
    "change-repermit": function (id) {
      var c = F.byId(db.changes, id); if (!c || c.status !== "요청") return;
      var by = entry("reviewer-" + id, "검토하는 관리자 이름을 입력하세요."); if (!by) return;
      var why = entry("judge-" + id, "판단 사유를 입력하세요."); if (!why) return;
      var blocker = F.changeBlocker(db, c); if (blocker) return toast("진행할 수 없습니다. " + blocker);
      var p = proc(c.processId), k = openRework(p.id);
      if (k && k.status === "원청 전달") return toast("이미 원청에 전달한 재허가서(" + k.no + ")가 처리된 뒤에 결정하세요.");
      F.addReview(db, p.id, "repermit", by, why, Date.now(), function (e) { return e.type === "scope"; });
      c.reviewedBy = by; c.reviewedAt = Date.now(); c.reviewNote = why; c.repermit = true; c.status = "허가서 작성";
      trail(c.no, "변경 요청 검토 · 재허가 필요", by, why);
      var next = buildPermit(Object.assign({}, p, c.after), "rework");
      if (!k) { k = next; db.permits.push(k); F.addHistory(db, k.no, "재허가 초안 자동 작성", "자동", c.no + " 반영", Date.now()); }
      else { k.fields = next.fields; k.eventIds = next.eventIds; k.status = "작성"; }
      k.auto = true; k.confirmed = true; k.reviewed = false; k.changeId = c.id; c.permitId = k.id; p.stopped = true;
      save(); editingPermit = k.id; go("judge"); renderEditor(true);
      toast("재허가서 " + k.no + " 초안을 작성했습니다. 확인해 저장하세요.");
    },
    "change-forward": function (id) {
      var c = F.byId(db.changes, id); if (!c || c.status !== "요청") return;
      var by = entry("reviewer-" + id, "검토하는 관리자 이름을 입력하세요."); if (!by) return;
      var why = entry("judge-" + id, "판단 사유를 입력하세요."); if (!why) return;
      var blocker = F.changeBlocker(db, c); if (blocker) return toast("전달할 수 없습니다. " + blocker);
      F.addReview(db, c.processId, "keep", by, why, Date.now(), function (e) { return e.type === "scope"; });
      c.status = "원청 전달"; c.reviewedBy = by; c.reviewedAt = Date.now(); c.reviewNote = why; c.repermit = false;
      trail(c.no, "변경 요청 검토 · 재허가 불필요 · 원청 전달", by, why);
      commit("원청에 전달했습니다. 원청이 최종 승인해야 작업범위가 바뀝니다.");
    },
    "change-approve": function (id) {
      var c = F.byId(db.changes, id); if (!c || c.status !== "원청 전달") return;
      var by = entry("decider-" + id, "승인하는 원청 담당자 이름을 입력하세요."); if (!by) return;
      if (c.repermit) return toast("재허가서와 함께 승인하는 요청입니다. 허가서 검토·승인에서 처리하세요.");
      var blocker = F.changeBlocker(db, c); if (blocker) return toast("승인할 수 없습니다. " + blocker);
      applyChange(c, by);
      commit("최종 승인했습니다. 작업 재개는 현장 관리자가 현장 확인 후 기록합니다.");
    },
    "change-reject": function (id) {
      var c = F.byId(db.changes, id); if (!c || (c.status !== "요청" && c.status !== "허가서 작성" && c.status !== "원청 전달")) return;
      var atClient = c.status === "원청 전달";
      if (atClient && c.repermit) return toast("재허가서와 함께 처리하는 요청입니다. 허가서 검토·승인에서 반려하세요.");
      var by = entry((atClient ? "decider-" : "reviewer-") + id, "반려하는 사람의 이름을 입력하세요."); if (!by) return;
      var why = entry("reject-" + id, "반려 사유를 입력하세요."); if (!why) return;
      var made = c.status === "허가서 작성" && F.byId(db.permits, c.permitId);
      if (made) { discardDraft(made, by, "변경 요청 반려"); proc(c.processId).stopped = !!openRework(c.processId) && !unconfirmed(openRework(c.processId)); }
      c.stoppedByManager = !atClient;
      c.status = "반려"; c.decidedBy = by; c.decidedAt = Date.now(); c.rejectReason = why;
      trail(c.no, "작업범위 변경 반려 (" + (atClient ? "원청" : "관리자") + ")", by, why);
      commit("반려했습니다. 작업범위는 바뀌지 않았습니다.");
    },
    "change-resume": function (id) {
      var c = F.byId(db.changes, id), p = proc(c.processId);
      if (c.repermit) return;
      var by = entry("resume-" + id, "현장을 확인한 책임자 이름을 입력하세요."); if (!by) return;
      var still = F.currentConditions(db, Date.now()).filter(function (x) { return x.processId === p.id && ["scope", "h2s", "lel", "co", "o2low", "o2high", "temp"].indexOf(x.type) >= 0; });
      if (still.length) return toast("재개할 수 없습니다. " + still[0].text);
      runScan(false);
      db.events.forEach(function (e) {
        if (e.processId === p.id && !e.active && !e.resolvedBy && ["scope", "zone", "unauthorized", "overtime"].indexOf(e.type) >= 0) e.resolvedBy = c.no;
      });
      p.changeHold = false; c.resumedBy = by; c.resumedAt = Date.now();
      trail(c.no, "변경 후 작업 재개 확인", by, p.zone);
      commit("작업 재개를 기록했습니다.");
    }
  };

  $("#tbmForm [name=processId]").addEventListener("change", function () { renderTbm(); fillExamples(); previewTbm(); });
  ["input", "change"].forEach(function (type) { $("#tbmForm").addEventListener(type, previewTbm); });
  $("#tbmForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target, r = read(f), d = r.data, errs = [];
    d.workerIds = checked($("#tbmWorkers"));
    $("#tbmWorkers").classList.toggle("invalid", !d.workerIds.length);
    if (r.missing.length) errs.push("필수 항목을 입력하세요: " + r.missing.join(", "));
    if (!d.workerIds.length) errs.push("오늘 투입하는 작업자를 선택하세요.");
    if (d.start && d.end && d.end <= d.start) errs.push("종료 시각은 시작 시각보다 뒤여야 합니다.");
    if (errs.length) return fail(f, errs);
    ok(f);
    var p = proc(d.processId);
    d.id = F.uid(db, "B"); d.at = Date.now();
    var cmp = F.compareScope(db, p, d);
    d.outCount = cmp.deviations.length;
    db.tbms.push(d);
    trail(ref(p), "TBM 제출 · " + (d.outCount ? "범위 이탈 " + d.outCount + "건" : "범위 안"), d.by, d.outCount ? cmp.deviations.map(function (x) { return x.label + ": " + (x.note || x.actual); }).join(" / ") : d.items);
    ["items", "content"].forEach(function (k) { f.elements[k].value = ""; });
    $$("#tbmWorkers input").forEach(function (i) { i.checked = false; });
    ["date", "start", "end", "zone", "workType"].forEach(function (k) { f.elements[k].value = ""; });
    var sent = d.outCount && !pendingChange(p.id) && changeable(p, d)
      ? addChange(p, d, d.by, "TBM 자동 대조에서 범위 이탈 " + d.outCount + "건: " + cmp.deviations.map(function (x) { return x.label; }).join(", "), true) : null;
    commit(sent ? "TBM을 제출했고 변경 요청 " + sent.no + " 를 관리자에게 자동으로 보냈습니다." : "TBM을 대조했습니다.");
    $("#tbmResult").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("#alertWho").addEventListener("change", renderAlerts);
  $("#camMode").addEventListener("click", function (e) {
    var b = e.target.closest("[data-cammode]"); if (!b) return;
    camMode = b.dataset.cammode;
    /* a video belongs to one worker, so leaving a zone view picks a worker again */
    if (camMode === "video" && !camWorker) camZone = null;
    renderCamera(true);
  });
  $("#trailRef").addEventListener("change", renderTrail);
  $("#notifyBtn").addEventListener("click", function () {
    if (window.Notification) Notification.requestPermission().then(renderNotifyButton);
  });
  $("#alertWindow").addEventListener("click", function () { window.open("./field.html?role=manager#alerts", "ks-alerts", "width=460,height=820"); });

  /* ── site camera: a webcam stands in for a site camera ─────
     One still is kept at the moment a badge is tagged. No video is recorded, nobody is recognised,
     and the stills stay in this browser. */
  var siteStream = null, siteStarting = false;
  var CAPTURE_LIMIT = 12;
  function siteCamError(e) {
    var name = e && e.name;
    if (name === "NotAllowedError" || name === "SecurityError") return "카메라 사용이 허용되지 않았습니다. 주소창의 카메라 설정에서 허용한 뒤 다시 켜세요.";
    if (name === "NotFoundError" || name === "OverconstrainedError") return "사용할 수 있는 카메라를 찾지 못했습니다.";
    if (name === "NotReadableError") return "다른 프로그램이 카메라를 사용 중입니다. 닫은 뒤 다시 켜세요.";
    return "카메라를 켜지 못했습니다.";
  }
  function listCameras() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    navigator.mediaDevices.enumerateDevices().then(function (all) {
      var cams = all.filter(function (d) { return d.kind === "videoinput"; });
      var active = siteStream && siteStream.getVideoTracks()[0].getSettings().deviceId;
      $("#siteCamPick").innerHTML = cams.map(function (d, i) { return '<option value="' + esc(d.deviceId) + '">' + esc(d.label || "카메라 " + (i + 1)) + "</option>"; }).join("");
      if (active) $("#siteCamPick").value = active;
      $("#siteCamPickBox").hidden = cams.length < 2 || !siteStream;
    }, function () {});
  }
  function stopSiteCam(message) {
    if (siteStream) siteStream.getTracks().forEach(function (t) { t.stop(); });
    siteStream = null;
    $("#siteVideo").srcObject = null;
    $("#siteCamError").textContent = message || "";
    renderSiteCam();
  }
  function startSiteCam(deviceId) {
    var error = $("#siteCamError");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { error.textContent = "이 브라우저에서는 카메라를 사용할 수 없습니다."; return; }
    if (siteStarting) return;
    siteStarting = true; error.textContent = ""; renderSiteCam();
    navigator.mediaDevices.getUserMedia({ audio: false, video: deviceId ? { deviceId: { exact: deviceId } } : { width: { ideal: 1280 }, height: { ideal: 720 } } }).then(function (stream) {
      siteStarting = false;
      if (siteStream) siteStream.getTracks().forEach(function (t) { t.stop(); });
      siteStream = stream;
      stream.getVideoTracks()[0].addEventListener("ended", function () { if (siteStream === stream) stopSiteCam("카메라 연결이 끊겼습니다."); });
      var video = $("#siteVideo");
      video.srcObject = stream; play(video);
      renderSiteCam(); listCameras();
    }, function (e) { siteStarting = false; stopSiteCam(siteCamError(e)); });
  }
  /* returns the saved still, or null when the camera is off or not showing a picture yet */
  function captureTag(tag, name) {
    var video = $("#siteVideo");
    if (!siteStream || !video.videoWidth) return null;
    var canvas = document.createElement("canvas");
    canvas.width = 480; canvas.height = Math.round(480 * video.videoHeight / video.videoWidth);
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    var shot = { id: F.uid(db, "S"), tagId: tag.id, workerId: tag.workerId || "", name: name, zone: tag.zone, action: tag.action, at: tag.at, img: canvas.toDataURL("image/jpeg", 0.6) };
    db.captures.push(shot);
    while (db.captures.length > CAPTURE_LIMIT) db.captures.shift();
    return shot;
  }
  function captionOf(s) { return when(s.at) + " · " + s.name + " · " + s.zone + " · " + (s.action === "in" ? "작업 시작" : "작업 종료"); }
  function tagShotsOf(workerId) { return db.captures.filter(function (s) { return s.workerId === workerId; }).slice(-4); }
  function renderSiteCam() {
    var on = !!siteStream;
    $("#camChip").hidden = !on;
    $("#siteCamState").textContent = on ? "켜짐 · 실시간" : siteStarting ? "켜는 중" : "꺼짐";
    $("#siteCamState").className = "pill " + (on ? "bad" : "");
    $("#siteVideo").hidden = !on;
    $("#siteCamOff").hidden = on;
    $("#siteCamStart").hidden = on;
    $("#siteCamStart").disabled = siteStarting;
    $("#siteCamStop").hidden = !on;
    if (!on) $("#siteCamPickBox").hidden = true;
    var shots = db.captures.slice(-6).reverse();
    $("#siteShots").innerHTML = shots.length ? shots.map(function (s) {
      return '<figure><img alt="태그 순간 웹캠 화면" src="' + safeImage(s.img) + '"><figcaption>' + esc(captionOf(s)) + "</figcaption></figure>";
    }).join("") : empty("카메라를 켠 상태에서 사원증을 태그하면 그 순간의 화면이 여기에 남습니다.");
    $("#siteShotsClear").hidden = !db.captures.length;
  }
  $("#siteCamStart").addEventListener("click", function () { startSiteCam(); });
  $("#siteCamStop").addEventListener("click", function () { stopSiteCam(); });
  $("#camChip").addEventListener("click", function () { stopSiteCam(); toast("웹캠을 껐습니다."); });
  $("#siteCamPick").addEventListener("change", function () { startSiteCam(this.value); });
  $("#siteShotsClear").addEventListener("click", function () {
    if (!confirm("태그 순간에 저장한 웹캠 화면을 모두 지울까요? 작업 기록서에 담긴 화면도 함께 지웁니다.")) return;
    db.captures = [];
    db.docs.forEach(function (d) { delete d.tagShots; });
    save(); refresh(); toast("웹캠 화면을 지웠습니다.");
  });
  window.addEventListener("pagehide", function () { if (siteStream) siteStream.getTracks().forEach(function (t) { t.stop(); }); });

  /* ── backend work records ──────────────────────────────── */
  var KIND = { history: "처리 이력", log: "작업 내역", tag: "태그" };
  function renderServer() {
    var on = S.connected(), state = S.status(), set = S.configured();
    $(".top-note").textContent = on ? "새로고침하면 화면은 처음 상태로 돌아가며, 작업 기록은 서버에 남습니다 · 시연용" : "새로고침하거나 다시 열면 처음 상태로 돌아갑니다 · 시연용";
    var pill = !set ? ["", "서버 미설정"] : !on ? ["warn", "연결 전"] : state.error ? ["bad", "전송 실패"] : state.busy || state.pending ? ["info", "보내는 중 · 남은 " + state.pending + "건"] : ["ok", "서버에 저장됨"];
    $("#serverState").className = "pill " + pill[0];
    $("#serverState").textContent = pill[1];
    $("#serverSetup").hidden = set;
    $("#serverJoin").hidden = !set || on;
    $("#serverOn").hidden = !on;
    var error = $("#serverError");
    if (on || state.error) error.textContent = state.error ? state.error + (on ? " 기록은 이 브라우저에 남아 있고 자동으로 다시 보냅니다." : "") : "";
    $("#serverLast").textContent = on && state.lastAt ? "마지막 전송 " + when(state.lastAt) : "";
  }
  function loadServer() {
    var box = $("#serverList");
    if (!S.connected()) { box.innerHTML = ""; return; }
    box.innerHTML = empty("서버 기록을 불러오는 중입니다.");
    S.list(100).then(function (rows) {
      box.innerHTML = rows && rows.length ? '<p class="sub">서버에 저장된 최근 기록 ' + rows.length + "건</p>" + table(["작업 시각", "구분", "번호·구역", "내용", "처리자·작업자", "비고"], rows.map(function (r) {
        return "<tr><td>" + when(Date.parse(r.occurred_at)) + "</td><td>" + esc(KIND[r.kind] || r.kind) + "</td><td>" + esc(r.ref) + "</td><td>" + esc(r.action) + "</td><td>" + esc(r.actor) + "</td><td>" + esc(r.note) + "</td></tr>";
      })) : empty("서버에 저장된 기록이 없습니다.");
    }, function (e) { box.innerHTML = '<div class="result bad">' + esc(e.message) + "</div>"; });
  }
  S.onChange(renderServer);
  $("#serverConnect").addEventListener("click", function () {
    var input = $("#serverCode"), button = this;
    button.disabled = true; $("#serverError").textContent = "";
    S.connect(input.value).then(function () { input.value = ""; button.disabled = false; renderServer(); loadServer(); toast("서버에 연결했습니다."); },
      function (e) { button.disabled = false; $("#serverError").textContent = e.message; });
  });
  $("#serverRefresh").addEventListener("click", function () { S.flush().then(loadServer); });
  $("#serverLeave").addEventListener("click", function () { S.disconnect(); $("#serverError").textContent = ""; $("#serverList").innerHTML = ""; renderServer(); });

  /* ── counts, banner, CAD ───────────────────────────────── */
  function renderChrome() {
    var alarms = liveEvents();
    var counts = {
      workers: db.workers.length, processes: db.processes.length, requirements: db.requirements.length, alarms: alarms.length, logs: db.logs.length,
      needs: db.processes.filter(function (p) { return F.needsReview(db, p) && openItems(F.judge(db, p.id), p.id) > 0; }).length, unread: F.pendingAlerts(db).length, pending: db.permits.filter(function (k) { return k.status === "원청 전달"; }).length
    };
    counts.unchecked = db.docs.filter(function (x) { return !x.by; }).length;
    var toReview = db.changes.filter(function (c) { return c.status === "요청"; }).length, toApprove = db.changes.filter(function (c) { return c.status === "원청 전달" && !c.repermit; }).length;
    counts.changes = role === "client" ? toApprove : role === "manager" ? toReview : toReview + toApprove;
    $$("[data-count]").forEach(function (e) { e.textContent = counts[e.dataset.count] || ""; });
    var waiting = { manager: counts.unread + toReview + counts.needs + counts.unchecked, client: counts.pending + toApprove };
    $$("[data-role-count]").forEach(function (e) { e.textContent = waiting[e.dataset.roleCount] || ""; });
    var b = $("#banner"), last = alarms[alarms.length - 1];
    b.hidden = !last || role === "client" || current === "monitor" || current === "alerts" || current === "tbm";
    var jump = $("button", b);
    jump.dataset.go = role === "manager" ? "alerts" : "monitor";
    jump.textContent = role === "manager" ? "알림 확인" : "구역 확인";
    if (last) { $("b", b).textContent = last.zone + " 이상 감지" + (alarms.length > 1 ? " 외 " + (alarms.length - 1) + "건" : ""); $("span", b).textContent = last.text; }
    C.update(zoneModels());
    C.setPeople(people(current !== "camera"));
  }
  var RENDER = {
    workers: renderWorkers,
    process: function () { workerChecks($("#processWorkers")); renderProcesses(); renderHints(); },
    client: renderRequirements,
    tbm: renderTbm, change: renderChange, alerts: renderAlerts, trail: function () { renderTrail(); renderServer(); },
    monitor: function () { renderMonitor(); renderSiteCam(); },
    record: renderRecordSide,
    judge: function () { renderJudge(); },
    deliver: renderDeliver, docs: renderDocs,
    camera: function () { renderCamera(false); }
  };
  function refresh() { RENDER[current](); fillExamples(); if (current === "tbm") previewTbm(); renderChrome(); }

  function runScan(announce) {
    var r = F.scan(db, Date.now());
    if (syncDrafts()) r.changed = true;
    if (r.changed) save();
    if (r.fresh.length && announce !== false) toast("이상 감지: " + r.fresh[r.fresh.length - 1].text);
    if (r.fresh.length) notifyNew();
    return r;
  }
  function commit(message) { var r = runScan(); save(); refresh(); if (message && !r.fresh.length) toast(message); }

  function go(step) {
    if (ROLES[role].steps.indexOf(step) < 0) step = ROLES[role].steps[0];
    current = step;
    var head = (HEADINGS[role] || {})[step];
    if (head) { $('[data-view="' + step + '"] h1').textContent = head[0]; $('[data-view="' + step + '"] .lead').textContent = head[1]; }
    $$(".steps [data-step]").forEach(function (b) { var on = b.dataset.step === step; b.classList.toggle("on", on); if (on) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); });
    $$("[data-view]").forEach(function (s) { s.hidden = s.dataset.view !== step; });
    var stage = step === "monitor" || step === "camera";
    $("#stage").hidden = !stage;
    $("#stage").classList.toggle("cam", step === "camera");
    if (stage) C.ensure();
    $("#camHud").hidden = true;
    if (step !== "record") stopCamera();
    if (step !== "camera") { $("#camWall").hidden = true; $("#stage").classList.remove("video"); $$("#camWall video").forEach(function (v) { v.pause(); }); }
    $("main").classList.toggle("cam-layout", step === "camera");
    $$("#camAngles [data-angle]").forEach(function (x) { x.classList.toggle("on", x.dataset.angle === "a"); });
    viewingDoc = null; docKey = null; lastLogWorker = null;
    cadView("visible");
    if (step === "monitor") C.overview();
    if (location.hash !== "#" + step) history.replaceState(null, "", "#" + step);
    if (step === "trail") loadServer();
    refresh();
    if (step === "camera") renderCamera(true);
    window.scrollTo(0, 0);
  }

  function resetForm(form) { form.reset(); if (form.elements.id) form.elements.id.value = ""; ok(form); }
  function fillForm(form, data) {
    unmark(form);
    Object.keys(data).forEach(function (k) { var el = form.elements[k]; if (el && typeof data[k] !== "object") el.value = data[k]; });
    showLegend();
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ── example text ──────────────────────────────────────── */
  /* Empty inputs get made-up example text so each step can be tried with one click. It only fills the
     inputs: nothing is saved, sent or decided until a person presses the button. */
  function example(el, value) {
    if (!el || el.disabled || value === "" || (el.value !== "" && el.value !== value)) return;
    el.value = value;
    if (el.value !== value) return; /* a list without that choice stays empty */
    el.dataset.example = value;
    el.classList.add("eg");
  }
  /* a form is filled only while none of these were typed in, so examples never mix with a person's entry */
  function exampleForm(form, fields) {
    var els = Object.keys(fields).map(function (k) { return [form.elements[k], fields[k]]; });
    if (els.some(function (x) { return x[0].tagName !== "SELECT" && x[0].value !== "" && !x[0].classList.contains("eg"); })) return false;
    els.forEach(function (x) { example(x[0], x[1]); });
    return true;
  }
  function exampleEach(selector, value) { $$(selector).forEach(function (el) { example(el, value); }); }
  function today() { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }

  /* category, criterion, work type, value, description */
  var REQUIREMENT_EXAMPLES = [
    ["재작업", "h2s", "", "10", "H2S 10 ppm 초과 시 작업 중지 후 책임자 검토"],
    ["재작업", "zone", "", "", "허가 구역을 벗어나면 책임자 검토"],
    ["허가", "measure", "화기작업", "화재감시인 배치", "화기작업은 화재감시인을 배치한다"],
    ["재작업", "overtime", "", "", "허가 시간을 넘기면 책임자 검토"],
    ["재작업", "lel", "", "10", "가연성가스 10 % 초과 시 책임자 검토"]
  ];
  var EXAMPLES = {
    docs: function () { exampleEach("#docList [data-who]", "예시 관리감독자"); },
    workers: function () {
      var f = $("#workerForm"), n = 1, card = 900001;
      if (f.elements.id.value) return;
      while (db.workers.some(function (w) { return w.name === "예시 작업자 " + n; })) n++;
      while (F.workerByCard(db, "KS-" + card)) card++;
      exampleForm(f, { name: "예시 작업자 " + n, company: "예시 협력업체", trade: "용접", phone: "010-0000-0000", quals: "화기작업교육, 특별안전교육", card: "KS-" + card });
    },
    process: function () {
      exampleEach('#processList [data-close="status"]', "작업 완료"); exampleEach('#processList [data-close="by"]', "예시 원청담당자"); exampleEach('#processList [data-close="reason"]', "예시: 계획한 작업 완료, 현장 정리 확인");
      var f = $("#processForm"), draft = F.sampleDraft(db, Date.now());
      if (f.elements.id.value || !exampleForm(f, draft.fields)) return;
      if (!checked($("#processWorkers")).length) $$("#processWorkers input").forEach(function (i) { i.checked = draft.workerIds.indexOf(i.value) >= 0; });
      renderHints();
    },
    client: function () {
      var f = $("#reqForm"), e = f.elements;
      if (e.id.value || [e.note, e.value].some(function (el) { return el.value !== "" && !el.classList.contains("eg"); })) return;
      if (e.note.value) return;
      /* suggest the first kind that is not registered yet; once all are, start over */
      var next = REQUIREMENT_EXAMPLES.filter(function (x) { return !db.requirements.some(function (r) { return r.category === x[0] && r.criterion === x[1]; }); })[0] || REQUIREMENT_EXAMPLES[0];
      example(e.client, "가상원청");
      e.category.value = next[0]; e.criterion.value = next[1]; reqValueMode();
      e.workType.value = next[2];
      [e.category, e.criterion, e.workType].forEach(function (el) { el.classList.add("eg"); });
      example(e.value, next[3]);
      example(e.note, next[4] + " (가상 예시)");
    },
    tbm: function () {
      var f = $("#tbmForm"), id = f.elements.processId.value, scope = id && proc(id);
      /* before any scope is registered the inputs still show the example, based on the one the client screen offers */
      if (!scope && !activeProcesses().length) { var draft = F.sampleDraft(db, Date.now()); scope = Object.assign({ workerIds: draft.workerIds }, draft.fields); }
      var sample = scope && F.sampleTbm(db, scope);
      if (!sample) return;
      var rest = Object.assign({}, sample.fields); delete rest.by;
      if (!exampleForm(f, rest)) return;
      example(f.elements.by, sample.fields.by);
      if (!checked($("#tbmWorkers")).length) $$("#tbmWorkers input").forEach(function (i) { i.checked = sample.workerIds.indexOf(i.value) >= 0; });
      tbmSampleFor = id || "preview";
    },
    monitor: function () {
      var p = activeProcesses()[0], zone = p ? p.zone : "V-203", open = F.openSessions(db);
      var free = db.workers.filter(function (w) { return !open.some(function (t) { return t.workerId === w.id; }); })[0];
      example($("#readerZone"), zone === "V-202" ? "V-203" : "V-202");
      if (free) example($("#tagForm [name=card]"), free.card);
      var f = $("#readingForm");
      if (!f.elements.value.value) {
        example(f.elements.zone, zone); example(f.elements.metric, "h2s"); example(f.elements.value, "17");
        example(f.elements.by, "예시 가스측정 담당자"); example(f.elements.device, "GD-0001 (가상)");
      }
    },
    record: function () {
      var p = activeProcesses()[0], zone = p ? p.zone : "V-203", w = db.workers[0];
      var date = p ? String(p.start).slice(0, 10) : today();
      example($("#ocrText"), ["작업자: " + (w ? w.name : "예시 작업자"), "작업위치: " + zone, "작업일자: " + date, "작업시간: 09:00 ~ 12:00", "작업내용: 배관 용접 (예시)"].join("\n"));
      var f = $("#recordForm");
      if (exampleForm(f, { date: date, start: "09:00", end: "12:00", content: "배관 용접 (예시)" })) {
        example(f.elements.zone, zone);
        var boxes = $$("#recordWorkers input");
        if (boxes.length && !checked($("#recordWorkers")).length) boxes[0].checked = true;
      }
    },
    camera: function () {
      var f = $("#logForm"), first = $$("option", f.elements.workerId).filter(function (o) { return o.value; })[0];
      if (first) example(f.elements.workerId, f.elements.workerId.value || first.value);
      example(f.elements.content, "플랜지 용접 진행 중 (예시)");
    },
    judge: function () {
      exampleEach('#judgeList [data-who]', "예시 책임자");
      exampleEach('#judgeList [data-why]', "예시: 현장과 원청 절차 확인 후 결정");
    },
    deliver: function () {
      exampleEach("#outbox [data-who]", "예시 현장책임자");
      exampleEach("#inbox [data-who]", "예시 원청담당자");
      exampleEach("#inbox [data-why]", "예시: 안전조치 보완 필요");
    },
    alerts: function () { example($("#ackName"), "예시 관리감독자"); },
    change: function () {
      [["who-", "예시 협력업체 담당자"], ["why-", "예시: 현장 확인 결과 작업 변경 필요"], ["reviewer-", "예시 관리감독자"], ["judge-", "예시: 허용 범위와 다른 작업이라 현장 확인 후 판단"], ["decider-", "예시 원청담당자"], ["reject-", "예시: 계약 범위 확인 필요"], ["resume-", "예시 현장책임자"]].forEach(function (x) {
        exampleEach('[data-view=change] input[data-key^="' + x[0] + '"]', x[1]);
      });
    }
  };
  function fillExamples() {
    if (EXAMPLES[current]) EXAMPLES[current]();
    showLegend();
  }
  function showLegend() { $("#egNote").hidden = !$("[data-view=" + current + "] .eg"); }
  function unmark(root) { $$(".eg", root).forEach(function (el) { el.classList.remove("eg"); delete el.dataset.example; }); }
  /* selecting the whole example means typing, or a card reader, replaces it instead of adding to it */
  document.addEventListener("focusin", function (e) {
    var el = e.target;
    if (el.dataset && el.dataset.example && el.value === el.dataset.example && el.select) el.select();
  });
  document.addEventListener("input", function (e) { if (e.target.classList && e.target.classList.contains("eg")) { e.target.classList.remove("eg"); delete e.target.dataset.example; } });
  document.addEventListener("reset", function (e) { unmark(e.target); });

  /* ── forms ─────────────────────────────────────────────── */
  $("#workerForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target, r = read(f), d = r.data, errs = [];
    if (r.missing.length) errs.push("필수 항목을 입력하세요: " + r.missing.join(", "));
    var dup = d.card && F.workerByCard(db, d.card);
    if (dup && dup.id !== d.id) errs.push("이미 " + dup.name + " 작업자에게 연결된 사원증입니다.");
    if (errs.length) return fail(f, errs);
    d.card = F.normCard(d.card);
    d.avatar = avatarData;
    if (d.id) Object.assign(worker(d.id), d); else { d.id = F.uid(db, "W"); db.workers.push(d); }
    resetForm(f); setAvatar(""); commit(d.name + " 작업자를 저장했습니다.");
  });

  var avatarData = "";
  function setAvatar(v) {
    avatarData = safeImage(v);
    $("#avatarPreview").hidden = !avatarData;
    if (avatarData) $("#avatarPreview img").src = avatarData;
    $("#avatarFile").value = "";
  }
  /* shrinks the chosen picture so it fits in browser storage */
  $("#avatarFile").addEventListener("change", function (e) {
    var file = e.target.files[0]; if (!file) return;
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      var k = Math.min(1, 480 / img.height, 300 / img.width);
      var cv = document.createElement("canvas"); cv.width = Math.max(1, Math.round(img.width * k)); cv.height = Math.max(1, Math.round(img.height * k));
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      var out = cv.toDataURL("image/webp", 0.9);
      if (out.indexOf("data:image/webp") !== 0) out = cv.toDataURL("image/png");
      URL.revokeObjectURL(url); setAvatar(out);
    };
    img.onerror = function () { URL.revokeObjectURL(url); toast("이미지를 읽지 못했습니다."); };
    img.src = url;
  });
  $("#avatarClear").addEventListener("click", function () { setAvatar(""); });
  $("#virtualCard").addEventListener("click", function () {
    var n; do { n = "KS-" + Math.floor(100000 + Math.random() * 900000); } while (F.workerByCard(db, n));
    $("#workerForm [name=card]").value = n;
  });
  /* card readers send Enter after the number: keep it from submitting a half-filled form */
  $("#workerForm [name=card]").addEventListener("keydown", function (e) { if (e.key === "Enter") e.preventDefault(); });

  $("#processForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target, r = read(f), d = processDraft(), errs = [];
    if (r.missing.length) errs.push("필수 항목을 입력하세요: " + r.missing.join(", "));
    $("#processWorkers").classList.toggle("invalid", !d.workerIds.length);
    if (!d.workerIds.length) errs.push("투입 작업자를 한 명 이상 선택하세요.");
    if (d.start && d.end && F.ms(d.end) <= F.ms(d.start)) errs.push("작업 종료는 시작보다 뒤여야 합니다.");
    if (d.isolation === "격리 필요" && !d.isolationNote) errs.push("격리가 필요하면 격리 방법·위치를 입력하세요.");
    if (!Object.keys(d.limits).some(function (k) { return d.limits[k] !== ""; })) errs.push("감시 기준값을 하나 이상 입력하세요.");
    if (d.workType) F.permitGaps(db, d).forEach(function (g) { errs.push("원청 허가 요건 미충족: " + g.text); });
    if (errs.length) return fail(f, errs);
    var saved;
    if (d.id) {
      saved = proc(d.id);
      var old = Object.assign({}, saved);
      Object.assign(saved, d);
      var edits = F.scopeDiff(db, old, saved);
      if (edits.length) trail(ref(saved), "작업범위·공정 수정", "원청 화면 입력", F.diffText(edits));
      var draft = permitsOf(saved.id).filter(function (k) { return k.kind === "work" && (k.status === "작성" || k.status === "반려"); })[0];
      if (draft) { var nk = buildPermit(saved, "work"); draft.fields = nk.fields; draft.reviewed = false; }
    } else {
      d.id = F.uid(db, "P");
      d.permitNo = "KS-" + new Date().getFullYear() + "-" + ("00" + (db.history.filter(function (h) { return h.action === "작업허가서 초안 작성"; }).length + 1)).slice(-3);
      db.processes.push(d); saved = d;
      var k = buildPermit(d, "work"); db.permits.push(k);
      F.addHistory(db, k.no, "작업허가서 초안 작성", d.manager, d.name, Date.now());
      trail(ref(d), "작업범위 등록", "원청 화면 입력", [d.zone, d.workType, d.includes && "허용: " + d.includes, d.excludes && "제외: " + d.excludes].filter(Boolean).join(" / "));
    }
    resetForm(f); $$("#processWorkers input").forEach(function (i) { i.checked = false; });
    commit("공정을 저장했습니다. 작업허가서는 관리자 화면에서 검토 후 원청에 전달합니다.");
  });
  $("#processForm").addEventListener("input", renderHints);
  $("#processForm").addEventListener("reset", function () {
    setTimeout(function () { $$("#processWorkers input").forEach(function (i) { i.checked = false; }); $("#processForm").elements.id.value = ""; ok($("#processForm")); renderHints(); fillExamples(); }, 0);
  });
  $("#workerForm").addEventListener("reset", function () { setTimeout(function () { $("#workerForm").elements.id.value = ""; ok($("#workerForm")); fillExamples(); }, 0); });
  $('#workerForm button[type="reset"]').addEventListener("click", function () { setAvatar(""); });
  $("#reqForm").addEventListener("reset", function () { setTimeout(function () { $("#reqForm").elements.id.value = ""; ok($("#reqForm")); reqValueMode(); fillExamples(); }, 0); });

  $("#reqForm [name=criterion]").addEventListener("change", reqValueMode);
  $("#reqForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target, r = read(f), d = r.data, errs = [];
    if (r.missing.length) errs.push("필수 항목을 입력하세요: " + r.missing.join(", "));
    var c = F.CRITERIA[d.criterion];
    if (c && c.kind !== "flag" && !d.value) errs.push("기준값을 입력하세요.");
    if (errs.length) return fail(f, errs);
    if (c.kind === "flag") d.value = "";
    trail("원청 요건", d.id ? "원청 요건 수정" : "원청 요건 등록", "원청 화면 입력", d.client + " [" + d.category + "] " + c.name + (d.value ? " " + d.value : "") + " — " + d.note);
    if (d.id) Object.assign(F.byId(db.requirements, d.id), d); else { d.id = F.uid(db, "R"); db.requirements.push(d); }
    var client = d.client; resetForm(f); f.elements.client.value = client; reqValueMode();
    commit("원청 요건을 저장했습니다.");
  });

  function doTag(card, source) {
    var f = $("#tagForm"), zone = $("#readerZone").value, action = f.elements.action.value, c = F.normCard(card);
    if (!zone) return fail(f, ["리더가 설치된 구역을 먼저 선택하세요."]);
    if (!c) return fail(f, ["사원증을 태그하세요."]);
    var w = F.workerByCard(db, c), openAll = F.openSessions(db);
    var mine = openAll.filter(function (t) { return w ? t.workerId === w.id : t.card === c; })[0];
    if (action === "in" && mine) return fail(f, [(w ? w.name : c) + " 은(는) " + mine.zone + "에서 작업 중입니다. 먼저 종료 태그를 하세요."]);
    if (action === "out" && !mine) return fail(f, ["작업 시작 태그가 없는 사원증입니다."]);
    ok(f);
    var tag = { id: F.uid(db, "T"), card: c, workerId: w ? w.id : null, zone: action === "out" ? mine.zone : zone, action: action, at: Date.now(), source: source };
    db.tags.push(tag);
    var still = captureTag(tag, w ? w.name : "미등록 사원증");
    var fresh = runScan(false).fresh;
    var filed = action === "out" && w ? autoRecord(w.id) : null;
    save();
    if (filed) toast("작업 기록서 " + filed + " 를 자동으로 작성했습니다.");
    f.elements.card.value = "";
    refresh();
    $("#tagResult").innerHTML = '<div class="result' + (fresh.length ? " bad" : "") + '"><b>' + esc(w ? w.name + (w.company ? " · " + w.company : "") : "미등록 사원증 " + c) + "</b><br>" + esc(tag.zone) + " · " + (action === "in" ? "작업 시작" : "작업 종료") + " · " + when(tag.at) +
      (fresh.length ? "<br>" + fresh.map(function (x) { return esc(x.text); }).join("<br>") : "") +
      "<br>" + (still ? "이 순간의 웹캠 화면을 함께 저장했습니다." : "웹캠이 꺼져 있어 화면 없이 기록했습니다.") + "</div>";
  }
  $("#tagForm").addEventListener("submit", function (e) { e.preventDefault(); doTag(e.target.elements.card.value, "사원증 태그"); });

  $("#readingForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target, r = read(f), d = r.data;
    if (r.missing.length) return fail(f, ["필수 항목을 입력하세요: " + r.missing.join(", ")]);
    ok(f);
    db.readings.push({ id: F.uid(db, "M"), zone: d.zone, metric: d.metric, value: Number(d.value), by: d.by, device: d.device, at: Date.now() });
    trail(ref(activeProcesses().filter(function (p) { return p.zone === d.zone; })[0]), "측정값 입력", d.by, d.zone + " " + F.METRICS[d.metric].name + " " + d.value + F.METRICS[d.metric].unit + " · 측정기 " + d.device);
    f.elements.value.value = "";
    commit("측정값을 등록했습니다." + (db.processes.some(function (p) { return p.zone === d.zone && !p.closed; }) ? "" : " 이 구역에는 등록 공정이 없어 비교할 기준이 없습니다."));
  });

  /* ── camera + OCR ──────────────────────────────────────── */
  function stopCamera() {
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null; $("#camVideo").hidden = true; $("#camShot").disabled = true; $("#camStart").textContent = "카메라 켜기";
    setAuto(false); $("#camAuto").disabled = true;
  }
  function setAuto(on) {
    autoReading = on;
    $("#camAuto").setAttribute("aria-pressed", on);
    $("#camAuto").classList.toggle("primary", on);
    $("#camAuto").textContent = on ? "자동 읽기 중지" : "서류 자동 읽기";
  }
  function frameImage() {
    var v = $("#camVideo"); if (!v.videoWidth) return "";
    var cv = document.createElement("canvas"); cv.width = v.videoWidth; cv.height = v.videoHeight; cv.getContext("2d").drawImage(v, 0, 0);
    return cv.toDataURL("image/png");
  }
  /* keeps reading the live camera until a work record is recognised, then fills the form */
  function autoRead() {
    if (!autoReading || !stream) return;
    var url = frameImage();
    if (!url || ocrBusy) return setTimeout(autoRead, 600);
    ocrBusy = true;
    loadOcr().then(function () {
      return window.Tesseract.recognize(url, "kor+eng", { logger: function (m) { if (autoReading) progress(m.progress || 0, "카메라 화면에서 서류를 찾는 중 " + Math.round((m.progress || 0) * 100) + "%"); } });
    }).then(function (r) {
      ocrBusy = false;
      if (!autoReading) return;
      var text = r.data.text.trim(), found = F.parseRecord(db, text);
      if (found.workerIds.length && found.zone && found.start) {
        $("#ocrText").value = text; $("#docPreview").src = url;
        stopCamera(); $("#docPreview").hidden = false;
        progress(1, "서류 인식 · 신뢰도 " + Math.round(r.data.confidence) + "%");
        applyRecord("카메라 자동 읽기");
        return toast("서류를 읽어 항목을 채웠습니다. 확인 후 저장하세요.");
      }
      setTimeout(autoRead, 700);
    }).catch(function () {
      ocrBusy = false; setAuto(false);
      progress(0, "글자를 읽지 못했습니다. 인터넷 연결을 확인하세요.");
    });
  }
  $("#camAuto").addEventListener("click", function () { setAuto(!autoReading); if (autoReading) autoRead(); });
  $("#camStart").addEventListener("click", function () {
    if (stream) return stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return toast("이 환경에서는 카메라를 쓸 수 없습니다. 사진 파일을 올려 주세요.");
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }).then(function (s) {
      if (current !== "record") { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = s; var v = $("#camVideo"); v.srcObject = s; v.hidden = false; v.play(); $("#camShot").disabled = false; $("#camAuto").disabled = false; $("#camStart").textContent = "카메라 끄기"; $("#docPreview").hidden = true;
    }).catch(function () { toast("카메라를 열지 못했습니다. 권한을 확인하거나 사진 파일을 올려 주세요."); });
  });
  $("#camShot").addEventListener("click", function () {
    var v = $("#camVideo"); if (!v.videoWidth) return;
    var cv = document.createElement("canvas"); cv.width = v.videoWidth; cv.height = v.videoHeight; cv.getContext("2d").drawImage(v, 0, 0);
    var url = cv.toDataURL("image/png");
    stopCamera(); $("#docPreview").src = url; $("#docPreview").hidden = false;
    ocr(url, "카메라 촬영");
  });
  $("#docFile").addEventListener("change", function (e) {
    var file = e.target.files[0]; if (!file) return;
    stopCamera();
    if (/^text\//.test(file.type) || /\.txt$/i.test(file.name)) {
      file.text().then(function (t) { $("#ocrText").value = t; $("#docPreview").hidden = true; applyRecord("텍스트 파일"); });
    } else {
      var url = URL.createObjectURL(file); $("#docPreview").src = url; $("#docPreview").hidden = false; ocr(url, "사진 파일");
    }
    e.target.value = "";
  });
  var ocrLib = null, ocrBusy = false;
  function loadOcr() {
    if (window.Tesseract) return Promise.resolve();
    if (!ocrLib) ocrLib = new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
      s.onload = res; s.onerror = function () { ocrLib = null; s.remove(); rej(new Error("load")); }; document.head.appendChild(s);
    });
    return ocrLib;
  }
  function progress(p, text) { var box = $("#ocrProgress"); box.hidden = false; $("i", box).style.width = Math.round(p * 100) + "%"; $("span", box).textContent = text; }
  function ocr(src, source) {
    if (ocrBusy) return toast("앞의 서류를 읽는 중입니다.");
    ocrBusy = true;
    progress(0.02, "인식 모듈을 불러오는 중");
    loadOcr().then(function () {
      return window.Tesseract.recognize(src, "kor+eng", { logger: function (m) { progress(m.progress || 0, (m.status === "recognizing text" ? "서류를 읽는 중 " : "인식 준비 중 ") + Math.round((m.progress || 0) * 100) + "%"); } });
    }).then(function (r) {
      $("#ocrText").value = r.data.text.trim();
      progress(1, "읽기 완료 · 인식 신뢰도 " + Math.round(r.data.confidence) + "%");
      applyRecord(source);
    }).catch(function () {
      progress(0, "글자를 읽지 못했습니다. 인터넷 연결을 확인하거나 글자를 직접 입력하세요.");
    }).then(function () { ocrBusy = false; });
  }
  function applyRecord(source) {
    var r = F.parseRecord(db, $("#ocrText").value), f = $("#recordForm"), got = [], miss = [];
    recordSource = source;
    f.reset(); ok(f);
    workerChecks($("#recordWorkers"), r.workerIds);
    (r.workerIds.length ? got : miss).push("작업자");
    [["zone", "작업 위치"], ["date", "작업 일자"], ["start", "시작 시간"], ["end", "종료 시간"], ["content", "작업 내역"]].forEach(function (k) {
      var el = f.elements[k[0]];
      if (r[k[0]]) { el.value = r[k[0]]; el.classList.remove("filled"); void el.offsetWidth; el.classList.add("filled"); got.push(k[1]); } else miss.push(k[1]);
    });
    if (r.workerIds.length) $$("#recordWorkers label:has(input:checked)").forEach(function (l) { l.classList.add("filled"); });
    $("#parseSummary").textContent = "서류에서 채운 항목: " + (got.join(", ") || "없음") + (miss.length ? " · 직접 입력 필요: " + miss.join(", ") : "");
  }
  $("#parseBtn").addEventListener("click", function () {
    if (!$("#ocrText").value.trim()) return toast("읽을 글자가 없습니다.");
    applyRecord("글자 입력");
  });
  $("#recordForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target, r = read(f), d = r.data, ids = checked($("#recordWorkers")), errs = [];
    if (r.missing.length) errs.push("필수 항목을 입력하세요: " + r.missing.join(", "));
    if (!ids.length) errs.push("작업자를 선택하세요.");
    var from = F.ms(d.date + "T" + d.start);
    if (d.end && d.end <= d.start) errs.push("종료 시간은 시작보다 뒤여야 합니다.");
    if (errs.length) return fail(f, errs);
    var log = { id: F.uid(db, "L"), workerIds: ids, zone: d.zone, at: from, until: d.end, content: d.content, source: recordSource };
    db.logs.push(log);
    var found = [];
    ids.forEach(function (id) {
      var w = worker(id);
      var tag = { id: F.uid(db, "T"), card: w.card, workerId: id, zone: d.zone, action: "in", at: from, source: "작업 기록 (" + recordSource + ")" };
      db.tags.push(tag);
      found = found.concat(F.scan(db, from).fresh);
      /* a document with an end time describes finished or planned work, not someone still on site */
      if (d.end) db.tags.push({ id: F.uid(db, "T"), card: w.card, workerId: id, zone: d.zone, action: "out", at: F.ms(d.date + "T" + d.end), source: tag.source });
    });
    runScan(false); if (d.end) ids.forEach(autoRecord); save(); resetForm(f); $("#ocrText").value = ""; $("#docPreview").hidden = true; $("#ocrProgress").hidden = true; recordSource = "직접 입력";
    workerChecks($("#recordWorkers"), []);
    $("#parseSummary").textContent = "";
    refresh();
    toast(found.length ? "기록 저장 · 이상 감지: " + found[0].text : "작업 기록을 저장했습니다. 허가 조건과 일치합니다.");
  });

  /* ── permit editor + delivery ──────────────────────────── */
  document.addEventListener("submit", function (e) {
    if (e.target.id !== "permitForm") return;
    e.preventDefault();
    var f = e.target, k = F.byId(db.permits, editingPermit), values = {};
    $$("[data-field]", f).forEach(function (el) { values[el.dataset.field] = el.value.trim(); el.classList.remove("invalid"); });
    var need = ["start", "end", "manager", "content", "measures"].concat(k.kind === "rework" ? ["reason", "actions"] : []);
    var missing = need.filter(function (n) { return !values[n]; });
    missing.forEach(function (n) { $('[data-field="' + n + '"]', f).classList.add("invalid"); });
    var errs = missing.length ? ["비어 있는 필수 항목: " + missing.map(function (n) { return PERMIT_FIELDS.filter(function (x) { return x[0] === n; })[0][1]; }).join(", ")] : [];
    if (values.start && values.end && F.ms(values.end) <= F.ms(values.start)) errs.push("작업 종료는 시작보다 뒤여야 합니다.");
    if (errs.length) return fail(f, errs);
    Object.assign(k.fields, values); k.reviewed = true; save();
    editingPermit = null; renderEditor(false); go("deliver"); toast("검토 내용을 저장했습니다. 책임자 이름을 입력하고 전달하세요.");
  });

  function who(id) {
    var el = $('[data-who="' + id + '"]'), v = el ? el.value.trim() : "";
    if (!v && el) { el.classList.add("invalid"); el.focus(); toast("책임자 이름을 입력해야 처리됩니다."); }
    return v;
  }

  var ACT = {
    "edit-worker": function (id) { fillForm($("#workerForm"), worker(id)); setAvatar(worker(id).avatar); },
    "cam-worker": function (id) { camWorker = id; viewingDoc = null; renderCamera(true); },
    "cam-tag": function (id) {
      var w = worker(id), at = F.workerZone(db, id); if (!w || !at) return;
      var tag = { id: F.uid(db, "T"), card: w.card, workerId: id, zone: at.zone, action: at.onSite ? "out" : "in", at: Date.now(), source: "화면 태그(시연)" };
      db.tags.push(tag);
      captureTag(tag, w.name);
      viewingDoc = null;
      var filed = at.onSite ? (runScan(false), autoRecord(id)) : null;
      commit(w.name + (at.onSite ? " 작업 종료" : " 작업 시작") + "을 기록했습니다." + (filed ? " 작업 기록서를 자동으로 작성했습니다." : ""));
    },
    "doc-live": function () { viewingDoc = null; renderDoc(); },
    "doc-open": function (id) { viewingDoc = id; docKey = null; renderDoc(); $("#liveDoc").scrollIntoView({ block: "nearest" }); },
    "doc-print": function () { window.print(); },
    "doc-save": function () {
      var input = $("#liveDoc [name=docBy]"), by = input.value.trim();
      if (!by) { input.focus(); return toast("확인자 이름을 입력해야 저장됩니다."); }
      var data = F.workDoc(db, camWorker, Date.now()); if (!data) return;
      var today = new Date(), no = "WR-" + today.getFullYear() + pad(today.getMonth() + 1) + pad(today.getDate()) + "-" + camWorker + "-" + (db.docs.filter(function (x) { return x.data.workerId === camWorker; }).length + 1);
      db.docs.push({ id: F.uid(db, "D"), no: no, by: by, at: Date.now(), data: data, tagShots: tagShotsOf(camWorker), shots: db.shots.filter(function (s) { return s.workerId === camWorker; }).slice(-4) });
      while (db.docs.length > 10) db.docs.shift();
      input.value = ""; save(); renderSaved(); toast("작업 기록서 " + no + " 를 저장했습니다.");
    },
    "del-worker": function (id) {
      if (db.processes.some(function (p) { return !p.closed && p.workerIds.indexOf(id) >= 0; })) return toast("진행 중인 공정에 투입된 작업자는 삭제할 수 없습니다.");
      if (confirm(worker(id).name + " 작업자를 삭제할까요?")) { db.workers = db.workers.filter(function (w) { return w.id !== id; }); commit("삭제했습니다."); }
    },
    "edit-process": function (id) {
      var p = proc(id);
      fillForm($("#processForm"), Object.assign({}, p, p.limits));
      workerChecks($("#processWorkers"), p.workerIds); renderHints();
    },
    "close-process": function (id) { closingId = id; refresh(); var box = $("#processList .close-box"); if (box) box.scrollIntoView({ behavior: "smooth", block: "center" }); },
    "close-cancel": function () { closingId = null; refresh(); },
    "close-confirm": function (id) {
      var p = proc(id); if (!p || p.closed) return;
      var v = {}, empty1 = null;
      $$("#processList [data-close]").forEach(function (el) { v[el.dataset.close] = el.value.trim(); el.classList.toggle("invalid", !el.value.trim()); if (!el.value.trim() && !empty1) empty1 = el; });
      if (empty1) { empty1.focus(); return toast("작업 완료 여부, 확인자, 종료 사유를 입력하세요."); }
      var draft = openRework(id);
      if (unconfirmed(draft)) discardDraft(draft, "자동", "공정 종료");
      p.closed = true; p.closeStatus = v.status; p.closeReason = v.reason; p.closedBy = v.by; p.closedAt = Date.now();
      closingId = null;
      trail(ref(p), "공정 종료: " + v.status, v.by, p.name + " / " + v.reason);
      commit("공정을 종료했습니다.");
    },
    "del-process": function (id) {
      if (!confirm("공정과 연결된 허가서·감지 기록·TBM·변경 요청을 삭제할까요? 변경 이력은 남습니다.")) return;
      trail(ref(proc(id)), "공정 삭제", "원청 화면 입력", proc(id).name);
      db.tbms = db.tbms.filter(function (x) { return x.processId !== id; });
      db.changes = db.changes.filter(function (x) { return x.processId !== id; });
      db.reviews = db.reviews.filter(function (x) { return x.processId !== id; });
      db.processes = db.processes.filter(function (p) { return p.id !== id; });
      db.permits = db.permits.filter(function (k) { return k.processId !== id; });
      db.events = db.events.filter(function (e) { return e.processId !== id; });
      commit("삭제했습니다.");
    },
    "edit-req": function (id) { var f = $("#reqForm"), r = F.byId(db.requirements, id); f.elements.criterion.value = r.criterion; reqValueMode(); fillForm(f, r); },
    "del-req": function (id) { if (confirm("이 요건을 삭제할까요?")) { var gone = F.byId(db.requirements, id); trail("원청 요건", "원청 요건 삭제", "원청 화면 입력", gone.client + " — " + gone.note); db.requirements = db.requirements.filter(function (r) { return r.id !== id; }); commit("삭제했습니다."); } },
    "vtag": function (id, el) { doTag(el.dataset.card, "화면 태그(시연)"); },
    "pick-zone": function (id, el) { pickZone(el.dataset.zone); },
    "cam-zone": function (id, el) { camWorker = null; viewingDoc = null; camZone = el.dataset.zone; renderCamera(true); },
    "review-repermit": function (pid) { decide(pid, "repermit"); },
    "review-keep": function (pid) { decide(pid, "keep"); },
    "open-permit": function (id) { editingPermit = id; if (current !== "judge") go("judge"); renderEditor(false); $("#permitEditor").scrollIntoView({ behavior: "smooth" }); },
    "send": function (id) {
      var k = F.byId(db.permits, id), n = who(id); if (!n || !k.reviewed) return;
      var linked = changeOf(k);
      if (linked) {
        var stop = F.changeBlocker(db, linked); if (stop) return toast("전달할 수 없습니다. " + stop);
        linked.status = "원청 전달"; trail(linked.no, "변경 요청 원청 전달 (재허가서 포함)", n, k.no);
      }
      k.status = "원청 전달"; k.sentBy = n; k.sentAt = Date.now(); delete k.decidedBy; delete k.decidedAt; delete k.rejectReason;
      F.addHistory(db, k.no, "원청 전달", n, k.fields.client, k.sentAt); commit("원청 수신함에 전달했습니다. 관제 콘솔 작업허가에도 반영됩니다.");
    },
    "approve": function (id) {
      var k = F.byId(db.permits, id), n = who(id); if (!n) return;
      var linked = changeOf(k);
      if (linked && linked.status === "원청 전달") {
        var stop = F.changeBlocker(db, linked); if (stop) return toast("승인할 수 없습니다. " + stop);
        applyChange(linked, n);
      }
      k.status = "승인"; k.decidedBy = n; k.decidedAt = Date.now();
      F.addHistory(db, k.no, "원청 승인", n, "", k.decidedAt); commit(k.kind === "rework" ? "승인했습니다. 작업 재개는 현장 책임자가 따로 확인합니다." : "승인했습니다.");
    },
    "reject": function (id) {
      var k = F.byId(db.permits, id), n = who(id); if (!n) return;
      var why = $('[data-why="' + id + '"]').value.trim();
      if (!why) { $('[data-why="' + id + '"]').classList.add("invalid"); return toast("반려 사유를 입력하세요."); }
      k.status = "반려"; k.decidedBy = n; k.decidedAt = Date.now(); k.rejectReason = why; k.reviewed = false;
      F.addHistory(db, k.no, "원청 반려", n, why, k.decidedAt);
      var linked = changeOf(k);
      if (linked && linked.status === "원청 전달") {
        linked.status = "반려"; linked.decidedBy = n; linked.decidedAt = Date.now(); linked.rejectReason = why;
        trail(linked.no, "작업범위 변경 반려 (원청)", n, why);
        discardDraft(k, n, "원청 반려: " + why); proc(k.processId).stopped = false;
        return commit("변경과 재허가서를 반려했습니다. 작업범위는 바뀌지 않았습니다.");
      }
      commit("반려했습니다.");
    },
    "resume": function (id) {
      var k = F.byId(db.permits, id), p = proc(k.processId), n = who(id); if (!n) return;
      var evs = db.events.filter(function (e) { return e.processId === p.id && !e.resolvedBy; });
      var still = F.currentConditions(db, Date.now()).filter(function (c) { return c.processId === p.id && ["scope", "h2s", "lel", "co", "o2low", "o2high", "temp"].indexOf(c.type) >= 0; });
      if (still.length) return toast("재개할 수 없습니다. 해결되지 않은 이탈이 있습니다: " + still[0].text);
      var trial = Object.assign({}, p, { measures: k.fields.measures });
      var gaps = F.permitGaps(db, trial);
      if (gaps.length) return toast("재개할 수 없습니다. 원청 허가 요건 미충족: " + gaps[0].text);
      evs.forEach(function (e) { e.resolvedBy = k.no; e.active = false; });
      F.openSessions(db).filter(function (t) { return t.zone === p.zone || p.workerIds.indexOf(t.workerId) >= 0; }).forEach(function (t) { db.tags.push({ id: F.uid(db, "T"), card: t.card, workerId: t.workerId, zone: t.zone, action: "out", at: Date.now(), source: "작업 재개 전 태그 초기화" }); });
      p.start = k.fields.start; p.end = k.fields.end; p.measures = k.fields.measures; p.content = k.fields.content; p.stopped = false;
      k.resumedBy = n; k.resumedAt = Date.now();
      var linked = changeOf(k);
      if (linked) { p.changeHold = false; linked.resumedBy = n; linked.resumedAt = k.resumedAt; }
      F.addHistory(db, k.no, "작업 재개 확인", n, "새 작업 시간 적용", k.resumedAt); commit("작업 재개를 기록했습니다. 작업자는 다시 시작 태그를 해야 합니다.");
    }
  };
  document.addEventListener("click", function (e) {
    var screen = e.target.closest("[data-role-link]");
    if (screen && !(e.ctrlKey || e.metaKey || e.shiftKey)) { e.preventDefault(); return setRole(screen.dataset.roleLink); }
    var step = e.target.closest("[data-step]"); if (step) return go(step.dataset.step);
    var jump = e.target.closest("[data-go]"); if (jump) return go(jump.dataset.go);
    var a = e.target.closest("[data-act]"); if (a) (ACT[a.dataset.act] || SCOPE_ACT[a.dataset.act])(a.dataset.id, a);
  });

  function pickZone(zone) {
    if (current === "camera") return; /* each camera follows one worker */
    $("#readerZone").value = zone; $("#readingForm [name=zone]").value = zone; C.focus(zone, "a");
    toast(zone + " 구역을 선택했습니다.");
  }

  function cadView(mode) {
    $$("[data-cadview]").forEach(function (b) { b.classList.toggle("on", b.dataset.cadview === mode); });
    C.view(mode);
  }
  $("#cadViews").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.id === "cadNames") {
      var on = b.getAttribute("aria-pressed") !== "true";
      b.setAttribute("aria-pressed", on); b.classList.toggle("on", on); return C.names(on);
    }
    cadView(b.dataset.cadview);
  });

  /* ── zone camera controls + work log ───────────────────── */
  $("#camAngles").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    $$("#camAngles [data-angle]").forEach(function (x) { x.classList.toggle("on", x === b); });
    if (camWorker) C.focusWorker(camWorker, b.dataset.angle);
    else if (camZone) C.focus(camZone, b.dataset.angle);
  });
  $("#logForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target, r = read(f), d = r.data;
    if (!camZone) return fail(f, ["먼저 구역을 선택하세요."]);
    if (r.missing.length) return fail(f, ["필수 항목을 입력하세요: " + r.missing.join(", ")]);
    ok(f);
    db.logs.push({ id: F.uid(db, "L"), workerIds: [d.workerId], zone: camZone, at: Date.now(), until: "", content: d.content, source: "카메라 화면에서 작성" });
    f.elements.content.value = ""; commit("작업 내역을 기록했습니다.");
  });

  /* ── data tools ────────────────────────────────────────── */
  $("#exportBtn").addEventListener("click", function () {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 2)], { type: "application/json" }));
    a.download = "keystone-field-data.json"; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });
  $("#importFile").addEventListener("change", function (e) {
    var file = e.target.files[0]; e.target.value = ""; if (!file) return;
    file.text().then(function (t) {
      var d = JSON.parse(t), base = F.emptyDB();
      d.shots = d.shots || []; d.docs = d.docs || []; d.tbms = d.tbms || []; d.changes = d.changes || []; d.reviews = d.reviews || []; d.captures = d.captures || [];
      if (!Object.keys(base).every(function (k) { return k === "seq" ? typeof d[k] === "number" : Array.isArray(d[k]); })) throw new Error("shape");
      /* ids are written into attributes, so only accept the shape this app generates */
      var pictures = d.workers.map(function (w) { return w.avatar; }).concat(d.captures.map(function (x) { return x.img; }), [].concat.apply([], d.docs.map(function (x) { return (x.tagShots || []).map(function (y) { return y.img; }); })), d.shots.map(function (x) { return x.img; }), [].concat.apply([], d.docs.map(function (x) { return (x.shots || []).map(function (y) { return y.img; }); })));
      if (!pictures.every(function (v) { return !v || safeImage(v); })) throw new Error("image");
      ["workers", "requirements", "processes", "tags", "readings", "logs", "events", "permits", "shots", "docs", "tbms", "changes", "reviews", "captures"].forEach(function (k) {
        if (!d[k].every(function (x) { return x && /^[A-Z]\d+$/.test(x.id); })) throw new Error("id");
      });
      if (!d.reviews.every(function (x) { return (x.choice === "repermit" || x.choice === "keep") && Array.isArray(x.eventIds) && Array.isArray(x.gapKeys); })) throw new Error("review");
      if (!d.readings.every(function (x) { return typeof x.value === "number" && F.METRICS[x.metric]; })) throw new Error("reading");
      if (!d.requirements.every(function (x) { return F.CRITERIA[x.criterion]; })) throw new Error("criterion");
      if (!confirm("지금 데이터를 가져온 파일로 바꿀까요?")) return;
      db = d; d.events.forEach(function (x) { seenEvents[x.id + "|" + x.at] = true; }); editingPermit = null; save(); go(current); toast("데이터를 가져왔습니다.");
    }).catch(function () { toast("이 파일은 현장 업무 데이터가 아닙니다."); });
  });
  $("#resetBtn").addEventListener("click", function () {
    if (!confirm("이 브라우저에 저장된 작업자·공정·허가서 데이터를 모두 삭제할까요? 되돌릴 수 없습니다.")) return;
    db = F.emptyDB(); F.seedRoster(db); editingPermit = null; save(); $$("main form").forEach(resetForm); renderEditor(false); go(ROLES[role].steps[0]); toast("모두 삭제했습니다.");
  });

  window.addEventListener("storage", function (e) {
    if (e.key !== F.KEY) return;
    db = F.load(); refresh(); S.queue(db);
    var fresh = notifyNew();
    if (fresh.length) toast("새 알림: " + fresh[fresh.length - 1].text);
  });
  window.addEventListener("pagehide", stopCamera);

  initSelects();
  reqValueMode();
  C.init($("#cad"), pickZone);
  runScan(false);
  applyRole();
  go(location.hash.slice(1));
  S.queue(db);
  renderServer();
  /* time-based conditions (permit overrun) need a periodic check; only redraw read-only views */
  setInterval(function () {
    var r = runScan(true);
    if (r.changed) { if (current === "monitor") renderMonitor(); if (current === "camera") renderCamera(false); if (current === "judge") renderJudge(); if (current === "alerts") renderAlerts(); fillExamples(); renderChrome(); }
  }, 5000);
})();

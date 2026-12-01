/* KEYSTONE field work — data store and detection rules (no DOM).
   Everything shown on screen derives from what the user entered. */
(function (root) {
  "use strict";
  var KEY = "ks.field.v1";

  function emptyDB() {
    return { seq: 0, workers: [], requirements: [], processes: [], tags: [], readings: [], logs: [], events: [], permits: [], history: [], shots: [], docs: [], tbms: [], changes: [], reviews: [], captures: [] };
  }

  /* plant3d CAD equipment that can be assigned as a work zone */
  var ZONES = [
    { group: "공정 구역", items: ["V-201", "V-202", "V-203", "V-204", "V-205", "V-206", "V-207", "V-208", "V-209", "V-210", "V-211", "P-301", "P-302", "P-303", "P-304", "P-305", "P-306", "STACK-01", "STACK-02"] },
    { group: "탱크팜", items: ["TK-101", "TK-102", "TK-103", "TK-104", "TK-105"] },
    { group: "유틸리티", items: ["SUBSTATION", "WAREHOUSE-01", "CONTROL-ROOM", "MAINTENANCE"] },
    { group: "부두", items: ["LNG CARRIER"] }
  ];

  var WORK_TYPES = ["화기작업", "밀폐공간작업", "고소작업", "전기작업", "굴착작업", "중량물취급"];

  var METRICS = {
    h2s: { name: "H2S", unit: "ppm" },
    lel: { name: "가연성가스(LEL)", unit: "%" },
    co: { name: "CO", unit: "ppm" },
    o2: { name: "산소(O2)", unit: "%" },
    temp: { name: "표면온도", unit: "°C" }
  };

  /* criteria a prime contractor can require; kind: max | min | flag | text */
  var CRITERIA = {
    h2s: { name: "H2S 상한", kind: "max", unit: "ppm" },
    lel: { name: "가연성가스(LEL) 상한", kind: "max", unit: "%" },
    co: { name: "CO 상한", kind: "max", unit: "ppm" },
    o2min: { name: "산소 하한", kind: "min", unit: "%" },
    o2max: { name: "산소 상한", kind: "max", unit: "%" },
    temp: { name: "표면온도 상한", kind: "max", unit: "°C" },
    zone: { name: "허가 구역 이탈", kind: "flag" },
    overtime: { name: "허가 시간 초과", kind: "flag" },
    unauthorized: { name: "미등록·허가 외 작업자", kind: "flag" },
    measure: { name: "필수 안전조치", kind: "text" },
    qualification: { name: "필수 자격·교육", kind: "text" }
  };

  var EVENT_CRITERIA = {
    h2s: "h2s", lel: "lel", co: "co", o2low: "o2min", o2high: "o2max", temp: "temp",
    zone: "zone", overtime: "overtime", unknownCard: "unauthorized", unauthorized: "unauthorized"
  };

  function uid(db, prefix) { db.seq += 1; return prefix + db.seq; }
  function num(v) { if (v === "" || v === null || v === undefined) return null; var n = Number(v); return isFinite(n) ? n : null; }
  function ms(v) { var t = new Date(v).getTime(); return isFinite(t) ? t : null; }
  function byId(list, id) { return list.filter(function (x) { return x.id === id; })[0] || null; }
  function normCard(v) { return String(v || "").trim().toUpperCase(); }

  function workerByCard(db, card) {
    var c = normCard(card);
    return db.workers.filter(function (w) { return normCard(w.card) === c; })[0] || null;
  }

  function reqsFor(db, proc, category) {
    return db.requirements.filter(function (r) {
      return (!category || r.category === category) && (!r.workType || r.workType === proc.workType);
    });
  }

  /* strictest limit between the process form and every applicable requirement */
  function limitFor(db, proc, crit) {
    var kind = CRITERIA[crit].kind, best = null, src = null;
    function consider(v, label) {
      if (v === null) return;
      if (best === null || (kind === "max" ? v < best : v > best)) { best = v; src = label; }
    }
    consider(num(proc.limits && proc.limits[crit]), "공정 등록 기준");
    reqsFor(db, proc).forEach(function (r) {
      if (r.criterion === crit) consider(num(r.value), r.client + " " + r.category + " 요건");
    });
    return best === null ? null : { value: best, source: src };
  }

  /* what blocks a process from being registered under the prime contractor's permit requirements */
  function permitGaps(db, proc) {
    var gaps = [];
    reqsFor(db, proc, "허가").forEach(function (r) {
      var need = String(r.value || "").trim();
      if (r.criterion === "measure" && need && (proc.measures || "").indexOf(need) < 0)
        gaps.push({ reqId: r.id, text: "필수 안전조치 '" + need + "' 누락" });
      if (r.criterion === "qualification" && need) {
        (proc.workerIds || []).forEach(function (id) {
          var w = byId(db.workers, id);
          if (w && (w.quals || "").indexOf(need) < 0)
            gaps.push({ reqId: r.id, text: w.name + " 작업자의 자격·교육 '" + need + "' 없음" });
        });
      }
    });
    return gaps;
  }

  /* who is currently tagged in, from the tag log */
  function openSessions(db) {
    var open = {};
    db.tags.slice().sort(function (a, b) { return a.at - b.at; }).forEach(function (t) {
      var k = t.workerId || ("card:" + t.card);
      if (t.action === "in") open[k] = t; else delete open[k];
    });
    return Object.keys(open).map(function (k) { return open[k]; });
  }

  function latestReadings(db) {
    var last = {};
    db.readings.slice().sort(function (a, b) { return a.at - b.at; }).forEach(function (r) { last[r.zone + "|" + r.metric] = r; });
    return Object.keys(last).map(function (k) { return last[k]; });
  }

  /* ── work scope vs. the day's TBM ───────────────────────────
     Plain matching rules (equality, time range, names, typed words). No inference:
     an item the scope never defined is reported as "not compared", never as passed. */
  function words(v) { return String(v || "").split(/[,\n·\/;]+/).map(function (x) { return x.trim(); }).filter(Boolean); }
  function squash(v) { return String(v || "").replace(/\s+/g, "").toLowerCase(); }
  function union(a, b) { return a.concat(b).filter(function (v, i, all) { return all.indexOf(v) === i; }); }
  function stamp(v) { return String(v || "").replace("T", " "); }
  function workerNames(db, ids) { return (ids || []).map(function (i) { var w = byId(db.workers, i); return w ? w.name : "(삭제된 작업자)"; }).join(", "); }
  function tbmSpan(t) { return { start: t.date + "T" + t.start, end: t.date + "T" + t.end }; }
  function listed(allowed, item) { return allowed.some(function (a) { return squash(item).indexOf(squash(a)) >= 0 || squash(a).indexOf(squash(item)) >= 0; }); }

  function compareScope(db, proc, tbm) {
    var rows = [];
    function row(code, label, allowed, actual, ok, note) { rows.push({ code: code, label: label, allowed: allowed, actual: actual, ok: ok, note: note || "" }); }
    var span = tbmSpan(tbm), ids = tbm.workerIds || [], allowedIds = proc.workerIds || [];
    row("zone", "작업 구역", proc.zone, tbm.zone, tbm.zone === proc.zone, tbm.zone === proc.zone ? "" : "허용 구역이 아닙니다");
    row("workType", "작업 종류", proc.workType, tbm.workType, tbm.workType === proc.workType, tbm.workType === proc.workType ? "" : "허용 작업 종류가 아닙니다");
    var inTime = ms(span.start) >= ms(proc.start) && ms(span.end) <= ms(proc.end);
    row("time", "작업 시간", stamp(proc.start) + " ~ " + stamp(proc.end), stamp(span.start) + " ~ " + stamp(span.end), inTime, inTime ? "" : "허용 시간을 벗어납니다");
    var outside = ids.filter(function (i) { return allowedIds.indexOf(i) < 0; });
    row("workers", "투입 작업자", workerNames(db, allowedIds), workerNames(db, ids), !outside.length, outside.length ? "투입 명단에 없음: " + workerNames(db, outside) : "");
    var max = num(proc.maxPeople);
    row("people", "투입 인원", max === null ? "미등록" : "최대 " + max + "명", ids.length + "명", max === null ? null : ids.length <= max, max !== null && ids.length > max ? "최대 인원을 넘습니다" : "");
    var items = words(tbm.items), inc = words(proc.includes), exc = words(proc.excludes);
    var unknown = inc.length ? items.filter(function (it) { return !listed(inc, it); }) : [];
    row("items", "작업 항목", inc.length ? inc.join(", ") : "미등록", items.join(", "), inc.length ? !unknown.length : null, unknown.length ? "허용 목록에 없음: " + unknown.join(", ") : "");
    var text = squash(items.join(",") + "," + (tbm.content || ""));
    var hit = exc.filter(function (w) { return text.indexOf(squash(w)) >= 0; });
    row("excluded", "계약 제외 작업", exc.length ? exc.join(", ") : "미등록", hit.length ? hit.join(", ") + " 포함" : exc.length ? "해당 단어 없음" : "-", exc.length ? !hit.length : null, hit.length ? "TBM에 계약 제외 작업이 적혀 있습니다: " + hit.join(", ") : "");
    if (reqsFor(db, { workType: tbm.workType }, "허가").some(function (r) { return r.criterion === "qualification"; })) {
      var need = permitGaps(db, { workType: tbm.workType, measures: proc.measures, workerIds: ids }).filter(function (g) {
        return byId(db.requirements, g.reqId).criterion === "qualification";
      }).map(function (g) { return g.text; }).join(", ");
      row("quals", "필수 자격·교육", "원청 허가 요건", need || "확인됨", !need, need);
    }
    return {
      rows: rows,
      deviations: rows.filter(function (r) { return r.ok === false; }),
      skipped: rows.filter(function (r) { return r.ok === null; })
    };
  }

  function latestTbm(db, processId) {
    return (db.tbms || []).filter(function (t) { return t.processId === processId; }).slice(-1)[0] || null;
  }

  /* the parts of a process that make up its work scope */
  var SCOPE_FIELDS = [
    ["name", "공정명"], ["client", "원청사"], ["contractNo", "계약명·번호"], ["contractor", "협력업체"], ["supervisor", "관리감독자"],
    ["workType", "작업 종류"], ["zone", "작업 구역"], ["start", "작업 시작"], ["end", "작업 종료"], ["workerIds", "투입 작업자"], ["maxPeople", "최대 인원"],
    ["includes", "허용 작업 항목"], ["excludes", "계약 제외 작업"], ["clause", "계약 근거 문구"], ["manager", "작업 책임자"], ["content", "작업 내용"],
    ["hazards", "위험요인"], ["measures", "안전조치"], ["ppe", "보호구"], ["isolation", "격리·차단"], ["isolationNote", "격리 방법·위치"], ["workOrder", "작업지시 번호"], ["equipment", "설비·장치 번호"], ["tools", "사용 공구·장비"], ["affected", "영향받는 구역·작업"], ["watcher", "감시인·입회자"], ["limits", "감시 기준값"]
  ];
  function showField(db, key, v) {
    if (key === "workerIds") return workerNames(db, v);
    if (key === "limits") return Object.keys(v || {}).filter(function (k) { return v[k] !== ""; }).map(function (k) { return k + " " + v[k]; }).join(", ");
    return stamp(v);
  }
  function scopeDiff(db, before, after) {
    return SCOPE_FIELDS.map(function (f) {
      var a = showField(db, f[0], before[f[0]]), b = showField(db, f[0], after[f[0]]);
      return a === b ? null : { key: f[0], label: f[1], before: a || "(없음)", after: b || "(없음)" };
    }).filter(Boolean);
  }
  function diffText(list) { return list.map(function (d) { return d.label + ": " + d.before + " → " + d.after; }).join(" / "); }

  var CHANGE_KEYS = ["zone", "workType", "start", "end", "workerIds", "maxPeople", "includes", "excludes"];
  function pickScope(o) { var r = {}; CHANGE_KEYS.forEach(function (k) { r[k] = Array.isArray(o[k]) ? o[k].slice() : (o[k] || ""); }); return r; }
  /* the scope that would cover this TBM. It is only a request until a person approves it. */
  function proposeChange(db, proc, tbm) {
    var after = pickScope(proc), span = tbmSpan(tbm);
    var cmp = compareScope(db, proc, tbm);
    function failed(code) { return cmp.deviations.some(function (r) { return r.code === code; }); }
    after.zone = tbm.zone;
    after.workType = tbm.workType;
    if (ms(span.start) < ms(proc.start)) after.start = span.start;
    if (ms(span.end) > ms(proc.end)) after.end = span.end;
    after.workerIds = union(after.workerIds || [], tbm.workerIds || []);
    if (failed("people")) after.maxPeople = String(tbm.workerIds.length);
    if (failed("items")) {
      var inc = words(proc.includes);
      after.includes = union(inc, words(tbm.items).filter(function (it) { return !listed(inc, it); })).join(", ");
    }
    if (failed("excluded")) {
      var text = squash(tbm.items + "," + tbm.content);
      after.excludes = words(proc.excludes).filter(function (w) { return text.indexOf(squash(w)) < 0; }).join(", ");
    }
    return { before: pickScope(proc), after: after };
  }
  /* why an approval cannot go through right now; empty string means it can */
  function changeBlocker(db, change) {
    var proc = byId(db.processes, change.processId);
    if (!proc || proc.closed) return "공정이 종료되었거나 삭제되었습니다.";
    if (JSON.stringify(pickScope(proc)) !== JSON.stringify(change.before)) return "요청 이후에 작업범위가 바뀌었습니다. 이 요청은 반려하고 다시 요청하세요.";
    var gaps = permitGaps(db, Object.assign({}, proc, change.after));
    return gaps.length ? "원청 허가 요건 미충족: " + gaps[0].text : "";
  }

  function currentConditions(db, now) {
    var found = [];
    function add(key, type, proc, zone, text, basis, workerId) {
      found.push({ key: key, type: type, processId: proc ? proc.id : null, zone: zone, text: text, basis: basis || "", workerId: workerId || null });
    }
    var active = db.processes.filter(function (p) { return !p.closed; });

    latestReadings(db).forEach(function (r) {
      active.filter(function (p) { return p.zone === r.zone; }).forEach(function (p) {
        var checks = r.metric === "o2" ? [["o2min", "o2low"], ["o2max", "o2high"]] : [[r.metric, r.metric]];
        checks.forEach(function (c) {
          var lim = limitFor(db, p, c[0]);
          if (!lim) return;
          var low = CRITERIA[c[0]].kind === "min";
          if (low ? r.value < lim.value : r.value > lim.value) {
            var m = METRICS[r.metric];
            add(c[1] + "|" + p.id + "|" + r.id, c[1], p, r.zone,
              m.name + " " + r.value + m.unit + " — 기준 " + (low ? "하한 " : "상한 ") + lim.value + m.unit + (low ? " 미달" : " 초과"), lim.source);
          }
        });
      });
    });

    db.tags.forEach(function (t) {
      if (t.action !== "in") return;
      var w = t.workerId ? byId(db.workers, t.workerId) : null;
      if (!w) {
        var here = active.filter(function (p) { return p.zone === t.zone; })[0] || null;
        add("unknownCard|" + t.id, "unknownCard", here, t.zone, "미등록 사원증 태그 (" + t.card + ")", "작업자 등록 목록", null);
        return;
      }
      var mine = active.filter(function (p) { return (p.workerIds || []).indexOf(w.id) >= 0; });
      var match = mine.filter(function (p) { return p.zone === t.zone; })[0];
      if (match) {
        if (t.at < ms(match.start) || t.at > ms(match.end))
          add("overtime|tag|" + t.id, "overtime", match, t.zone, w.name + " 허가 시간 외 작업 시작 태그", "공정 등록 작업 시간", w.id);
        return;
      }
      if (mine.length) {
        add("zone|" + t.id, "zone", mine[0], t.zone, w.name + " 허가 구역 이탈 — 허가 " + mine[0].zone + ", 태그 " + t.zone, "공정 등록 작업 구역", w.id);
        return;
      }
      var other = active.filter(function (p) { return p.zone === t.zone; })[0] || null;
      add("unauthorized|" + t.id, "unauthorized", other, t.zone, w.name + " 투입 명단에 없는 작업자의 태그", "공정 등록 투입 작업자", w.id);
    });

    active.forEach(function (p) {
      var t = latestTbm(db, p.id);
      if (!t) return;
      compareScope(db, p, t).deviations.forEach(function (d) {
        add("tbm|" + t.id + "|" + d.code + "|scope", "scope", p, t.zone,
          "TBM 범위 이탈 · " + d.label + ": " + (d.note || d.actual), "작업범위 " + (p.permitNo || p.name) + (d.code === "excluded" ? " · 제외 작업 " : " · 허용 ") + d.allowed);
      });
    });

    openSessions(db).forEach(function (t) {
      active.forEach(function (p) {
        if (p.zone === t.zone && t.workerId && (p.workerIds || []).indexOf(t.workerId) >= 0 && now > ms(p.end) && t.at <= ms(p.end)) {
          var w = byId(db.workers, t.workerId);
          add("overtime|open|" + p.id + "|" + t.id, "overtime", p, p.zone, (w ? w.name : t.card) + " 허가 종료 시각이 지났는데 종료 태그 없음", "공정 등록 작업 시간", t.workerId);
        }
      });
    });
    return found;
  }

  /* appends newly detected conditions to the event log and marks cleared ones */
  function scan(db, now) {
    var live = currentConditions(db, now), fresh = [];
    var liveKeys = {};
    live.forEach(function (c) {
      liveKeys[c.key] = true;
      if (!db.events.some(function (e) { return e.key === c.key; })) {
        var ev = Object.assign({ id: uid(db, "E"), at: now, active: true }, c);
        db.events.push(ev);
        fresh.push(ev);
      }
    });
    var changed = fresh.length > 0;
    db.events.forEach(function (e) {
      var on = !!liveKeys[e.key];
      /* a wrong tag stays on record, but stops being live once that worker tags out */
      if (on && e.key.indexOf("overtime|open") !== 0) {
        var tagId = e.key.split("|").pop();
        var tag = byId(db.tags, tagId);
        if (tag && !openSessions(db).some(function (s) { return s.id === tag.id; })) on = false;
      }
      if (e.active !== on) { e.active = on; changed = true; }
    });
    return { fresh: fresh, changed: changed };
  }

  /* what a person has to look at before deciding on a re-permit. It lists deviations next to the contractor
     requirements they touch; it never decides whether a re-permit is needed. */
  function gapKey(g) { return g.reqId + "|" + g.text; }
  function judge(db, processId) {
    var p = byId(db.processes, processId);
    if (!p) return null;
    var events = db.events.filter(function (e) { return e.processId === processId && !e.resolvedBy; });
    var reqs = reqsFor(db, p, "재작업");
    var matched = [], unmatched = [];
    events.forEach(function (e) {
      var hit = reqs.filter(function (r) { return r.criterion === EVENT_CRITERIA[e.type] && exceeds(r, e, db); });
      if (hit.length) matched.push({ event: e, requirements: hit }); else unmatched.push(e);
    });
    var gaps = permitGaps(db, p);
    reqs.forEach(function (r) {
      var need = String(r.value || "").trim();
      if (r.criterion === "measure" && need && (p.measures || "").indexOf(need) < 0) gaps.push({ reqId: r.id, text: "필수 안전조치 '" + need + "' 누락" });
    });
    var reviews = db.reviews.filter(function (v) { return v.processId === processId; });
    var seenGaps = [], drafted = [];
    reviews.forEach(function (v) { seenGaps = seenGaps.concat(v.gapKeys || []); });
    /* data from earlier releases has no review records: an event already on a rework permit counts as handled */
    db.permits.forEach(function (k) { if (k.processId === processId && k.kind === "rework" && !k.auto) drafted = drafted.concat(k.eventIds || []); });
    return {
      matched: matched, unmatched: unmatched, gaps: gaps, reviews: reviews,
      pending: events.filter(function (e) { return !e.reviewId && drafted.indexOf(e.id) < 0; }),
      pendingGaps: gaps.filter(function (g) { return seenGaps.indexOf(gapKey(g)) < 0; })
    };
  }
  function needsReview(db, p) {
    if (p.closed) return false;
    var j = judge(db, p.id);
    return j.pending.length + j.pendingGaps.length > 0;
  }
  /* records the choice a named person made about everything that is waiting */
  function addReview(db, processId, choice, by, reason, now, only) {
    var j = judge(db, processId);
    if (j && only) { j.pending = j.pending.filter(only); j.pendingGaps = []; }
    if (!j || !by || !reason || (choice !== "repermit" && choice !== "keep") || !(j.pending.length + j.pendingGaps.length)) return null;
    var review = {
      id: uid(db, "V"), processId: processId, choice: choice, by: by, reason: reason, at: now,
      eventIds: j.pending.map(function (e) { return e.id; }), gapKeys: j.pendingGaps.map(gapKey)
    };
    j.pending.forEach(function (e) { e.reviewId = review.id; });
    db.reviews.push(review);
    return review;
  }

  function exceeds(req, ev, db) {
    var kind = CRITERIA[req.criterion].kind;
    if (kind === "flag") return true;
    var reading = byId(db.readings, ev.key.split("|").pop());
    var v = num(req.value);
    if (!reading || v === null) return false;
    return kind === "min" ? reading.value < v : reading.value > v;
  }

  function pendingAlerts(db) { return db.events.filter(function (e) { return !e.ackAt && !e.resolvedBy; }); }
  function supervisorOf(db, ev) { var p = ev.processId && byId(db.processes, ev.processId); return p ? (p.supervisor || p.manager || "") : ""; }

  function addHistory(db, permitNo, action, by, note, now) {
    db.history.push({ at: now, permitNo: permitNo, action: action, by: by, note: note || "" });
  }

  function liveEvents(db, zone) { return db.events.filter(function (e) { return e.active && !e.resolvedBy && (!zone || e.zone === zone); }); }

  /* a re-permit is in progress only after a person chose it, until a person records the restart */
  function stopped(db, p) { return !p.closed && !!p.stopped; }

  /* what the CAD shows for each zone: registered work, tagged-in people, live alarms */
  function zoneModels(db) {
    var zones = {};
    function at(z) { return zones[z] || (zones[z] = { zone: z, procs: [], workers: [], alarms: liveEvents(db, z) }); }
    db.processes.filter(function (p) { return !p.closed; }).forEach(function (p) { at(p.zone).procs.push(p); });
    openSessions(db).forEach(function (t) { var w = t.workerId && byId(db.workers, t.workerId); at(t.zone).workers.push(w ? w.name : "미등록 " + t.card); });
    liveEvents(db).forEach(function (e) { at(e.zone); });
    return Object.keys(zones).map(function (k) {
      var z = zones[k];
      var halted = z.procs.some(function (p) { return stopped(db, p); });
      var held = z.procs.some(function (p) { return p.changeHold; });
      var waiting = z.procs.some(function (p) { return needsReview(db, p); });
      z.state = z.alarms.length || halted || held || waiting ? "alarm" : z.workers.length ? "work" : "idle";
      z.title = k + (z.alarms.length ? " · 이상 " + z.alarms.length + "건" : halted ? " · 재허가 진행" : held ? " · 작업 재개 대기" : waiting ? " · 책임자 검토 대기" : "");
      z.sub = z.alarms.length ? z.alarms[z.alarms.length - 1].text : z.procs.map(function (p) { return p.name; }).join(", ") || "등록 공정 없음";
      return z;
    });
  }

  /* where a worker is now: open tag first, then the zone of their registered work */
  function workerZone(db, workerId) {
    var open = openSessions(db).filter(function (t) { return t.workerId === workerId; })[0];
    if (open) return { zone: open.zone, onSite: true, since: open.at };
    var p = db.processes.filter(function (x) { return !x.closed && x.workerIds.indexOf(workerId) >= 0; }).slice(-1)[0];
    return p ? { zone: p.zone, onSite: false, since: null } : null;
  }

  /* one worker's record for the day, composed only from saved data */
  function workDoc(db, workerId, now) {
    var w = byId(db.workers, workerId);
    if (!w) return null;
    var day = new Date(now); day.setHours(0, 0, 0, 0);
    var from = day.getTime(), to = from + 86400000;
    function today(t) { return t >= from && t < to; }
    var where = workerZone(db, workerId);
    var zone = where ? where.zone : "";
    var procs = db.processes.filter(function (p) { return !p.closed && p.workerIds.indexOf(workerId) >= 0; });
    var tags = db.tags.filter(function (t) { return t.workerId === workerId && today(t.at); }).sort(function (a, b) { return a.at - b.at; });
    var zonesSeen = {};
    tags.forEach(function (t) { zonesSeen[t.zone] = true; });
    if (zone) zonesSeen[zone] = true;

    var total = 0, openAt = null;
    tags.forEach(function (t) {
      if (t.action === "in") openAt = t.at;
      else if (openAt !== null) { total += Math.max(0, t.at - openAt); openAt = null; }
    });
    if (openAt !== null) total += Math.max(0, now - openAt);

    var lines = [];
    tags.forEach(function (t) { lines.push({ key: t.id, at: t.at, text: t.zone + " " + (t.action === "in" ? "작업 시작" : "작업 종료"), source: t.source }); });
    db.logs.filter(function (l) { return l.workerIds.indexOf(workerId) >= 0 && today(l.at); }).forEach(function (l) {
      lines.push({ key: l.id, at: l.at, text: l.zone + " " + l.content, source: l.source });
    });
    db.readings.filter(function (r) { return zonesSeen[r.zone] && today(r.at); }).forEach(function (r) {
      lines.push({ key: r.id, at: r.at, text: r.zone + " 측정 " + METRICS[r.metric].name + " " + r.value + METRICS[r.metric].unit + (r.by ? " · 측정자 " + r.by + " · 측정기 " + (r.device || "미입력") : ""), source: "측정값 입력" });
    });
    var alarms = db.events.filter(function (e) { return today(e.at) && (e.workerId === workerId || (!e.workerId && zonesSeen[e.zone])); });
    alarms.forEach(function (e) { lines.push({ key: e.id, at: e.at, text: e.text, source: "자동 감지", alarm: true }); });
    lines.sort(function (a, b) { return a.at - b.at; });

    var starts = tags.filter(function (t) { return t.action === "in"; });
    var ends = tags.filter(function (t) { return t.action === "out"; });
    var uniq = function (list) { return list.filter(function (v, i) { return v && list.indexOf(v) === i; }).join(", "); };
    return {
      workerId: workerId, zone: zone, onSite: !!(where && where.onSite),
      info: {
        name: w.name, company: w.company, trade: w.trade, quals: w.quals,
        work: uniq(procs.map(function (p) { return p.name + " (" + p.workType + ")"; })),
        permit: uniq(procs.map(function (p) { return p.permitNo; })),
        zone: zone,
        allowed: procs.map(function (p) { return { start: ms(p.start), end: ms(p.end) }; }),
        first: starts.length ? starts[0].at : null,
        last: where && where.onSite ? null : ends.length ? ends[ends.length - 1].at : null,
        minutes: Math.round(total / 60000),
        content: uniq(procs.map(function (p) { return p.content; }))
      },
      lines: lines, alarms: alarms.length
    };
  }

  /* turns text read from a work record (OCR or pasted) into form values; anything not found stays empty */
  function parseRecord(db, text) {
    var raw = String(text || ""), tight = raw.replace(/[ \t]+/g, "");
    var out = { workerIds: [], zone: "", date: "", start: "", end: "", content: "" };
    db.workers.forEach(function (w) {
      if (w.name && tight.indexOf(w.name.replace(/\s+/g, "")) >= 0) out.workerIds.push(w.id);
    });
    var flat = tight.toUpperCase().replace(/[–—−_]/g, "-");
    ZONES.forEach(function (g) {
      g.items.forEach(function (z) {
        var key = z.replace(/\s+/g, "");
        var at = flat.indexOf(key);
        if (at >= 0 && (out.zone === "" || at < out.zoneAt)) { out.zone = z; out.zoneAt = at; }
      });
    });
    delete out.zoneAt;
    var d = tight.match(/(20\d{2})[.\-\/년](\d{1,2})[.\-\/월](\d{1,2})/);
    if (d) out.date = d[1] + "-" + ("0" + d[2]).slice(-2) + "-" + ("0" + d[3]).slice(-2);
    var t = tight.match(/([01]?\d|2[0-3])[:시]([0-5]\d)분?[~\-–—]+([01]?\d|2[0-3])[:시]([0-5]\d)/);
    if (t) { out.start = ("0" + t[1]).slice(-2) + ":" + t[2]; out.end = ("0" + t[3]).slice(-2) + ":" + t[4]; }
    var c = raw.match(/작\s*업\s*(?:내\s*[용역]|사\s*항)\s*[:：\]\)\-]?\s*([^\n]+)/);
    if (c) out.content = c[1].trim();
    return out;
  }

  /* the project team, registered once. Only names are known: other fields stay empty until typed in.
     Deleting one of them is respected, because the roster is added a single time. */
  var ROSTER = [["현세은", "KS-300001"], ["함채림", "KS-300002"], ["이가현", "KS-300003"]];
  function seedRoster(db) {
    if (db.rosterAdded) return false;
    ROSTER.forEach(function (r) {
      if (db.workers.some(function (w) { return w.name === r[0] || normCard(w.card) === r[1]; })) return;
      db.workers.push({ id: uid(db, "W"), name: r[0], company: "", trade: "", phone: "", quals: "", card: r[1], avatar: "" });
    });
    db.rosterAdded = true;
    return true;
  }

  /* made-up text that pre-fills the process form. Nothing is saved until a person presses save. */
  function sampleDraft(db, now) {
    var zones = ["V-203", "V-205", "V-207", "V-209"];
    /* prefer a zone no process uses yet, so a second save does not repeat the first one */
    var zone = zones.filter(function (z) { return !db.processes.some(function (p) { return p.zone === z; }); })[0] || zones[0];
    var crew = ROSTER.slice(0, 2).map(function (r) { return db.workers.filter(function (w) { return w.name === r[0]; })[0]; }).filter(Boolean);
    if (!crew.length) crew = db.workers.slice(0, 2);
    /* today, or tomorrow once today's working hours are over */
    var day = new Date(now);
    if (day.getHours() >= 18) day.setDate(day.getDate() + 1);
    var date = day.getFullYear() + "-" + ("0" + (day.getMonth() + 1)).slice(-2) + "-" + ("0" + day.getDate()).slice(-2);
    return {
      fields: {
        name: "[예시] " + zone + " 배관 용접", client: "가상원청", workType: "화기작업", zone: zone,
        start: date + "T08:00", end: date + "T18:00", manager: "예시 작업책임자",
        content: zone + " 하부 배관 플랜지 용접 및 용접부 검사",
        contractNo: "예시 도급계약 (가상)", contractor: "예시 협력업체", supervisor: "예시 관리감독자", maxPeople: crew.length ? String(crew.length) : "",
        includes: "배관 용접, 비파괴검사", excludes: "밸브 교체, 배관 절단",
        clause: "작업범위는 " + zone + " 하부 배관 플랜지 용접과 용접부 검사로 한정한다. (가상 문구)",
        hazards: "잔류 가연성 가스, H2S, 화재", measures: "가스 측정 후 착수, 화재감시인 배치, 불티 비산 방지포",
        ppe: "안전모, 안전화, 방염복, 보안면, 가스감지기", isolation: "격리 필요", isolationNote: zone + " 유입 배관 밸브 잠금·표지 부착 (가상)",
        workOrder: "WO-0001 (가상)", equipment: zone + " 하부 배관 플랜지 (가상)", tools: "용접기, 그라인더, 이동식 가스감지기, 소화기", affected: zone + " 인접 배관 구역 (가상)", watcher: "예시 화재감시인", emergency: "현장 상황실 내선 0000 (가상)",
        h2s: "10", lel: "10", co: "25", o2min: "18", o2max: "23.5", temp: "60"
      },
      workerIds: crew.map(function (w) { return w.id; })
    };
  }

  /* made-up TBM that leaves the scope on purpose. Like the process text, it only fills the inputs. */
  function sampleTbm(db, p) {
    if (!p || p.closed) return null;
    var zone = p.zone === "V-202" ? "V-203" : "V-202", item = words(p.excludes)[0] || "밸브 교체";
    var from = String(p.start), to = String(p.end);
    return {
      fields: {
        date: from.slice(0, 10), start: from.slice(11, 16), end: to.slice(0, 10) === from.slice(0, 10) ? to.slice(11, 16) : "23:59",
        zone: zone, workType: p.workType, by: "예시 협력업체 담당자", items: item, content: zone + " " + item + " 작업 예정 (가상 예시)"
      },
      workerIds: (p.workerIds || []).slice()
    };
  }

  var api = {
    sampleTbm: sampleTbm,
    sampleDraft: sampleDraft,
    seedRoster: seedRoster,
    words: words, compareScope: compareScope, latestTbm: latestTbm, scopeDiff: scopeDiff, diffText: diffText,
    proposeChange: proposeChange, changeBlocker: changeBlocker, pendingAlerts: pendingAlerts, supervisorOf: supervisorOf,
    workerZone: workerZone, workDoc: workDoc,
    parseRecord: parseRecord, liveEvents: liveEvents, stopped: stopped, zoneModels: zoneModels,
    KEY: KEY, ZONES: ZONES, WORK_TYPES: WORK_TYPES, METRICS: METRICS, CRITERIA: CRITERIA,
    emptyDB: emptyDB, uid: uid, byId: byId, num: num, ms: ms, normCard: normCard, workerByCard: workerByCard,
    reqsFor: reqsFor, limitFor: limitFor, permitGaps: permitGaps, openSessions: openSessions,
    latestReadings: latestReadings, currentConditions: currentConditions, scan: scan, judge: judge, needsReview: needsReview, addReview: addReview, gapKey: gapKey, addHistory: addHistory,
    load: function () {
      try { return Object.assign(emptyDB(), JSON.parse(root.localStorage.getItem(KEY) || "{}")); }
      catch (e) { return emptyDB(); }
    },
    save: function (db) { root.localStorage.setItem(KEY, JSON.stringify(db)); }
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.KSField = api;
})(typeof window !== "undefined" ? window : this);

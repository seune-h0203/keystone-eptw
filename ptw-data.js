/* KEYSTONE e-PTW — shared data layer (localStorage).
   Separate stores + append-only change history. window.PTW API. */
(function () {
  "use strict";
  var KEYS = {
    workers: "ptw.workers",
    processes: "ptw.processes",
    equipment: "ptw.equipment",
    documents: "ptw.documents",
    permits: "ptw.permits",
    events: "ptw.events",
    reauthorizations: "ptw.reauthorizations",
    deliveries: "ptw.deliveries",
    history: "ptw.history"
  };

  function read(storeKey) {
    try { return JSON.parse(localStorage.getItem(storeKey)) || []; }
    catch (e) { return []; }
  }
  function write(storeKey, arr) {
    try { localStorage.setItem(storeKey, JSON.stringify(arr)); } catch (e) {}
    dispatch(storeKey);
  }
  function dispatch(storeKey) {
    try { window.dispatchEvent(new CustomEvent("ptw:change", { detail: { store: storeKey } })); }
    catch (e) {}
  }

  var API = {
    KEYS: KEYS,
    list: function (name) { return read(KEYS[name]); },
    get: function (name, id) { return read(KEYS[name]).find(function (x) { return x.id === id; }) || null; },
    add: function (name, item) {
      var arr = read(KEYS[name]);
      if (!item.id) item.id = name.slice(0, 3).toUpperCase() + "-" + Date.now().toString(36);
      item.createdAt = Date.now();
      arr.push(item);
      write(KEYS[name], arr);
      return item;
    },
    update: function (name, id, patch) {
      var arr = read(KEYS[name]);
      var i = arr.findIndex(function (x) { return x.id === id; });
      if (i < 0) return null;
      arr[i] = Object.assign({}, arr[i], patch, { updatedAt: Date.now() });
      write(KEYS[name], arr);
      return arr[i];
    },
    remove: function (name, id) {
      write(KEYS[name], read(KEYS[name]).filter(function (x) { return x.id !== id; }));
    },
    /* append-only audit trail */
    log: function (entry) {
      var h = read(KEYS.history);
      h.push(Object.assign({
        at: Date.now(), user: "데모 사용자", role: "작업 신청자",
        target: "", before: null, after: null, reason: "", evidence: [], nextApprover: ""
      }, entry));
      write(KEYS.history, h);
    },
    reset: function () {
      Object.keys(KEYS).forEach(function (k) {
        try { localStorage.removeItem(KEYS[k]); } catch (e) {}
      });
      seed();
      dispatch("*");
    },
    seeded: function () { return read(KEYS.processes).length > 0; }
  };

  /* ── demo seed ─────────────────────────────────────── */
  function seed() {
    if (read(KEYS.processes).length) return;
    API.add("processes", {
      id: "PRC-CDU2", site: "가상 여수 정유 플랜트", plant: "CDU-2", unit: "감압증류",
      zone: "A동 2F · R203", name: "감압증류탑 배관부", tag: "V-203",
      cadId: "V-203", coords: [46, 36],
      material: "원유 · H₂S 함유", hazards: ["H₂S 중독", "화재·폭발", "고소 추락"],
      sensors: [
        { type: "H₂S", normal: "≤10ppm", warn: "10–15ppm", crit: ">15ppm" },
        { type: "온도", normal: "≤60℃", warn: "60–80℃", crit: ">80℃" }
      ],
      loto: "V-203 입측 차단밸브 2점", permitTypes: ["화기작업", "고소작업"],
      sop: "SOP-CDU2-07", pid: "PID-A2-R203",
      escape: "A동 북측 비상계단", owner: "공정 1팀", safetyMgr: "안전관리팀",
      client: "플랜트 공무팀"
    });
    API.log({ user: "시스템", role: "시드", target: "PRC-CDU2", action: "데모 공정 등록",
      after: "CDU-2 / V-203 감압증류탑", nextApprover: "안전관리자" });
  }

  seed();
  window.PTW = API;
})();

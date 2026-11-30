/* Sends work records to the backend (see supabase/schema.sql). No DOM here.
   The browser copy stays the working data; the server gets an append-only copy of what happened. */
(function (root) {
  "use strict";
  var STORE = "ks.field.sync", BATCH = 100;
  var config = root.KS_BACKEND || {};
  var state = { busy: false, error: "", lastAt: 0, pending: 0 }, listeners = [], timer = null, latest = null;

  function configured() { return !!(config.url && config.anonKey); }
  function read() {
    try { return Object.assign({ code: "", target: "", sent: [] }, JSON.parse(root.localStorage.getItem(STORE) || "{}")); }
    catch (e) { return { code: "", target: "", sent: [] }; }
  }
  function write(v) { try { root.localStorage.setItem(STORE, JSON.stringify(v)); } catch (e) { /* full storage: records are re-sent and the server ignores repeats */ } }
  function connected() { return configured() && !!read().code; }

  function hash(text) {
    var a = 2166136261, b = 5381;
    for (var i = 0; i < text.length; i++) { var c = text.charCodeAt(i); a = Math.imul(a ^ c, 16777619) >>> 0; b = (Math.imul(b, 33) + c) >>> 0; }
    return a.toString(36) + "-" + b.toString(36);
  }

  /* what leaves the browser: who did what, where and when. Phone numbers, card numbers,
     qualifications and pictures are not part of a record. */
  function records(db) {
    var names = {};
    (db.workers || []).forEach(function (w) { names[w.id] = w.name; });
    function make(kind, at, ref, action, actor, note) {
      if (!action || !isFinite(at)) return null;
      var r = { kind: kind, ref: String(ref || ""), action: String(action), actor: String(actor || ""), note: String(note || ""), occurred_at: new Date(at).toISOString() };
      r.client_key = kind + ":" + hash([r.occurred_at, r.ref, r.action, r.actor, r.note].join("\u0001"));
      return r;
    }
    return [].concat(
      (db.history || []).map(function (h) { return make("history", h.at, h.permitNo, h.action, h.by, h.note); }),
      (db.logs || []).map(function (l) {
        return make("log", l.at, l.zone, "작업 내역 기록", (l.workerIds || []).map(function (i) { return names[i] || "삭제된 작업자"; }).join(", "),
          l.content + (l.until ? " (~" + l.until + ")" : "") + " · " + (l.source || "직접 입력"));
      }),
      (db.tags || []).map(function (t) {
        return make("tag", t.at, t.zone, t.action === "in" ? "작업 시작 태그" : "작업 종료 태그", t.workerId ? names[t.workerId] || "삭제된 작업자" : "미등록 사원증", t.source);
      })
    ).filter(Boolean);
  }

  function call(fn, body) {
    return root.fetch(config.url.replace(/\/+$/, "") + "/rest/v1/rpc/" + fn, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: config.anonKey, Authorization: "Bearer " + config.anonKey },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { /* not json */ }
        if (!res.ok) {
          var wrong = data && (data.code === "28000" || /invalid team code/.test(data.message || ""));
          if (data && data.code === "PGRST202") throw new Error("서버의 DB 설정이 아직 없습니다. supabase/schema.sql 을 먼저 실행하세요.");
          throw new Error(wrong ? "팀 접속 코드가 맞지 않습니다." : "서버 오류 " + res.status + (data && data.message ? " · " + data.message : ""));
        }
        return data;
      });
    }, function () { throw new Error("서버에 연결하지 못했습니다. 네트워크를 확인하세요."); });
  }

  function emit() { listeners.forEach(function (f) { f(); }); }
  function unsent(db, saved) {
    var done = {};
    saved.sent.forEach(function (k) { done[k] = true; });
    return records(db).filter(function (r) { if (done[r.client_key]) return false; done[r.client_key] = true; return true; });
  }

  function flush() {
    if (!latest || state.busy || !connected()) { emit(); return Promise.resolve(); }
    var saved = read();
    if (saved.target !== config.url) { saved.target = config.url; saved.sent = []; }
    var queue = unsent(latest, saved);
    state.pending = queue.length;
    if (!queue.length) { emit(); return Promise.resolve(); }
    var part = queue.slice(0, BATCH);
    state.busy = true; emit();
    return call("ks_append", { p_code: saved.code, p_records: part }).then(function () {
      var now = read();
      if (now.code !== saved.code) return; /* disconnected or changed while sending */
      now.target = config.url;
      now.sent = (now.target === saved.target ? saved.sent : []).concat(part.map(function (r) { return r.client_key; })).slice(-4000);
      write(now);
      state.error = ""; state.lastAt = Date.now(); state.pending = queue.length - part.length;
    }).then(function () { state.busy = false; emit(); if (state.pending) return flush(); }, function (e) {
      state.busy = false; state.error = e.message; emit();
    });
  }

  /* called after every local save */
  function queue(db) {
    latest = db;
    if (!connected()) return;
    state.pending = unsent(db, read()).length;
    root.clearTimeout(timer);
    timer = root.setTimeout(flush, 600);
  }

  /* the code is checked against the server before it is kept */
  function connect(code) {
    if (!configured()) return Promise.reject(new Error("서버가 설정되지 않았습니다."));
    code = String(code || "").trim();
    if (code.length < 16) return Promise.reject(new Error("팀 접속 코드는 16자 이상입니다."));
    return call("ks_list", { p_code: code, p_limit: 1 }).then(function () {
      var saved = read();
      if (saved.code !== code) saved.sent = [];
      saved.code = code; saved.target = config.url; write(saved);
      state.error = "";
      return flush();
    });
  }
  function disconnect() { var s = read(); s.code = ""; s.sent = []; write(s); state.error = ""; state.pending = 0; emit(); }
  function list(limit) { return call("ks_list", { p_code: read().code, p_limit: limit || 100 }); }

  if (root.addEventListener) {
    root.addEventListener("online", flush);
    root.setInterval(function () { if (connected() && (state.error || state.pending)) flush(); }, 20000);
  }

  var api = {
    configured: configured, connected: connected, records: records, queue: queue, flush: flush, connect: connect, disconnect: disconnect, list: list,
    status: function () { return Object.assign({}, state); },
    onChange: function (f) { listeners.push(f); }
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.KSSync = api;
})(typeof window !== "undefined" ? window : this);

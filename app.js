(function () {
  "use strict";

  var CFG = window.MINNANO_CONFIG || {};
  var BASE = (CFG.SUPABASE_URL || "").replace(/\/+$/, "");
  var ANON = CFG.SUPABASE_ANON_KEY || "";
  var ADMIN_EMAIL = CFG.ADMIN_EMAIL || "";
  var CONFIGURED = !!(BASE && ANON);

  var WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

  // ---------- フォールバック日程（Supabase未接続・取得失敗時） ----------
  var FALLBACK_EVENTS = [
    { id: null, date: "2027-01-18", course_name: "名阪ロイヤルゴルフクラブ", fee_yen: null, capacity: null, note: "", status: "open" },
    { id: null, date: "2027-01-22", course_name: "京阪カントリー倶楽部", fee_yen: null, capacity: null, note: "", status: "open" },
    { id: null, date: "2027-02-15", course_name: "デイリー信楽カントリー倶楽部", fee_yen: null, capacity: null, note: "", status: "open" },
    { id: null, date: "2027-02-19", course_name: "名阪ロイヤルゴルフクラブ", fee_yen: null, capacity: null, note: "", status: "open" },
    { id: null, date: "2027-03-15", course_name: "京阪カントリー倶楽部", fee_yen: null, capacity: null, note: "", status: "open" },
    { id: null, date: "2027-03-19", course_name: "デイリー信楽カントリー倶楽部", fee_yen: null, capacity: null, note: "", status: "open" },
    { id: null, date: "2027-04-19", course_name: "名阪ロイヤルゴルフクラブ", fee_yen: null, capacity: null, note: "", status: "open" },
    { id: null, date: "2027-04-23", course_name: "京阪カントリー倶楽部", fee_yen: null, capacity: null, note: "", status: "open" },
    { id: null, date: "2027-05-17", course_name: "デイリー信楽カントリー倶楽部", fee_yen: null, capacity: null, note: "", status: "open" },
    { id: null, date: "2027-05-21", course_name: "名阪ロイヤルゴルフクラブ", fee_yen: null, capacity: null, note: "", status: "open" },
    { id: null, date: "2027-06-14", course_name: "京阪カントリー倶楽部", fee_yen: null, capacity: null, note: "", status: "open" },
    { id: null, date: "2027-06-18", course_name: "デイリー信楽カントリー倶楽部", fee_yen: null, capacity: null, note: "", status: "open" }
  ];

  var state = {
    events: [],
    counts: {},
    usingFallback: false,
    token: sessionStorage.getItem("minnano_admin_token") || ""
  };

  // ---------- ユーティリティ ----------
  function el(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function formatDate(dateStr) {
    var parts = String(dateStr).split("-");
    if (parts.length !== 3) return dateStr;
    var y = parseInt(parts[0], 10), m = parseInt(parts[1], 10), d = parseInt(parts[2], 10);
    var wd = WEEKDAYS[new Date(y, m - 1, d).getDay()];
    return y + "年" + m + "月" + d + "日（" + wd + "）";
  }
  function eventLabel(ev) { return formatDate(ev.date) + " " + ev.course_name; }
  function yen(v) { return v == null || v === "" ? "未定" : Number(v).toLocaleString("ja-JP") + "円"; }

  function rest(path, opts) {
    opts = opts || {};
    var headers = {
      "apikey": ANON,
      "Authorization": "Bearer " + (opts.token || ANON),
      "Content-Type": "application/json"
    };
    if (opts.prefer) headers["Prefer"] = opts.prefer;
    return fetch(BASE + "/rest/v1/" + path, {
      method: opts.method || "GET",
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) { throw new Error("REST " + res.status + ": " + t); });
      }
      if (res.status === 204) return null;
      var ct = res.headers.get("content-range");
      return res.text().then(function (t) {
        var data = t ? JSON.parse(t) : null;
        if (opts.wantCount) return { data: data, count: ct ? parseInt(ct.split("/")[1], 10) : null };
        return data;
      });
    });
  }

  // ---------- 日程の取得と表示 ----------
  function loadEvents() {
    if (!CONFIGURED) {
      state.events = FALLBACK_EVENTS;
      state.usingFallback = true;
      renderEvents();
      return Promise.resolve();
    }
    return rest("events?select=*&order=date.asc").then(function (rows) {
      state.events = (rows && rows.length) ? rows : FALLBACK_EVENTS;
      state.usingFallback = !rows || !rows.length;
      return loadCounts();
    }).then(function () {
      renderEvents();
    }).catch(function () {
      state.events = FALLBACK_EVENTS;
      state.usingFallback = true;
      renderEvents();
    });
  }

  // 申込人数の合計だけを返す集計関数（個人情報は返らない）
  function loadCounts() {
    if (!CONFIGURED) return Promise.resolve();
    return rest("rpc/event_application_counts", { method: "POST", body: {} }).then(function (rows) {
      state.counts = {};
      (rows || []).forEach(function (r) { state.counts[r.event_id] = Number(r.total_people) || 0; });
    }).catch(function () { state.counts = {}; });
  }

  function remainingOf(ev) {
    if (ev.capacity == null || ev.capacity === "" || ev.id == null) return null;
    return Number(ev.capacity) - (state.counts[ev.id] || 0);
  }

  function renderEvents() {
    var list = el("eventList");
    var html = "";
    state.events.forEach(function (ev, i) {
      var closed = ev.status === "closed";
      var remain = remainingOf(ev);
      var full = !closed && remain !== null && remain <= 0;
      html += '<div class="event-card' + (closed ? " closed" : "") + '">'
        + '<div class="event-date">' + esc(formatDate(ev.date))
        + (closed ? '<span class="badge closed-badge">締切</span>' : (full ? '<span class="badge full-badge">満員</span>' : '<span class="badge">募集中</span>'))
        + '</div>'
        + '<div class="event-course">' + esc(ev.course_name) + '</div>'
        + '<div class="event-meta"><span>参加費：' + esc(yen(ev.fee_yen)) + '</span><span>定員：'
        + (ev.capacity == null || ev.capacity === "" ? "未定" : esc(ev.capacity) + "名") + '</span>'
        + (remain === null ? "" : '<span class="event-remain' + (remain <= 5 ? " low" : "") + '">' + (full ? "残り：満員" : (remain <= 5 ? "残りわずか（あと" + remain + "名）" : "残り：あと" + remain + "名")) + '</span>')
        + '</div>'
        + (ev.note ? '<div class="event-note">' + esc(ev.note) + '</div>' : "")
        + (closed ? "" : (full ? '<button type="button" class="event-apply-btn full" disabled>満員です</button>' : '<button type="button" class="event-apply-btn" data-idx="' + i + '">この日に参加する</button>'))
        + '</div>';
    });
    list.innerHTML = html || '<p class="admin-note">現在、募集中の日程はありません。</p>';

    list.querySelectorAll(".event-apply-btn").forEach(function (b) {
      b.addEventListener("click", function () {
        el("applyEvent").value = b.getAttribute("data-idx");
        document.getElementById("apply").scrollIntoView({ behavior: "smooth" });
      });
    });

    var sel = el("applyEvent");
    var opts = "";
    state.events.forEach(function (ev, i) {
      if (ev.status === "closed") return;
      var r = remainingOf(ev);
      if (r !== null && r <= 0) return;
      opts += '<option value="' + i + '">' + esc(eventLabel(ev)) + '</option>';
    });
    sel.innerHTML = opts || '<option value="">現在、募集中の日程はありません</option>';
  }

  function countApplications(ev) {
    // 定員チェック用。集計関数（人数合計のみ・個人情報なし）で数える。失敗時はnullを返し、無制限扱いにする
    if (!CONFIGURED || ev.id == null) return Promise.resolve(null);
    return rest("rpc/event_application_counts", { method: "POST", body: {} })
      .then(function (rows) {
        var total = 0;
        (rows || []).forEach(function (r) { if (r.event_id === ev.id) total = Number(r.total_people) || 0; });
        return total;
      })
      .catch(function () { return null; });
  }

  // ---------- 参加申込み ----------
  el("applyForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var msg = el("applyMsg");
    msg.textContent = "";
    msg.className = "form-msg";

    if (!CONFIGURED) {
      msg.textContent = "現在準備中です。しばらくしてから再度お試しください。";
      msg.className = "form-msg error";
      return;
    }
    var idx = el("applyEvent").value;
    var ev = state.events[Number(idx)];
    var name = el("applyName").value.trim();
    var phone = el("applyPhone").value.trim();
    if (!ev) { msg.textContent = "参加希望日を選択してください。"; msg.className = "form-msg error"; return; }
    if (!name) { msg.textContent = "氏名を入力してください。"; msg.className = "form-msg error"; return; }
    if (!phone) { msg.textContent = "電話番号を入力してください。"; msg.className = "form-msg error"; return; }
    if (!el("applyPrivacy").checked) { msg.textContent = "プライバシーポリシーへの同意が必要です。"; msg.className = "form-msg error"; return; }

    var btn = el("applySubmit");
    btn.disabled = true;

    countApplications(ev).then(function (count) {
      if (ev.capacity != null && ev.capacity !== "" && count != null && count + (Number(el("applyHeadcount").value) || 1) > Number(ev.capacity)) {
        msg.textContent = "この日程は定員に達したため締め切りました。";
        msg.className = "form-msg error";
        btn.disabled = false;
        return null;
      }
      var body = {
        event_id: ev.id != null ? ev.id : null,
        event_label: eventLabel(ev),
        name: name,
        furigana: el("applyFurigana").value.trim() || null,
        phone: phone,
        email: el("applyEmail").value.trim() || null,
        headcount: Number(el("applyHeadcount").value) || 1,
        avg_score: el("applyScore").value.trim() || null,
        note: el("applyNote").value.trim() || null
      };
      return rest("applications", { method: "POST", body: body, prefer: "return=minimal" });
    }).then(function (r) {
      if (r === null && btn.disabled === false) return; // 定員締切で中断したケース
      el("applyArea").style.display = "none";
      el("stickyApply").style.display = "none";
      el("applyDone").style.display = "block";
      el("applyDone").scrollIntoView({ behavior: "smooth", block: "center" });
    }).catch(function () {
      msg.textContent = "送信に失敗しました。お手数ですが、時間をおいて再度お試しください。";
      msg.className = "form-msg error";
      btn.disabled = false;
    });
  });

  // ---------- お問い合わせ ----------
  el("inquiryForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var msg = el("inquiryMsg");
    msg.textContent = "";
    msg.className = "form-msg";

    if (!CONFIGURED) {
      msg.textContent = "現在準備中です。しばらくしてから再度お試しください。";
      msg.className = "form-msg error";
      return;
    }
    var name = el("inqName").value.trim();
    var message = el("inqMessage").value.trim();
    if (!name) { msg.textContent = "名前を入力してください。"; msg.className = "form-msg error"; return; }
    if (!message) { msg.textContent = "お問い合わせ内容を入力してください。"; msg.className = "form-msg error"; return; }

    var btn = el("inquirySubmit");
    btn.disabled = true;
    rest("inquiries", {
      method: "POST",
      prefer: "return=minimal",
      body: {
        name: name,
        phone: el("inqPhone").value.trim() || null,
        email: el("inqEmail").value.trim() || null,
        message: message
      }
    }).then(function () {
      el("inquiryArea").style.display = "none";
      el("inquiryDone").style.display = "block";
    }).catch(function () {
      msg.textContent = "送信に失敗しました。お手数ですが、時間をおいて再度お試しください。";
      msg.className = "form-msg error";
      btn.disabled = false;
    });
  });

  // ---------- 管理者ログイン ----------
  el("adminKeyBtn").addEventListener("click", function () {
    if (state.token) {
      openAdmin();
    } else {
      el("loginMsg").textContent = "";
      el("loginPassword").value = "";
      el("loginModal").classList.add("open");
    }
  });
  el("loginCancel").addEventListener("click", function () {
    el("loginModal").classList.remove("open");
  });
  el("loginModal").addEventListener("click", function (e) {
    if (e.target === el("loginModal")) el("loginModal").classList.remove("open");
  });

  el("loginForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var msg = el("loginMsg");
    if (!CONFIGURED) {
      msg.textContent = "現在準備中です（サーバー未設定のためログインできません）。";
      return;
    }
    var password = el("loginPassword").value;
    fetch(BASE + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { "apikey": ANON, "Content-Type": "application/json" },
      body: JSON.stringify({ email: ADMIN_EMAIL, password: password })
    }).then(function (res) {
      if (!res.ok) throw new Error("auth failed");
      return res.json();
    }).then(function (data) {
      state.token = data.access_token;
      sessionStorage.setItem("minnano_admin_token", state.token);
      el("loginModal").classList.remove("open");
      openAdmin();
    }).catch(function () {
      msg.textContent = "パスワードが違います。";
    });
  });

  el("logoutBtn").addEventListener("click", function () {
    state.token = "";
    sessionStorage.removeItem("minnano_admin_token");
    el("adminPanel").classList.remove("open");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  function adminRest(path, opts) {
    opts = opts || {};
    opts.token = state.token;
    return rest(path, opts);
  }
  function adminMsg(t, isErr) {
    var m = el("adminMsg");
    m.textContent = t || "";
    m.style.color = isErr ? "#a31621" : "#555";
  }

  function openAdmin() {
    el("adminPanel").classList.add("open");
    el("adminPanel").scrollIntoView({ behavior: "smooth" });
    loadAdminAll();
  }

  function loadAdminAll() {
    adminMsg("読み込んでいます…");
    Promise.all([
      adminRest("events?select=*&order=date.asc"),
      adminRest("applications?select=*&order=created_at.desc"),
      adminRest("inquiries?select=*&order=created_at.desc")
    ]).then(function (rs) {
      adminMsg("");
      renderAdminEvents(rs[0] || []);
      renderAdminApps(rs[1] || []);
      renderAdminInqs(rs[2] || []);
      state.events = (rs[0] && rs[0].length) ? rs[0] : state.events;
      renderEvents();
    }).catch(function () {
      adminMsg("データの取得に失敗しました。再ログインをお試しください。", true);
    });
  }

  function renderAdminEvents(rows) {
    var tb = el("adminEventTable").querySelector("tbody");
    var html = "";
    rows.forEach(function (ev) {
      html += "<tr><td>" + esc(formatDate(ev.date)) + "</td><td>" + esc(ev.course_name) + "</td><td>"
        + esc(yen(ev.fee_yen)) + "</td><td>"
        + (ev.capacity == null || ev.capacity === "" ? "未定" : esc(ev.capacity)) + "</td><td>"
        + (ev.status === "closed" ? "締切" : "募集中") + "</td>"
        + '<td><button type="button" class="mini-btn" data-edit-event="' + esc(ev.id) + '">編集</button>'
        + '<button type="button" class="mini-btn danger" data-del-event="' + esc(ev.id) + '">削除</button></td></tr>';
    });
    tb.innerHTML = html || '<tr><td colspan="6">日程はまだありません。</td></tr>';
    tb.querySelectorAll("[data-edit-event]").forEach(function (b) {
      b.addEventListener("click", function () {
        var ev = rows.filter(function (r) { return String(r.id) === b.getAttribute("data-edit-event"); })[0];
        if (!ev) return;
        el("evId").value = ev.id;
        el("evDate").value = ev.date;
        el("evCourse").value = ev.course_name;
        el("evFee").value = ev.fee_yen == null ? "" : ev.fee_yen;
        el("evCapacity").value = ev.capacity == null ? "" : ev.capacity;
        el("evStatus").value = ev.status || "open";
        el("evNote").value = ev.note || "";
        el("eventForm").scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });
    tb.querySelectorAll("[data-del-event]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (!window.confirm("この日程を削除しますか？")) return;
        adminRest("events?id=eq." + encodeURIComponent(b.getAttribute("data-del-event")), { method: "DELETE" })
          .then(loadAdminAll).catch(function () { adminMsg("削除に失敗しました。", true); });
      });
    });
  }

  function renderAdminApps(rows) {
    var tb = el("adminAppTable").querySelector("tbody");
    var html = "";
    rows.forEach(function (a) {
      html += '<tr class="' + (a.handled ? "handled-row" : "") + '"><td>' + esc(a.event_label || "") + "</td><td>"
        + esc(a.name) + (a.furigana ? "（" + esc(a.furigana) + "）" : "") + "</td><td>" + esc(a.phone) + "</td><td>"
        + esc(a.email || "") + "</td><td>" + esc(a.headcount || 1) + "</td><td>" + esc(a.avg_score || "") + "</td><td>"
        + esc(a.note || "") + "</td>"
        + '<td><button type="button" class="mini-btn" data-toggle-app="' + esc(a.id) + '" data-handled="' + (a.handled ? "1" : "0") + '">'
        + (a.handled ? "未対応に戻す" : "対応済み") + "</button>"
        + '<button type="button" class="mini-btn danger" data-del-app="' + esc(a.id) + '">削除</button></td></tr>';
    });
    tb.innerHTML = html || '<tr><td colspan="8">申込みはまだありません。</td></tr>';
    bindToggleDelete(tb, "app", "applications");
  }

  function renderAdminInqs(rows) {
    var tb = el("adminInqTable").querySelector("tbody");
    var html = "";
    rows.forEach(function (q) {
      html += '<tr class="' + (q.handled ? "handled-row" : "") + '"><td>' + esc(q.name) + "</td><td>"
        + esc(q.phone || "") + "</td><td>" + esc(q.email || "") + "</td><td>" + esc(q.message) + "</td>"
        + '<td><button type="button" class="mini-btn" data-toggle-inq="' + esc(q.id) + '" data-handled="' + (q.handled ? "1" : "0") + '">'
        + (q.handled ? "未対応に戻す" : "対応済み") + "</button>"
        + '<button type="button" class="mini-btn danger" data-del-inq="' + esc(q.id) + '">削除</button></td></tr>';
    });
    tb.innerHTML = html || '<tr><td colspan="5">お問い合わせはまだありません。</td></tr>';
    bindToggleDelete(tb, "inq", "inquiries");
  }

  function bindToggleDelete(tb, kind, table) {
    tb.querySelectorAll("[data-toggle-" + kind + "]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-toggle-" + kind);
        var next = b.getAttribute("data-handled") !== "1";
        adminRest(table + "?id=eq." + encodeURIComponent(id), { method: "PATCH", body: { handled: next }, prefer: "return=minimal" })
          .then(loadAdminAll).catch(function () { adminMsg("更新に失敗しました。", true); });
      });
    });
    tb.querySelectorAll("[data-del-" + kind + "]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (!window.confirm("削除しますか？")) return;
        adminRest(table + "?id=eq." + encodeURIComponent(b.getAttribute("data-del-" + kind)), { method: "DELETE" })
          .then(loadAdminAll).catch(function () { adminMsg("削除に失敗しました。", true); });
      });
    });
  }

  el("eventForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var id = el("evId").value;
    var body = {
      date: el("evDate").value,
      course_name: el("evCourse").value.trim(),
      fee_yen: el("evFee").value === "" ? null : Number(el("evFee").value),
      capacity: el("evCapacity").value === "" ? null : Number(el("evCapacity").value),
      note: el("evNote").value.trim() || null,
      status: el("evStatus").value
    };
    if (!body.date || !body.course_name) { adminMsg("日付とコース名を入力してください。", true); return; }
    var p = id
      ? adminRest("events?id=eq." + encodeURIComponent(id), { method: "PATCH", body: body, prefer: "return=minimal" })
      : adminRest("events", { method: "POST", body: body, prefer: "return=minimal" });
    p.then(function () {
      el("eventForm").reset();
      el("evId").value = "";
      loadAdminAll();
    }).catch(function () { adminMsg("保存に失敗しました。", true); });
  });
  el("evResetBtn").addEventListener("click", function () {
    el("eventForm").reset();
    el("evId").value = "";
  });

  // ---------- 初期化 ----------
  loadEvents();
})();

/* ExchangeLog – privacy-first, client-side only. All data stays in localStorage. */
(function () {
  "use strict";
  var CFG = window.EXCHANGELOG_CONFIG, KEY = "exchangelog.v1";
  var $ = function (id) { return document.getElementById(id); };
  var state, storageOK = true;

  /* ---------- storage ---------- */
  function fresh() { return { v: 1, meta: { you: "", other: "", kids: "" }, entries: [], reports: [], pro: null, lastBackup: null, sinceBackup: 0 }; }
  function load() {
    try { var r = localStorage.getItem(KEY); state = r ? Object.assign(fresh(), JSON.parse(r)) : fresh(); }
    catch (e) { storageOK = false; state = fresh(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); storageOK = true; }
    catch (e) { storageOK = false; }
    $("storageWarn").classList.toggle("hidden", storageOK);
  }
  function isPro() { return !!(state.pro && state.pro.unlocked); }

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function nowISO() { return new Date().toISOString(); }
  function today() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function fmtDate(d) { if (!d) return ""; var p = d.split("-"); var dt = new Date(+p[0], +p[1] - 1, +p[2]); return dt.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" }); }
  function fmtTime(t) { if (!t) return ""; var p = t.split(":"); var h = +p[0]; return ((h + 11) % 12 + 1) + ":" + p[1] + " " + (h >= 12 ? "PM" : "AM"); }
  function mins(t) { if (!t) return null; var p = t.split(":"); return +p[0] * 60 + +p[1]; }
  function minsLate(e) { var a = mins(e.actual), s = mins(e.sched); return (a == null || s == null) ? null : a - s; }
  function money(c) { var neg = c < 0; c = Math.abs(c); return (neg ? "-" : "") + "$" + (c / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function parseCents(s) { var n = parseFloat(String(s).replace(/[$,\s]/g, "")); return isFinite(n) ? Math.round(n * 100) : NaN; }
  function names() { return { you: state.meta.you || "Me", other: state.meta.other || "Other parent" }; }
  function sha256(str) {
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(str)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return x.toString(16).padStart(2, "0"); }).join("");
    });
  }
  function download(name, text, mime) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  var STATUS = { on_time: "On time", late: "Completed late", no_show: "Missed", cancelled: "Cancelled (agreed)", makeup: "Make-up time" };
  var WHO = { other: "other parent", me: "me", mutual: "mutual", "": "" };
  function statusTag(e) {
    var cls = { on_time: "ok", late: "warn", no_show: "bad", cancelled: "gray", makeup: "gray" }[e.status] || "gray";
    var m = minsLate(e), extra = (e.status === "late" && m > 0) ? " " + m + " min" : "";
    return '<span class="tag ' + cls + '">' + STATUS[e.status] + extra + "</span>";
  }
  function expenseOwed(e) { /* cents the OTHER parent owes me (+) or I owe them (-) */
    var share = isFinite(e.share) ? e.share : 50;
    if (e.paidBy === "me") return Math.round(e.amount * (100 - share) / 100);
    return -Math.round(e.amount * share / 100);
  }

  /* ---------- pro unlock ---------- */
  function normCode(s) { return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }
  function tryUnlock(raw) {
    var code = String(raw || "").trim();
    if (!code) return Promise.resolve({ ok: false, msg: "Enter your code." });
    return sha256(normCode(code)).then(function (h) {
      if (CFG.PRO_CODE_HASHES.indexOf(h) !== -1) return { ok: true, method: "offline" };
      if (!CFG.PAYHIP_PRODUCT_SECRET) return { ok: false, msg: "That code isn't valid. Check for typos, or copy it from your Payhip purchase page/email." };
      return fetch("https://payhip.com/api/v2/license/verify?license_key=" + encodeURIComponent(code), { headers: { "product-secret-key": CFG.PAYHIP_PRODUCT_SECRET } })
        .then(function (r) { return r.text(); })
        .then(function (t) { var d = t ? JSON.parse(t).data : null; return (d && d.enabled) ? { ok: true, method: "payhip" } : { ok: false, msg: "That license key wasn't found or is disabled." }; })
        .catch(function () { return { ok: false, msg: "Couldn't reach Payhip to check the key. Try again online." }; });
    });
  }

  /* ---------- rendering ---------- */
  var tab = "log";
  function showTab(t) {
    tab = t;
    document.querySelectorAll(".tabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.tab === t); });
    ["log", "summary", "reports", "data"].forEach(function (x) { $("tab-" + x).classList.toggle("hidden", x !== t); });
    render();
  }
  function render() {
    $("planBadge").textContent = isPro() ? "Pro" : "Free"; $("planBadge").className = "tag " + (isPro() ? "ok" : "gray");
    var n = state.entries.length;
    $("limitInfo").textContent = isPro() ? n + " entries · Pro (unlimited)" : n + " of " + CFG.FREE_ENTRY_LIMIT + " free entries used";
    var warn = $("backupWarn");
    if (state.sinceBackup >= 5) { warn.classList.remove("hidden"); $("backupWarnTxt").textContent = state.sinceBackup + " changes since your last backup. Your log lives only in this browser – download a backup."; }
    else warn.classList.add("hidden");
    if (tab === "log") renderList();
    if (tab === "summary") renderSummary();
    if (tab === "reports") renderReports();
    if (tab === "data") renderData();
  }
  function sorted() { return state.entries.slice().sort(function (a, b) { return (b.date + (b.sched || b.actual || "")).localeCompare(a.date + (a.sched || a.actual || "")) || b.createdAt.localeCompare(a.createdAt); }); }
  function entryHTML(e) {
    var nm = names(), head = "", meta = "", txt = e.notes ? '<div class="txt">' + esc(e.notes) + "</div>" : "";
    if (e.type === "exchange") {
      head = '<span class="d">' + esc(fmtDate(e.date)) + '</span><span class="tag gray">Exchange</span>' + statusTag(e) + (e.who ? '<span class="small">(' + WHO[e.who] + ")</span>" : "");
      meta = [e.sched ? "Scheduled " + fmtTime(e.sched) : "", e.actual ? "actual " + fmtTime(e.actual) : "", e.loc ? esc(e.loc) : "", e.dir === "handover" ? "Children went to " + esc(nm.other) : "Children came to " + esc(nm.you)].filter(Boolean).join(" · ");
    } else if (e.type === "expense") {
      var o = expenseOwed(e), settled = !!e.repaid;
      head = '<span class="d">' + esc(fmtDate(e.date)) + '</span><span class="tag gray">Expense</span><span class="tag gray">' + money(e.amount) + " · " + (e.paidBy === "me" ? "I paid" : "other parent paid") + "</span>" + (settled ? '<span class="tag ok">Repaid</span>' : '<span class="tag warn">Open</span>');
      meta = [esc(e.cat), esc(e.desc), "My share " + e.share + "%", o >= 0 ? "other parent owes " + money(o) : "I owe " + money(-o), e.req ? "requested " + esc(fmtDate(e.req)) : "", e.repaid ? "repaid " + esc(fmtDate(e.repaid)) : ""].filter(Boolean).join(" · ");
    } else {
      head = '<span class="d">' + esc(fmtDate(e.date)) + '</span><span class="tag gray">Note · ' + esc(e.cat) + "</span>";
    }
    var edits = e.history && e.history.length ? '<div class="small">Edited ' + e.history.length + "× · last " + esc(new Date(e.updatedAt).toLocaleString()) + "</div>" : "";
    return '<div class="entry"><div class="hd">' + head + '</div><div class="meta">' + meta + "</div>" + txt + edits + '<div class="acts"><button class="btn sm ghost" data-edit="' + e.id + '">Edit</button></div></div>';
  }
  function renderList() {
    var t = $("fType").value, q = $("fSearch").value.trim().toLowerCase();
    var rows = sorted().filter(function (e) { return (!t || e.type === t) && (!q || JSON.stringify(e).toLowerCase().indexOf(q) !== -1); });
    $("list").innerHTML = rows.length ? rows.map(entryHTML).join("") : '<div class="card"><h3>No entries yet</h3><p>Add your first exchange, expense or note with the buttons above. Keep it short and factual.</p></div>';
    $("list").querySelectorAll("[data-edit]").forEach(function (b) { b.onclick = function () { openEntry(null, b.dataset.edit); }; });
  }
  function stats(list) {
    var ex = list.filter(function (e) { return e.type === "exchange"; });
    var done = ex.filter(function (e) { return e.status === "on_time" || e.status === "late"; });
    var late = ex.filter(function (e) { return e.status === "late"; });
    var lateMin = late.reduce(function (s, e) { var m = minsLate(e); return s + (m > 0 ? m : 0); }, 0);
    var miss = ex.filter(function (e) { return e.status === "no_show"; });
    var cnt = function (arr, who) { return arr.filter(function (e) { return e.who === who; }).length; };
    var xs = list.filter(function (e) { return e.type === "expense"; });
    var open = xs.filter(function (e) { return !e.repaid; });
    var bal = open.reduce(function (s, e) { return s + expenseOwed(e); }, 0);
    return { ex: ex.length, done: done.length, late: late.length, lateMin: lateMin, miss: miss.length, lateOther: cnt(late, "other"), lateMe: cnt(late, "me"), missOther: cnt(miss, "other"), missMe: cnt(miss, "me"),
      onTimePct: done.length ? Math.round(100 * (done.length - late.length) / done.length) : null, xs: xs.length, openN: open.length, bal: bal, total: xs.reduce(function (s, e) { return s + e.amount; }, 0) };
  }
  function statCards(s) {
    var nm = names();
    function c(b, l) { return '<div class="stat"><b>' + b + "</b><span>" + l + "</span></div>"; }
    return '<div class="stats">' + c(s.ex, "exchanges logged") + c(s.onTimePct == null ? "–" : s.onTimePct + "%", "completed on time") +
      c(s.late + " (" + s.lateMin + " min)", "late completions · other " + s.lateOther + " / me " + s.lateMe) + c(s.miss, "missed · other " + s.missOther + " / me " + s.missMe) +
      c(money(Math.abs(s.bal)), s.bal >= 0 ? esc(nm.other) + " owes " + esc(nm.you) + " (open)" : esc(nm.you) + " owe(s) " + esc(nm.other) + " (open)") + c(s.openN + " / " + s.xs, "expenses still open") + "</div>";
  }
  function renderSummary() {
    var all = state.entries;
    if (!all.length) { $("summaryBox").innerHTML = '<div class="card"><p>Nothing to summarize yet. Add entries on the Log tab.</p></div>'; return; }
    var by = {};
    all.forEach(function (e) { var m = e.date.slice(0, 7); (by[m] = by[m] || []).push(e); });
    var months = Object.keys(by).sort().reverse();
    var html = "<h3>All time</h3>" + statCards(stats(all)) + "<h3>By month</h3>" +
      '<table class="t"><tr><th>Month</th><th>Exchanges</th><th>On time</th><th>Late</th><th>Missed</th><th>Min late</th><th>Expenses</th></tr>' +
      months.map(function (m) { var s = stats(by[m]); var d = new Date(m + "-01T12:00:00");
        return "<tr><td>" + esc(d.toLocaleDateString(undefined, { month: "long", year: "numeric" })) + "</td><td>" + s.ex + "</td><td>" + (s.onTimePct == null ? "–" : s.onTimePct + "%") + "</td><td>" + s.late + "</td><td>" + s.miss + "</td><td>" + s.lateMin + "</td><td>" + money(s.total) + "</td></tr>"; }).join("") + "</table>";
    $("summaryBox").innerHTML = html;
  }
  function renderData() {
    $("pYou").value = state.meta.you; $("pOther").value = state.meta.other; $("pKids").value = state.meta.kids;
    $("proState").textContent = isPro() ? "Pro is unlocked on this browser. Thank you!" : "Enter the code shown after your Payhip purchase to unlock unlimited entries, PDF reports and CSV export.";
    $("unlockForm").classList.toggle("hidden", isPro());
  }

  /* ---------- reports (Pro) ---------- */
  function rangeEntries() {
    var f = $("rFrom").value, t = $("rTo").value;
    var types = []; if ($("rEx").checked) types.push("exchange"); if ($("rExp").checked) types.push("expense"); if ($("rNote").checked) types.push("note");
    return state.entries.filter(function (e) { return types.indexOf(e.type) !== -1 && (!f || e.date >= f) && (!t || e.date <= t); })
      .sort(function (a, b) { return (a.date + (a.sched || a.actual || "")).localeCompare(b.date + (b.sched || b.actual || "")) || a.createdAt.localeCompare(b.createdAt); });
  }
  function canonical(list) { /* stable text used for the fingerprint */
    return JSON.stringify(list.map(function (e) { var c = Object.assign({}, e); delete c.history; c.edits = (e.history || []).length; return c; }));
  }
  function renderReports() {
    $("reportLock").classList.toggle("hidden", isPro());
    $("reportCard").classList.toggle("lock", !isPro());
    if (!$("rFrom").value && state.entries.length) { var ds = state.entries.map(function (e) { return e.date; }).sort(); $("rFrom").value = ds[0]; $("rTo").value = ds[ds.length - 1]; }
    var h = state.reports.slice().reverse();
    $("reportHist").innerHTML = h.length ? h.map(function (r) {
      return '<div class="entry"><div class="hd"><span class="d">' + esc(new Date(r.at).toLocaleString()) + '</span><span class="tag gray">' + r.ids.length + ' entries</span></div><div class="meta">' + esc(r.from || "start") + " → " + esc(r.to || "end") +
        '</div><div class="small" style="word-break:break-all;font-family:monospace">SHA-256 ' + esc(r.fp) + '</div><div class="acts"><button class="btn sm ghost" data-recheck="' + r.fp + '">Re-check</button><span class="small" data-res="' + r.fp + '"></span></div></div>';
    }).join("") : '<p class="small">No reports yet.</p>';
    $("reportHist").querySelectorAll("[data-recheck]").forEach(function (b) {
      b.onclick = function () {
        var r = state.reports.filter(function (x) { return x.fp === b.dataset.recheck; })[0], out = $("reportHist").querySelector('[data-res="' + r.fp + '"]');
        var list = r.ids.map(function (id) { return state.entries.filter(function (e) { return e.id === id; })[0]; });
        if (list.some(function (x) { return !x; })) { out.textContent = "⚠ One or more entries in this report were deleted."; return; }
        sha256(canonical(list)).then(function (h) { out.textContent = h === r.fp ? "✓ All entries unchanged since this report." : "⚠ Entries changed or were edited after this report."; });
      };
    });
  }
  function needPro() { if (isPro()) return false; showTab("reports"); alert("This is a Pro feature. Pro is " + CFG.PRICE_LABEL + " one-time – see the Buy Pro button."); return true; }

  function entryLines(e) {
    var nm = names();
    if (e.type === "exchange") return ["Exchange – " + STATUS[e.status] + (e.who ? " (attributed to " + WHO[e.who] + ")" : ""), "Scheduled: " + (fmtTime(e.sched) || "not recorded") + " · Actual: " + (fmtTime(e.actual) || "not recorded") + (minsLate(e) > 0 ? " · " + minsLate(e) + " min after scheduled time" : ""), "Location: " + (e.loc || "not recorded") + " · " + (e.dir === "handover" ? "Children went to " + nm.other : "Children came to " + nm.you)];
    if (e.type === "expense") return ["Expense – " + money(e.amount) + " paid by " + (e.paidBy === "me" ? nm.you : nm.other) + " (" + e.cat + ")", "Description: " + (e.desc || "not recorded") + " · " + nm.you + " share " + e.share + "%", "Reimbursement requested: " + (e.req ? fmtDate(e.req) : "no") + " · Repaid: " + (e.repaid ? fmtDate(e.repaid) : "no")];
    return ["Note – " + e.cat];
  }
  function makePdf() {
    if (needPro()) return;
    var list = rangeEntries(); if (!list.length) { alert("No entries in that range."); return; }
    var nm = names(), s = stats(list), from = $("rFrom").value, to = $("rTo").value, gen = new Date();
    sha256(canonical(list)).then(function (fp) {
      state.reports.push({ at: gen.toISOString(), from: from, to: to, ids: list.map(function (e) { return e.id; }), fp: fp }); save();
      var ex = list.filter(function (e) { return e.type === "exchange"; }), xs = list.filter(function (e) { return e.type === "expense"; });
      var h = '<div class="rp"><h1>Parenting Time &amp; Exchange Record</h1><p>Prepared by: ' + esc(nm.you) + " · Other parent: " + esc(nm.other) + (state.meta.kids ? " · Children: " + esc(state.meta.kids) : "") + "<br>Period: " + esc(from ? fmtDate(from) : "start") + " – " + esc(to ? fmtDate(to) : "present") + " · Generated: " + esc(gen.toLocaleString()) + " · Entries: " + list.length + "</p>";
      h += "<h2>Summary</h2><table><tr><th>Exchanges logged</th><th>Completed on time</th><th>Completed late</th><th>Missed</th><th>Total minutes late</th></tr><tr><td>" + s.ex + "</td><td>" + (s.onTimePct == null ? "–" : s.onTimePct + "% (" + (s.done - s.late) + " of " + s.done + ")") + "</td><td>" + s.late + " (other parent " + s.lateOther + ", me " + s.lateMe + ")</td><td>" + s.miss + " (other parent " + s.missOther + ", me " + s.missMe + ")</td><td>" + s.lateMin + "</td></tr></table>";
      if (xs.length) h += "<table><tr><th>Expenses logged</th><th>Total</th><th>Open (not repaid)</th><th>Open balance</th></tr><tr><td>" + s.xs + "</td><td>" + money(s.total) + "</td><td>" + s.openN + "</td><td>" + (s.bal >= 0 ? esc(nm.other) + " owes " + esc(nm.you) + " " + money(s.bal) : esc(nm.you) + " owe(s) " + esc(nm.other) + " " + money(-s.bal)) + "</td></tr></table>";
      h += "<h2>Entries (chronological)</h2>";
      list.forEach(function (e) {
        var l = entryLines(e);
        h += '<div class="e"><b>' + esc(fmtDate(e.date)) + "</b> – " + esc(l[0]) + (l[1] ? "<br>" + esc(l[1]) : "") + (l[2] ? "<br>" + esc(l[2]) : "") + (e.notes ? "<br><i>Notes:</i> " + esc(e.notes) : "") +
          '<br><span style="font-size:9pt;color:#444">Entered ' + esc(new Date(e.createdAt).toLocaleString()) + (e.history && e.history.length ? " · edited " + e.history.length + " time(s), last " + esc(new Date(e.updatedAt).toLocaleString()) : " · not edited") + "</span></div>";
      });
      h += '<h2>Integrity</h2><p class="fp">SHA-256 fingerprint of the entries above: ' + fp + '</p><p style="font-size:9.5pt">The fingerprint identifies this exact set of entries, including edit counts, at the time the report was generated. It shows that the entries have not changed since; it does not prove the entries are accurate.</p>';
      h += '<div class="disc">This record was created by one parent using ExchangeLog, a private record-keeping tool. It is not legal advice and has not been verified by any third party. Whether it is admissible or persuasive is for the court or mediator to decide.</div></div>';
      $("reportView").innerHTML = h; renderReports();
      setTimeout(function () { window.print(); }, 150);
    });
  }
  function csvCell(v) { v = v == null ? "" : String(v); if (/^[=+\-@\t\r]/.test(v) && isNaN(Number(v))) v = "'" + v; return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function makeCsv() {
    if (needPro()) return;
    var list = rangeEntries(); if (!list.length) { alert("No entries in that range."); return; }
    var cols = ["id", "type", "date", "scheduled", "actual", "minutes_late", "location", "status", "attributed_to", "direction", "amount", "paid_by", "my_share_pct", "category", "description", "reimbursement_requested", "repaid", "notes", "entered_at", "last_edited_at", "edit_count"];
    var rows = list.map(function (e) {
      return [e.id, e.type, e.date, e.sched, e.actual, e.type === "exchange" ? (minsLate(e) == null ? "" : minsLate(e)) : "", e.loc, e.status, e.who, e.dir, e.type === "expense" ? (e.amount / 100).toFixed(2) : "", e.paidBy, e.type === "expense" ? e.share : "", e.cat, e.desc, e.req, e.repaid, e.notes, e.createdAt, e.updatedAt, (e.history || []).length].map(csvCell).join(",");
    });
    download("exchangelog-" + today() + ".csv", "\ufeff" + cols.join(",") + "\n" + rows.join("\n"), "text/csv");
  }
  function makeText() {
    if (needPro()) return;
    var list = rangeEntries(); if (!list.length) { alert("No entries in that range."); return; }
    var nm = names(), s = stats(list);
    var t = "Parenting time summary – " + ($("rFrom").value || "start") + " to " + ($("rTo").value || "present") + "\n" +
      "Exchanges: " + s.ex + " | on time: " + (s.onTimePct == null ? "n/a" : s.onTimePct + "%") + " | late: " + s.late + " (" + s.lateMin + " min total; other parent " + s.lateOther + ", me " + s.lateMe + ") | missed: " + s.miss + " (other parent " + s.missOther + ", me " + s.missMe + ")\n" +
      (s.xs ? "Expenses: " + s.xs + " totaling " + money(s.total) + "; open balance: " + (s.bal >= 0 ? nm.other + " owes " + nm.you + " " + money(s.bal) : nm.you + " owe(s) " + nm.other + " " + money(-s.bal)) + "\n" : "") + "\n" +
      list.map(function (e) { var l = entryLines(e); return e.date + " – " + l[0] + (e.notes ? " – " + e.notes.replace(/\s+/g, " ") : ""); }).join("\n");
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { alert("Summary copied."); }, function () { download("exchangelog-summary.txt", t, "text/plain"); });
  }

  /* ---------- entry dialog ---------- */
  var dlg = $("dlg");
  var TITLES = { exchange: "Exchange", expense: "Expense", note: "Note" };
  function openEntry(type, id) {
    var e = id ? state.entries.filter(function (x) { return x.id === id; })[0] : null;
    if (!e && !isPro() && state.entries.length >= CFG.FREE_ENTRY_LIMIT) {
      if (confirm("You've used all " + CFG.FREE_ENTRY_LIMIT + " free entries. Pro (" + CFG.PRICE_LABEL + " one-time) removes the limit. Open the Pro page in a new tab?")) window.open(CFG.BUY_URL, "_blank", "noopener");
      return;
    }
    type = e ? e.type : type; $("eType").value = type; $("eId").value = e ? e.id : "";
    $("dlgTitle").textContent = (e ? "Edit " : "New ") + TITLES[type].toLowerCase();
    dlg.querySelectorAll("[data-for]").forEach(function (d) { d.classList.toggle("hidden", d.dataset.for !== type); });
    var v = e || {};
    $("eDate").value = v.date || today(); $("eSched").value = v.sched || ""; $("eActual").value = v.actual || "";
    $("eStatus").value = v.status || "on_time"; $("eWho").value = v.who || ""; $("eDir").value = v.dir || "receive"; $("eLoc").value = v.loc || "";
    $("xAmt").value = v.amount != null ? (v.amount / 100).toFixed(2) : ""; $("xPaid").value = v.paidBy || "me"; $("xShare").value = v.share != null ? v.share : 50;
    $("xCat").value = v.cat && type === "expense" ? v.cat : "Medical"; $("xReq").value = v.req || ""; $("xRepaid").value = v.repaid || ""; $("xDesc").value = v.desc || "";
    $("nCat").value = v.cat && type === "note" ? v.cat : "incident"; $("eNotes").value = v.notes || "";
    $("delBtn").classList.toggle("hidden", !e);
    $("editNote").textContent = e ? "Saving keeps a record that this entry was edited (shown on reports)." : "";
    dlg.showModal();
  }
  function snapshot(e) { var c = Object.assign({}, e); delete c.history; return { at: nowISO(), data: c }; }
  function submitEntry(ev) {
    ev.preventDefault();
    var type = $("eType").value, id = $("eId").value, date = $("eDate").value;
    if (!date) { alert("Please choose a date."); return; }
    if (!id && !isPro() && state.entries.length >= CFG.FREE_ENTRY_LIMIT) { dlg.close(); return; }
    var o = { type: type, date: date, notes: $("eNotes").value.trim() };
    if (type === "exchange") {
      o.sched = $("eSched").value; o.actual = $("eActual").value; o.status = $("eStatus").value; o.who = $("eWho").value; o.dir = $("eDir").value; o.loc = $("eLoc").value.trim();
    } else if (type === "expense") {
      var c = parseCents($("xAmt").value); if (!isFinite(c) || c <= 0) { alert("Enter a valid amount."); return; }
      var sh = parseInt($("xShare").value, 10); if (!isFinite(sh) || sh < 0 || sh > 100) { alert("My share must be 0-100."); return; }
      o.amount = c; o.paidBy = $("xPaid").value; o.share = sh; o.cat = $("xCat").value; o.req = $("xReq").value; o.repaid = $("xRepaid").value; o.desc = $("xDesc").value.trim();
    } else { o.cat = $("nCat").value; if (!o.notes) { alert("Please write what happened."); return; } }
    if (id) {
      var e = state.entries.filter(function (x) { return x.id === id; })[0];
      var before = JSON.stringify(Object.assign({}, e, { history: 0, updatedAt: 0 })), after = JSON.stringify(Object.assign({}, e, o, { history: 0, updatedAt: 0 }));
      if (before !== after) { e.history = (e.history || []).concat([snapshot(e)]); Object.assign(e, o); e.updatedAt = nowISO(); state.sinceBackup++; }
    } else {
      var t = nowISO(); state.entries.push(Object.assign({ id: uid(), createdAt: t, updatedAt: t, history: [] }, o)); state.sinceBackup++;
    }
    save(); dlg.close(); render();
  }

  /* ---------- wiring ---------- */
  function backup() {
    var out = JSON.stringify({ app: "exchangelog", version: 1, exportedAt: nowISO(), data: { meta: state.meta, entries: state.entries, reports: state.reports } }, null, 1);
    download("exchangelog-backup-" + today() + ".json", out, "application/json");
    state.lastBackup = nowISO(); state.sinceBackup = 0; save(); render();
  }
  function restore(file) {
    var r = new FileReader();
    r.onload = function () {
      try {
        var j = JSON.parse(r.result); if (j.app !== "exchangelog" || !j.data || !Array.isArray(j.data.entries)) throw new Error("bad");
        if (!confirm("Restore " + j.data.entries.length + " entries? This replaces what's currently in this browser.")) return;
        state.meta = Object.assign({ you: "", other: "", kids: "" }, j.data.meta); state.entries = j.data.entries; state.reports = j.data.reports || [];
        state.sinceBackup = 0; save(); render(); alert("Backup restored.");
      } catch (e) { alert("That file isn't a valid ExchangeLog backup."); }
    };
    r.readAsText(file);
  }

  function init() {
    load(); save();
    document.querySelectorAll(".tabs button").forEach(function (b) { b.onclick = function () { showTab(b.dataset.tab); }; });
    $("addExchange").onclick = function () { openEntry("exchange"); }; $("addExpense").onclick = function () { openEntry("expense"); }; $("addNote").onclick = function () { openEntry("note"); };
    $("fType").onchange = renderList; $("fSearch").oninput = renderList;
    $("entryForm").addEventListener("submit", submitEntry); $("cancelBtn").onclick = function () { dlg.close(); };
    $("delBtn").onclick = function () { if (confirm("Delete this entry permanently?")) { state.entries = state.entries.filter(function (x) { return x.id !== $("eId").value; }); state.sinceBackup++; save(); dlg.close(); render(); } };
    $("btnPdf").onclick = makePdf; $("btnCsv").onclick = makeCsv; $("btnText").onclick = makeText;
    $("savePeople").onclick = function () { state.meta = { you: $("pYou").value.trim(), other: $("pOther").value.trim(), kids: $("pKids").value.trim() }; save(); alert("Saved."); };
    $("backupBtn").onclick = backup; $("backupNow").onclick = backup;
    $("restoreFile").onchange = function () { if (this.files[0]) restore(this.files[0]); this.value = ""; };
    $("wipeBtn").onclick = function () { if (confirm("Delete ALL data in this browser? This can't be undone.") && confirm("Last chance – really delete everything (including your Pro unlock on this browser)?")) { state = fresh(); save(); render(); } };
    $("unlockBtn").onclick = function () {
      $("unlockMsg").textContent = "Checking…";
      tryUnlock($("proKey").value).then(function (r) {
        if (r.ok) { state.pro = { unlocked: true, method: r.method, at: nowISO() }; save(); $("unlockMsg").textContent = ""; render(); alert("Pro unlocked. Thank you!"); }
        else $("unlockMsg").textContent = r.msg;
      });
    };
    $("proKey").addEventListener("keydown", function (e) { if (e.key === "Enter") $("unlockBtn").click(); });
    window.addEventListener("afterprint", function () { $("reportView").innerHTML = ""; });
    render();
  }
  document.addEventListener("DOMContentLoaded", init);
})();

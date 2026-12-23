// popup.js — VGA-8 per-site controls + debug view (v0.7.0, queue fix v0.7.5)
// 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 00FFFF FF00FF
//
// Storage: sites = { "<host>": { norm?, struct?, freeze? } }, defaults
// true/true/false. Absent key = default. Toggles write only non-defaults.
// Debug: messages the tab's quantize.js (top frame) — ping/stats/log/rebin.
(() => {
  "use strict";
  const KEY = "sites";
  const $ = (id) => document.getElementById(id);
  let host = "?", tabId = null, quantizer = null;

  const VERSION = chrome.runtime.getManifest().version;

  // ── storage ───────────────────────────────────────────────────────
  async function getSites() {
    const data = await chrome.storage.local.get(KEY);
    return data[KEY] || {};
  }

  const DEF = { norm: true, struct: true, freeze: false };
  async function setFlag(key, val) {
    // store the actual value when it differs from the default; delete the
    // key when it equals it. (Deleting alone can't turn OFF a default-ON
    // flag — that's how norm/struct got stuck ON in v0.7.0.)
    const sites = await getSites();
    sites[host] = sites[host] || {};
    if (val === DEF[key]) delete sites[host][key];
    else sites[host][key] = val;
    if (!Object.keys(sites[host]).length) delete sites[host];
    await chrome.storage.local.set({ [KEY]: sites });
  }

  // ── messaging ─────────────────────────────────────────────────────
  function send(msg) {
    return new Promise((resolve) => {
      if (tabId == null) return resolve(null);
      try {
        chrome.tabs.sendMessage(tabId, msg, (resp) => {
          if (chrome.runtime.lastError) return resolve(null);
          resolve(resp);
        });
      } catch { resolve(null); }
    });
  }

  // ── render ────────────────────────────────────────────────────────
  function flags() {
    // synchronous read of last-known storage for button labels
    return chrome.storage.local.get(KEY).then(getSites);
  }

  function renderFlags(sites) {
    const s = sites[host] || {};
    const norm = s.norm !== false, struct = s.struct !== false,
          freeze = !!s.freeze;
    $("tNorm").innerHTML = norm
      ? 'COLORS: <span class="on">ON</span> — exclude'
      : 'COLORS: <span class="off">OFF</span> — include';
    $("tStruct").innerHTML = struct
      ? 'STRUCTURE: <span class="on">ON</span> — off'
      : 'STRUCTURE: <span class="off">OFF</span> — on';
    $("tFreeze").innerHTML = freeze
      ? 'FREEZE: <span class="on">ON</span> — unfreeze'
      : 'FREEZE: <span class="off">OFF</span> — freeze';
  }

  function renderMode(ping) {
    const el = $("state");
    if (!ping) {
      el.className = "err"; el.textContent = "NO QUANTIZER";
      for (const b of ["tNorm", "tStruct", "tFreeze", "rebin"])
        $(b).disabled = true;
      return;
    }
    quantizer = ping;
    for (const b of ["tNorm", "tStruct", "tFreeze", "rebin"])
      $(b).disabled = false;
    const cls = ping.mode === "binning" ? "on" : "off";
    el.className = cls;
    el.textContent = ping.mode.toUpperCase() +
      (quantizer.version ? " (v" + quantizer.version + ")" : "");
    renderStats(ping.stats);
  }

  function renderStats(st) {
    if (!st) { $("stats").textContent = "stats: …"; return; }
    $("stats").textContent =
      "el " + st.elements + " · writes " + st.writes +
      " · rebins " + st.rebins + " · cache " + st.cache;
  }

  async function refresh() {
    const ping = await send({ type: "vga8ping" });
    renderMode(ping);
    renderFlags(await flags());
    $("store").textContent = JSON.stringify(await getSites(), null, 1);
  }

  // ── wire ──────────────────────────────────────────────────────────
  // Serialize storage read-modify-write ops: a rapid second click used to
  // read pre-first-click storage, recompute the same target, and lose the
  // toggle (two quick clicks = no-op instead of back-to-default). Each
  // handler queues behind the previous one; clicks land in order.
  let ops = Promise.resolve();
  const queue = (fn) => (ops = ops.then(fn).catch(() => {}));

  async function main() {
    $("ver").textContent = "v" + VERSION;
    // testability hook: ?host=&tab= override (used by tests/test.mjs — lets
    // popup.html run as a tab against a chosen tab). Real popup: no params.
    const qs = new URLSearchParams(location.search);
    if (qs.has("host") && qs.has("tab")) {
      host = qs.get("host"); tabId = +qs.get("tab");
    } else {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      tabId = tab ? tab.id : null;
      // guard tab itself: catch{ tab.url } re-throws if tab is undefined,
      // which kills main() before any handler is wired (dead buttons)
      if (tab && tab.url) {
        try { host = new URL(tab.url).hostname; } catch { host = tab.url; }
      } else host = "?";
    }
    $("host").textContent = host;
    await refresh();

    // each handler: target value = inverse of what's currently stored
    // (queued — see above)
    $("tNorm").onclick = () => queue(async () => {
      const s = (await getSites())[host] || {};
      await setFlag("norm", s.norm === false); // currently off -> turn on
      await refresh();
    });
    $("tStruct").onclick = () => queue(async () => {
      const s = (await getSites())[host] || {};
      await setFlag("struct", s.struct === false);
      await refresh();
    });
    $("tFreeze").onclick = () => queue(async () => {
      const s = (await getSites())[host] || {};
      await setFlag("freeze", !s.freeze);
      await refresh();
    });
    $("rebin").onclick = () => queue(async () => {
      const resp = await send({ type: "vga8rebin" });
      if (resp && resp.ok) renderMode(resp);
      await refresh();
    });
    $("reset").onclick = () => queue(async () => {
      const sites = await getSites();
      delete sites[host];
      await chrome.storage.local.set({ [KEY]: sites });
      await refresh();
    });
    $("logD").addEventListener("toggle", async () => {
      if (!$("logD").open) return;
      const resp = await send({ type: "vga8log" });
      $("log").textContent = resp && resp.lines.length
        ? resp.lines.map((l) => l.t + "  " + l.msg).join("\n")
        : "no log (no quantizer here?)";
    });

    // keep stats/mode fresh while the popup is open
    setInterval(async () => {
      const ping = await send({ type: "vga8ping" });
      if (ping) renderMode(ping);
    }, 1500);
  }
  main();
})();
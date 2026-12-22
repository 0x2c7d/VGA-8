// popup.js — VGA-8 per-site controls + debug view (v0.7.0)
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

  async function setFlag(key, val) {
    const sites = await getSites();
    sites[host] = sites[host] || {};
    if (val) sites[host][key] = true; else delete sites[host][key];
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
  async function main() {
    $("ver").textContent = "v" + VERSION;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab ? tab.id : null;
    try { host = new URL(tab.url).hostname; } catch { host = tab.url || "?"; }
    $("host").textContent = host;
    await refresh();

    $("tNorm").onclick = async () => {
      const s = (await getSites())[host] || {};
      await setFlag("norm", s.norm === false); // toggle: off -> include
      await refresh();
    };
    $("tStruct").onclick = async () => {
      const s = (await getSites())[host] || {};
      await setFlag("struct", s.struct === false);
      await refresh();
    };
    $("tFreeze").onclick = async () => {
      const s = (await getSites())[host] || {};
      await setFlag("freeze", !s.freeze);
      await refresh();
    };
    $("rebin").onclick = async () => {
      const resp = await send({ type: "vga8rebin" });
      if (resp && resp.ok) renderMode(resp);
      await refresh();
    };
    $("reset").onclick = async () => {
      const sites = await getSites();
      delete sites[host];
      await chrome.storage.local.set({ [KEY]: sites });
      await refresh();
    };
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
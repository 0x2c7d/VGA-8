// popup.js — VGA-8 exclude-site toggle (normalization only)
// 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 00FFFF FF00FF
(() => {
  "use strict";
  const KEY = "excludeColors";
  const hostEl = document.getElementById("host");
  const btn = document.getElementById("toggle");
  let host = "?";

  function render(excluded) {
    btn.innerHTML = excluded
      ? 'COLORS: <span id="state" class="off">OFF</span> — include'
      : 'COLORS: <span id="state" class="on">ON</span> — exclude';
  }

  async function main() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    try { host = new URL(tab.url).hostname; } catch { host = tab.url || "?"; }
    hostEl.textContent = host;
    const data = await chrome.storage.local.get(KEY);
    render(!!(data[KEY] && data[KEY][host]));

    btn.onclick = async () => {
      const cur = await chrome.storage.local.get(KEY);
      const map = cur[KEY] || {};
      if (map[host]) delete map[host]; else map[host] = true;
      await chrome.storage.local.set({ [KEY]: map });
      render(!!map[host]);
    };
  }
  main();
})();
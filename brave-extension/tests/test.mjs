// v0.7.5 headless verification — CDP over node WebSocket.
// Run:  python3 -m http.server 8081 --directory <ext>/tests
//       brave-origin --headless=new --no-sandbox --disable-gpu \
//         --load-extension=<ext dir> --remote-debugging-port=9223 \
//         --user-data-dir=/tmp/vga8profile about:blank
//       node test.mjs
// Gotchas baked in: hidden tabs pause rAF (probe tab activated via
// Target.activateTarget); EID computed from unpacked-dir path hash.
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";
const PORT = 9223;
const __dir = dirname(fileURLToPath(import.meta.url));
const EXT_DIR = join(__dir, "..");
const EID = createHash("sha256").update(EXT_DIR).digest("hex").slice(0, 32)
  .split("").map(c => String.fromCharCode(97 + parseInt(c, 16))).join("");
const HOST = "127.0.0.1";
const results = [];
function check(name, cond, detail = "") {
  results.push({ name, pass: !!cond, detail });
  console.log((cond ? "PASS" : "FAIL") + "  " + name + (detail ? "  [" + detail + "]" : ""));
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function list() { return (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); }
async function newTab(url) {
  const r = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`, { method: "PUT" });
  return r.json();
}

class Conn {
  constructor(wsUrl) { this.wsUrl = wsUrl; this.contexts = new Map(); }
  async open() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    this.id = 0; this.waiters = new Map();
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === "Runtime.executionContextCreated")
        this.contexts.set(m.params.id, m.params.context);
      if (m.id && this.waiters.has(m.id)) { this.waiters.get(m.id)(m); this.waiters.delete(m.id); }
    };
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res) => {
      this.waiters.set(id, res);
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr, awaitPromise = true) {
    const m = await this.send("Runtime.evaluate", { expression: expr, awaitPromise, returnByValue: true });
    if (m.result?.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 300));
    return m.result?.result?.value;
  }
  close() { this.ws.close(); }
}

const main = async () => {
  // open probe + extension page
  const probeT = await newTab(`http://127.0.0.1:8081/probe.html`);
  const extT = await newTab(`chrome-extension://${EID}/newtab.html`);
  // hidden tabs pause requestAnimationFrame -> observer flush stalls.
  // Activate the probe tab at browser level so rAF actually fires.
  const ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
  const browser = new Conn(ver.webSocketDebuggerUrl); await browser.open();
  await browser.send("Target.activateTarget", { targetId: probeT.id });
  await browser.send("Target.activateTarget", { targetId: probeT.id });
  await sleep(1200);
  const probe = new Conn(probeT.webSocketDebuggerUrl); await probe.open();
  const ext = new Conn(extT.webSocketDebuggerUrl); await ext.open();

  const setSites = (obj) => ext.eval(`chrome.storage.local.set({sites: ${JSON.stringify(obj)}})`);
  const getSites = () => ext.eval(`chrome.storage.local.get("sites")`);
  const probeTabId = await ext.eval(`(async()=>{const ts=await chrome.tabs.query({});const t=ts.find(t=>(t.url||"").includes("127.0.0.1:8081"));return t&&t.id})()`);
  const msg = (m) => ext.eval(`(async()=>{const t=${probeTabId};return new Promise(r=>chrome.tabs.sendMessage(t,${JSON.stringify(m)},resp=>r(chrome.runtime.lastError?{err:chrome.runtime.lastError.message}:resp)))})()`);

  // ── T1: defaults — struct attr, monospace, binarized colors ──────
  await setSites({});
  await sleep(300);
  check("T1 struct attr present", await probe.eval(`document.documentElement.hasAttribute("data-vga8s")`, false));
  check("T1 body monospace", /mono/i.test(await probe.eval(`getComputedStyle(document.body).fontFamily`, false)));
  check("T1 card binarized yellow", (await probe.eval(`getComputedStyle(document.getElementById("card")).color`, false)) === "rgb(255, 255, 0)");
  check("T1 txt binarized white", (await probe.eval(`getComputedStyle(document.getElementById("txt")).color`, false)) === "rgb(255, 255, 255)");
  check("T1 radius 0", (await probe.eval(`getComputedStyle(document.getElementById("card")).borderRadius`, false)) === "0px");

  // ── T2: debug API ping/stats ──────────────────────────────────────
  const ping = await msg({ type: "vga8ping" });
  check("T2 ping ok", ping && ping.ok && ping.mode === "binning", JSON.stringify(ping));
  check("T2 elements counted", ping?.stats?.elements > 0, "elements=" + ping?.stats?.elements);
  const mver = await ext.eval(`chrome.runtime.getManifest().version`);
  check("T2 version matches manifest", ping?.version === mver, ping?.version + " vs " + mver);

  // ── T3: structure toggle ──────────────────────────────────────────
  await setSites({ "127.0.0.1": { struct: false } });
  await sleep(300);
  check("T3 attr removed", !(await probe.eval(`document.documentElement.hasAttribute("data-vga8s")`, false)));
  check("T3 font reverted serif", /georgia|serif/i.test(await probe.eval(`getComputedStyle(document.body).fontFamily`, false)) &&
        !/mono/i.test(await probe.eval(`getComputedStyle(document.body).fontFamily`, false)));
  check("T3 radius back 12px", (await probe.eval(`getComputedStyle(document.getElementById("card")).borderRadius`, false)) === "12px");
  await setSites({ "127.0.0.1": { struct: true } });
  await sleep(300);
  check("T3 struct back on", (await probe.eval(`document.documentElement.hasAttribute("data-vga8s")`, false)) &&
        /mono/i.test(await probe.eval(`getComputedStyle(document.body).fontFamily`, false)));

  // ── T4: norm off -> restore, on -> re-bin ────────────────────────
  await setSites({ "127.0.0.1": { norm: false } });
  await sleep(300);
  check("T4 mode excluded", (await msg({ type: "vga8ping" }))?.mode === "excluded");
  check("T4 inline restored", (await probe.eval(`document.getElementById("card").style.color`, false)) === "rgb(255, 102, 0)",
        await probe.eval(`document.getElementById("card").style.color`, false));
  check("T4 computed orange", (await probe.eval(`getComputedStyle(document.getElementById("card")).color`, false)) === "rgb(255, 102, 0)");
  await setSites({ "127.0.0.1": {} });
  await sleep(400);
  check("T4 re-included yellow", (await probe.eval(`getComputedStyle(document.getElementById("card")).color`, false)) === "rgb(255, 255, 0)");

  // ── T5: freeze ────────────────────────────────────────────────────
  await setSites({ "127.0.0.1": { freeze: true } });
  await sleep(200);
  check("T5 mode frozen", (await msg({ type: "vga8ping" }))?.mode === "frozen");
  await probe.eval(`document.body.insertAdjacentHTML("beforeend",'<span id="late" style="color: rgb(128, 0, 255);">late</span>')`, false);
  await sleep(500);
  check("T5 late node NOT binned", (await probe.eval(`getComputedStyle(document.getElementById("late")).color`, false)) === "rgb(128, 0, 255)");
  await setSites({ "127.0.0.1": {} });
  await sleep(200);
  // nudge observer: two writes in one tick — identical single write fires no mutation
  await probe.eval(`(function(e){e.style.color="rgb(128,0,254)";e.style.color="rgb(128, 0, 255)"})(document.getElementById("late"))`, false);
  await sleep(500);
  check("T5 late node binned after unfreeze", (await probe.eval(`getComputedStyle(document.getElementById("late")).color`, false)) === "rgb(255, 0, 255)");

  // ── T6: rebin ─────────────────────────────────────────────────────
  const before = (await msg({ type: "vga8ping" }))?.stats?.rebins || 0;
  const rb = await msg({ type: "vga8rebin" });
  check("T6 rebin ok", rb?.ok && rb.stats.rebins === before + 1, JSON.stringify(rb));

  // ── T7: log ───────────────────────────────────────────────────────
  const lg = await msg({ type: "vga8log" });
  check("T7 log lines", lg?.lines?.length > 3, lg?.lines?.length + " lines");
  check("T7 log has boot", lg?.lines?.some(l => /boot v/.test(l.msg)));
  check("T7 log has storage events", lg?.lines?.some(l => /storage changed/.test(l.msg)));

  // ── T8: storage round-trip ────────────────────────────────────────
  await setSites({ "127.0.0.1": { freeze: true, struct: false } });
  await sleep(200);
  check("T8 sites round-trip", (await getSites()).sites?.["127.0.0.1"]?.freeze === true,
        JSON.stringify(await getSites()));
  await setSites({});
  await sleep(200);

  // ── T9: legacy excludeColors migration ────────────────────────────
  await ext.eval(`chrome.storage.local.clear()`);
  await ext.eval(`chrome.storage.local.set({excludeColors: {"127.0.0.1": true}})`);
  await probe.send("Page.enable");
  await probe.send("Page.reload");
  await browser.send("Target.activateTarget", { targetId: probeT.id });
  await sleep(1200);
  const migrated = await getSites();
  check("T9 migrated to sites", migrated?.sites?.["127.0.0.1"]?.norm === false, JSON.stringify(migrated));
  check("T9 legacy removed", (await ext.eval(`chrome.storage.local.get("excludeColors")`))["excludeColors"] === undefined);
  check("T9 mode excluded after migration", (await msg({ type: "vga8ping" }))?.mode === "excluded");

  // ── T10: reset site (popup-side logic sanity: delete host entry) ──
  await ext.eval(`(async()=>{const s=await chrome.storage.local.get("sites");const m=s.sites||{};delete m["127.0.0.1"];await chrome.storage.local.set({sites:m})})()`);
  await sleep(300);
  check("T10 back to binning", (await msg({ type: "vga8ping" }))?.mode === "binning");
  check("T10 colors re-binned", (await probe.eval(`getComputedStyle(document.getElementById("card")).color`, false)) === "rgb(255, 255, 0)");

  // ── T11/T12: the popup itself — open popup.html as a tab, point its
  //    chrome.tabs.query at the probe tab via popup.js's ?host=&tab= hook
  //    (its scripts live in an isolated world CDP never announces on
  //    extension pages — clicks work through the shared DOM instead).
  //    Catches popup-side logic bugs: v0.7.0's setFlag could only turn
  //    default-ON flags on. ─────────────────────────────────────────────
  await setSites({});
  const popT = await newTab(`chrome-extension://${EID}/popup.html?host=127.0.0.1&tab=${probeTabId}`);
  const pop = new Conn(popT.webSocketDebuggerUrl); await pop.open();
  await sleep(900);

  const click = (id) => pop.eval(`document.getElementById("${id}").click()`, false);
  const label = (id) => pop.eval(`document.getElementById("${id}").textContent`, false);

  check("T11 popup resolved host via hook", (await pop.eval(`document.getElementById("host").textContent`, false)) === "127.0.0.1");
  check("T11 popup pinged probe (mode shown)", /BINNING/i.test(await pop.eval(`document.getElementById("state").textContent`, false)));

  // COLORS: ON -> click -> stored norm:false + probe actually excluded -> click -> back
  check("T11 label COLORS on first", /ON/.test(await label("tNorm")));
  await click("tNorm"); await sleep(600);
  check("T11 norm:false stored", (await getSites()).sites?.["127.0.0.1"]?.norm === false,
        JSON.stringify(await getSites()));
  check("T11 probe excluded by button", (await probe.eval(`getComputedStyle(document.getElementById("card")).color`, false)) === "rgb(255, 102, 0)");
  await click("tNorm"); await sleep(600);
  check("T11 norm back to default (key deleted)", (await getSites()).sites?.["127.0.0.1"] === undefined,
        JSON.stringify(await getSites()));
  check("T11 probe re-binned by button", (await probe.eval(`getComputedStyle(document.getElementById("card")).color`, false)) === "rgb(255, 255, 0)");

  // STRUCTURE: same switch cycle via the data attribute
  check("T12 label STRUCTURE on first", /ON/.test(await label("tStruct")));
  await click("tStruct"); await sleep(500);
  check("T12 struct:false stored + attr off", (await getSites()).sites?.["127.0.0.1"]?.struct === false &&
        !(await probe.eval(`document.documentElement.hasAttribute("data-vga8s")`, false)));
  await click("tStruct"); await sleep(500);
  check("T12 struct back on", (await getSites()).sites?.["127.0.0.1"] === undefined &&
        (await probe.eval(`document.documentElement.hasAttribute("data-vga8s")`, false)));

  // FREEZE: full cycle too (its default-off made it the only one that ever worked)
  await click("tFreeze"); await sleep(500);
  check("T13 freeze on -> mode frozen", (await msg({ type: "vga8ping" }))?.mode === "frozen");
  await click("tFreeze"); await sleep(500);
  check("T13 freeze off -> binning", (await msg({ type: "vga8ping" }))?.mode === "binning" &&
        (await getSites()).sites?.["127.0.0.1"] === undefined);

  // ── T14: v0.7.3 norm() unit probe (vga8norm debug API) ────────────
  // #2: raw-value cache keys + spec-exact binning f(c)=0 if c==0 else 255.
  //     rgb(0.4,200,0) vs rgb(0.6,200,0): old code keyed both "0,200,0,1"
  //     and the second got the first's output (0.6 must bin to 255, not 0).
  //     Engine rounds fractional rgb() on serialization, so this is only
  //     reachable via direct norm() — hence the probe API.
  const nn = await msg({ type: "vga8norm", colors: [
    "rgb(0.4, 200, 0)", "rgb(0.6, 200, 0)",   // collision pair -> both yellow
    "rgb(0.3, 0, 0)",                          // 0<c<0.5 -> 255 (old: white)
    "rgb(0, 0, 0)",                            // pure black -> white
    "rgba(10, 20, 30, 0.5)",                   // alpha preserved
    "rgb(128, 0, 0)",                          // integer path regression
  ] });
  check("T14 fractional 0.4 -> 255", nn?.result?.[0] === "rgb(255, 255, 0)", nn?.result?.[0]);
  check("T14 collision pair both yellow", nn?.result?.[1] === "rgb(255, 255, 0)", nn?.result?.[1]);
  check("T14 0<c<0.5 -> 255", nn?.result?.[2] === "rgb(255, 0, 0)", nn?.result?.[2]);
  check("T14 black -> white", nn?.result?.[3] === "rgb(255, 255, 255)", nn?.result?.[3]);
  check("T14 alpha preserved", nn?.result?.[4] === "rgba(255, 255, 255, 0.5)", nn?.result?.[4]);
  check("T14 integer path intact", nn?.result?.[5] === "rgb(255, 0, 0)", nn?.result?.[5]);

  // #4: non-rgb computed formats (Chromium serializes in authored space).
  // Canvas fallback must bin them, not misread L/chroma/hue as RGB.
  const nk = await msg({ type: "vga8norm", colors: [
    "oklch(0.2 0.1 150)",              // -> sRGB (0,33,0) -> green
    "color(srgb 0.5 0 0 / 0.4)",       // -> (188,0,0,0.4) -> rgba(255,0,0,0.4)
    "lab(30 40 50)",                   // some green-ish sRGB
    "not-a-color",                     // canvas rejects -> null, no crash
  ] });
  check("T14 oklch binned via canvas", nn && nk?.result?.[0] === "rgb(0, 255, 0)", nk?.result?.[0]);
  check("T14 color(srgb)+alpha binned", nk?.result?.[1] === "rgba(255, 0, 0, 0.4)", nk?.result?.[1]);
  check("T14 lab binned", typeof nk?.result?.[2] === "string", nk?.result?.[2]);
  check("T14 garbage -> null", nk?.result?.[3] === null, String(nk?.result?.[3]));

  // DOM end-to-end: probe.html elements authored in oklch / color(srgb)
  check("T14 #ok computed binned green", (await probe.eval(`getComputedStyle(document.getElementById("ok")).color`, false)) === "rgb(0, 255, 0)",
        await probe.eval(`getComputedStyle(document.getElementById("ok")).color`, false));
  check("T14 #sr computed binned w/ alpha", (await probe.eval(`getComputedStyle(document.getElementById("sr")).color`, false)) === "rgba(255, 0, 0, 0.4)",
        await probe.eval(`getComputedStyle(document.getElementById("sr")).color`, false));

  // ── T16: unique-element stats (v0.7.4) — a site restyle of an already
  //    binned element bumps writes, NOT elements. The restyle also drives
  //    T15: our cyan re-write fires a mutation that the NEXT observer
  //    batch must skip via selfWrote (stats.skips), not re-collect.
  await browser.send("Target.activateTarget", { targetId: probeT.id }); // rAF needs the visible tab
  await browser.send("Target.activateTarget", { targetId: probeT.id });
  await sleep(300);
  const s16a = (await msg({ type: "vga8ping" }))?.stats;
  await probe.eval(`document.getElementById("card").style.setProperty("color", "rgb(0, 128, 255)", "important")`, false);
  await sleep(600);
  const s16b = (await msg({ type: "vga8ping" }))?.stats;
  check("T16 restyle bumps writes", s16b?.writes > s16a?.writes, s16a?.writes + " -> " + s16b?.writes);
  check("T16 restyle keeps elements unique", s16b?.elements === s16a?.elements, s16a?.elements + " -> " + s16b?.elements);
  check("T16 restyled element re-binned cyan", (await probe.eval(`getComputedStyle(document.getElementById("card")).color`, false)) === "rgb(0, 255, 255)",
        await probe.eval(`getComputedStyle(document.getElementById("card")).color`, false));

  // ── T15: self-write skip (v0.7.4) — deterministic here: the cyan write
  //    above was marked, so the batch after it counted a skip instead of
  //    re-collecting the element. (Boot-time fullPass can run BEFORE the
  //    observer connects — storage.get races DOMContentLoaded — so a
  //    first-pass skip is not guaranteed; this one is.)
  const s15 = (await msg({ type: "vga8ping" }))?.stats;
  check("T15 self-write skips counted", s15?.skips > 0, "skips=" + s15?.skips);

  // ── T17: coverage tail (v0.7.4) — text-decoration-color + column-rule-color
  check("T17 decoration color binned magenta", (await probe.eval(`getComputedStyle(document.getElementById("deco")).textDecorationColor`, false)) === "rgb(255, 0, 255)",
        await probe.eval(`getComputedStyle(document.getElementById("deco")).textDecorationColor`, false));
  check("T17 column-rule color binned cyan", (await probe.eval(`getComputedStyle(document.getElementById("deco")).columnRuleColor`, false)) === "rgb(0, 255, 255)",
        await probe.eval(`getComputedStyle(document.getElementById("deco")).columnRuleColor`, false));

  // ── T18: newtab modifier combos (v0.7.4) — Ctrl/Cmd/Alt keys keep their
  //    shortcuts; plain typing still focuses the search field ──────────
  const nt = await ext.eval(`(() => {
    const q = document.getElementById("q");
    const wasFocused = document.activeElement === q;
    q.blur();
    const d = (init) => document.dispatchEvent(new KeyboardEvent("keydown", init));
    d({ key: "w", ctrlKey: true });
    const ctrlSteal = document.activeElement === q;
    d({ key: "w", metaKey: true });
    const metaSteal = document.activeElement === q;
    d({ key: "a", altKey: true });
    const altSteal = document.activeElement === q;
    d({ key: "x" });
    return { wasFocused, ctrlSteal, metaSteal, altSteal, plainFocus: document.activeElement === q };
  })()`);
  check("T18 search focused on load", nt?.wasFocused === true);
  check("T18 Ctrl+W no steal", nt?.ctrlSteal === false);
  check("T18 Cmd+W no steal", nt?.metaSteal === false);
  check("T18 Alt+A no steal", nt?.altSteal === false);
  check("T18 plain key focuses search", nt?.plainFocus === true);

  // ── T19: popup double-click race (v0.7.5) — ops are queued, so N rapid
  //    clicks on the same toggle must land in order: 2 clicks = back to
  //    default (key deleted), 3 clicks = off. Pre-fix, both clicks read
  //    pre-first-click storage and wrote the same target twice.
  //    NOTE: T16 restyled the card to rgb(0,128,255) — the site's CURRENT
  //    color — so exclude→include re-bins to CYAN (0,255,255), and the
  //    excluded state shows rgb(0, 128, 255), not the original orange.
  await setSites({});
  await sleep(300);
  const t19w0 = (await msg({ type: "vga8ping" }))?.stats?.writes;
  pop.eval(`document.getElementById("tNorm").click(); document.getElementById("tNorm").click()`, false);
  await sleep(900);
  check("T19 double-click restores default", (await getSites()).sites?.["127.0.0.1"] === undefined,
        JSON.stringify(await getSites()));
  check("T19 double-click re-bins probe (site's current color -> cyan)",
        (await probe.eval(`getComputedStyle(document.getElementById("card")).color`, false)) === "rgb(0, 255, 255)",
        await probe.eval(`getComputedStyle(document.getElementById("card")).color`, false));
  check("T19 re-bin actually wrote (writes up)", (await msg({ type: "vga8ping" }))?.stats?.writes > t19w0,
        t19w0 + " -> " + (await msg({ type: "vga8ping" }))?.stats?.writes);
  check("T19 label back to ON", /ON/.test(await label("tNorm")), await label("tNorm"));
  pop.eval(`document.getElementById("tNorm").click(); document.getElementById("tNorm").click(); document.getElementById("tNorm").click()`, false);
  await sleep(1100);
  check("T19 triple-click lands OFF", (await getSites()).sites?.["127.0.0.1"]?.norm === false,
        JSON.stringify(await getSites()));
  check("T19 triple-click excludes probe (restored site value)",
        (await probe.eval(`getComputedStyle(document.getElementById("card")).color`, false)) === "rgb(0, 128, 255)",
        await probe.eval(`getComputedStyle(document.getElementById("card")).color`, false));

  // ── T20: shadow DOM coverage (v0.7.6) — open shadow trees are separate
  //    trees: querySelectorAll and the document observer don't reach them.
  //    allElements() expands open shadowRoots (nested included) and the
  //    single MutationObserver watches each root too. Closed roots stay
  //    unreachable (documented). T19 left the site EXCLUDED — re-include
  //    first, then run the full shadow cycle.
  await setSites({});
  await sleep(500);
  const shc = `getComputedStyle(document.getElementById("host").shadowRoot.getElementById("scard")).color`;
  const shbg = `getComputedStyle(document.getElementById("host").shadowRoot.getElementById("scard")).backgroundColor`;
  const nested = `getComputedStyle(document.getElementById("host").shadowRoot.getElementById("shost").shadowRoot.getElementById("scard2")).color`;
  check("T20 shadow element binned yellow", (await probe.eval(shc, false)) === "rgb(255, 255, 0)", await probe.eval(shc, false));
  check("T20 shadow background blacked", (await probe.eval(shbg, false)) === "rgb(0, 0, 0)", await probe.eval(shbg, false));
  check("T20 nested shadow element binned green", (await probe.eval(nested, false)) === "rgb(0, 255, 0)", await probe.eval(nested, false));
  // shadow observer: site restyle INSIDE the shadow root re-bins
  await probe.eval(`document.getElementById("host").shadowRoot.getElementById("scard").style.setProperty("color", "rgb(128, 0, 255)", "important")`, false);
  await sleep(600);
  check("T20 shadow observer sees site restyle (magenta)", (await probe.eval(shc, false)) === "rgb(255, 0, 255)", await probe.eval(shc, false));
  // exclude → shadow elements restored to the site's values
  // (host-keyed — bare {norm:false} lands at sites top level, host defaults
  // win, and the "exclude" silently does nothing. Found via T20 dbg run.)
  await setSites({ "127.0.0.1": { norm: false } });
  await sleep(500);
  check("T20 exclude restores shadow element", (await probe.eval(shc, false)) === "rgb(128, 0, 255)", await probe.eval(shc, false));
  check("T20 exclude restores nested element", (await probe.eval(nested, false)) === "rgb(0, 255, 0)", await probe.eval(nested, false));
  // include → full re-bin through the shadow tree
  await setSites({});
  await sleep(500);
  check("T20 include re-bins shadow element", (await probe.eval(shc, false)) === "rgb(255, 0, 255)", await probe.eval(shc, false));
  check("T20 shadow writes counted", (await msg({ type: "vga8ping" }))?.stats?.writes > t19w0, "writes > T19 baseline");

  const fails = results.filter(r => !r.pass);
  console.log(`\n${results.length - fails.length}/${results.length} passed`);
  probe.close(); ext.close();
  process.exit(fails.length ? 1 : 0);
};
main().catch(e => { console.error("RIG ERROR:", e); process.exit(2); });
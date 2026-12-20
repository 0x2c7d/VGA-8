// main.js theme — VGA-8 standard
// 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 00FFFF FF00FF
//
// VGA-8 — matchMedia patch (MAIN world).
// Sites that sniff prefers-color-scheme in JS also believe the system is
// dark, complementing the CSS overrides.
(() => {
  const orig = window.matchMedia.bind(window);
  const fake = (query) => ({
    media: query,
    matches: true,
    onchange: null,
    addEventListener() {}, removeEventListener() {},
    addListener() {}, removeListener() {},
    dispatchEvent() { return false; },
  });
  window.matchMedia = (q) =>
    typeof q === "string" && /prefers-color-scheme/.test(q) ? fake(q) : orig(q);
})();
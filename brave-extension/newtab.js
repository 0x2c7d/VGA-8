// newtab.js theme — VGA-8 standard
// 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 00FFFF FF00FF
//
// VGA-8 New Tab — clock + search.
// External file: MV3 extension pages have CSP script-src 'self'.
const timeEl = document.getElementById('time');
const dateEl = document.getElementById('date');
const q = document.getElementById('q');
const DAYS = ['SUN','MON','TUE','WED','THU','FRI','SAT'];
const MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const pad = (n) => String(n).padStart(2, '0');
function tick() {
  const d = new Date();
  timeEl.textContent = pad(d.getHours()) + ':' + pad(d.getMinutes());
  dateEl.textContent = DAYS[d.getDay()] + ' ' + pad(d.getDate()) + ' ' +
                       MONTHS[d.getMonth()] + ' ' + d.getFullYear();
}
tick();
setInterval(tick, 1000);
// type anywhere → focus the search field
document.addEventListener('keydown', (e) => {
  if (e.key.length === 1 && document.activeElement !== q) q.focus();
});
q.focus();
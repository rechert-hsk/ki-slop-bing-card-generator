import qrcode from './vendor/qrcode.mjs';
import { $, el, passen, post } from './gemeinsam.js';

// Der Schlüssel der Spielleitung kommt aus der Adresse und verschwindet dort sofort,
// damit er auf dem Beamer nicht zu lesen ist.
if (location.hash.length > 1) {
  sessionStorage.setItem('bingo-leitung', decodeURIComponent(location.hash.slice(1)));
  history.replaceState(null, '', location.pathname + location.search);
}
const key = sessionStorage.getItem('bingo-leitung') ?? '';
let stand = null;
let restBis = 0;
let gewaehlt = null; // erstes Feld beim Zusammenführen auf der Karte
let mitKarte = false; // im Endstand zwischen Rangliste und Karte wechseln
const reihen = new Map(); // Floskel -> Zeile

// ---------- Einladung ----------

fetch('api/info').then((r) => r.json()).then(({ lan, port }) => {
  const ziel = new URL('.', location.href);
  ziel.hash = '';
  ziel.search = '';
  if (['localhost', '127.0.0.1'].includes(ziel.hostname) && lan) ziel.host = `${lan}:${port}`;
  const q = qrcode(0, 'M');
  q.addData(ziel.href);
  q.make();
  document.querySelectorAll('.qr').forEach((e) => { e.innerHTML = q.createSvgTag({ cellSize: 4, margin: 12, scalable: true }); });
  $('.adresse').textContent = ziel.href.replace(/^https?:\/\//, '').replace(/\/$/, '');
});

// ---------- Ranglisten ----------

function neueReihe(f) {
  const r = el('div', 'r');
  r.append(el('span', 'n'), el('span', 't', f.text), el('span', 'h'));
  r.dataset.weg = f.id;
  r.style.opacity = 0;
  r.style.transform = 'translateY(47cqw)';
  $('#liste').append(r);
  r.getBoundingClientRect();
  return r;
}

// Die große erste Zeile gibt es erst, wenn eine Floskel gewertet ist
const ort = (i, gross) => `translateY(${i * 4.8 + (gross && i ? 2.75 : 0)}cqw)`;

function zeigen() {
  const { top, trend, meister, phase } = stand;
  const gross = top.length > 0 && top[0].prozent !== null;
  const da = new Set(top.map((f) => f.id));
  for (const [id, r] of reihen) {
    if (da.has(id)) continue;
    r.style.opacity = 0;
    reihen.delete(id);
    setTimeout(() => r.remove(), 600);
  }
  top.forEach((f, i) => {
    if (!reihen.has(f.id)) reihen.set(f.id, neueReihe(f));
    const r = reihen.get(f.id);
    r.classList.toggle('eins', gross && i === 0);
    r.style.opacity = 1;
    r.style.transform = ort(i, gross);
    r.style.setProperty('--a', (f.prozent ?? 0) / 100);
    r.children[0].textContent = i + 1;
    r.children[2].textContent = f.prozent === null ? 'neu' : `${f.prozent} %`;
    passen(r.children[1], gross && i === 0 ? 3 : 2.3, 1.3, 'cqw');
  });
  $('#einladung').hidden = top.length > 0;
  $('#mit').hidden = !top.length;
  $('#top small').hidden = !gross;
  $('#dabei').textContent = phase === 'ende' ? `${stand.vergleiche} Vergleiche` : `${stand.personen} dabei`;

  $('#trend ol').replaceChildren(...trend.map((f) => {
    const li = el('li', 'r');
    li.dataset.weg = f.id;
    li.append(el('span', 't', f.text), el('span', 'h', `${f.prozent} %`));
    return li;
  }));
  document.querySelectorAll('#trend .t').forEach((t) => passen(t, 2, 1.2, 'cqw'));

  $('#meister ol').replaceChildren(...meister.map((m, i) => {
    const li = el('li', i ? 'r' : 'r eins');
    if (i) li.append(el('span', 'n', i + 1));
    const t = el('span', 't', m.name);
    t.dataset.name = m.id;
    li.append(t);
    if (i) li.append(el('span', 'h', m.punkte));
    else li.append(el('small', '', `${m.punkte} Punkte mit ${m.zahl === 1 ? 'einer Floskel' : `${m.zahl} Floskeln`}`));
    return li;
  }));
  karte();
  uhr();
  knoepfe();
}

function karte() {
  if (stand.phase !== 'ende') mitKarte = false;
  if (!mitKarte || !stand.karte.some((f) => f.id === gewaehlt)) gewaehlt = null;
  document.body.classList.toggle('mit-karte', mitKarte);
  $('#karte').hidden = !mitKarte;
  if (!mitKarte) return;
  $('#karte ol').replaceChildren(...stand.karte.map((f) => {
    const li = el('li', f.id === gewaehlt ? 'an' : '');
    li.dataset.weg = f.id;
    li.append(el('span', '', f.text));
    return li;
  }));
  document.querySelectorAll('#karte span').forEach((t) => passen(t, 2.5, 1.2, 'cqw'));
}

function uhr() {
  if (!stand) return;
  const s = Math.max(0, Math.ceil((restBis - Date.now()) / 1000));
  $('#phase').textContent = { posten: '', vergleichen: `noch ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, ende: 'Endstand' }[stand.phase];
}
setInterval(uhr, 500);

const quelle = new EventSource('api/events');
quelle.addEventListener('stand', (e) => {
  stand = JSON.parse(e.data);
  restBis = Date.now() + (stand.rest ?? 0);
  zeigen();
});
document.fonts?.ready.then(() => { if (stand) zeigen(); });

// ---------- Spielleitung ----------

const tun = async (aktion, id, id2) => {
  const a = await post('leitung', { key, aktion, id, id2 }).catch(() => ({ fehler: 'Keine Verbindung.' }));
  if (a.fehler) melden(a.fehler);
  return a;
};

function knoepfe() {
  const sicht = { schliessen: ['posten'], oeffnen: ['vergleichen', 'ende'], ende: ['vergleichen', 'posten'], liste: ['ende', 'vergleichen'], neu: ['ende', 'vergleichen', 'posten'] };
  document.querySelectorAll('#leitung [data-a]').forEach((b) => { b.hidden = !sicht[b.dataset.a].includes(stand.phase); });
  $('#wechsel').hidden = stand.phase !== 'ende';
  $('#wechsel').textContent = mitKarte ? 'Rangliste zeigen' : 'Karte zeigen';
}

let meldungAus;
function melden(text, zurueck, knopf = 'Rückgängig') {
  clearTimeout(meldungAus);
  $('#meldung').hidden = false;
  $('#meldung span').textContent = text;
  $('#meldung button').hidden = !zurueck;
  $('#meldung button').textContent = knopf;
  $('#meldung button').onclick = () => { $('#meldung').hidden = true; zurueck?.(); };
  meldungAus = setTimeout(() => { $('#meldung').hidden = true; }, 8000);
}

function ausblenden(id) {
  tun('weg', id);
  melden('Floskel ausgeblendet.', () => tun('zurueck', id));
}

// Auf der Karte: zwei Felder nacheinander anklicken führt sie zusammen
async function feld(id) {
  const erstes = gewaehlt;
  gewaehlt = erstes === null ? id : null;
  zeigen();
  if (erstes === null) {
    melden('Gleiche Floskel anklicken, um beide zusammenzuführen.', () => { gewaehlt = null; ausblenden(id); }, 'Ausblenden');
  } else if (erstes === id) $('#meldung').hidden = true;
  else {
    const a = await tun('verbinden', erstes, id);
    if (a.text) melden(`Zusammengeführt zu „${a.text}“.`, () => tun('trennen'));
  }
}

if (key) {
  document.body.classList.add('leitet');
  let aus;
  const sichtbar = () => {
    $('#leitung').hidden = false;
    document.body.classList.remove('ruhe');
    clearTimeout(aus);
    aus = setTimeout(() => {
      if ($('#leitung').matches(':hover, :focus-within')) return sichtbar();
      $('#leitung').hidden = true;
      document.body.classList.add('ruhe');
      return undefined;
    }, 3500);
  };
  addEventListener('mousemove', sichtbar);
  addEventListener('keydown', sichtbar);
  sichtbar();

  $('#bild').onclick = (e) => {
    const name = e.target.closest('[data-name]');
    if (name) return tun('umbenennen', name.dataset.name);
    const zeile = e.target.closest('[data-weg]');
    if (!zeile) return undefined;
    const id = Number(zeile.dataset.weg);
    return mitKarte ? feld(id) : ausblenden(id);
  };

  let sicher;
  $('#leitung').onclick = async (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    if (b.dataset.a === 'neu' && sicher !== b) {
      sicher = b;
      b.textContent = 'Alles löschen?';
      setTimeout(() => { sicher = null; b.textContent = 'Neu beginnen'; }, 4000);
      return;
    }
    const a = await tun(b.dataset.a);
    if (a.liste) {
      const l = el('a');
      l.href = URL.createObjectURL(new Blob([a.liste], { type: 'text/markdown' }));
      l.download = 'ki-bingo.md';
      l.click();
      setTimeout(() => URL.revokeObjectURL(l.href), 5000);
    }
  };
}
$('#wechsel').onclick = () => { mitKarte = !mitKarte; zeigen(); };
$('#voll').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});

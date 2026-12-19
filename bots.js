// Testpersonen: node bots.js [Adresse] [Anzahl] [Pause in ms]
// Jede Floskel hat eine feste Stärke, so lässt sich die Rangliste mit dem Erwarteten vergleichen.

const basis = new URL(process.argv[2] || 'http://localhost:8080/');
const anzahl = Number(process.argv[3] || 25);
const pause = Number(process.argv[4] || 2500);
const TEXTE = [
  'In der heutigen schnelllebigen Zeit', 'Ich hoffe, das hilft!', 'Tauchen wir ein!', 'nicht nur schnell, sondern auch sicher',
  'spielt eine zentrale Rolle', 'Gute Frage!', 'Herzstück', 'wichtiger denn je', 'Lass uns das Schritt für Schritt durchgehen',
  'Die Antwort? Überraschend einfach.', 'ganzheitlicher Ansatz', 'Hier ist die überarbeitete Fassung:', 'Paradigmenwechsel',
  'Es ist wichtig zu beachten, dass', 'echter Mehrwert', 'Zusammenfassend lässt sich sagen', 'nahtlos integriert', 'auf Augenhöhe',
  'Das ist ein faszinierendes Thema', 'ein breites Spektrum', 'Kurz gesagt:', 'gewinnt zunehmend an Bedeutung', 'und das ist auch gut so',
  'am Ende des Tages', 'digitale Transformation', 'Sag mir gern, ob ich etwas anpassen soll', 'ein Meilenstein', 'wirft Fragen auf',
  'mehr als nur ein Werkzeug', 'Fachkräftemangel',
];
export const staerke = (t) => 1 - TEXTE.indexOf(t) / TEXTE.length;
const NAMEN = ['Kaffeerand', 'Fußnote', 'Postfach', 'Blaubeere', 'Querulant', 'Tintenklecks', 'Gleis', 'Locher'];
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const post = async (pfad, daten) => (await fetch(new URL(`api/${pfad}`, basis), { method: 'POST', body: JSON.stringify(daten) })).json();

async function bot(nr) {
  const { token } = await post('join', { name: `${NAMEN[nr % NAMEN.length]} ${nr + 1}` });
  fetch(new URL(`api/events?token=${token}`, basis)).then(async (r) => { for await (const _ of r.body); }).catch(() => {});
  const meine = TEXTE.filter((_, i) => i % anzahl === nr);
  if (!meine.length) meine.push(TEXTE[nr % TEXTE.length]);
  let stand;
  for (;;) {
    if (meine.length) ({ stand } = await post('posten', { token, text: meine.shift() }));
    const paar = stand?.paar;
    if (paar) {
      const [a, b] = paar.floskeln;
      const sieger = Math.random() < 0.5 + (staerke(a.text) - staerke(b.text)) * 0.8 ? a.id : b.id;
      ({ stand } = await post('wahl', { token, paar: paar.id, sieger }));
    } else ({ stand } = await post('wahl', { token }));
    if (stand?.phase === 'ende') return;
    await warte(pause * (0.5 + Math.random()));
  }
}

console.log(`${anzahl} Testpersonen auf ${basis}`);
await Promise.all(Array.from({ length: anzahl }, (_, i) => bot(i).catch((e) => console.error(`Testperson ${i + 1}: ${e.message}`))));
console.log('Ende');
process.exit(0);

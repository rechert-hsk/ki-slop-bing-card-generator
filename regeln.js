// Reine Regeln ohne Zustand: Texte vergleichen, Paare ziehen, Ranglisten berechnen.

export const MAX_TEXT = 60;
export const MAX_FLOSKELN = 5; // je Person
export const LIKES = 5; // gewonnene Vergleiche einer Floskel, die ihrer Person einen Bonus-Slop bringen
export const STIMMEN = 2; // so oft muss „Ist dasselbe“ getippt werden, bis zwei Floskeln zusammengeführt werden
export const KARTE = 24; // Felder der Karte, in drei Spalten
export const BESTE = 3; // so viele Floskeln zählen für den Slop-Meister
export const NEUESTE = 10; // aus so vielen neuen Floskeln wählt Trending die stärksten

export const saeubern = (text, max = MAX_TEXT) => String(text ?? '')
  .normalize('NFC')
  .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/^["„“”»«]+(.*?)["„“”»«]+$/u, '$1')
  .trim()
  .slice(0, max)
  .trim();

// Schreibung, Satzzeichen und ein Artikel am Anfang spielen beim Vergleich zweier Floskeln keine Rolle
export const normal = (text) => text.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}%§]+/gu, ' ').trim()
  .replace(/^(der|die|das|dem|den|des|ein|eine|einen|einem|einer|eines) (?=.)/, '');

// Wörter wie „trägt“ stehen in vielen Floskeln. Einzelwörter aus der Arcade zählen daher
// nur, wenn höchstens ein weiteres Wort dabeisteht.
export function ausArcade(text, liste) {
  const n = normal(text);
  const worte = n.split(' ').length;
  return liste.some((a) => {
    const m = normal(a);
    return n === m || (` ${n} `.includes(` ${m} `) && (m.includes(' ') || worte <= 2));
  });
}

// Ähnlich ist nur ein Verdacht, ob zwei Floskeln dasselbe sind, entscheiden Menschen.
// Verglichen werden Wortstämme ohne Füllwörter.
const FUELL = new Set(('der die das dem den des ein eine einen einem einer eines ist sind wird es und oder in im an am auf zu zum zur mit von '
  + 'für sich so nicht nur sondern auch als dass ich du wir dir mir dich uns hier noch doch aber sehr wie was').split(' '));
const stamm = (w) => (w.length > 5
  ? w.normalize('NFD').replace(/\p{M}/gu, '').replace(/(ungen|ung|ende[rnsm]?|end|lich|isch)?(e[rnsm]?|s|n|t)?$/, '').slice(0, 7)
  : w);
function kern(text) {
  const worte = normal(text).split(' ');
  const wichtig = worte.filter((w) => !FUELL.has(w));
  return new Set((wichtig.length ? wichtig : worte).map(stamm));
}
export function aehnlich(a, b) {
  const [x, y] = [kern(a), kern(b)];
  return (2 * [...x].filter((w) => y.has(w)).length) / (x.size + y.size) >= 0.5;
}

// Beim Zusammenführen bleibt die Formulierung mit dem höheren Anteil, Stimmen und Personen kommen zusammen.
// An erster Stelle von „von“ steht, wer zuerst gepostet hat; nur für diese Person zählt der Versuch.
export function vereint(a, b) {
  const quote = (f) => f.siege / (f.vergleiche || 1);
  const [frueh, spaet] = a.erst < b.erst ? [a, b] : [b, a];
  const [gut, weg] = quote(spaet) > quote(frueh) ? [spaet, frueh] : [frueh, spaet];
  return {
    gut,
    weg,
    neu: {
      siege: a.siege + b.siege,
      vergleiche: a.vergleiche + b.vergleiche,
      erst: frueh.erst,
      von: [...new Set([...frueh.von, ...spaet.von])],
      auch: [...gut.auch, ...weg.auch, weg.norm],
    },
  };
}

export const paarId = (a, b) => [a, b].sort((x, y) => x - y).join('-');

// Selten verglichene Floskeln zuerst, etwas Zufall gegen immer gleiche Gegner.
// Der Gegner hängt nicht vom Punktestand ab, sonst wären die Prozentwerte nicht vergleichbar.
export function ziehePaar(floskeln, person, zufall = Math.random) {
  const wahl = floskeln
    .filter((f) => !f.weg && !f.von.includes(person.id))
    .map((f) => ({ f, g: f.vergleiche + f.offen + zufall() * 4 }))
    .sort((x, y) => x.g - y.g)
    .map((x) => x.f);
  for (let i = 0; i < wahl.length; i++) {
    for (let j = i + 1; j < wahl.length; j++) {
      if (!person.verglichen.has(paarId(wahl[i].id, wahl[j].id))) {
        return zufall() < 0.5 ? [wahl[i], wahl[j]] : [wahl[j], wahl[i]];
      }
    }
  }
  return null;
}

// Einmal je Person: In großer Runde erreichen fast alle Floskeln die Likes, ein Bonus je Floskel nähme kein Ende
export const grenze = (person) => MAX_FLOSKELN + (person.bonus ? 1 : 0);

export const anteil = (f) => (f.vergleiche ? Math.round((100 * f.siege) / f.vergleiche) : 0);

export const gewertet = (floskeln, min) => floskeln
  .filter((f) => !f.weg && f.vergleiche >= min)
  .sort((a, b) => b.siege / b.vergleiche - a.siege / a.vergleiche || b.vergleiche - a.vergleiche || a.id - b.id);

// Top-Slop: erst die gewerteten, dahinter die noch nicht gewerteten, neueste zuerst
export const rangliste = (floskeln, min) => [
  ...gewertet(floskeln, min),
  ...floskeln.filter((f) => !f.weg && f.vergleiche < min).sort((a, b) => b.id - a.id),
];

export function trend(floskeln, min) {
  const alle = gewertet(floskeln, min);
  const neueste = new Set([...alle].sort((a, b) => b.id - a.id).slice(0, NEUESTE));
  return alle.filter((f) => neueste.has(f));
}

export function meister(floskeln, min) {
  const je = new Map();
  for (const f of gewertet(floskeln, min)) {
    for (const von of f.von) {
      const m = je.get(von) ?? { von, punkte: 0, zahl: 0 };
      if (m.zahl < BESTE) {
        m.punkte += anteil(f);
        m.zahl++;
      }
      je.set(von, m);
    }
  }
  return [...je.values()].sort((a, b) => b.punkte - a.punkte || a.zahl - b.zahl);
}

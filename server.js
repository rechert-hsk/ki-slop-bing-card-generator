// Server für das KI-Bingo, ohne Abhängigkeiten (Node ab Version 18).
// Server -> Browser: Server-Sent Events; Browser -> Server: POST mit JSON.
// Der Stand liegt nur im Arbeitsspeicher.

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID, randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARCADE } from './arcade.js';
import { SPRUECHE, NAMEN } from './sprueche.js';
import {
  KARTE, LIKES, MAX_TEXT, STIMMEN, aehnlich, anteil, ausArcade, gewertet, grenze, meister, normal, paarId, rangliste, saeubern, trend, vereint, ziehePaar,
} from './regeln.js';

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const HOST_KEY = process.env.HOST_KEY || randomBytes(4).toString('hex');
const MIN = Number(process.env.MIN || 5); // Vergleiche, ab denen eine Floskel einen Prozentwert bekommt
const SCHLUSS = Number(process.env.SCHLUSS || 180) * 1000; // Vergleichszeit, nachdem das Posten geschlossen ist
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const MAX_PERSONEN = 500;

const personen = new Map(); // token -> Person
const beamer = new Set();
let floskeln = [];
const verdacht = new Map(); // Paar ähnlicher Floskeln -> Stimmen
let trennen = null; // macht das letzte Zusammenführen rückgängig
let naechste = 1;
let phase = 'posten'; // posten -> vergleichen -> ende
let endeUm = 0;
let vergleiche = 0;
let geaendert = true;
let lauf = 0; // Laufnummer, damit im Browser kein verspäteter Stand einen neueren ersetzt

const zufall = (liste) => liste[Math.floor(Math.random() * liste.length)];
const schreiben = (res, typ, daten) => res.write(`event: ${typ}\ndata: ${JSON.stringify(daten)}\n\n`);
const finde = (id) => floskeln.find((f) => f.id === id);
// Ein Versuch zählt nur für die Person, die eine Floskel zuerst gepostet hat
const gepostet = (p) => floskeln.filter((f) => f.von[0] === p.id).length;
const dabei = (p) => floskeln.some((f) => f.von.includes(p.id));
const nachId = (id) => [...personen.values()].find((p) => p.id === id);

function eindeutig(name) {
  const belegt = new Set([...personen.values()].map((p) => p.name.toLowerCase()));
  let neu = name;
  for (let i = 2; belegt.has(neu.toLowerCase()); i++) neu = `${name.slice(0, 13)} ${i}`;
  return neu;
}
const ersatzname = () => eindeutig(`${zufall(NAMEN)} ${10 + Math.floor(Math.random() * 90)}`);

// ---------- Vergleichen ----------

function paarLoesen(p) {
  for (const id of p.paar ?? []) {
    const f = finde(id);
    if (f) f.offen--;
  }
  const v = p.paar && verdacht.get(paarId(...p.paar));
  if (v) v.offen--;
  p.paar = null;
}

const strittig = (v) => Boolean(v) && v.ja < STIMMEN && v.nein < 3;

// Ähnliche Floskeln gezielt vorlegen, aber nicht allen gleichzeitig
function verdachtPaar(p) {
  for (const [id, v] of verdacht) {
    if (!strittig(v) || v.ja + v.nein + v.offen > 4 || p.verglichen.has(id)) continue;
    const paar = id.split('-').map((x) => finde(Number(x)));
    if (paar.every((f) => f && !f.weg && !f.von.includes(p.id))) return Math.random() < 0.5 ? paar : paar.reverse();
  }
  return null;
}

function paarGeben(p) {
  if (p.paar && p.paar.some((id) => !finde(id) || finde(id).weg)) paarLoesen(p);
  if (p.paar || phase === 'ende' || (phase === 'posten' && !dabei(p))) return;
  // Höchstens jedes zweite Paar ist ein Verdacht, solange es andere gibt
  const zuerst = p.zuletztVerdacht ? null : verdachtPaar(p);
  const paar = zuerst ?? ziehePaar(floskeln, p) ?? verdachtPaar(p);
  p.zuletztVerdacht = Boolean(zuerst);
  if (!paar) return;
  const v = verdacht.get(paarId(...paar));
  if (v) v.offen++;
  for (const f of paar) f.offen++;
  p.paar = paar.map((f) => f.id);
}

function bonusPruefen(f) {
  if (f.siege >= LIKES) for (const id of f.von) nachId(id).bonus = true;
}

function zusammenfuehren(a, b) {
  const { gut, weg, neu } = vereint(a, b);
  const vorher = { ...gut };
  const gesehen = new Map([...personen.values()].map((p) => [p, p.verglichen]));
  const alterVerdacht = [...verdacht].filter(([id]) => id.split('-').includes(String(weg.id)));
  for (const p of personen.values()) {
    if (p.paar?.includes(weg.id) || (p.paar?.includes(gut.id) && neu.von.includes(p.id))) paarLoesen(p);
    p.verglichen = new Set([...p.verglichen].map((id) => paarId(...id.split('-').map((x) => (Number(x) === weg.id ? gut.id : Number(x))))));
  }
  for (const [id] of alterVerdacht) verdacht.delete(id);
  Object.assign(gut, neu);
  floskeln = floskeln.filter((f) => f !== weg);
  bonusPruefen(gut);
  geaendert = true;
  trennen = () => {
    Object.assign(gut, vorher, { offen: gut.offen });
    floskeln = [...floskeln, weg].sort((x, y) => x.id - y.id);
    for (const [p, v] of gesehen) p.verglichen = v;
    for (const [id, v] of alterVerdacht) verdacht.set(id, { ...v, offen: 0 });
    trennen = null;
  };
  return gut;
}

function waehlen(p, body) {
  if (phase === 'ende') return { fehler: 'ende' };
  // Doppeltes Tippen und veraltete Paare ändern nichts
  const gueltig = p.paar && body.paar === paarId(...p.paar) && !p.paar.some((id) => !finde(id) || finde(id).weg);
  const v = gueltig ? verdacht.get(body.paar) : null;
  if (v && body.gleich === true) {
    const paar = p.paar.map(finde);
    p.verglichen.add(body.paar);
    paarLoesen(p);
    if (++v.ja >= STIMMEN) zusammenfuehren(...paar);
  } else if (gueltig && p.paar.includes(body.sieger)) {
    if (v) v.nein++;
    for (const id of p.paar) {
      const f = finde(id);
      f.vergleiche++;
      if (id === body.sieger) f.siege++;
      bonusPruefen(f);
    }
    p.verglichen.add(paarId(...p.paar));
    vergleiche++;
    geaendert = true;
    paarLoesen(p);
  }
  paarGeben(p);
  return {};
}

// ---------- Posten ----------

function spruch(p) {
  if (!p.sprueche.length) p.sprueche = [...SPRUECHE].sort(() => Math.random() - 0.5);
  return p.sprueche.pop();
}

function posten(p, body) {
  if (phase !== 'posten') return { fehler: 'Das Posten ist geschlossen.' };
  const text = saeubern(body.text);
  const n = normal(text);
  if (n.length < 2) return { fehler: 'Da steht noch keine Floskel.' };
  if (gepostet(p) >= grenze(p)) return { fehler: `Du hast schon ${gepostet(p)} Slops gepostet.` };
  const gleich = floskeln.find((f) => f.norm === n || f.auch.includes(n));
  if (gleich) {
    return { fehler: gleich.von.includes(p.id) ? 'Die hast du schon gepostet.' : gleich.weg ? 'Diese Floskel ist ausgeblendet.' : 'Da war jemand schneller, die Floskel gibt es schon.' };
  }
  const id = naechste++;
  for (const f of floskeln) if (!f.weg && aehnlich(f.text, text)) verdacht.set(paarId(f.id, id), { ja: 0, nein: 0, offen: 0 });
  floskeln.push({ id, erst: id, text, norm: n, auch: [], von: [p.id], siege: 0, vergleiche: 0, offen: 0, weg: false });
  geaendert = true;
  return { ok: true, spruch: ausArcade(text, ARCADE) ? spruch(p) : null };
}

// ---------- Stand ----------

function standPerson(p) {
  paarGeben(p);
  const wertung = meister(floskeln, MIN);
  const platz = wertung.findIndex((m) => m.von === p.id) + 1;
  return {
    phase,
    name: p.name,
    rest: grenze(p) - gepostet(p),
    dabei: dabei(p),
    max: grenze(p),
    bonus: p.bonus,
    likes: LIKES,
    paar: p.paar && { id: paarId(...p.paar), verdacht: strittig(verdacht.get(paarId(...p.paar))), floskeln: p.paar.map((id) => ({ id, text: finde(id).text })) },
    eigene: floskeln.filter((f) => f.von.includes(p.id) && !f.weg).reverse()
      .map((f) => ({ text: f.text, likes: f.siege, doppelt: f.von[0] !== p.id })),
    platz: platz ? { platz, von: wertung.length, punkte: wertung[platz - 1].punkte } : null,
  };
}

const karte = () => gewertet(floskeln, MIN).slice(0, KARTE);

function standBeamer() {
  return {
    phase,
    rest: phase === 'vergleichen' ? Math.max(0, endeUm - Date.now()) : null,
    personen: [...personen.values()].filter((p) => p.verbindungen.size).length,
    floskeln: floskeln.filter((f) => !f.weg).length,
    vergleiche,
    top: rangliste(floskeln, MIN).slice(0, 8).map((f) => ({ id: f.id, text: f.text, prozent: f.vergleiche >= MIN ? anteil(f) : null })),
    trend: trend(floskeln, MIN).slice(0, 4).map((f) => ({ id: f.id, text: f.text, prozent: anteil(f) })),
    meister: meister(floskeln, MIN).slice(0, 4).map((m) => ({ id: m.von, name: nachId(m.von).name, punkte: m.punkte, zahl: m.zahl })),
    karte: phase === 'ende' ? karte().map((f) => ({ id: f.id, text: f.text })) : [],
  };
}

const anPerson = (p) => {
  if (!p.verbindungen.size) return;
  const stand = standPerson(p);
  const text = JSON.stringify(stand);
  if (text === p.zuletzt) return;
  p.zuletzt = text;
  for (const r of p.verbindungen) schreiben(r, 'stand', { ...stand, nr: ++lauf });
};

function senden() {
  geaendert = false;
  const stand = standBeamer();
  for (const r of beamer) schreiben(r, 'stand', stand);
  for (const p of personen.values()) anPerson(p);
}

setInterval(() => {
  if (phase === 'vergleichen' && Date.now() >= endeUm) beenden();
  if (geaendert) senden();
}, 1000);
setInterval(() => {
  for (const r of [...beamer, ...[...personen.values()].flatMap((p) => [...p.verbindungen])]) r.write(': da\n\n');
}, 20000);

function beenden() {
  phase = 'ende';
  for (const p of personen.values()) paarLoesen(p);
  geaendert = true;
}

// ---------- Spielleitung ----------

const maskiert = (t) => t.replace(/([\\`*_{}[\]<>#|])/g, '\\$1');
function liste() {
  const felder = karte().map((f) => maskiert(f.text));
  const zeilen = [];
  for (let i = 0; i < felder.length; i += 3) zeilen.push(`| ${[0, 1, 2].map((s) => felder[i + s] ?? '').join(' | ')} |`);
  return `# KI-Bingo\n\n|  |  |  |\n|---|---|---|\n${zeilen.join('\n')}\n`;
}

function leitung(body) {
  const f = finde(body.id);
  if (body.aktion === 'schliessen' && phase === 'posten') {
    phase = 'vergleichen';
    endeUm = Date.now() + SCHLUSS;
  } else if (body.aktion === 'oeffnen') phase = 'posten';
  else if (body.aktion === 'ende') beenden();
  else if (body.aktion === 'weg' && f) f.weg = true;
  else if (body.aktion === 'zurueck' && f) f.weg = false;
  else if (body.aktion === 'verbinden') {
    const g = finde(body.id2);
    if (!f || !g || f === g) return { fehler: 'Diese Floskeln gibt es nicht mehr.' };
    const { text } = zusammenfuehren(f, g);
    senden();
    return { text };
  } else if (body.aktion === 'trennen') trennen?.();
  else if (body.aktion === 'umbenennen' && nachId(body.id)) nachId(body.id).name = ersatzname();
  else if (body.aktion === 'liste') return { liste: liste() };
  else if (body.aktion === 'neu') {
    floskeln = [];
    verdacht.clear();
    trennen = null;
    vergleiche = 0;
    phase = 'posten';
    for (const p of personen.values()) Object.assign(p, { bonus: false, paar: null, verglichen: new Set() });
  }
  senden();
  return { ok: true };
}

// ---------- HTTP ----------

const TYPEN = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

function json(res, status, daten) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(daten));
}

async function lesen(req) {
  let text = '';
  for await (const stueck of req) {
    text += stueck;
    if (text.length > 4096) throw new Error('zu groß');
  }
  const daten = JSON.parse(text || '{}');
  if (!daten || typeof daten !== 'object') throw new Error('kein Objekt');
  return daten;
}

function ereignisse(req, res, url) {
  const token = url.searchParams.get('token');
  const p = token ? personen.get(token) : null;
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  if (token && !p) {
    schreiben(res, 'unbekannt', {});
    res.end();
    return;
  }
  if (p) {
    p.verbindungen.add(res);
    schreiben(res, 'stand', { ...standPerson(p), nr: ++lauf });
    req.on('close', () => {
      p.verbindungen.delete(res);
      if (!p.verbindungen.size) paarLoesen(p);
      geaendert = true;
    });
  } else {
    beamer.add(res);
    schreiben(res, 'stand', standBeamer());
    req.on('close', () => beamer.delete(res));
  }
  geaendert = true;
}

function lanAdresse() {
  for (const netz of Object.values(networkInterfaces())) {
    for (const a of netz ?? []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return null;
}

async function api(req, res, url, name) {
  if (req.method === 'GET') {
    if (name === 'events') return ereignisse(req, res, url);
    if (name === 'info') return json(res, 200, { lan: lanAdresse(), port: PORT, maxText: MAX_TEXT });
    return json(res, 404, {});
  }
  if (req.method !== 'POST') return json(res, 405, {});
  const body = await lesen(req);
  if (name === 'join') {
    if (personen.size >= MAX_PERSONEN) return json(res, 503, { fehler: 'Es sind schon zu viele dabei.' });
    const wunsch = saeubern(body.name, 16).replace(/^@+/, '');
    const p = {
      id: randomUUID().slice(0, 8), token: randomUUID(), name: wunsch ? eindeutig(wunsch) : ersatzname(),
      bonus: false, zuletztVerdacht: false, paar: null, verglichen: new Set(), sprueche: [], verbindungen: new Set(),
    };
    personen.set(p.token, p);
    return json(res, 200, { token: p.token });
  }
  if (name === 'leitung') {
    if (body.key !== HOST_KEY) return json(res, 403, { fehler: 'falscher Schlüssel' });
    return json(res, 200, leitung(body));
  }
  const p = personen.get(body.token);
  if (!p) return json(res, 401, { fehler: 'unbekannt' });
  if (name === 'posten' || name === 'wahl') {
    const antwort = name === 'posten' ? posten(p, body) : waehlen(p, body);
    const stand = standPerson(p);
    p.zuletzt = JSON.stringify(stand);
    return json(res, 200, { ...antwort, stand: { ...stand, nr: ++lauf } });
  }
  return json(res, 404, {});
}

async function datei(req, res, pfad) {
  const ziel = path.join(PUBLIC, path.normalize(pfad === '/' ? '/index.html' : pfad));
  const typ = TYPEN[path.extname(ziel)];
  if (!ziel.startsWith(PUBLIC + path.sep) || !typ) return json(res, 404, {});
  try {
    const inhalt = await readFile(ziel);
    res.writeHead(200, { 'Content-Type': typ, 'Cache-Control': ziel.includes(`${path.sep}vendor${path.sep}`) ? 'max-age=86400' : 'no-cache' });
    return res.end(req.method === 'HEAD' ? undefined : inhalt);
  } catch {
    return json(res, 404, {});
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const pfad = decodeURIComponent(url.pathname);
    if (pfad.startsWith('/api/')) await api(req, res, url, pfad.slice(5));
    else if (req.method === 'GET' || req.method === 'HEAD') await datei(req, res, pfad);
    else json(res, 405, {});
  } catch {
    if (!res.headersSent) json(res, 400, { fehler: 'ungültige Anfrage' });
    else res.end();
  }
});

server.listen(PORT, HOST, () => {
  const lan = lanAdresse();
  console.log(`Handy:  http://localhost:${PORT}/${lan ? `   im Netz: http://${lan}:${PORT}/` : ''}`);
  if (process.env.NODE_ENV !== 'production') console.log(`Beamer: http://localhost:${PORT}/beamer.html#${HOST_KEY}`);
});

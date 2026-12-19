import { $, el, passen, post } from './gemeinsam.js';

const merken = {
  get: () => { try { return localStorage.getItem('ki-bingo'); } catch { return null; } },
  set: (t) => { try { t ? localStorage.setItem('ki-bingo', t) : localStorage.removeItem('ki-bingo'); } catch { /* geht auch ohne */ } },
};
let token = merken.get();
let quelle = null;
let stand = null;
let reiter = null;
let gezeigt = null; // Kennung des Paares auf dem Bildschirm
let gesperrt = false;
const seiten = [...document.querySelectorAll('.seite')];

// ---------- Beitritt und Verbindung ----------

$('#formular').onsubmit = async (e) => {
  e.preventDefault();
  const a = await post('join', { name: $('#name').value }).catch(() => ({ fehler: 'Keine Verbindung.' }));
  if (!a.token) {
    $('#beitritt .leise').textContent = a.fehler ?? 'Das hat nicht geklappt.';
    return;
  }
  token = a.token;
  merken.set(token);
  verbinden();
};

function verbinden() {
  if (!token) {
    $('#beitritt').hidden = false;
    $('#spiel').hidden = true;
    return;
  }
  quelle?.close();
  quelle = new EventSource(`api/events?token=${token}`);
  quelle.addEventListener('stand', (e) => neuerStand(JSON.parse(e.data)));
  quelle.addEventListener('unbekannt', abmelden);
}

function abmelden() {
  quelle?.close();
  token = null;
  stand = null;
  reiter = null;
  merken.set(null);
  verbinden();
}

function neuerStand(s) {
  if (stand && s.nr < stand.nr) return;
  stand = s;
  zeigen();
}

// ---------- Anzeige ----------

const zeilen = (ul) => ul.replaceChildren(...stand.eigene.map((f) => {
  const li = el('li');
  const t = el('span', '', f.text);
  if (f.doppelt) t.append(el('small', '', 'Gab es schon, zählt nicht als Versuch.'));
  li.append(t, el('b', '', f.likes === 1 ? '1 Like' : `${f.likes} Likes`));
  return li;
}));

function zeigen() {
  if (!stand) return;
  $('#beitritt').hidden = true;
  $('#spiel').hidden = false;
  const ende = stand.phase === 'ende';
  const gepostet = stand.max - stand.rest;
  reiter ??= stand.dabei || stand.phase !== 'posten' ? 'vergleich' : 'posten';
  $('#reiter').hidden = ende;
  $('#ende').hidden = !ende;
  $('#vergleich').hidden = ende || reiter !== 'vergleich';
  $('#posten').hidden = ende || reiter !== 'posten';
  document.querySelectorAll('#reiter button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.r === reiter));
  if (ende) {
    gezeigt = null;
    const p = stand.platz;
    $('#ende h1').textContent = p?.platz === 1 ? 'Slop-Meister!' : p ? `Platz ${p.platz} von ${p.von}` : 'Endstand';
    $('#ende p').textContent = p ? `${stand.name}, ${p.punkte} Punkte` : stand.name;
    zeilen($('#ende ul'));
    return;
  }
  const offen = stand.phase === 'posten';
  $('#neu').hidden = !offen || !stand.rest;
  $('#zu').hidden = offen && stand.rest > 0;
  $('#zu').textContent = offen ? 'Alle Slops gepostet. Für den Slop-Meister zählen deine drei besten.' : 'Das Posten ist geschlossen. Jetzt wird nur noch verglichen.';
  const bonusFrei = offen && stand.bonus && stand.rest > 0;
  const knopf = $('#reiter [data-r=posten]');
  knopf.textContent = bonusFrei && stand.rest === 1 ? 'Bonus-Slop posten' : `Posten ${gepostet}/${stand.max}`;
  knopf.classList.toggle('bonus', bonusFrei && stand.rest === 1);
  $('#zaehler').hidden = !offen;
  $('#zaehler strong').textContent = `${gepostet} von ${stand.max} Slops gepostet`;
  $('#felder').replaceChildren(...Array.from({ length: stand.max }, (_, i) => {
    const bonus = stand.bonus && i === stand.max - 1;
    return el('span', `${i < gepostet ? 'voll' : ''}${bonus ? ' bonus' : ''}`, bonus ? 'Bonus' : i + 1);
  }));
  $('#zaehler p').textContent = stand.bonus
    ? `Ein Slop von dir hat ${stand.likes} Likes. Dafür gibt es einen Bonus-Slop.`
    : `Jeder gewonnene Vergleich ist ein Like. Hat ein Slop von dir ${stand.likes} Likes, bekommst du einen Bonus-Slop.`;
  zeilen($('#eigene'));
  if (!gesperrt) duell();
}

function duell() {
  const paar = stand.paar;
  $('#duell').hidden = !paar;
  $('#warten').hidden = Boolean(paar);
  if (!paar) {
    gezeigt = null;
    const zuerst = stand.phase === 'posten' && !stand.dabei;
    $('#warten p').textContent = zuerst ? 'Poste zuerst eine Floskel, dann darfst du vergleichen.' : 'Du hast alles verglichen. Hier geht es weiter, sobald jemand etwas Neues postet.';
    $('#warten button').hidden = stand.phase !== 'posten' || !stand.rest;
    return;
  }
  if ($('#vergleich').hidden) return;
  $('#gleich').hidden = !paar.verdacht;
  if (gezeigt !== paar.id) {
    gezeigt = paar.id;
    seiten.forEach((b, i) => {
      b.className = 'seite';
      b.replaceChildren(el('span', '', paar.floskeln[i].text));
      b.dataset.id = paar.floskeln[i].id;
    });
    // Kurze Sperre, damit ein Doppeltipp nicht das nächste Paar entscheidet
    gesperrt = true;
    setTimeout(() => { gesperrt = false; if (stand.paar?.id !== gezeigt) zeigen(); }, 350);
  }
  seiten.forEach((b) => passen(b.firstChild, 42, 20, 'px'));
}

[...seiten, $('#gleich')].forEach((b) => {
  b.onclick = async () => {
    if (gesperrt || !gezeigt) return;
    gesperrt = true;
    b.classList.add('an');
    const [a] = await Promise.all([
      post('wahl', { token, paar: gezeigt, ...(b.id === 'gleich' ? { gleich: true } : { sieger: Number(b.dataset.id) }) }).catch(() => null),
      new Promise((r) => setTimeout(r, 300)),
    ]);
    b.classList.remove('an');
    gesperrt = false;
    if (a?.status === 401) abmelden();
    else if (a?.stand) neuerStand(a.stand);
    if (stand) zeigen();
  };
});

// ---------- Posten ----------

const wechseln = (r) => { reiter = r; $('#antwort').hidden = true; zeigen(); };
document.querySelectorAll('#reiter button').forEach((b) => { b.onclick = () => wechseln(b.dataset.r); });
$('#warten button').onclick = () => { wechseln('posten'); $('#floskel').focus(); };
$('#antwort button').onclick = () => wechseln('vergleich');

function antworten(text, art) {
  $('#antwort').hidden = false;
  $('#antwort').className = art;
  $('#antwort p').textContent = text;
  $('#antwort button').hidden = art === 'fehler';
}

$('#neu').onsubmit = async (e) => {
  e.preventDefault();
  const knopf = $('#neu button');
  if (knopf.disabled) return;
  knopf.disabled = true;
  const a = await post('posten', { token, text: $('#floskel').value }).catch(() => ({ fehler: 'Keine Verbindung. Versuch es noch einmal.' }));
  knopf.disabled = false;
  if (a.status === 401) return abmelden();
  if (a.stand) neuerStand(a.stand);
  if (a.ok) {
    $('#floskel').value = '';
    $('#floskel').blur();
    antworten(a.spruch ?? 'Gepostet.', a.spruch ? 'spruch' : '');
  } else antworten(a.fehler, 'fehler');
};
$('#floskel').oninput = () => { $('#antwort').hidden = true; };
$('#floskel').onkeydown = (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    $('#neu').requestSubmit();
  }
};

addEventListener('resize', () => { if (stand && !gesperrt) zeigen(); });
document.fonts?.ready.then(() => { if (stand && !gesperrt) zeigen(); });
verbinden();

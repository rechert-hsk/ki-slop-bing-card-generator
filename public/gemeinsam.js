export const $ = (q) => document.querySelector(q);

export function el(tag, klasse, text) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text !== undefined) e.textContent = text;
  return e;
}

// Verkleinert die Schrift, bis der Text in sein Element passt
export function passen(e, max, min, einheit) {
  let g = max;
  do {
    e.style.fontSize = g + einheit;
    g *= 0.95;
  } while (g > min && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1));
}

export async function post(pfad, daten) {
  const r = await fetch(`api/${pfad}`, { method: 'POST', body: JSON.stringify(daten) });
  return { status: r.status, ...(await r.json()) };
}

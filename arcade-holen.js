// Übernimmt die Floskeln aus Slop Arcade nach arcade.js: node arcade-holen.js
import { writeFile } from 'node:fs/promises';
import { PROGRAMM } from '../slop-arcade/inhalte.js';

const alle = new Set();
for (const t of PROGRAMM.flatMap((s) => s.bloecke ?? []).flatMap((b) => b.items).flatMap((i) => i.teile)) {
  if (t.kat) alle.add(t.t.replace(/\u00ad/g, '').replace(/[.:,]+$/, ''));
}
const zeilen = [...alle].map((t) => `  ${JSON.stringify(t)},`).join('\n');
await writeFile(new URL('arcade.js', import.meta.url), `// Erzeugt mit: node arcade-holen.js\nexport const ARCADE = [\n${zeilen}\n];\n`);
console.log(`${alle.size} Floskeln`);

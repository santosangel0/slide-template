// Junta roteiro/slide-NN.md em roteiro.json: { geradoEm, slides: { "1": "texto" } }
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const pasta = join(raiz, 'roteiro');
const slides = {};

for (const arquivo of (await readdir(pasta)).sort()) {
  const numero = Number(/^slide-(\d+)\.md$/.exec(arquivo)?.[1]);
  if (!numero) {
    console.warn(`Ignorado (o nome deve ser slide-NN.md): ${arquivo}`);
    continue;
  }
  if (slides[numero] !== undefined) throw new Error(`Há dois roteiros para o slide ${numero}.`);
  const texto = await readFile(join(pasta, arquivo), 'utf8');
  slides[numero] = texto.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
}

await writeFile(
  join(raiz, 'roteiro.json'),
  JSON.stringify({ geradoEm: new Date().toISOString(), slides }, null, 2) + '\n',
);
console.log(`roteiro.json: ${Object.keys(slides).length} slide(s).`);

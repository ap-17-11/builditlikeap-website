// Downloads every image that is still loaded from Framer into src/assets/uploads
// and points the content at the local copy. Run once, before closing the Framer site:
//   node scripts/localize-images.mjs
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';

const pattern = /https:\/\/framerusercontent\.com\/images\/([A-Za-z0-9_-]+\.[A-Za-z0-9]+)/g;
const files = [
  'src/config/site.json',
  ...(await readdir('src/content/projects')).filter((f) => f.endsWith('.md')).map((f) => `src/content/projects/${f}`),
];
await mkdir('src/assets/uploads', { recursive: true });
let count = 0;
const failed = [];
for (const file of files) {
  let text = await readFile(file, 'utf8');
  for (const [address, name] of [...text.matchAll(pattern)]) {
    const response = await fetch(address);
    if (!response.ok) { failed.push(`${file}: ${address} (${response.status})`); continue; }
    await writeFile(`src/assets/uploads/${name}`, Buffer.from(await response.arrayBuffer()));
    text = text.replaceAll(address, `/uploads/${name}`);
    count += 1;
  }
  await writeFile(file, text);
}
console.log(`${count} images saved.`);
if (failed.length) console.log(`Could not download:\n${failed.join('\n')}`);

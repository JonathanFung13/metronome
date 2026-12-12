import { cp, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { minify as minifyJS } from 'terser';
import CleanCSS from 'clean-css';
import { minify as minifyHTML } from 'html-minifier-terser';

await rm('dist', { recursive: true, force: true });
await cp('src', 'dist', { recursive: true });
for (const file of ['app.js', 'theme.js']) {
  const path = join('dist', file);
  const result = await minifyJS(await readFile(path, 'utf8'));
  await writeFile(path, result.code);
}
const cssPath = 'dist/styles.css';
const css = new CleanCSS().minify(await readFile(cssPath, 'utf8'));
if (css.errors.length) throw new Error(css.errors.join('\n'));
await writeFile(cssPath, css.styles);
const htmlPath = 'dist/index.html';
await writeFile(htmlPath, await minifyHTML(await readFile(htmlPath, 'utf8'), {
  collapseWhitespace: true, conservativeCollapse: true, removeComments: true,
}));
const manifestPath = 'dist/manifest.webmanifest';
await writeFile(manifestPath, JSON.stringify(JSON.parse(await readFile(manifestPath, 'utf8'))));

// Include every deployed file, including the service worker template, in the cache version.
const hash = createHash('sha256');
async function hashFiles(dir) {
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a,b) => a.name.localeCompare(b.name))) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await hashFiles(path);
    else hash.update(path).update(await readFile(path));
  }
}
await hashFiles('dist');
const version = hash.digest('hex').slice(0, 16);
const swPath = 'dist/sw.js';
const sw = (await readFile(swPath, 'utf8')).replace('__BUILD_VERSION__', version);
await writeFile(swPath, (await minifyJS(sw)).code);
console.log(`Built dist/ — cache version ${version}`);

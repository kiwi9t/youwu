// Saves a snapshot for every project that has no screenshot of its own, into public/snapshots/<id>.jpg|png.
//   - app link set: a screenshot of the app's homepage
//   - GitHub link only: GitHub's preview card for the repository (falls back to a screenshot of the repo page)
// The site picks these files up automatically. A failed snapshot never fails the build:
// that project just keeps its plain title card.
// Run with `npm run snapshots` (needs a Playwright Chromium: `npx playwright install chromium`).
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const outDir = new URL('../public/snapshots/', import.meta.url);
const { items } = JSON.parse(await readFile(new URL('../src/data/content/projects.json', import.meta.url), 'utf8'));
const todo = items.filter((p) => p.show !== false && !p.image && (p.app || p.link));

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });
if (!todo.length) process.exit(0);

const githubRepo = (url) => url?.match(/^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/#?]+)/);
const browser = await chromium.launch();

async function screenshot(url, file) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, colorScheme: 'light' });
  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 45_000 }).catch(() => page.waitForLoadState('load'));
    await page.waitForTimeout(1500); // let fonts and entry animations settle
    await page.screenshot({ path: new URL(file, outDir).pathname, type: 'jpeg', quality: 82 });
  } finally {
    await page.close();
  }
}

for (const p of todo) {
  try {
    const repo = githubRepo(p.link);
    if (p.app) {
      await screenshot(p.app, `${p.id}.jpg`);
    } else if (repo) {
      const res = await fetch(`https://opengraph.githubassets.com/1/${repo[1]}/${repo[2]}`);
      if (res.ok && res.headers.get('content-type')?.startsWith('image/')) {
        await writeFile(new URL(`${p.id}.png`, outDir), Buffer.from(await res.arrayBuffer()));
      } else {
        await screenshot(p.link, `${p.id}.jpg`);
      }
    } else {
      await screenshot(p.link, `${p.id}.jpg`);
    }
    console.log(`snapshot ok: ${p.id}`);
  } catch (err) {
    console.warn(`snapshot skipped: ${p.id} (${err.message})`);
  }
}
await browser.close();

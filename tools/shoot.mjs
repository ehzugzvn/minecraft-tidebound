// Real Chromium renders of TIDEBOUND, 1280x720, straight from game/.
// Run: node tools/shoot.mjs
import { createReadStream, readFileSync, statSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = fileURLToPath(new URL('..', import.meta.url));
const root = resolve(join(here, 'game'));
const shotsDir = resolve(join(here, 'screenshots'));
mkdirSync(shotsDir, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
};

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let pathname = decodeURIComponent(url.pathname);
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = resolve(join(root, normalize(pathname)));
  if (file !== root && !file.startsWith(root + sep)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  let size;
  try {
    const s = statSync(file);
    if (!s.isFile()) throw new Error('not a file');
    size = s.size;
  } catch {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, {
    'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
    'content-length': size,
    'cache-control': 'no-store',
  });
  createReadStream(file).pipe(res);
});

await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const port = server.address().port;

const scenes = [
  { file: '1-cover.jpg', query: '?shot=cover&seed=7' },
  { file: '2-play.jpg', query: '?shot=play&seed=7' },
  { file: '3-title.jpg', query: '?shot=title&seed=7' },
  { file: '4-win.jpg', query: '?shot=win&seed=7' },
];

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push('console: ' + msg.text());
});
page.on('pageerror', (err) => errors.push('pageerror: ' + err.message));

for (const scene of scenes) {
  await page.goto(`http://127.0.0.1:${port}/${scene.query}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 60000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(shotsDir, scene.file), type: 'jpeg', quality: 92, timeout: 60000 });
  const info = await page.evaluate(() => ({
    err: window.__tideboundError || null,
    state: window.__tidebound || null,
  }));
  console.log(scene.file, JSON.stringify(info));
}

const meta = await page.evaluate(() => ({
  size: [window.innerWidth, window.innerHeight, window.devicePixelRatio],
  webgl: !!document.querySelector('canvas').getContext('webgl2') || !!document.querySelector('canvas').getContext('webgl'),
}));
console.log('meta', JSON.stringify(meta));
console.log('errors', errors.length ? JSON.stringify(errors, null, 2) : 'none');

await browser.close();
server.close();
if (errors.length) process.exitCode = 1;

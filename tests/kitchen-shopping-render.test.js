const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.join(__dirname, '..');
const chromeBin = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable']
  .find(p => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } });

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg'
};

function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(root, rel.replace(/^\/+/, '')));
    if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(buf);
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function dumpDom(url, width) {
  return new Promise((resolve, reject) => {
    const args = [
      '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      `--window-size=${width},900`, '--virtual-time-budget=12000',
      '--dump-dom', url
    ];
    const child = spawn(chromeBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', c => { out += c; });
    child.stderr.on('data', c => { err += c; });
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('chrome timed out\n' + err)); }, 40000);
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) reject(new Error('chrome exit ' + code + '\n' + err.slice(-800)));
      else resolve(out);
    });
  });
}

// How many deals in shopping/data/stores.json are running today (Eastern), using the page's own rules.
function liveDealsToday() {
  const ST = require('../shopping/stores.js');
  const doc = JSON.parse(fs.readFileSync(path.join(root, 'shopping/data/stores.json'), 'utf8'));
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  let n = 0;
  const count = (deal, store) => {
    if (!deal) return;
    const state = ST.dealState(deal, today, ST.storeAsOf(doc, store), store, doc);
    if (state === 'live' || state === 'undated') n += 1;
  };
  Object.values(doc.items || {}).forEach(entry => (entry.options || []).forEach(o => count(o.deal, o.store)));
  ['occasionally', 'interesting'].forEach(group => (doc[group] || []).forEach(entry => {
    ST.offersOf(entry).forEach(o => { if (o && o.kind) count(o, o.store); });
  }));
  return n;
}

const maybe = chromeBin ? test : test.skip;

maybe('the shopping page renders at 390px and 1100px with a meal picker', async () => {
  const server = await startServer();
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}/shopping/?week=2026-11-08`;
  try {
    for (const width of [390, 1100]) {
      const html = await dumpDom(url, width);
      assert.match(html, /<h1[^>]*>Shopping list<\/h1>/);
      assert.match(html, /id="mealFilter"/);
      assert.match(html, />All meals</);
      assert.match(html, /Tue dinner · pizza night/i);
      assert.match(html, /Occasionally/);
      assert.match(html, /You might be interested in/);
      assert.match(html, /Buy 2 for \$7/);
      assert.match(html, /BOGO 25% off meat sticks/);
      // Deal badges: Walmart rollbacks and price cuts drop off at the next store refresh,
      // so check that a badge renders whenever the store data has a deal running today,
      // instead of naming deals that expire.
      if (liveDealsToday() > 0) assert.match(html, /<span class="deal [a-z]+">/, width + 'px: a running deal should show a deal badge');
      assert.match(html, /s-target/);
      assert.match(html, /s-walmart/);
      assert.match(html, /class="store-chips"/);
      assert.match(html, /data-store="all"/);
      assert.match(html, /data-store="publix"/);
      assert.match(html, /Get it all at/);
      assert.doesNotMatch(html, /The shopping list could not be loaded/);
    }
  } finally {
    server.close();
  }
});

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
  '.webmanifest': 'application/manifest+json'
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

function dumpDom(url) {
  return new Promise((resolve, reject) => {
    const child = spawn(chromeBin, [
      '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--window-size=390,900', '--virtual-time-budget=12000', '--dump-dom', url
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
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

const maybe = chromeBin ? test : test.skip;

maybe('the price watcher renders on a phone-width window', async () => {
  const server = await startServer();
  const port = server.address().port;
  try {
    const recipes = JSON.parse(fs.readFileSync(path.join(root, 'recipes/data/recipes.json'), 'utf8'));
    const dinnerCount = recipes.recipes.filter(recipe => recipe.section !== 'weekday-mornings').length;
    const home = await dumpDom(`http://127.0.0.1:${port}/prices/`);
    assert.match(home, /<h1[^>]*>Price Watcher<\/h1>/);
    assert.match(home, /Price Watcher/);
    assert.match(home, new RegExp('0 of ' + dinnerCount + ' dinners have a full cost'));
    assert.match(home, new RegExp(dinnerCount + ' have a partial cost'));
    assert.match(home, /One snapshot so far/);
    const meal = await dumpDom(`http://127.0.0.1:${port}/prices/#meal/garlic-butter-salmon`);
    assert.match(meal, /Garlic butter salmon and asparagus/);
    assert.match(meal, /Partial/);
    assert.match(meal, /Missing prices/);
    assert.match(meal, /Package price, not scaled/);
    const item = await dumpDom(`http://127.0.0.1:${port}/prices/#item/ground-beef`);
    assert.match(item, /ground beef/);
    assert.match(item, /\$6\.57/);
    assert.match(item, /No earlier snapshot/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

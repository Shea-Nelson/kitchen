/* Copy only the public site into _site/ (or the folder given as the first argument).
   Tests, READMEs, scripts and the store scripts (shopping/append-prices.js, shopping/sync-store-dates.js) are not copied.
   Usage: node scripts/build-site.js [outDir] */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const outDir = path.resolve(process.argv[2] || path.join(root, '_site'));

// Everything that is published. Add a new site folder here, or it stays private.
const SITE = ['.nojekyll', 'index.html', 'manifest.webmanifest', 'icons', 'kitchen', 'planner', 'prices', 'recipes', 'review', 'shopping', 'tracker'];
// Files inside those folders that stay out of the published site.
const EXCLUDE_FILES = new Set(['kitchen/README.md', 'kitchen/REFERENCE.md', 'shopping/append-prices.js', 'shopping/sync-store-dates.js']);

function copy(rel) {
  const from = path.join(root, rel);
  const to = path.join(outDir, rel);
  const stat = fs.statSync(from);
  if (stat.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    fs.readdirSync(from).sort().forEach(function (name) { copy(path.posix.join(rel.split(path.sep).join('/'), name)); });
  } else if (!EXCLUDE_FILES.has(rel.split(path.sep).join('/'))) {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
}

if (outDir === root || root.startsWith(outDir + path.sep)) throw new Error('Refusing to write into the repo root');
fs.rmSync(outDir, { recursive: true, force: true });
SITE.forEach(copy);
console.log('Built ' + path.relative(process.cwd(), outDir) + ' (' + SITE.length + ' site entries)');

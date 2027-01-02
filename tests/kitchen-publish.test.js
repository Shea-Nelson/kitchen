const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');

function listFiles(dir, base) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(function (entry) {
    const rel = base ? base + '/' + entry.name : entry.name;
    return entry.isDirectory() ? listFiles(path.join(dir, entry.name), rel) : [rel];
  });
}

test('the published site holds the app and leaves out tests, READMEs, scripts and the store scripts', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'kitchen-site-'));
  try {
    execFileSync(process.execPath, [path.join(root, 'scripts/build-site.js'), out], { stdio: 'pipe' });
    const files = listFiles(out);
    ['index.html', 'manifest.webmanifest', '.nojekyll', 'kitchen/state.js', 'kitchen/deals.js', 'kitchen/hearth.css', 'planner/data/weeks.json',
      'recipes/data/recipes.json', 'shopping/data/stores.json', 'shopping/app.js', 'prices/index.html', 'review/index.html',
      'tracker/shea/index.html', 'tracker/nicole/index.html'].forEach(function (file) {
      assert.ok(files.includes(file), file + ' is published');
    });
    files.forEach(function (file) {
      assert.doesNotMatch(file, /^(tests|scripts|\.github|\.git)\//, file + ' stays out of the site');
      assert.doesNotMatch(file, /(^|\/)(README|REFERENCE)\.md$/i, file + ' stays out of the site');
      assert.notEqual(file, 'shopping/append-prices.js');
      assert.notEqual(file, 'shopping/sync-store-dates.js');
      assert.notEqual(file, 'recipes/data/schedule.json');
    });
    // Every local photo a recipe names ships with the site.
    const recipes = JSON.parse(fs.readFileSync(path.join(root, 'recipes/data/recipes.json'), 'utf8')).recipes;
    recipes.filter(function (recipe) { return recipe.photo; }).forEach(function (recipe) {
      assert.ok(files.includes('recipes/' + recipe.photo.src), recipe.photo.src + ' is published');
    });
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('recipe photos stay web sized', () => {
  const dir = path.join(root, 'recipes/assets/photos');
  fs.readdirSync(dir).filter(function (name) { return /\.(jpe?g|png|webp)$/i.test(name); }).forEach(function (name) {
    const size = fs.statSync(path.join(dir, name)).size;
    assert.ok(size <= 350 * 1024, name + ' is ' + Math.round(size / 1024) + ' KB; resize it to at most 1280 px and recompress');
  });
});

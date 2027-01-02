const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const TEXT_EXT = /\.(json|js|md|html|css|txt|webmanifest)$/i;
const SKIP_DIRS = new Set(['.git', 'node_modules', '_site']);
const SKIP_FILES = new Set(['tests/kitchen-privacy.test.js']);

function walk(dir, files) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
    if (SKIP_DIRS.has(entry.name)) return;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (TEXT_EXT.test(entry.name)) files.push(full);
  });
}

function repoText() {
  const files = [];
  walk(root, files);
  return files
    .filter(file => !SKIP_FILES.has(path.relative(root, file).split(path.sep).join('/')))
    .map(file => path.relative(root, file) + '\n' + fs.readFileSync(file, 'utf8'))
    .join('\n');
}

const sports = ['basketball', 'soccer', 'volleyball', 'football', 'baseball', 'softball', 'lacrosse'].join('|');
const medical = new RegExp('\\b(dentist|dental appointment|orthodontist|doctor(?:\'s)? appointment|medical appointment|urgent care|pediatrician)\\b', 'i');
const schoolTeam = new RegExp('\\b(?:boys|girls)\\s+(?:' + sports + ')\\b', 'i');
const schoolLevelTeam = /\b(?:MS|HS)\s+(?:boys|girls)\b/i;
const sportThenTime = new RegExp('\\b(?:' + sports + ')\\b[^\\n]{0,48}\\b\\d{1,2}(?::\\d{2})?\\s*(?:AM|PM)\\b', 'i');
const timeThenSport = new RegExp('\\b\\d{1,2}(?::\\d{2})?\\s*(?:AM|PM)\\b[^\\n]{0,48}\\b(?:' + sports + ')\\b', 'i');
const sportVenue = new RegExp('\\b(?:' + sports + ')\\b[^\\n]{0,48}\\b(?:away at|home vs)\\b', 'i');
const childGame = /\b[A-Z][a-z]+'s\s+\d{1,2}(?::\d{2})?\s*(?:AM|PM)\s+away\s+(?:basketball|soccer|volleyball|football)\s+game\b/;

test('repo text does not expose medical appointments or identifying school sports details', () => {
  const blob = repoText();
  assert.doesNotMatch(blob, medical);
  assert.doesNotMatch(blob, schoolTeam);
  assert.doesNotMatch(blob, schoolLevelTeam);
  assert.doesNotMatch(blob, sportThenTime);
  assert.doesNotMatch(blob, timeThenSport);
  assert.doesNotMatch(blob, sportVenue);
  assert.doesNotMatch(blob, childGame);
});

test('a skipped dinner stays generic', () => {
  const weeksDoc = JSON.parse(fs.readFileSync(path.join(root, 'planner/data/weeks.json'), 'utf8'));
  const listsDoc = JSON.parse(fs.readFileSync(path.join(root, 'shopping/data/lists.json'), 'utf8'));
  const week = weeksDoc.weeks.find(item => item.id === '2027-01-03');
  assert.ok(week);
  const day = week.days.find(item => item.date === '2027-01-07');
  assert.ok(day);
  assert.equal(day.recipeId, null);
  assert.match(day.title, /no dinner at home/i);
  assert.match(day.dinnerNote, /skipped dinner/i);
  assert.match(day.dinnerNote, /No dinner at home/);
  assert.doesNotMatch(day.title + '\n' + day.dinnerNote, medical);
  assert.doesNotMatch(day.title + '\n' + day.dinnerNote, schoolTeam);
  assert.doesNotMatch(day.title + '\n' + day.dinnerNote, sportThenTime);
  assert.doesNotMatch(JSON.stringify(week), medical);
  const list = listsDoc.weeks['2027-01-03'];
  assert.ok(list);
  assert.equal(list.dinnerShort['2027-01-07'], 'no dinner');
  assert.doesNotMatch(list.note, /away game/i);
});

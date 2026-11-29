const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const T = require('../tracker/log.js');

const root = path.join(__dirname, '..');

function item(overrides) {
  return Object.assign({
    time: 'morning',
    name: 'Placeholder toast',
    portion: '1 slice, placeholder',
    kcal: 100,
    protein: 3,
    fat: 1,
    carbs: 12,
    netCarbs: 10,
    basis: 'typical',
    status: 'eaten'
  }, overrides);
}

const ledger = {
  schema: 'kitchen.tracker',
  schemaVersion: 1,
  updated: 'placeholder clock',
  people: {
    shea: {
      days: [
        {
          date: '2026-01-04',
          completeness: 'full',
          items: [
            item({ name: 'Placeholder toast', kcal: 100, netCarbs: 10, carbs: 12 }),
            item({
              time: 'evening',
              name: 'Placeholder broth',
              portion: '1 cup, placeholder',
              kcal: 40,
              protein: 2,
              fat: 1,
              carbs: 4,
              netCarbs: 3,
              basis: 'label',
              photo: 'photos/placeholder-bowl.jpg'
            }),
            item({
              time: 'evening',
              name: 'Placeholder candy',
              portion: 'not confirmed, placeholder',
              kcal: 500,
              protein: 0,
              fat: 0,
              carbs: 80,
              netCarbs: 80,
              status: 'planned'
            })
          ],
          exercise: []
        },
        { date: '2026-01-05', completeness: 'none', items: [], exercise: [] },
        {
          date: '2026-01-06',
          completeness: 'partial',
          items: [item({ time: 'noon', name: 'Placeholder yogurt', kcal: 150, protein: 15, fat: 2, carbs: 8, netCarbs: 6, basis: 'label' })],
          exercise: []
        },
        {
          date: '2026-01-07',
          completeness: 'full',
          items: [item({ name: 'Placeholder noodles', kcal: 400, protein: 10, fat: 8, carbs: 60, netCarbs: 51 })],
          exercise: [
            { kind: 'walk', detail: 'Placeholder walk', durationMin: 30, kcal: 120, basis: 'placeholder estimate' },
            { kind: 'walk', detail: 'Placeholder stroll with no length', durationMin: null, kcal: null, basis: 'no burn written' }
          ],
          steps: 1000,
          stepsNote: 'placeholder count'
        },
        {
          date: '2026-01-08',
          completeness: 'most',
          items: [item({ name: 'Placeholder plate', kcal: 300, netCarbs: 30, carbs: 34, protein: 20, fat: 12 })]
        },
        {
          date: '2026-01-10',
          completeness: 'full',
          items: [item({ name: 'Placeholder eggs', kcal: 200, netCarbs: 2, carbs: 2, protein: 14, fat: 16 })],
          ketosis: { status: 'likely out', note: 'Placeholder note from the private log.' }
        }
      ]
    },
    nicole: {
      days: [{
        date: '2026-01-04',
        completeness: 'partial',
        items: [item({ name: 'Placeholder tea', kcal: 5, netCarbs: 1, carbs: 1, protein: 0, fat: 0 })]
      }]
    }
  }
};

function shea() {
  const parsed = T.parseLedger(ledger);
  assert.equal(parsed.ok, true, parsed.errors.join('; '));
  return parsed.log.people.shea.days;
}

test('a placeholder ledger parses and keeps Shea and Nicole apart', () => {
  const parsed = T.parseLedger(JSON.stringify(ledger));
  assert.equal(parsed.ok, true, parsed.errors.join('; '));
  assert.equal(parsed.log.people.nicole.days.length, 1);
  assert.equal(parsed.log.people.nicole.days[0].items[0].name, 'Placeholder tea');
  assert.equal(T.dayTotals(parsed.log.people.shea.days[0]).kcal, 140);
  assert.equal(T.photoNames(parsed.log).join(','), 'placeholder-bowl.jpg');
  const empty = T.parseLedger({ schema: 'kitchen.tracker', schemaVersion: 1, people: { shea: { days: [] } } });
  assert.equal(empty.ok, true, empty.errors.join('; '));
  assert.deepEqual(empty.log.people.nicole.days, []);
});

test('planned food is not counted, and a day with no food is not charted as zero', () => {
  const days = shea();
  const first = days[0];
  assert.equal(T.dayTotals(first).netCarbs, 13);
  assert.equal(T.dayTotals(first).kcal, 140);
  assert.equal(T.foodLogged(days[1]), false);
  const charted = T.chartDays(days, 'all').map(d => d.date);
  assert.deepEqual(charted, ['2026-01-04', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-10']);
  assert.deepEqual(T.chartDays(days, 'fuller').map(d => d.date), ['2026-01-04', '2026-01-07', '2026-01-08', '2026-01-10']);
  assert.equal(T.chartDays(parsedNicoleOnly(), 'all').some(d => d.items[0].name === 'Placeholder toast'), false);
});

function parsedNicoleOnly() {
  return T.parseLedger(ledger).log.people.nicole.days;
}

test('ketosis is an estimate from net carbs and how complete the day is', () => {
  const days = shea();
  assert.equal(T.ketosisEstimate(days[0]).status, 'likely in');
  assert.equal(T.ketosisEstimate(days[1]).status, 'not logged');
  const partial = T.ketosisEstimate(days[2]);
  assert.equal(partial.status, 'too incomplete');
  assert.match(partial.note, /Too incomplete/);
  assert.equal(T.ketosisEstimate(days[3]).status, 'likely out');
  const most = T.ketosisEstimate(days[4]);
  assert.equal(most.status, 'borderline');
  assert.match(most.note, /main meal/);
  const authored = T.resolvedKetosis(days[5]);
  assert.equal(authored.status, 'likely out');
  assert.equal(authored.source, 'log');
  assert.equal(authored.note, 'Placeholder note from the private log.');
  assert.equal(T.ketosisEstimate(dayWithNet(29, 'full')).status, 'likely in');
  assert.equal(T.ketosisEstimate(dayWithNet(30, 'full')).status, 'borderline');
  assert.equal(T.ketosisEstimate(dayWithNet(50, 'full')).status, 'borderline');
  assert.equal(T.ketosisEstimate(dayWithNet(51, 'full')).status, 'likely out');
  const highPartial = T.ketosisEstimate(dayWithNet(80, 'partial'));
  assert.equal(highPartial.status, 'too incomplete');
  assert.match(highPartial.note, /above the usual keto range/);
});

function dayWithNet(net, completeness) {
  return {
    date: '2026-01-12',
    completeness: completeness,
    items: [item({ name: 'Placeholder portion', netCarbs: net, carbs: net, kcal: 10 })],
    exercise: [],
    totals: null,
    ketosis: null
  };
}

test('exercise burn uses the written estimate and ignores steps', () => {
  const day = shea()[3];
  assert.equal(T.exerciseBurn(day), 120);
  assert.equal(day.steps, 1000);
});

test('the calorie frame keeps the 1,800 baseline on the chart', () => {
  const low = T.chartFrame([140, 150], T.BASELINE_KCAL);
  assert.equal(T.BASELINE_KCAL, 1800);
  assert.equal(low.baseline, 1800);
  assert.ok(low.ceiling >= 1800);
  assert.ok(low.ceiling >= 150);
  const high = T.chartFrame([1900], 1800);
  assert.ok(high.ceiling >= 1900);
  assert.equal(T.chartFrame([10], null).baseline, null);
});

test('weeks start on Sunday, matching the rest of the kitchen', () => {
  assert.equal(T.sundayOf('2026-01-06'), '2026-01-04');
  assert.deepEqual(T.weekDates('2026-01-04'), [
    '2026-01-04', '2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09', '2026-01-10'
  ]);
  assert.equal(T.dayLabel('2026-01-04'), 'Sun Jan 4');
  const cells = T.monthCells('2026-01');
  assert.equal(cells[0], null);
  assert.equal(cells[4], '2026-01-01');
  assert.equal(cells[cells.length - 1], '2026-01-31');
});

test('the log rejects web photos, embedded images, and anything that is not the tracker schema', () => {
  const web = T.parseLedger({
    schema: 'kitchen.tracker',
    schemaVersion: 1,
    people: { shea: { days: [{ date: '2026-01-04', completeness: 'full', items: [item({ photo: 'https://example.com/a.jpg' })] }] } }
  });
  assert.equal(web.ok, false);
  assert.match(web.errors.join(' '), /photo/);
  assert.equal(T.photoFileName('../secret.jpg'), null);
  assert.equal(T.photoFileName('/etc/passwd.jpg'), null);
  const embedded = T.parseLedger('{"schema":"kitchen.tracker","note":"data:image/png;base64,AAAA"}');
  assert.equal(embedded.ok, false);
  assert.match(embedded.errors[0], /embedded image/);
  const other = T.parseLedger({ schema: 'kitchen.weeks', schemaVersion: 1, weeks: [], people: {} });
  assert.equal(other.ok, false);
  const extra = T.parseLedger({
    schema: 'kitchen.tracker',
    schemaVersion: 1,
    people: { shea: { days: [] }, nicole: { days: [] }, guest: { days: [] } }
  });
  assert.equal(extra.ok, false);
  assert.match(extra.errors.join(' '), /shea and nicole/);
  const dup = T.parseLedger({
    schema: 'kitchen.tracker',
    schemaVersion: 1,
    people: {
      shea: {
        days: [
          { date: '2026-01-04', completeness: 'none', items: [] },
          { date: '2026-01-04', completeness: 'none', items: [] }
        ]
      }
    }
  });
  assert.equal(dup.ok, false);
  assert.match(dup.errors.join(' '), /two entries/);
});

test('the site ships no ledger, meal photo, or tracker data file', () => {
  const banned = [];
  function walk(dir) {
    fs.readdirSync(dir).forEach(name => {
      if (name === '.git' || name === 'node_modules') return;
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) { walk(full); return; }
      const rel = path.relative(root, full);
      if (/ledger\.json$/i.test(name)) banned.push(rel);
      if (rel.startsWith('tracker' + path.sep) && /\.(json|jpe?g|png|webp|gif|heic|heif)$/i.test(name)) banned.push(rel);
    });
  }
  walk(root);
  assert.deepEqual(banned, []);

  ['tracker/app.js', 'tracker/log.js'].forEach(file => {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    assert.doesNotMatch(src, /\bfetch\s*\(/);
    assert.doesNotMatch(src, /localStorage/);
    assert.doesNotMatch(src, /innerHTML/);
    assert.doesNotMatch(src, /XMLHttpRequest|sendBeacon|WebSocket/);
    assert.equal(src.includes('weeks.json'), false);
    assert.equal(src.includes('lists.json'), false);
  });
  const app = fs.readFileSync(path.join(root, 'tracker/app.js'), 'utf8');
  assert.match(app, /personSection\('shea'\)/);
  assert.match(app, /personSection\('nicole'\)/);
  assert.match(app, /BASELINE_KCAL/);
  assert.match(app, /showDirectoryPicker/);
});

test('tracker is in the kitchen nav and the private-log rules are written down', () => {
  ['planner/index.html', 'recipes/index.html', 'shopping/index.html', 'review/index.html'].forEach(file => {
    const html = fs.readFileSync(path.join(root, file), 'utf8');
    assert.match(html, /href="\.\.\/tracker\/"/, file);
  });
  const tracker = fs.readFileSync(path.join(root, 'tracker/index.html'), 'utf8');
  assert.match(tracker, /aria-current="page">Tracker/);
  assert.match(tracker, /hearth\.css/);
  const readme = fs.readFileSync(path.join(root, 'kitchen/README.md'), 'utf8');
  assert.match(readme, /ledger\.json/);
  assert.match(readme, /Do not add `ledger\.json`/);
  assert.match(readme, /not medical advice/);
});

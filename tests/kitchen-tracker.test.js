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
  assert.equal(T.exerciseDuration(day), 30);
  assert.equal(day.steps, 1000);
  assert.equal(T.exerciseBurn({ exercise: [{ durationMin: null, kcal: 50 }] }), null);
  assert.equal(T.exerciseDuration({ exercise: [{ durationMin: null, kcal: 50 }] }), null);
  assert.equal(T.exerciseBurn({ exercise: [{ durationMin: 20, kcal: null }] }), null);
  assert.equal(T.exerciseBurn({ exercise: [{ durationMin: 15, kcal: 0 }] }), 0);
});

function exerciseDay(date, rows) {
  return { date: date, exercise: rows, items: [], completeness: 'none' };
}

test('week and month exercise stats stay on one person and skip a missing burn', () => {
  const sheaDays = [
    exerciseDay('2026-01-04', []),
    exerciseDay('2026-01-06', [{ kind: 'walk', detail: 'Placeholder walk', durationMin: 20, kcal: null }]),
    exerciseDay('2026-01-07', [
      { kind: 'walk', detail: 'Placeholder walk', durationMin: 30, kcal: 120 },
      { kind: 'walk', detail: 'Placeholder stroll with no length', durationMin: null, kcal: null }
    ]),
    exerciseDay('2026-01-08', [{ kind: 'walk', detail: 'Placeholder walk', durationMin: 40, kcal: 80 }]),
    exerciseDay('2026-01-09', [{ kind: 'walk', detail: 'Placeholder note', durationMin: null, kcal: 50 }])
  ];
  const nicoleDays = [
    exerciseDay('2026-01-07', [{ kind: 'walk', detail: 'Placeholder walk', durationMin: 10, kcal: 999 }])
  ];
  const week = T.exerciseSummary(sheaDays);
  assert.equal(week.loggedDays, 4);
  assert.equal(week.duration.sum, 90);
  assert.equal(week.duration.days, 3);
  assert.equal(week.duration.average, 30);
  assert.equal(week.duration.median, 30);
  assert.equal(week.duration.highest.value, 40);
  assert.deepEqual(week.duration.highest.dates, ['2026-01-08']);
  assert.equal(week.duration.lowest.value, 20);
  assert.deepEqual(week.duration.lowest.dates, ['2026-01-06']);
  assert.equal(week.burn.days, 2);
  assert.equal(week.burn.sum, 200);
  assert.equal(week.burn.average, 100);
  assert.equal(week.burn.median, 100);
  assert.equal(week.burn.highest.value, 120);
  assert.deepEqual(week.burn.highest.dates, ['2026-01-07']);
  assert.equal(week.burn.lowest.value, 80);
  assert.deepEqual(week.burn.lowest.dates, ['2026-01-08']);
  const nicole = T.exerciseSummary(nicoleDays);
  assert.equal(nicole.loggedDays, 1);
  assert.equal(nicole.burn.sum, 999);
  assert.equal(week.burn.sum, 200);
  const tied = T.exerciseSummary([
    exerciseDay('2026-01-04', [{ durationMin: 40, kcal: 10 }]),
    exerciseDay('2026-01-06', [{ durationMin: 40, kcal: 30 }]),
    exerciseDay('2026-01-05', [{ durationMin: 10, kcal: 20 }])
  ]);
  assert.deepEqual(tied.duration.highest.dates, ['2026-01-04', '2026-01-06']);
  assert.equal(tied.burn.median, 20);
  const even = T.exerciseSummary([
    exerciseDay('2026-01-04', [{ durationMin: 20, kcal: 80 }]),
    exerciseDay('2026-01-05', [{ durationMin: 40, kcal: 120 }])
  ]);
  assert.equal(even.duration.median, 30);
  assert.equal(even.burn.median, 100);
  const sameDay = T.exerciseSummary([
    exerciseDay('2026-01-04', [
      { durationMin: 10, kcal: 40 },
      { durationMin: 20, kcal: null }
    ])
  ]);
  assert.equal(sameDay.loggedDays, 1);
  assert.equal(sameDay.duration.sum, 30);
  assert.equal(sameDay.burn.sum, 40);
  assert.deepEqual(sameDay.duration.highest.dates, ['2026-01-04']);
  const empty = T.exerciseSummary([]);
  assert.equal(empty.loggedDays, 0);
  assert.equal(empty.duration.sum, null);
  assert.equal(empty.burn.average, null);
  assert.equal(empty.burn.highest, null);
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
  assert.match(app, /personSection\(who\)/);
  assert.doesNotMatch(app, /personSection\('shea'\)/);
  assert.doesNotMatch(app, /personSection\('nicole'\)/);
  assert.match(app, /state\.log\.people\[id\]\.days/);
  assert.match(app, /exercisePeriod\(days, 'week'/);
  assert.match(app, /exercisePeriod\(days, 'month'/);
  assert.match(app, /exerciseSummary\(/);
  assert.match(app, /Days with no exercise logged are left out/);
  assert.match(app, /not counted as zero/);
  assert.match(app, /Exercise logged on this day only/);
  assert.doesNotMatch(app, /exerciseSection\(/);
  assert.match(app, /BASELINE_KCAL/);
  assert.match(app, /showDirectoryPicker/);
  ['tracker/index.html', 'tracker/shea/index.html', 'tracker/nicole/index.html'].forEach(file => {
    const html = fs.readFileSync(path.join(root, file), 'utf8');
    assert.doesNotMatch(html, /\bfetch\s*\(/);
    assert.equal(html.includes('weeks.json'), false);
    assert.equal(html.includes('lists.json'), false);
  });
});

test('tracker is in the kitchen nav and the private-log rules are written down', () => {
  ['planner/index.html', 'recipes/index.html', 'shopping/index.html', 'review/index.html'].forEach(file => {
    const html = fs.readFileSync(path.join(root, file), 'utf8');
    assert.match(html, /href="\.\.\/tracker\/"/, file);
  });
  const tracker = fs.readFileSync(path.join(root, 'tracker/index.html'), 'utf8');
  assert.match(tracker, /aria-current="page">Tracker/);
  assert.match(tracker, /hearth\.css/);
  assert.match(tracker, /href="shea\/"/);
  assert.match(tracker, /href="nicole\/"/);
  const sheaPage = fs.readFileSync(path.join(root, 'tracker/shea/index.html'), 'utf8');
  const nicolePage = fs.readFileSync(path.join(root, 'tracker/nicole/index.html'), 'utf8');
  assert.match(sheaPage, /<body class="page-tracker" data-person="shea">/);
  assert.match(nicolePage, /<body class="page-tracker" data-person="nicole">/);
  assert.match(sheaPage, /href="\.\.\/nicole\/"/);
  assert.match(nicolePage, /href="\.\.\/shea\/"/);
  ['tracker/shea/index.html', 'tracker/nicole/index.html'].forEach(file => {
    const html = fs.readFileSync(path.join(root, file), 'utf8');
    assert.match(html, /hearth\.css/);
    assert.match(html, /href="\.\.\/\.\.\/planner\/"/);
    assert.match(html, /href="\.\.\/\.\.\/recipes\/"/);
    assert.match(html, /href="\.\.\/\.\.\/shopping\/"/);
    assert.match(html, /aria-current="page">Tracker/);
    assert.match(html, /src="\.\.\/app\.js"/);
    assert.match(html, /src="\.\.\/log\.js"/);
  });
  const readme = fs.readFileSync(path.join(root, 'kitchen/README.md'), 'utf8');
  const reference = fs.readFileSync(path.join(root, 'kitchen/REFERENCE.md'), 'utf8');
  assert.match(readme, /Do not add `ledger\.json`/);
  assert.match(readme, /REFERENCE\.md#food-and-exercise-tracker/);
  assert.match(reference, /ledger\.json/);
  assert.match(reference, /Do not add `ledger\.json`/);
  assert.match(reference, /not medical advice/);
  assert.match(reference, /\/tracker\/shea\//);
  assert.match(reference, /\/tracker\/nicole\//);
});

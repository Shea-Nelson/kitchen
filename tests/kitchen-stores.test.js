const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const ST = require('../shopping/stores.js');
const S = require('../shopping/list.js');
const read = f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const doc = read('shopping/data/stores.json');
const listDoc = read('shopping/data/lists.json');
const weeksDoc = read('planner/data/weeks.json');
const recipesDoc = read('recipes/data/recipes.json');
const catalog = {};
recipesDoc.recipes.forEach(r => { catalog[r.id] = r; });
const iso = /^\d{4}-\d{2}-\d{2}$/;

test('stores.json declares its schema and the stores it uses', () => {
  assert.equal(doc.schema, 'kitchen.stores');
  assert.ok(iso.test(doc.asOf));
  assert.ok(doc.stores[doc.defaultStore]);
  assert.ok(doc.walkOrder.publix.length > 5);
});

test('every item has at most ten options with unique ids, a real default, and no invented numbers', () => {
  const seen = new Set();
  Object.entries(doc.items).forEach(([key, e]) => {
    assert.ok(e.options.length >= 1 && e.options.length <= 10, key + ' option count');
    const ids = new Set();
    e.options.forEach(o => {
      assert.ok(o.id && !ids.has(o.id), key + ' duplicate option id ' + o.id);
      ids.add(o.id);
      assert.ok(o.name, key + ' option has a name');
      if (o.store) assert.ok(doc.stores[o.store], key + ' unknown store ' + o.store);
      if (o.price !== undefined && o.price !== null) assert.ok(typeof o.price === 'number' && o.price > 0, key + ' price');
      if (o.aisle) assert.equal(o.store, 'publix', key + ' only Publix options carry an aisle');
      if (o.deal) {
        assert.ok(['bogo', 'sale', 'multi'].includes(o.deal.kind), key + ' deal kind');
        ['from', 'to'].forEach(f => { if (o.deal[f]) assert.ok(iso.test(o.deal[f]), key + ' deal ' + f); });
        if (o.deal.from && o.deal.to) assert.ok(o.deal.from <= o.deal.to, key + ' deal window');
      }
    });
    if (e.default) assert.ok(ids.has(e.default), key + ' default id exists');
    seen.add(key);
  });
  assert.equal(doc.items['chicken-thighs'].default, null, 'no default is invented for chicken thighs');
});

test('every key on the planned weeks has an entry, or falls back to "Not looked up yet"', () => {
  weeksDoc.weeks.forEach(week => {
    const list = S.buildList(week, catalog, listDoc);
    list.sections.forEach(sec => sec.items.forEach(item => {
      const info = ST.describe(doc, ST.emptyPicks(), doc.asOf, item.key, sec.id);
      assert.ok(info.loc.group, week.id + ' ' + item.key + ' has a group');
      if (!info.entry) assert.ok(!info.loc.sure, item.key + ' with no entry must not claim an aisle');
    }));
  });
});

test('Occasionally lists resolve to catalog entries, favorites first, with the family preferences present', () => {
  const keys = new Set(doc.occasionally.map(o => o.key));
  doc.occasionally.forEach(o => assert.ok(ST.entryOf(doc, o.key), o.key + ' has store data'));
  assert.ok(doc.occasionally.filter(o => o.group === 'favorites').length >= 10);
  assert.ok(doc.occasionally.some(o => /paper-?(plates|towels)|toilet|straw/.test(o.key)));
});

test('a Publix aisle splits into group and category and walks in order', () => {
  const opt = { store: 'publix', aisle: 'Aisle 16 - Yogurt' };
  const loc = ST.locate(doc, opt, 'dairy');
  assert.equal(loc.group, 'Aisle 16');
  assert.equal(loc.cat, 'Yogurt');
  assert.ok(loc.sure);
  const a1 = ST.locate(doc, { store: 'publix', aisle: 'Aisle 1 - Drinks' }, 'pantry');
  assert.ok(a1.rank < loc.rank, 'Aisle 1 comes before Aisle 16');
  const none = ST.locate(doc, null, 'pantry');
  assert.equal(none.group, ST.NOT_LOOKED_UP);
  assert.ok(!none.sure);
});

test('deal windows: live, ended, upcoming, and stale undated deals', () => {
  const d = { kind: 'bogo', from: '2026-12-03', to: '2026-12-09' };
  assert.equal(ST.dealState(d, '2026-12-07', '2026-12-07'), 'live');
  assert.equal(ST.dealState(d, '2026-12-10', '2026-12-07'), 'ended');
  assert.equal(ST.dealState(d, '2026-12-01', '2026-12-07'), 'upcoming');
  assert.equal(ST.liveDeal(d, '2026-12-10', '2026-12-07'), null);
  const undated = { kind: 'sale' };
  assert.equal(ST.dealState(undated, '2026-12-08', '2026-12-07'), 'undated');
  assert.equal(ST.dealState(undated, '2027-01-15', '2026-12-07'), 'ended');
  assert.equal(ST.dealState(null, '2026-12-07', '2026-12-07'), null);
});

test('a remembered pick wins over the default, and a stale pick id falls back', () => {
  const key = Object.keys(doc.items).find(k => doc.items[k].options.length > 2);
  const e = doc.items[key];
  const other = e.options[e.options.length - 1];
  const picks = ST.readPicks(JSON.stringify({ schema: ST.PICKS_SCHEMA, schemaVersion: 1, picks: { [key]: other.id } }));
  assert.equal(ST.chosenOption(e, picks, key).id, other.id);
  const stale = ST.readPicks(JSON.stringify({ schema: ST.PICKS_SCHEMA, schemaVersion: 1, picks: { [key]: 'gone-id' } }));
  assert.equal(ST.chosenOption(e, stale, key).id, ST.defaultOption(e).id);
  assert.deepEqual(ST.readPicks('{not json').picks, {});
  assert.deepEqual(ST.readPicks(JSON.stringify({ schema: 'other', picks: { a: 'b' } })).picks, {});
});

test('rows group by store location in walking order, with unknowns and hand-added items last', () => {
  const rows = [
    { kind: 'item', name: 'B', info: { loc: { group: 'Aisle 16', cat: 'Yogurt', rank: 16, store: 'publix', sure: true } } },
    { kind: 'item', name: 'A', info: { loc: { group: 'Aisle 1', cat: 'Drinks', rank: 1, store: 'publix', sure: true } } },
    { kind: 'item', name: 'C', info: { loc: { group: ST.NOT_LOOKED_UP, cat: '', rank: 5000, store: null, sure: false } } },
    { kind: 'manual', name: 'D', info: { loc: { group: ST.NOT_LOOKED_UP, cat: '', rank: 5000, store: null, sure: false } } }
  ];
  const titles = ST.groupByLocation(doc, rows).map(g => g.title);
  assert.deepEqual(titles, ['Aisle 1', 'Aisle 16', ST.NOT_LOOKED_UP, 'Added by hand']);
});

test('the shopping store keeps the Occasionally picks and drops junk', () => {
  const raw = JSON.stringify({ schema: S.SCHEMA, schemaVersion: 1, weeks: { '2026-12-06': { checked: {}, added: [], occ: ['quest', 'quest', 7, 'x'.repeat(200)] } }, prefs: { hideChecked: false, sortBy: 'department' } });
  const out = S.readStore(raw);
  assert.deepEqual(out.weeks['2026-12-06'].occ, ['quest']);
  assert.equal(out.prefs.sortBy, 'department');
  assert.deepEqual(S.readStore(null).weeks, {});
});


test('every catalog item, Occasionally card, and suggestion has a real category', () => {
  const sectionIds = new Set(listDoc.sections.map(s => s.id));
  assert.equal(sectionIds.has('other'), false);
  Object.entries(doc.items).forEach(([key, entry]) => {
    assert.ok(sectionIds.has(entry.dept), key + ' dept ' + entry.dept);
  });
  doc.occasionally.forEach(o => {
    assert.ok(sectionIds.has(doc.items[o.key].dept), o.key + ' Occasionally has no category');
  });
  doc.interesting.forEach(d => {
    assert.ok(sectionIds.has(d.dept), d.name + ' suggestion dept ' + d.dept);
  });
});

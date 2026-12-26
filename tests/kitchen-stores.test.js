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

test('top-level asOf and about stay in sync with the latest store refresh', () => {
  const latest = ST.latestStoreAsOf(doc);
  assert.ok(iso.test(latest));
  assert.equal(doc.asOf, latest);
  assert.equal(doc.about, ST.storesAbout(doc));
  assert.match(doc.about, /File last checked /);
  Object.keys(doc.stores).forEach(id => {
    assert.ok(iso.test(doc.stores[id].asOf), id + ' asOf');
    assert.ok(doc.asOf >= doc.stores[id].asOf, 'top-level asOf is at least ' + id);
  });
  assert.ok(doc.stores.publix.asOf >= '2026-12-24');
  assert.ok(doc.asOf >= '2026-12-24');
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
        assert.ok(['bogo', 'sale', 'multi', 'rollback', 'pricecut', 'deal'].includes(o.deal.kind), key + ' deal kind');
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
    const offers = ST.offersOf(d);
    assert.ok(offers.length, d.name + ' has at least one offer');
    offers.forEach((o, i) => {
      assert.ok(doc.stores[o.store], d.name + ' offer ' + i + ' unknown store ' + o.store);
      assert.ok(['bogo', 'sale', 'multi', 'rollback', 'pricecut', 'deal'].includes(o.kind), d.name + ' offer kind');
      ['from', 'to'].forEach(f => { if (o[f]) assert.ok(iso.test(o[f]), d.name + ' offer ' + f); });
      if (typeof o.price === 'number') assert.ok(o.price > 0, d.name + ' offer price');
      if (typeof o.was === 'number') assert.ok(o.was > 0, d.name + ' offer was');
    });
  });
});

test('dealLabel names a Rollback, Price cut, or Deal and the was-price', () => {
  assert.equal(ST.dealLabel({ kind: 'rollback', was: 7.47 }), 'Rollback, was $7.47');
  assert.equal(ST.dealLabel({ kind: 'rollback', text: 'Rollback, was $7.47' }), 'Rollback, was $7.47');
  assert.equal(ST.dealLabel({ kind: 'rollback', text: 'Rollback' }), 'Rollback');
  assert.equal(ST.dealLabel({ kind: 'pricecut', was: 8.94 }), 'Price cut, was $8.94');
  assert.equal(ST.dealLabel({ kind: 'pricecut', text: 'Price cut, was $8.94' }), 'Price cut, was $8.94');
  assert.equal(ST.dealLabel({ kind: 'deal', was: 20.99 }), 'Deal, was $20.99');
});

test('next refresh after a Monday lookup is Thursday for Publix and Sunday for Target and Walmart', () => {
  assert.equal(ST.nextRefreshDate(doc, 'publix', '2026-12-07'), '2026-12-10');
  assert.equal(ST.nextRefreshDate(doc, 'target', '2026-12-07'), '2026-12-13');
  assert.equal(ST.nextRefreshDate(doc, 'walmart', '2026-12-07'), '2026-12-13');
  assert.equal(ST.nextRefreshDate(doc, 'publix', '2026-12-10'), '2026-12-17');
});

test('interesting cards list live offers from every store and expire undated deals at the next refresh', () => {
  const mini = {
    asOf: '2026-12-07',
    stores: {
      publix: { name: 'Publix', asOf: '2026-12-07' },
      target: { name: 'Target', asOf: '2026-12-07' },
      walmart: { name: 'Walmart pickup', asOf: '2026-12-07' }
    },
    refresh: doc.refresh,
    interesting: [
      {
        name: 'Same snack', why: 'x', dept: 'snacks', keys: ['snack'],
        offers: [
          { store: 'publix', kind: 'bogo', text: 'BOGO', from: '2026-12-03', to: '2026-12-09' },
          { store: 'target', kind: 'sale', text: 'Sale, was $5', price: 4.79, was: 5 }
        ]
      },
      {
        name: 'Beef rollback', why: 'x', dept: 'meat', keys: ['ground-beef'],
        offers: [{ store: 'walmart', kind: 'rollback', text: 'Rollback, was $7.47', price: 6.57, was: 7.47 }]
      },
      { name: 'Old Publix', why: 'x', kind: 'bogo', store: 'publix', from: '2026-11-01', to: '2026-11-07', dept: 'pantry' },
      { name: 'Alert only', why: 'x', kind: 'bogo', store: 'publix', from: '2026-12-03', to: '2026-12-09', dept: 'pantry', alertOnly: true, keys: ['pickles'] }
    ]
  };
  const cards = ST.interestingFor(mini, new Set(), '2026-12-07');
  assert.equal(cards.length, 2);
  const snack = cards.find(c => c.name === 'Same snack');
  assert.deepEqual(snack.stores, ['publix', 'target']);
  assert.equal(snack.offers.length, 2);
  const beef = cards.find(c => c.name === 'Beef rollback');
  assert.equal(ST.dealLabel(beef.offers[0]), 'Rollback, was $7.47');
  assert.equal(ST.interestingFor(mini, new Set(['ground-beef']), '2026-12-07').length, 1);
  const later = ST.interestingFor(mini, new Set(), '2026-12-10');
  assert.deepEqual(later.find(c => c.name === 'Same snack').stores, ['target']);
  assert.ok(ST.interestingFor(mini, new Set(), '2026-12-12').some(c => c.name === 'Same snack'));
  assert.equal(ST.interestingFor(mini, new Set(), '2026-12-13').some(c => c.name === 'Same snack'), false);
  assert.ok(ST.interestingFor(mini, new Set(), '2026-12-12').some(c => c.name === 'Beef rollback'));
  assert.equal(ST.interestingFor(mini, new Set(), '2026-12-13').some(c => c.name === 'Beef rollback'), false);
});

function priceDoc(entry) {
  return {
    asOf: '2026-12-07',
    defaultStore: 'publix',
    stores: {
      publix: { name: 'Publix', asOf: '2026-12-07' },
      walmart: { name: 'Walmart pickup', asOf: '2026-12-07' },
      target: { name: 'Target', asOf: '2026-12-07' }
    },
    refresh: doc.refresh,
    items: { item: entry }
  };
}

test('the cheapest comparable store becomes the default, and a week pick wins', () => {
  const entry = {
    default: 'p',
    options: [
      { id: 'p', store: 'publix', name: 'Acme Cola', size: '8oz', price: 5, aisle: 'Aisle 1 - Drinks' },
      { id: 'w', store: 'walmart', name: 'Acme Cola', size: '8oz', price: 3 },
      { id: 't', store: 'target', name: 'Acme Cola', size: '8oz', price: 4 }
    ]
  };
  const priced = priceDoc(entry);
  const choice = ST.priceChoice(entry, '2026-12-07', priced);
  assert.equal(choice.byPrice, true);
  assert.equal(choice.basis, 'oz');
  assert.equal(choice.option.id, 'w');
  assert.equal(ST.chosenOption(entry, ST.emptyPicks(), 'item', '2026-12-07', priced).id, 'w');
  const shown = ST.describe(priced, ST.emptyPicks(), '2026-12-07', 'item', 'pantry');
  assert.equal(shown.option.store, 'walmart');
  assert.equal(shown.byPrice, true);
  assert.equal(shown.overridden, false);

  const picks = ST.readPicks(JSON.stringify({ schema: ST.PICKS_SCHEMA, schemaVersion: 1, picks: { item: 'p' } }));
  const held = ST.describe(priced, picks, '2026-12-07', 'item', 'pantry');
  assert.equal(held.option.id, 'p');
  assert.equal(held.option.aisle, 'Aisle 1 - Drinks');
  assert.equal(held.overridden, true);
  assert.equal(ST.chosenOption(entry, { picks: { item: 'gone' } }, 'item', '2026-12-07', priced).id, 'w');
});

test('a cheaper store is used only when it is the same brand', () => {
  assert.equal(ST.sameBrand({ name: 'Philadelphia Original Cream Cheese' }, { name: 'philadelphia cream cheese' }), true);
  assert.equal(ST.sameBrand({ name: "Rao's Homemade Marinara" }, { name: 'RAOS Homemade Marinara Sauce' }), true);
  assert.equal(ST.sameBrand({ name: 'Applegate Naturals Hickory Bacon' }, { name: 'Applegate No Sugar Beef Bacon' }), true);
  assert.equal(ST.sameBrand({ name: 'Good & Gather Almond Flour' }, { name: 'Good Foods Almond Flour' }), false);
  assert.equal(ST.sameBrand({ name: 'Great Value Heavy Cream' }, { name: 'Great Lakes Heavy Cream' }), false);
  assert.equal(ST.sameBrand({ name: 'Vital Farms Pasture Raised Eggs' }, { name: 'Vital Pursuit Eggs' }), false);
  assert.equal(ST.sameBrand({ name: 'Applegate Naturals Bacon' }, { name: 'Marketside Uncured Bacon' }), false);

  const bacon = {
    default: 'p',
    options: [
      { id: 'p', store: 'publix', name: 'Applegate Naturals Hickory Bacon', size: '8oz', price: 6 },
      { id: 'w', store: 'walmart', name: 'Applegate Natural No Sugar Bacon', size: '8oz', price: 4 },
      { id: 'm', store: 'walmart', name: 'Marketside Uncured Thick Cut Bacon', size: '12oz', price: 3 },
      { id: 'g', store: 'target', name: 'Good & Gather Bacon', size: '8oz', price: 2 },
      { id: 'gv', store: 'walmart', name: 'Great Value Bacon', size: '8oz', price: 1 }
    ]
  };
  const baconChoice = ST.priceChoice(bacon, '2026-12-07', priceDoc(bacon));
  assert.equal(baconChoice.byPrice, true);
  assert.equal(baconChoice.option.id, 'w');

  const philly = {
    default: 'p',
    options: [
      { id: 'p', store: 'publix', name: 'Philadelphia Original Cream Cheese', size: '8oz', price: 4 },
      { id: 't', store: 'target', name: 'Philadelphia Cream Cheese', size: '8oz', price: 2.5 },
      { id: 'g', store: 'target', name: 'Good & Gather Plain Block Cream Cheese', size: '8oz', price: 1.69 }
    ]
  };
  assert.equal(ST.priceChoice(philly, '2026-12-07', priceDoc(philly)).option.id, 't');

  const onlyStoreBrand = {
    default: 'p',
    options: [
      { id: 'p', store: 'publix', name: 'Applegate Naturals Bacon', size: '8oz', price: 6 },
      { id: 'm', store: 'walmart', name: 'Marketside Uncured Bacon', size: '8oz', price: 3 }
    ]
  };
  const stayed = ST.priceChoice(onlyStoreBrand, '2026-12-07', priceDoc(onlyStoreBrand));
  assert.equal(stayed.byPrice, false);
  assert.equal(stayed.option.id, 'p');
});

test('one store, no prices, or a single priced store stay on the family default', () => {
  const sameStore = {
    default: 'family',
    options: [
      { id: 'family', store: 'publix', size: '8oz', price: 5 },
      { id: 'cheap', store: 'publix', size: '8oz', price: 2 }
    ]
  };
  assert.equal(ST.priceChoice(sameStore, '2026-12-07', priceDoc(sameStore)).option.id, 'family');

  const bare = {
    default: 'p',
    options: [
      { id: 'p', store: 'publix', size: '8oz' },
      { id: 'w', store: 'walmart', size: '8oz' }
    ]
  };
  const bareChoice = ST.priceChoice(bare, '2026-12-07', priceDoc(bare));
  assert.equal(bareChoice.byPrice, false);
  assert.equal(bareChoice.option.id, 'p');

  const onePrice = {
    default: 'p',
    options: [
      { id: 'p', store: 'publix', size: '8oz' },
      { id: 'w', store: 'walmart', size: '8oz', price: 1 }
    ]
  };
  assert.equal(ST.priceChoice(onePrice, '2026-12-07', priceDoc(onePrice)).option.id, 'p');
});

test('different package sizes compare per unit, and a tie keeps the family option', () => {
  const sized = {
    default: 'small',
    options: [
      { id: 'small', store: 'publix', name: 'Acme', size: '8oz', price: 5 },
      { id: 'big', store: 'walmart', name: 'Acme', size: '16oz', price: 9 }
    ]
  };
  assert.equal(ST.priceChoice(sized, '2026-12-07', priceDoc(sized)).option.id, 'big');

  const tie = {
    default: 't',
    options: [
      { id: 'p', store: 'publix', name: 'Acme', size: '8oz', price: 4 },
      { id: 'w', store: 'walmart', name: 'Acme', size: '8oz', price: 4 },
      { id: 't', store: 'target', name: 'Acme', size: '8oz', price: 4 }
    ]
  };
  assert.equal(ST.priceChoice(tie, '2026-12-07', priceDoc(tie)).option.id, 't');

  const tieStore = {
    default: null,
    options: [
      { id: 'w', store: 'walmart', size: '8oz', price: 4 },
      { id: 'p', store: 'publix', size: '8oz', price: 4 }
    ]
  };
  const noBrand = ST.priceChoice(tieStore, '2026-12-07', priceDoc(tieStore));
  assert.equal(noBrand.byPrice, false);
  assert.equal(noBrand.option, null);

  const ranges = {
    default: null,
    options: [
      { id: 'w', store: 'walmart', size: '0.7-2.3lb', price: 8.78 },
      { id: 't', store: 'target', size: 'per lb', price: 3.99 }
    ]
  };
  const rangeChoice = ST.priceChoice(ranges, '2026-12-07', priceDoc(ranges));
  assert.equal(rangeChoice.byPrice, false);
  assert.equal(rangeChoice.option, null);

  const counted = {
    default: 'p',
    options: [
      { id: 'p', store: 'publix', name: 'Chomps', size: '8ct' },
      { id: 'w8', store: 'walmart', name: 'Chomps', size: '8ct', price: 18 },
      { id: 't8', store: 'target', name: 'Chomps', size: '8ct', price: 19 },
      { id: 't1', store: 'target', name: 'Chomps', size: '1oz', price: 1.5 }
    ]
  };
  const countedChoice = ST.priceChoice(counted, '2026-12-07', priceDoc(counted));
  assert.equal(countedChoice.basis, 'count');
  assert.equal(countedChoice.option.id, 'w8');

  const samePack = {
    default: 'one',
    options: [
      { id: 'one', store: 'walmart', name: 'Marketside Beef', size: '1lb', price: 6.57 },
      { id: 'three', store: 'walmart', name: 'Marketside Beef', size: '3lb', price: 17.84 },
      { id: 't', store: 'target', name: 'Marketside Beef', size: '1lb', price: 7.69 }
    ]
  };
  assert.equal(ST.priceChoice(samePack, '2026-12-07', priceDoc(samePack)).option.id, 'one');
  const biggerWins = {
    default: 'one',
    options: [
      { id: 'one', store: 'walmart', name: 'Marketside Beef', size: '1lb', price: 8 },
      { id: 'three', store: 'walmart', name: 'Marketside Beef', size: '3lb', price: 17.84 },
      { id: 't', store: 'target', name: 'Marketside Beef', size: '1lb', price: 7.69 }
    ]
  };
  assert.equal(ST.priceChoice(biggerWins, '2026-12-07', priceDoc(biggerWins)).option.id, 'three');
});

test('a live BOGO, percent-off BOGO, multi-buy, or rollback changes the price that is compared', () => {
  const bogo = {
    default: 'p',
    options: [
      { id: 'p', store: 'publix', name: 'Acme', size: '10oz', price: 6, deal: { kind: 'bogo', text: 'BOGO', from: '2026-12-03', to: '2026-12-09' } },
      { id: 't', store: 'target', name: 'Acme', size: '10oz', price: 4 }
    ]
  };
  assert.equal(ST.priceChoice(bogo, '2026-12-07', priceDoc(bogo)).option.id, 'p');
  assert.equal(ST.priceChoice(bogo, '2026-12-10', priceDoc(bogo)).option.id, 't');

  const percent = {
    default: 't',
    options: [
      { id: 't', store: 'target', name: 'Acme', size: '1oz', price: 4, deal: { kind: 'bogo', text: 'BOGO 25% off meat sticks' } },
      { id: 'w', store: 'walmart', name: 'Acme', size: '1oz', price: 3.6 }
    ]
  };
  assert.equal(ST.priceChoice(percent, '2026-12-07', priceDoc(percent)).option.id, 't');
  percent.options[1].price = 3.4;
  assert.equal(ST.priceChoice(percent, '2026-12-07', priceDoc(percent)).option.id, 'w');

  const multi = {
    default: 'p',
    options: [
      { id: 'p', store: 'publix', name: 'Acme', size: '8oz', price: 8, deal: { kind: 'multi', text: '2 for $9.00 (save $5.58)', from: '2026-12-03', to: '2026-12-09' } },
      { id: 't', store: 'target', name: 'Acme', size: '8oz', price: 6.99 }
    ]
  };
  assert.equal(ST.priceChoice(multi, '2026-12-07', priceDoc(multi)).option.id, 'p');
  assert.equal(ST.priceChoice(multi, '2026-12-10', priceDoc(multi)).option.id, 't');

  const rollback = {
    default: 'p',
    options: [
      { id: 'p', store: 'publix', name: 'Acme', size: '1lb', price: 7 },
      { id: 'w', store: 'walmart', name: 'Acme', size: '1lb', price: 6.57, deal: { kind: 'rollback', text: 'Rollback, was $7.47', was: 7.47 } }
    ]
  };
  assert.equal(ST.priceChoice(rollback, '2026-12-07', priceDoc(rollback)).option.id, 'w');
});

test('a store pick stays on its meal-plan week and the next week uses the cheapest store', () => {
  const entry = {
    default: 'p',
    options: [
      { id: 'p', store: 'publix', name: 'Starbucks Creamer', size: '28oz', price: 6.49, deal: { kind: 'bogo', text: 'BOGO', from: '2026-12-03', to: '2026-12-09' } },
      { id: 't', store: 'target', name: 'Starbucks Creamer', size: '28oz', price: 4.99 },
      { id: 'w', store: 'walmart', name: 'Starbucks Creamer', size: '32oz', price: 3.94 }
    ]
  };
  const priced = priceDoc(entry);
  const thisWeek = { id: '2026-12-06', startsOn: '2026-12-06', endsOn: '2026-12-12' };
  const nextWeek = { id: '2026-12-13', startsOn: '2026-12-13', endsOn: '2026-12-19' };
  assert.equal(ST.shoppingDate(thisWeek, '2026-12-07'), '2026-12-07');
  assert.equal(ST.shoppingDate(thisWeek, '2026-12-05'), '2026-12-06');
  assert.equal(ST.shoppingDate(thisWeek, '2026-12-13'), '2026-12-12');
  assert.equal(ST.shoppingDate(nextWeek, '2026-12-07'), '2026-12-13');
  assert.equal(ST.shoppingDate(null, '2026-12-07'), '2026-12-07');

  assert.equal(ST.chosenOption(entry, { picks: {} }, 'item', ST.shoppingDate(thisWeek, '2026-12-07'), priced).id, 'p');
  const saved = S.readStore(JSON.stringify({
    schema: S.SCHEMA,
    schemaVersion: 1,
    weeks: {
      '2026-12-06': { checked: {}, added: [], occ: [], picks: { item: 't', junk: 4, bad: 'x'.repeat(200) } },
      '2026-12-13': { checked: {}, added: [], occ: [] }
    }
  }));
  assert.deepEqual(saved.weeks['2026-12-06'].picks, { item: 't' });
  assert.deepEqual(saved.weeks['2026-12-13'].picks, {});
  const picksFor = id => ({ picks: saved.weeks[id].picks });
  assert.equal(ST.chosenOption(entry, picksFor('2026-12-06'), 'item', ST.shoppingDate(thisWeek, '2026-12-14'), priced).id, 't');
  assert.equal(ST.chosenOption(entry, picksFor('2026-12-13'), 'item', ST.shoppingDate(nextWeek, '2026-12-07'), priced).id, 'w');
  assert.equal(ST.chosenOption(entry, picksFor('2026-12-13'), 'item', ST.shoppingDate(nextWeek, '2026-12-14'), priced).id, 'w');

  const legacy = ST.readPicks(JSON.stringify({ schema: ST.PICKS_SCHEMA, schemaVersion: 1, picks: { item: 't', nope: 1 } }));
  assert.deepEqual(ST.adoptLegacyPicks({}, legacy), { item: 't' });
  assert.deepEqual(ST.adoptLegacyPicks({ item: 'w' }, legacy), { item: 'w' });
});

test('a store list uses the week\'s effective store, and a saved filter falls back when that store is empty', () => {
  const mini = {
    asOf: '2026-12-07',
    defaultStore: 'publix',
    stores: {
      publix: { name: 'Publix', asOf: '2026-12-07' },
      walmart: { name: 'Walmart pickup', asOf: '2026-12-07' },
      target: { name: 'Target', asOf: '2026-12-07' }
    },
    refresh: doc.refresh,
    items: {
      bacon: {
        default: 'p',
        options: [
          { id: 'p', store: 'publix', name: 'Applegate Bacon', size: '8oz', price: 6 },
          { id: 'w', store: 'walmart', name: 'Applegate Bacon', size: '8oz', price: 4 }
        ]
      },
      eggs: {
        default: 'e',
        options: [{ id: 'e', store: 'publix', name: 'Publix Eggs', size: '12ct' }]
      },
      cream: {
        default: 'c',
        options: [
          { id: 'c', store: 'publix', name: 'Daisy Sour Cream', size: '8oz', price: 1.1 },
          { id: 'cw', store: 'walmart', name: 'Daisy Sour Cream', size: '16oz', price: 4 }
        ]
      }
    }
  };
  function row(key, section, picks) {
    return { key: key, name: key, checkKey: 'item|' + key, info: ST.describe(mini, picks, '2026-12-07', key, section) };
  }
  const open = ST.emptyPicks();
  const bacon = row('bacon', 'meat', open);
  const eggs = row('eggs', 'dairy', open);
  const cream = row('cream', 'dairy', open);
  const hand = { key: 'm|1', name: 'Tape', kind: 'manual', checkKey: 'm|1', checked: true };
  assert.equal(ST.assignedStore(bacon), 'walmart');
  assert.equal(ST.assignedStore(eggs), 'publix');
  assert.equal(ST.assignedStore(hand), null);
  const rows = [bacon, eggs, cream, hand];
  const tallies = ST.storeTallies(rows, ['publix', 'walmart', 'target']);
  assert.deepEqual(tallies.map(t => t.id), ['publix', 'walmart']);
  assert.equal(tallies.find(t => t.id === 'publix').count, 2);
  assert.equal(tallies.find(t => t.id === 'publix').missing, 1);
  assert.equal(tallies.find(t => t.id === 'walmart').count, 1);
  assert.equal(tallies.find(t => t.id === 'walmart').amount, 4);
  assert.deepEqual(ST.rowsForStore(rows, 'walmart').map(r => r.key), ['bacon']);
  assert.equal(ST.rowsForStore(rows, 'all').length, 4);
  const pinned = { picks: { bacon: 'p' } };
  const moved = row('bacon', 'meat', pinned);
  assert.equal(ST.assignedStore(moved), 'publix');
  const after = ST.storeTallies([moved, eggs, cream, hand], ['publix', 'walmart', 'target']);
  assert.equal(after.some(t => t.id === 'walmart'), false);
  assert.equal(ST.chosenStoreFilter('walmart', after), 'all');
  assert.equal(ST.chosenStoreFilter('publix', after), 'publix');
  assert.equal(ST.chosenStoreFilter('nope', after), 'all');
  const mealOnly = [bacon];
  assert.deepEqual(ST.storeTallies(mealOnly, ['publix', 'walmart']).map(t => t.id), ['walmart']);
});

test('store estimates use the deal price times the list quantity, and checked items leave the remaining total', () => {
  const priced = {
    asOf: '2026-12-07',
    defaultStore: 'publix',
    stores: {
      publix: { name: 'Publix', asOf: '2026-12-07' },
      walmart: { name: 'Walmart pickup', asOf: '2026-12-07' }
    },
    items: {}
  };
  function row(store, price, size, qty, deal, key) {
    return {
      key: key, checkKey: key, qty: qty,
      info: { option: { store: store, price: price, size: size, deal: deal } }
    };
  }
  const bogo = { kind: 'bogo', text: 'BOGO', from: '2026-12-03', to: '2026-12-09' };
  const multi = { kind: 'multi', text: '2 for $9.00', from: '2026-12-03', to: '2026-12-09' };
  const bacon = row('publix', 6, '8oz', '1 lb', bogo, 'bacon');
  assert.equal(ST.lineEstimate(bacon, '2026-12-07', priced), 6);
  const cheddar = row('publix', 8, '8oz', '8oz', multi, 'cheddar');
  assert.equal(ST.lineEstimate(cheddar, '2026-12-07', priced), 4.5);
  const beef = row('walmart', 6.57, '1lb', '1 1/2 lb', null, 'beef');
  assert.equal(ST.lineEstimate(beef, '2026-12-07', priced), 9.855);
  const eggs = row('publix', 3, '12ct', '5 dozen', null, 'eggs');
  assert.equal(ST.lineEstimate(eggs, '2026-12-07', priced), 15);
  const bags = row('walmart', 2, '14oz', '2 bags (about 14 oz each)', null, 'bags');
  assert.equal(ST.lineEstimate(bags, '2026-12-07', priced), 4);
  const plain = row('target', 4, '8oz', '', null, 'plain');
  assert.equal(ST.lineEstimate(plain, '2026-12-07', priced), 4);
  const none = row('publix', null, '8oz', '2 lb', null, 'none');
  assert.equal(ST.lineEstimate(none, '2026-12-07', priced), null);
  const ended = row('publix', 6, '8oz', '8oz', { kind: 'bogo', text: 'BOGO', from: '2026-12-03', to: '2026-12-09' }, 'ended');
  assert.equal(ST.lineEstimate(ended, '2026-12-13', priced), 6);

  const rows = [bacon, cheddar, beef, none];
  const open = ST.storeTallies(rows, ['publix', 'walmart', 'target'], '2026-12-07', priced, {});
  const publix = open.find(t => t.id === 'publix');
  assert.equal(publix.count, 3);
  assert.equal(publix.missing, 1);
  assert.equal(publix.amount, 10.5);
  assert.equal(publix.left, 10.5);
  const checked = ST.storeTallies(rows, ['publix', 'walmart'], '2026-12-07', priced, { bacon: true });
  const after = checked.find(t => t.id === 'publix');
  assert.equal(after.amount, 10.5);
  assert.equal(after.left, 4.5);
  assert.equal(after.missingOpen, 1);
  assert.equal(checked.find(t => t.id === 'walmart').left, 9.86);
});

test('get it all at one store uses the same product, otherwise the closest match, and off restores the cheapest', () => {
  const mini = {
    asOf: '2026-12-07',
    defaultStore: 'publix',
    stores: {
      publix: { name: 'Publix', asOf: '2026-12-07' },
      walmart: { name: 'Walmart pickup', asOf: '2026-12-07' },
      target: { name: 'Target', asOf: '2026-12-07' }
    },
    refresh: doc.refresh,
    items: {
      bacon: {
        default: 'w-market',
        options: [
          { id: 'w-market', store: 'walmart', name: 'Marketside Uncured Bacon', size: '12oz', price: 4.44 },
          { id: 'p-apple', store: 'publix', name: 'Applegate Naturals Bacon', size: '8oz', price: 6, flags: ['clean', 'brand'] },
          { id: 'p-oscar', store: 'publix', name: 'Oscar Mayer Bacon', size: '16oz', price: 5 },
          { id: 't-apple', store: 'target', name: 'Applegate Natural Bacon', size: '12oz', price: 6.99, flags: ['clean', 'brand'] }
        ]
      },
      coffee: {
        default: 't-star',
        options: [
          { id: 't-star', store: 'target', name: 'Starbucks Unsweetened Coffee', size: '48oz', price: 5.99 },
          { id: 'p-star', store: 'publix', name: 'Starbucks Iced Coffee', size: '48oz' },
          { id: 'w-star', store: 'walmart', name: 'Starbucks Unsweetened Coffee', size: '48oz', price: 5.98 }
        ]
      },
      eggs: {
        default: 'p-eggs',
        options: [{ id: 'p-eggs', store: 'publix', name: 'Publix Large Eggs', size: '12ct' }]
      }
    }
  };
  const picks = ST.emptyPicks();
  const baconOff = ST.describe(mini, picks, '2026-12-07', 'bacon', 'meat');
  assert.equal(baconOff.option.id, 'w-market');
  assert.equal(baconOff.swapFrom, null);
  const baconPublix = ST.describe(mini, picks, '2026-12-07', 'bacon', 'meat', '2026-12-07', 'publix');
  assert.equal(baconPublix.option.id, 'p-apple');
  assert.equal(baconPublix.option.price, 6);
  assert.equal(baconPublix.swapFrom.id, 'w-market');
  assert.equal(ST.assignedStore({ info: baconPublix }), 'publix');
  const baconTarget = ST.describe(mini, picks, '2026-12-07', 'bacon', 'meat', '2026-12-07', 'target');
  assert.equal(baconTarget.option.id, 't-apple');
  assert.equal(baconTarget.swapFrom.id, 'w-market');
  const coffeeWalmart = ST.describe(mini, picks, '2026-12-07', 'coffee', 'beverages', '2026-12-07', 'walmart');
  assert.equal(coffeeWalmart.option.id, 'w-star');
  assert.equal(coffeeWalmart.option.price, 5.98);
  assert.equal(coffeeWalmart.swapFrom, null);
  const coffeePublix = ST.describe(mini, picks, '2026-12-07', 'coffee', 'beverages', '2026-12-07', 'publix');
  assert.equal(coffeePublix.option.id, 'p-star');
  assert.equal(coffeePublix.option.price, undefined);
  assert.equal(coffeePublix.priceFrom.store, 'walmart');
  assert.equal(coffeePublix.priceFrom.pay, 5.98);
  assert.equal(ST.lineEstimate({ info: coffeePublix, qty: '48oz' }, '2026-12-07', mini), 5.98);
  const eggsWalmart = ST.describe(mini, picks, '2026-12-07', 'eggs', 'dairy', '2026-12-07', 'walmart');
  assert.equal(eggsWalmart.option, null);
  assert.equal(eggsWalmart.forcedStore, 'walmart');
  assert.equal(ST.assignedStore({ info: eggsWalmart }), 'walmart');
  const rows = ['bacon', 'coffee', 'eggs'].map(function (key) {
    return { key: key, checkKey: key, qty: '', info: ST.describe(mini, picks, '2026-12-07', key, 'pantry', '2026-12-07', 'publix') };
  });
  const tallies = ST.storeTallies(rows, ['publix', 'walmart', 'target'], '2026-12-07', mini, {});
  assert.deepEqual(tallies.map(t => t.id), ['publix']);
  assert.equal(tallies[0].count, 3);
  assert.equal(tallies[0].missing, 1);
  assert.equal(tallies[0].borrowed, 1);
  assert.equal(tallies[0].amount, 11.98);
  const saved = S.readStore(JSON.stringify({
    schema: S.SCHEMA, schemaVersion: 1,
    weeks: { '2026-12-06': { checked: {}, added: [], occ: [], picks: {}, allAt: 'target' }, '2026-12-13': { checked: {}, added: [], occ: [], allAt: 'kroger' } }
  }));
  assert.equal(saved.weeks['2026-12-06'].allAt, 'target');
  assert.equal(saved.weeks['2026-12-13'].allAt, '');
});

test('a store with no price still counts the original store price in the estimate', () => {
  const mini = {
    asOf: '2026-12-07',
    defaultStore: 'publix',
    stores: {
      publix: { name: 'Publix', asOf: '2026-12-07' },
      walmart: { name: 'Walmart pickup', asOf: '2026-12-07' },
      target: { name: 'Target', asOf: '2026-12-07' }
    },
    refresh: doc.refresh,
    items: {
      marinara: {
        default: 'w',
        options: [
          { id: 'p', store: 'publix', name: "Rao's Homemade Marinara Sauce", size: '24oz' },
          { id: 'w', store: 'walmart', name: "Rao's Homemade Marinara Sauce", size: '24oz', price: 7.52 }
        ]
      },
      coffee: {
        default: 't',
        options: [
          { id: 'p', store: 'publix', name: 'Starbucks Iced Coffee', size: '48oz' },
          { id: 't', store: 'target', name: 'Starbucks Unsweetened Coffee', size: '48oz', price: 5.99, deal: { kind: 'multi', text: 'Buy 2 for $11' } }
        ]
      },
      beef: {
        default: 'w',
        options: [
          { id: 'w', store: 'walmart', name: 'Marketside Grass-Fed Ground Beef', size: '1lb', price: 6.57, flags: ['grass-fed'] }
        ]
      },
      cream: {
        default: 't',
        options: [
          { id: 'w', store: 'walmart', name: 'Great Value Heavy Cream', size: '16oz' },
          { id: 't', store: 'target', name: 'Good & Gather Heavy Cream', size: '16oz', price: 2.99 }
        ]
      }
    }
  };
  const picks = ST.emptyPicks();
  const rao = ST.describe(mini, picks, '2026-12-07', 'marinara', 'pantry', '2026-12-07', 'publix');
  assert.equal(rao.option.store, 'publix');
  assert.equal(rao.option.price, undefined);
  assert.equal(rao.priceFrom.pay, 7.52);
  assert.equal(rao.priceFrom.store, 'walmart');
  assert.equal(ST.lineEstimate({ info: rao, qty: '1 jar (24 oz)' }, '2026-12-07', mini), 7.52);
  const coffee = ST.describe(mini, picks, '2026-12-07', 'coffee', 'beverages', '2026-12-07', 'publix');
  assert.equal(coffee.priceFrom.pay, 5.5);
  assert.equal(coffee.priceFrom.store, 'target');
  const beef = ST.describe(mini, picks, '2026-12-07', 'beef', 'meat', '2026-12-07', 'publix');
  assert.equal(beef.option, null);
  assert.equal(beef.forcedStore, 'publix');
  assert.equal(beef.priceFrom.pay, 6.57);
  assert.equal(ST.lineEstimate({ info: beef, qty: '1 1/2 lb' }, '2026-12-07', mini), 9.855);
  const cream = ST.describe(mini, picks, '2026-12-07', 'cream', 'dairy', '2026-12-07', 'walmart');
  assert.equal(cream.option.store, 'walmart');
  assert.equal(cream.priceFrom.store, 'target');
  assert.equal(cream.priceFrom.pay, 2.99);
  const rows = ['marinara', 'coffee', 'beef'].map(function (key) {
    return { key: key, checkKey: key, qty: key === 'beef' ? '1 1/2 lb' : '1', info: ST.describe(mini, picks, '2026-12-07', key, 'pantry', '2026-12-07', 'publix') };
  });
  const publix = ST.storeTallies(rows, ['publix', 'walmart', 'target'], '2026-12-07', mini, {})[0];
  assert.equal(publix.id, 'publix');
  assert.equal(publix.count, 3);
  assert.equal(publix.missing, 0);
  assert.equal(publix.borrowed, 3);
  assert.equal(publix.amount, 22.88);
  const off = ST.describe(mini, picks, '2026-12-07', 'marinara', 'pantry');
  assert.equal(off.option.store, 'walmart');
  assert.equal(off.priceFrom, null);
});

test('an unpriced exact option borrows the cheapest priced option at another store', () => {
  const mini = {
    asOf: '2026-12-07',
    defaultStore: 'publix',
    stores: {
      publix: { name: 'Publix', asOf: '2026-12-07' },
      walmart: { name: 'Walmart pickup', asOf: '2026-12-07' },
      target: { name: 'Target', asOf: '2026-12-07' }
    },
    refresh: doc.refresh,
    items: {
      eggs: {
        default: 'p',
        options: [
          { id: 'p', store: 'publix', name: 'Publix Large Eggs', size: '12ct' },
          { id: 'w', store: 'walmart', name: 'Vital Farms Large Eggs', size: '12ct', price: 6.57 },
          { id: 't', store: 'target', name: 'Vital Farms Large Eggs', size: '12ct', price: 6.79 },
          { id: 'w18', store: 'walmart', name: 'Nellies Large Eggs', size: '18ct', price: 7.12 }
        ]
      },
      salt: {
        default: 'p',
        options: [{ id: 'p', store: 'publix', name: 'Morton Salt', size: '26oz', price: 1.5 }]
      },
      rice: {
        default: 'p',
        options: [
          { id: 'p', store: 'publix', name: 'Lundberg Rice', size: '32oz', price: 4 },
          { id: 'w', store: 'walmart', name: 'Lundberg Rice', size: '32oz' },
          { id: 't', store: 'target', name: 'Lundberg Rice', size: '32oz', price: 3.5 }
        ]
      }
    }
  };
  const picks = ST.emptyPicks();
  const eggsOff = ST.describe(mini, picks, '2026-12-07', 'eggs', 'dairy');
  assert.equal(eggsOff.option.id, 'p');
  assert.equal(eggsOff.priceFrom.store, 'walmart');
  assert.equal(eggsOff.priceFrom.option.id, 'w18');
  assert.equal(eggsOff.priceFrom.pay, 7.12);
  const eggsPublix = ST.describe(mini, picks, '2026-12-07', 'eggs', 'dairy', '2026-12-07', 'publix');
  assert.equal(eggsPublix.priceFrom.store, 'walmart');
  assert.equal(ST.lineEstimate({ info: eggsPublix, qty: '18 ct' }, '2026-12-07', mini), 7.12);
  const rows = [{ key: 'eggs', checkKey: 'eggs', qty: '18 ct', info: eggsPublix }];
  const t = ST.storeTallies(rows, ['publix'], '2026-12-07', mini, {})[0];
  assert.equal(t.missing, 0);
  assert.equal(t.borrowed, 1);
  const saltTarget = ST.describe(mini, picks, '2026-12-07', 'salt', 'pantry', '2026-12-07', 'target');
  assert.equal(saltTarget.option, null);
  assert.equal(saltTarget.priceFrom.store, 'publix');
  const saltPublix = ST.describe(mini, picks, '2026-12-07', 'salt', 'pantry', '2026-12-07', 'publix');
  assert.equal(saltPublix.priceFrom, null);
  const riceWalmart = ST.describe(mini, picks, '2026-12-07', 'rice', 'pantry', '2026-12-07', 'walmart');
  assert.equal(riceWalmart.option.id, 'w');
  assert.equal(riceWalmart.priceFrom.store, 'target');
  assert.equal(riceWalmart.priceFrom.pay, 3.5);
  const ricePublix = ST.describe(mini, picks, '2026-12-07', 'rice', 'pantry', '2026-12-07', 'publix');
  assert.equal(ricePublix.priceFrom, null);
});

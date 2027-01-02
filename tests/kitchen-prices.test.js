const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../prices/prices.js');

const root = path.join(__dirname, '..');
const read = f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const stores = read('shopping/data/stores.json');
const lists = read('shopping/data/lists.json');
const recipes = read('recipes/data/recipes.json');
const prices = read('shopping/data/prices.json');

function recipe(id) { return recipes.recipes.find(r => r.id === id); }

test('the seeded history is the Dec 7 store file and nothing else', () => {
  // Deal refreshes move stores.json asOf forward. The price seed is still the Dec 7 snapshot.
  const seedStores = Object.assign({}, stores, { asOf: '2026-12-07' });
  const fresh = P.appendSnapshot(P.emptyPrices(lists), P.snapshotFromStores(seedStores));
  assert.equal(prices.schema, 'kitchen.prices');
  // Publix prices and deals are refreshed on Thursdays, ahead of the weekly snapshot, so compare the other stores.
  const notPublix = items => Object.fromEntries(Object.entries(items).map(([key, item]) => [key, Object.assign({}, item, { quotes: item.quotes.filter(q => q.store !== 'publix') })]).filter(([, item]) => item.quotes.length));
  assert.deepEqual(notPublix(prices.items), notPublix(fresh.items));
  assert.deepEqual(prices.categories.map(c => c.id), lists.sections.map(s => s.id));
  assert.deepEqual(P.datesOf(prices), ['2026-12-07']);
  let points = 0;
  let estimated = 0;
  Object.values(prices.items).forEach(item => {
    item.quotes.forEach(quote => {
      quote.points.forEach(point => {
        points += 1;
        if (point.estimated) estimated += 1;
        assert.equal(point.date, '2026-12-07');
        assert.ok(point.price > 0);
      });
    });
  });
  assert.equal(points, 244);
  assert.equal(Object.keys(prices.items).length, 72);
  assert.equal(estimated, 0);
  assert.deepEqual(P.movers(prices), []);
  const coffee = prices.items['starbucks-brewed-coffee'].quotes.find(q => q.id === 't-starbucks-unsweetened-iced-coffee-medium-roast-48oz');
  assert.equal(coffee.points[0].price, 5.99);
  assert.equal(coffee.points[0].pay, 5.5);
  const beef = prices.items['ground-beef'].quotes.find(q => q.store === 'walmart');
  assert.equal(beef.points[0].price, 6.57);
  assert.equal(beef.points[0].was, 7.47);
  assert.equal(beef.points[0].pay, undefined);
});

test('a category with one snapshot starts at 100 and has no change', () => {
  const meat = P.categoryTrend(prices, 'meat').find(row => row.store === 'walmart');
  assert.equal(meat.points.length, 1);
  assert.equal(meat.points[0].index, 100);
  assert.equal(meat.points[0].change, null);
  assert.ok(meat.points[0].items > 0);
});

test('appending a snapshot replaces the same day and rejects a missing price', () => {
  const first = P.appendSnapshot(P.emptyPrices(lists), {
    date: '2026-12-07',
    quotes: [{ item: 'beef', itemName: 'Ground beef', category: 'meat', id: 'w-beef', store: 'walmart', name: 'Marketside', size: '1 lb', price: 6 }]
  });
  const again = P.appendSnapshot(first, {
    date: '2026-12-07',
    quotes: [{ item: 'beef', itemName: 'Ground beef', category: 'meat', id: 'w-beef', store: 'walmart', name: 'Marketside', size: '1 lb', price: 6.57 }]
  });
  assert.equal(again.items.beef.quotes[0].points.length, 1);
  assert.equal(again.items.beef.quotes[0].points[0].price, 6.57);
  const next = P.appendSnapshot(again, {
    date: '2026-12-14',
    quotes: [{ item: 'beef', itemName: 'Ground beef', category: 'meat', id: 'w-beef', store: 'walmart', name: 'Marketside', size: '1 lb', price: 7 }]
  });
  assert.deepEqual(P.datesOf(next), ['2026-12-07', '2026-12-14']);
  const report = P.itemReport(next, 'beef').quotes[0];
  assert.equal(report.latest.price, 7);
  assert.equal(report.delta, 0.43);
  assert.equal(report.lowest, 6.57);
  assert.throws(() => P.appendSnapshot(next, { date: '2026-12-21', quotes: [{ item: 'beef', id: 'w-beef', store: 'walmart', price: null }] }), /no price/);
  assert.throws(() => P.appendSnapshot(next, { date: 'nope', quotes: [] }), /date/);
  assert.throws(() => P.appendSnapshot(next, {
    date: '2026-12-21',
    quotes: [{ item: 'beef', id: 'p-beef', store: 'publix', price: 4, estimated: true }]
  }), /estimated/);
});

test('trends and movers skip a price copied from another store', () => {
  let doc = P.appendSnapshot(P.emptyPrices(lists), {
    date: '2026-12-07',
    quotes: [
      { item: 'milk', itemName: 'Milk', category: 'dairy', id: 'w-milk', store: 'walmart', name: 'Great Value', size: '1 gal', price: 3 },
      { item: 'milk', itemName: 'Milk', category: 'dairy', id: 'p-milk', store: 'publix', name: 'Publix', size: '1 gal', price: 4, estimated: true, estimatedFrom: 'walmart' }
    ]
  });
  doc = P.appendSnapshot(doc, {
    date: '2026-12-14',
    quotes: [
      { item: 'milk', itemName: 'Milk', category: 'dairy', id: 'w-milk', store: 'walmart', name: 'Great Value', size: '1 gal', price: 3.18 },
      { item: 'milk', itemName: 'Milk', category: 'dairy', id: 'p-milk', store: 'publix', name: 'Publix', size: '1 gal', price: 9, estimated: true, estimatedFrom: 'walmart' }
    ]
  });
  const publix = P.categoryTrend(doc, 'dairy').find(row => row.store === 'publix');
  assert.equal(publix.points[1].index, null);
  const walmart = P.categoryTrend(doc, 'dairy').find(row => row.store === 'walmart');
  assert.equal(walmart.points[0].index, 100);
  assert.equal(walmart.points[1].index, 106);
  assert.equal(walmart.points[1].change, 6);
  const moved = P.movers(doc);
  assert.equal(moved.length, 1);
  assert.equal(moved[0].store, 'walmart');
  assert.equal(moved[0].to, 3.18);
});

test('a dinner scales by the recipe amount, labels a package fallback, and stays partial when a price is missing', () => {
  const doc = P.appendSnapshot(P.emptyPrices(lists), {
    date: '2026-12-07',
    quotes: [
      { item: 'beef', itemName: 'Ground beef', category: 'meat', id: 'w-beef', store: 'walmart', name: 'Marketside', size: '1 lb', price: 6.57 },
      { item: 'beef', itemName: 'Ground beef', category: 'meat', id: 'p-beef', store: 'publix', name: 'Publix beef', size: '1 lb', price: 8 },
      { item: 'garlic', itemName: 'Garlic', category: 'produce', id: 'p-garlic', store: 'publix', name: 'Garlic', size: '1 bulb', price: 0.89 },
      { item: 'oil', itemName: 'Olive oil', category: 'spices', id: 'p-oil', store: 'publix', name: 'Olive oil', size: '16.9 fl oz', price: 8.45, pay: 4.23 },
      { item: 'salt', itemName: 'Salt', category: 'spices', id: 'p-salt', store: 'publix', name: 'Salt', size: '26 oz', price: 1.5, estimated: true, estimatedFrom: 'walmart' }
    ]
  });
  const dinner = {
    id: 'test-dinner', title: 'Test dinner', servings: 4, ingredients: [
      { name: 'ground beef', amount: 1.5, unit: 'lb', group: 'shop', groceryKey: 'beef', groceryName: 'ground beef' },
      { name: 'garlic', amount: 4, unit: 'cloves', group: 'shop', groceryKey: 'garlic', groceryName: 'garlic' },
      { name: 'olive oil', amount: 1, unit: 'tbsp', group: 'pantry', groceryKey: 'oil', groceryName: 'olive oil' },
      { name: 'salt', amount: 1, unit: 'tsp', group: 'pantry', groceryKey: 'salt', groceryName: 'salt' },
      { name: 'pepper', amount: 1, unit: 'tsp', group: 'pantry', groceryKey: 'pepper', groceryName: 'black pepper' },
      { name: 'water', amount: 1, unit: 'cup', group: 'on-hand', groceryKey: 'water' }
    ]
  };
  const meal = P.mealOn(doc, dinner, '2026-12-07', null);
  const beef = meal.ingredients.find(row => row.groceryKey === 'beef');
  const garlic = meal.ingredients.find(row => row.groceryKey === 'garlic');
  const oil = meal.ingredients.find(row => row.groceryKey === 'oil');
  const salt = meal.ingredients.find(row => row.groceryKey === 'salt');
  assert.equal(beef.basis, 'scaled');
  assert.equal(beef.store, 'walmart');
  assert.equal(beef.cost, 9.86);
  assert.equal(garlic.basis, 'package');
  assert.equal(garlic.cost, 0.89);
  assert.equal(oil.basis, 'scaled');
  assert.equal(oil.deal, true);
  assert.equal(oil.cost, 0.13);
  assert.equal(salt.missing, true);
  assert.equal(salt.estimatedOnly, true);
  assert.equal(salt.estimatedFrom, 'walmart');
  assert.equal(meal.ingredients.some(row => row.groceryKey === 'water'), false);
  assert.equal(meal.partial, true);
  assert.equal(meal.cost, 10.88);
  assert.equal(meal.perServing, 2.72);
  assert.deepEqual(meal.missing.map(row => row.name).sort(), ['black pepper', 'salt']);
  const atPublix = P.mealOn(doc, dinner, '2026-12-07', 'publix');
  assert.equal(atPublix.ingredients.find(row => row.groceryKey === 'beef').cost, 12);
  assert.equal(atPublix.partial, true);
  const scaled = P.lineCost(1, 'cup', 4.8, '48 fl oz');
  assert.equal(scaled.basis, 'scaled');
  assert.ok(Math.abs(scaled.cost - 0.8) < 1e-9);
  const pack = P.lineCost(4, 'cloves', 0.89, '1 bulb');
  assert.equal(pack.basis, 'package');
  const perPound = P.lineCost(5, 'lb', 3.99, 'per lb');
  assert.equal(perPound.basis, 'scaled');
  assert.equal(Math.round(perPound.cost * 100) / 100, 19.95);
  const eggs = P.lineCost(6, 'eggs', 6.57, '12ct');
  assert.equal(eggs.basis, 'scaled');
  assert.equal(Math.round(eggs.cost * 100) / 100, 3.29);
});

test('ingredient changes between snapshots are the dinner drivers', () => {
  let doc = P.appendSnapshot(P.emptyPrices(lists), {
    date: '2026-12-07',
    quotes: [{ item: 'beef', itemName: 'Ground beef', category: 'meat', id: 'w-beef', store: 'walmart', name: 'Marketside', size: '1 lb', price: 6 }]
  });
  doc = P.appendSnapshot(doc, {
    date: '2026-12-14',
    quotes: [{ item: 'beef', itemName: 'Ground beef', category: 'meat', id: 'w-beef', store: 'walmart', name: 'Marketside', size: '1 lb', price: 7 }]
  });
  const dinner = {
    id: 'beef-dinner', title: 'Beef dinner', servings: 2, ingredients: [
      { name: 'ground beef', amount: 1.5, unit: 'lb', group: 'shop', groceryKey: 'beef', groceryName: 'ground beef' }
    ]
  };
  const series = P.mealSeries(doc, dinner);
  assert.equal(series[0].cost, 9);
  assert.equal(series[1].cost, 10.5);
  assert.equal(series[0].partial, false);
  assert.equal(series[0].perServing, 4.5);
  const drivers = P.mealDrivers(series);
  assert.equal(drivers[0].name, 'ground beef');
  assert.equal(drivers[0].delta, 1.5);
  assert.deepEqual(P.mealDrivers(series.slice(0, 1)), []);
});

test('weekday mornings are not dinners, and Dec 7 dinner costs are partial', () => {
  const dinners = P.dinners(recipes);
  assert.equal(dinners.length, recipes.recipes.length - 2);
  assert.equal(dinners.some(d => d.id && recipe(d.id).section === 'weekday-mornings'), false);
  let full = 0, partial = 0, none = 0;
  dinners.forEach(d => {
    const meal = P.mealOn(prices, recipe(d.id), '2026-12-07', null);
    meal.ingredients.forEach(row => {
      if (row.missing) assert.equal(row.cost, undefined);
    });
    if (meal.cost == null) none += 1;
    else if (meal.partial) partial += 1;
    else full += 1;
    assert.equal(meal.partial, meal.missing.length > 0);
  });
  assert.equal(full, 0);
  assert.equal(partial, dinners.length);
  assert.equal(none, 0);
});

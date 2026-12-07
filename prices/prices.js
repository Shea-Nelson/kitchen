/* Price history and dinner costs. Classic script (window.KitchenPrices) and CommonJS.
   A snapshot is one pricing date. Estimated points were copied from another store and stay out of trends and meal totals. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KitchenPrices = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SCHEMA = 'kitchen.prices';
  const STORES = ['publix', 'walmart', 'target'];
  const STORE_NAMES = { publix: 'Publix', walmart: 'Walmart', target: 'Target' };

  function money(n) { return typeof n === 'number' && isFinite(n) ? '$' + n.toFixed(2) : ''; }
  function humanize(key) { return String(key || '').replace(/-/g, ' '); }
  function roundMoney(n) { return Math.round(n * 100) / 100; }
  function emptyPrices(listDoc) {
    const categories = ((listDoc && listDoc.sections) || []).map(function (s) {
      return { id: s.id, title: s.title };
    });
    return {
      schema: SCHEMA,
      schemaVersion: 1,
      about: 'One snapshot per pricing date. price is the shelf price on that store that day. pay is what one package costs when a BOGO or multi-buy is live; a rollback or sale is already in price. A was amount is not an earlier snapshot. estimated:true was copied from another store because this store had no price; those points are left out of trends and dinner totals.',
      stores: STORES.map(function (id) { return { id: id, name: STORE_NAMES[id] }; }),
      categories: categories,
      items: {}
    };
  }

  function bogoFactor(text) {
    const t = String(text || '').trim();
    const pct = /^bogo\s+(\d+(?:\.\d+)?)\s*%\s*off\b/i.exec(t);
    if (pct) {
      const off = Number(pct[1]) / 100;
      if (!(off > 0 && off <= 1)) return null;
      return (2 - off) / 2;
    }
    if (/^bogo$/i.test(t) || /^bogo free$/i.test(t) || /^buy one get one(?: free)?$/i.test(t)) return 0.5;
    return null;
  }
  function multiEach(text) {
    const m = /(\d+)\s+for\s+\$(\d+(?:\.\d+)?)/i.exec(String(text || ''));
    if (!m) return null;
    const count = Number(m[1]);
    const total = Number(m[2]);
    if (!(count > 0) || !(total > 0)) return null;
    return total / count;
  }
  // What one package costs on the snapshot day. Rollback and sale are already in the shelf price.
  function dealPay(option, date) {
    const shelf = option.price;
    const deal = option.deal;
    if (!deal || !(shelf > 0)) return shelf;
    if (deal.from && date && deal.from > date) return shelf;
    if (deal.to && date && deal.to < date) return shelf;
    if (deal.kind === 'bogo') {
      const factor = bogoFactor(deal.text);
      return factor != null ? roundMoney(shelf * factor) : shelf;
    }
    if (deal.kind === 'multi') {
      const each = multiEach(deal.text);
      return each == null ? shelf : roundMoney(Math.min(shelf, each));
    }
    return shelf;
  }
  function paid(point) {
    return point && typeof point.pay === 'number' && point.pay > 0 ? point.pay : (point && point.price);
  }

  function snapshotFromStores(storesDoc) {
    if (!storesDoc || !/^\d{4}-\d{2}-\d{2}$/.test(storesDoc.asOf || '')) throw new Error('stores.json needs an asOf date');
    const quotes = [];
    Object.keys(storesDoc.items || {}).forEach(function (key) {
      const entry = storesDoc.items[key];
      (entry.options || []).forEach(function (option) {
        if (typeof option.price !== 'number' || !(option.price > 0)) return;
        if (!option.id || STORES.indexOf(option.store) === -1) return;
        const quote = {
          item: key,
          itemName: entry.name || humanize(key),
          category: entry.dept || '',
          defaultId: entry.default || null,
          id: option.id,
          store: option.store,
          name: option.name || key,
          size: option.size || '',
          price: option.price
        };
        const pay = dealPay(option, storesDoc.asOf);
        if (typeof pay === 'number' && pay > 0 && pay !== option.price) quote.pay = pay;
        if (option.deal && typeof option.deal.was === 'number') quote.was = option.deal.was;
        if (option.deal && option.deal.kind) quote.deal = option.deal.kind;
        if (option.estimated === true) {
          if (STORES.indexOf(option.estimatedFrom) === -1 || option.estimatedFrom === option.store) {
            throw new Error(option.id + ' is estimated without another store');
          }
          quote.estimated = true;
          quote.estimatedFrom = option.estimatedFrom;
        }
        quotes.push(quote);
      });
    });
    return { date: storesDoc.asOf, quotes: quotes };
  }

  function appendSnapshot(doc, snapshot) {
    if (!doc || doc.schema !== SCHEMA) throw new Error('Not a price history');
    if (!snapshot || !/^\d{4}-\d{2}-\d{2}$/.test(snapshot.date || '')) throw new Error('Snapshot needs a date');
    const next = JSON.parse(JSON.stringify(doc));
    (snapshot.quotes || []).forEach(function (quote) {
      if (!quote || !quote.item || !quote.id || STORES.indexOf(quote.store) === -1) throw new Error('Quote is missing an item, id, or store');
      if (typeof quote.price !== 'number' || !(quote.price > 0)) throw new Error(quote.id + ' has no price');
      if (quote.estimated === true && (STORES.indexOf(quote.estimatedFrom) === -1 || quote.estimatedFrom === quote.store)) {
        throw new Error(quote.id + ' is estimated without another store');
      }
      if (!next.items[quote.item]) {
        next.items[quote.item] = {
          name: quote.itemName || quote.item,
          category: quote.category || '',
          defaultId: quote.defaultId || null,
          quotes: []
        };
      }
      const item = next.items[quote.item];
      if (quote.itemName) item.name = quote.itemName;
      if (quote.category) item.category = quote.category;
      if (quote.defaultId) item.defaultId = quote.defaultId;
      let found = null;
      item.quotes.forEach(function (existing) { if (existing.id === quote.id) found = existing; });
      if (!found) {
        found = { id: quote.id, store: quote.store, name: quote.name || quote.id, size: quote.size || '', points: [] };
        item.quotes.push(found);
      }
      found.name = quote.name || found.name;
      found.size = quote.size || found.size;
      found.store = quote.store;
      const point = { date: snapshot.date, price: quote.price };
      if (typeof quote.pay === 'number' && quote.pay > 0 && quote.pay !== quote.price) point.pay = quote.pay;
      if (typeof quote.was === 'number') point.was = quote.was;
      if (quote.deal) point.deal = quote.deal;
      if (quote.estimated === true) {
        point.estimated = true;
        point.estimatedFrom = quote.estimatedFrom;
      }
      let replaced = false;
      found.points = found.points.map(function (existing) {
        if (existing.date !== snapshot.date) return existing;
        replaced = true;
        return point;
      });
      if (!replaced) found.points.push(point);
      found.points.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    });
    return next;
  }

  function datesOf(doc) {
    const seen = {};
    Object.keys(doc.items || {}).forEach(function (key) {
      (doc.items[key].quotes || []).forEach(function (quote) {
        (quote.points || []).forEach(function (point) { seen[point.date] = true; });
      });
    });
    return Object.keys(seen).sort();
  }

  function realPoints(quote) {
    return (quote.points || []).filter(function (point) { return point.estimated !== true; });
  }

  function pointOn(quote, date) {
    let found = null;
    (quote.points || []).forEach(function (point) { if (point.date === date) found = point; });
    return found;
  }

  function representative(item, store, date) {
    const quotes = (item.quotes || []).filter(function (quote) { return quote.store === store; });
    function usable(quote) {
      const point = date ? pointOn(quote, date) : realPoints(quote)[0];
      return point && point.estimated !== true;
    }
    if (item.defaultId) {
      const preferred = quotes.filter(function (quote) { return quote.id === item.defaultId && usable(quote); })[0];
      if (preferred) return preferred;
    }
    return quotes.filter(usable)[0] || null;
  }

  function itemReport(doc, itemKey) {
    const item = doc.items && doc.items[itemKey];
    if (!item) return null;
    const quotes = (item.quotes || []).map(function (quote) {
      const real = realPoints(quote);
      const latest = real[real.length - 1] || null;
      const previous = real.length > 1 ? real[real.length - 2] : null;
      let lowest = null;
      real.forEach(function (point) { if (lowest == null || point.price < lowest) lowest = point.price; });
      return {
        id: quote.id, store: quote.store, name: quote.name, size: quote.size,
        points: quote.points || [],
        latest: latest, previous: previous,
        delta: latest && previous ? roundMoney(latest.price - previous.price) : null,
        lowest: lowest
      };
    });
    return { key: itemKey, name: item.name, category: item.category, quotes: quotes };
  }

  function categoryTrend(doc, categoryId) {
    const dates = datesOf(doc);
    return STORES.map(function (store) {
      const points = dates.map(function (date, index) {
        const ratios = [];
        const dollars = [];
        Object.keys(doc.items || {}).forEach(function (key) {
          const item = doc.items[key];
          if (item.category !== categoryId) return;
          const quote = representative(item, store, date);
          if (!quote) return;
          const point = pointOn(quote, date);
          if (!point || point.estimated === true) return;
          const first = realPoints(quote)[0];
          if (!first || !(first.price > 0)) return;
          ratios.push(point.price / first.price);
          dollars.push(point.price);
        });
        return {
          date: date,
          items: ratios.length,
          index: ratios.length ? roundMoney(ratios.reduce(function (s, n) { return s + n; }, 0) / ratios.length * 100) : null,
          average: dollars.length ? roundMoney(dollars.reduce(function (s, n) { return s + n; }, 0) / dollars.length) : null
        };
      });
      points.forEach(function (point, index) {
        const prior = index > 0 ? points[index - 1].index : null;
        point.change = point.index != null && prior != null ? roundMoney(point.index - prior) : null;
      });
      return { store: store, points: points };
    });
  }

  function movers(doc, limit) {
    const dates = datesOf(doc);
    if (dates.length < 2) return [];
    const latest = dates[dates.length - 1];
    const prior = dates[dates.length - 2];
    const rows = [];
    Object.keys(doc.items || {}).forEach(function (key) {
      const item = doc.items[key];
      (item.quotes || []).forEach(function (quote) {
        const now = pointOn(quote, latest);
        const then = pointOn(quote, prior);
        if (!now || !then || now.estimated === true || then.estimated === true) return;
        if (!(then.price > 0)) return;
        rows.push({
          item: key, name: item.name, product: quote.name, store: quote.store, size: quote.size,
          from: then.price, to: now.price, delta: roundMoney(now.price - then.price),
          percent: roundMoney((now.price - then.price) / then.price * 100)
        });
      });
    });
    rows.sort(function (a, b) { return Math.abs(b.percent) - Math.abs(a.percent); });
    return rows.slice(0, limit || 8);
  }

  function measure(size) {
    if (!size) return null;
    const s = String(size).trim().toLowerCase().replace(/\s+/g, ' ');
    if (/\d\s*-\s*\d/.test(s)) return null;
    let m = /^per\s+(lb|oz|fl oz|floz)$/.exec(s);
    if (m) return toBasis(m[1] === 'fl oz' || m[1] === 'floz' ? 'floz' : m[1], 1);
    m = /^(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*(fl oz|oz|lb|lbs|g|ml|ct)$/.exec(s);
    if (m) return toBasis(m[3] === 'lbs' ? 'lb' : m[3] === 'fl oz' ? 'floz' : m[3], Number(m[1]) * Number(m[2]));
    m = /^(\d+(?:\.\d+)?)\s*(fl oz|floz|oz|lb|lbs|pt|pint|pints|ml|g|ct|count)$/.exec(s);
    if (m) return toBasis(m[2] === 'lbs' ? 'lb' : m[2] === 'fl oz' || m[2] === 'floz' ? 'floz' : m[2] === 'pint' || m[2] === 'pints' ? 'pt' : m[2] === 'count' ? 'ct' : m[2], Number(m[1]));
    return null;
  }
  function toBasis(unit, qty) {
    if (!(qty > 0)) return null;
    if (unit === 'lb') return { basis: 'oz', qty: qty * 16 };
    if (unit === 'oz') return { basis: 'oz', qty: qty };
    if (unit === 'g') return { basis: 'oz', qty: qty / 28.349523125 };
    if (unit === 'pt') return { basis: 'floz', qty: qty * 16 };
    if (unit === 'ml') return { basis: 'floz', qty: qty / 29.5735295625 };
    if (unit === 'floz') return { basis: 'floz', qty: qty };
    if (unit === 'ct') return { basis: 'count', qty: qty };
    return null;
  }
  function recipeMeasure(amount, unit) {
    if (!(amount > 0)) return null;
    const u = String(unit || '').toLowerCase();
    if (u === 'lb' || u === 'lbs' || u === 'pound' || u === 'pounds') return { basis: 'oz', qty: amount * 16 };
    if (u === 'oz' || u === 'ounce' || u === 'ounces') return { basis: 'oz', qty: amount };
    if (u === 'g' || u === 'gram' || u === 'grams') return { basis: 'oz', qty: amount / 28.349523125 };
    if (u === 'cup' || u === 'cups') return { basis: 'floz', qty: amount * 8 };
    if (u === 'tbsp' || u === 'tablespoon' || u === 'tablespoons') return { basis: 'floz', qty: amount * 0.5 };
    if (u === 'tsp' || u === 'teaspoon' || u === 'teaspoons') return { basis: 'floz', qty: amount * 0.5 / 3 };
    if (u === 'pt' || u === 'pint' || u === 'pints') return { basis: 'floz', qty: amount * 16 };
    if (u === 'ml') return { basis: 'floz', qty: amount / 29.5735295625 };
    if (u === 'ct' || u === 'count' || u === 'egg' || u === 'eggs') return { basis: 'count', qty: amount };
    return null;
  }
  function lineCost(amount, unit, price, size) {
    const pack = measure(size);
    const need = recipeMeasure(amount, unit);
    if (pack && need && pack.basis === need.basis && pack.qty > 0) {
      return { cost: price / pack.qty * need.qty, basis: 'scaled' };
    }
    return { cost: price, basis: 'package' };
  }

  function dinners(recipesDoc) {
    return ((recipesDoc && recipesDoc.recipes) || []).filter(function (recipe) {
      return recipe && recipe.section !== 'weekday-mornings';
    }).map(function (recipe) {
      return { id: recipe.id, title: recipe.title, servings: recipe.servings || null };
    });
  }

  function shopIngredients(recipe) {
    return (recipe.ingredients || []).filter(function (ingredient) {
      return ingredient && (ingredient.group === 'shop' || ingredient.group === 'pantry');
    });
  }

  function offerCost(amount, unit, point, size) {
    const price = paid(point);
    if (!point || point.estimated === true || !(price > 0)) return null;
    const cost = lineCost(amount, unit, price, size);
    cost.deal = typeof point.pay === 'number' && point.pay !== point.price;
    return cost;
  }

  function bestOffer(offers) {
    const scaled = offers.filter(function (offer) { return offer.cost.basis === 'scaled'; });
    const pool = scaled.length ? scaled : offers;
    pool.sort(function (a, b) { return a.cost.cost - b.cost.cost; });
    return pool[0] || null;
  }

  function ingredientOffers(doc, groceryKey, date, store) {
    const item = doc.items && doc.items[groceryKey];
    if (!item) return { real: [], estimated: [] };
    const real = [];
    const estimated = [];
    (item.quotes || []).forEach(function (quote) {
      if (store && quote.store !== store) return;
      const point = pointOn(quote, date);
      if (!point) return;
      const row = { quote: quote, point: point };
      if (point.estimated === true) estimated.push(row);
      else real.push(row);
    });
    return { real: real, estimated: estimated };
  }

  function priceIngredient(doc, ingredient, date, store) {
    const name = ingredient.groceryName || ingredient.name;
    const key = ingredient.groceryKey;
    const amount = typeof ingredient.amount === 'number' ? ingredient.amount : null;
    const base = {
      name: name, groceryKey: key || null, amount: amount,
      amountMax: ingredient.amountMax != null ? ingredient.amountMax : null,
      unit: ingredient.unit || '',
      ranged: ingredient.amountMax != null
    };
    if (!key) return Object.assign(base, { missing: true, reason: 'no grocery key' });
    const found = ingredientOffers(doc, key, date, store);
    const offers = [];
    found.real.forEach(function (row) {
      const cost = offerCost(amount, ingredient.unit, row.point, row.quote.size);
      if (cost) offers.push({ quote: row.quote, point: row.point, cost: cost });
    });
    const best = bestOffer(offers);
    if (!best) {
      return Object.assign(base, {
        missing: true,
        estimatedOnly: found.estimated.length > 0,
        estimatedFrom: found.estimated[0] ? found.estimated[0].point.estimatedFrom : null
      });
    }
    return Object.assign(base, {
      missing: false,
      cost: roundMoney(best.cost.cost),
      basis: best.cost.basis,
      deal: !!best.cost.deal,
      store: best.quote.store,
      product: best.quote.name,
      size: best.quote.size,
      price: paid(best.point),
      shelf: best.point.price
    });
  }

  function sumMeal(ingredients) {
    let cost = 0;
    let priced = 0;
    const missing = [];
    ingredients.forEach(function (row) {
      if (row.missing) missing.push(row);
      else { cost += row.cost; priced += 1; }
    });
    return {
      partial: missing.length > 0,
      cost: priced ? roundMoney(cost) : null,
      missing: missing,
      ingredients: ingredients
    };
  }

  function mealOn(doc, recipe, date, store) {
    const ingredients = shopIngredients(recipe).map(function (ingredient) {
      return priceIngredient(doc, ingredient, date, store || null);
    });
    const total = sumMeal(ingredients);
    const servings = recipe.servings > 0 ? recipe.servings : null;
    return {
      id: recipe.id, title: recipe.title, date: date, store: store || 'cheapest',
      servings: servings,
      partial: total.partial,
      cost: total.cost,
      perServing: total.cost != null && servings ? roundMoney(total.cost / servings) : null,
      ingredients: total.ingredients,
      missing: total.missing
    };
  }

  function mealSeries(doc, recipe) {
    return datesOf(doc).map(function (date) {
      const cheapest = mealOn(doc, recipe, date, null);
      const byStore = {};
      STORES.forEach(function (store) { byStore[store] = mealOn(doc, recipe, date, store); });
      return {
        date: date,
        partial: cheapest.partial,
        cost: cheapest.cost,
        perServing: cheapest.perServing,
        missing: cheapest.missing.map(function (row) { return row.name; }),
        ingredients: cheapest.ingredients,
        byStore: byStore
      };
    });
  }

  function mealDrivers(series) {
    if (!series || series.length < 2) return [];
    const prev = series[series.length - 2];
    const now = series[series.length - 1];
    const before = {};
    prev.ingredients.forEach(function (row) { before[row.name] = row; });
    const drivers = [];
    now.ingredients.forEach(function (row) {
      const prior = before[row.name];
      if (!prior) return;
      if (row.missing || prior.missing) {
        drivers.push({ name: row.name, kind: row.missing ? 'missing now' : 'priced now', delta: null });
        return;
      }
      drivers.push({ name: row.name, kind: 'price', delta: roundMoney(row.cost - prior.cost), from: prior.cost, to: row.cost });
    });
    drivers.sort(function (a, b) { return Math.abs(b.delta || 0) - Math.abs(a.delta || 0); });
    return drivers;
  }

  return {
    SCHEMA: SCHEMA, STORES: STORES, STORE_NAMES: STORE_NAMES,
    money: money, emptyPrices: emptyPrices, snapshotFromStores: snapshotFromStores, appendSnapshot: appendSnapshot,
    datesOf: datesOf, itemReport: itemReport, categoryTrend: categoryTrend, movers: movers,
    dinners: dinners, mealOn: mealOn, mealSeries: mealSeries, mealDrivers: mealDrivers, lineCost: lineCost
  };
});

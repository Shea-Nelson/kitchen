/* Price Watcher page. Reads shopping/data/prices.json and the cookbook. */
(function () {
  'use strict';
  const P = window.KitchenPrices;
  const app = document.getElementById('app');
  const COLORS = { publix: '#1e4d38', walmart: '#17406b', target: '#8d1f1f', cheapest: '#1c1916' };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let doc = null;
  let recipes = null;
  let query = '';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pretty(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? MONTHS[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : (iso || '');
  }
  function short(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? MONTHS[+m[2] - 1] + ' ' + (+m[3]) : (iso || '');
  }
  function recipeById(id) {
    return (recipes.recipes || []).filter(function (recipe) { return recipe.id === id; })[0] || null;
  }
  function readHash() {
    const raw = (location.hash || '').replace(/^#/, '');
    const parts = raw.split('/');
    const view = parts[0] || 'overview';
    const id = parts.slice(1).join('/');
    if (view === 'item' || view === 'items') return { view: 'items', id: id ? decodeURIComponent(id) : '' };
    if (view === 'category' || view === 'categories') return { view: 'categories', id: id ? decodeURIComponent(id) : '' };
    if (view === 'meal' || view === 'meals') return { view: 'meals', id: id ? decodeURIComponent(id) : '' };
    return { view: 'overview', id: '' };
  }
  function go(hash) { location.hash = hash; }

  function chart(series, moneyAxis) {
    const dates = [];
    series.forEach(function (row) {
      row.points.forEach(function (point) {
        if (dates.indexOf(point.date) === -1) dates.push(point.date);
      });
    });
    dates.sort();
    if (!dates.length) return '<p class="meta">Nothing to chart yet.</p>';
    const w = 640, h = 220, pad = { l: 56, r: 16, t: 16, b: 32 };
    let min = Infinity, max = -Infinity;
    series.forEach(function (row) {
      row.points.forEach(function (point) {
        if (point.value < min) min = point.value;
        if (point.value > max) max = point.value;
      });
    });
    if (!(max > min)) {
      const padValue = Math.abs(min) * 0.08 || 1;
      min -= padValue;
      max += padValue;
    }
    const span = max - min;
    function x(date) {
      if (dates.length === 1) return pad.l + (w - pad.l - pad.r) / 2;
      return pad.l + dates.indexOf(date) * (w - pad.l - pad.r) / (dates.length - 1);
    }
    function y(value) { return pad.t + (max - value) * (h - pad.t - pad.b) / span; }
    const label = series.map(function (row) {
      return row.name + ': ' + row.points.map(function (point) {
        return short(point.date) + ' ' + (moneyAxis ? P.money(point.value) : String(point.value));
      }).join(', ');
    }).join('. ');
    let body = '';
    [0, 0.5, 1].forEach(function (t) {
      const value = max - span * t;
      const yy = y(value);
      const text = moneyAxis ? P.money(value) : String(Math.round(value));
      body += '<line x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (w - pad.r) + '" y2="' + yy.toFixed(1) + '" stroke="#e6e1d8" stroke-width="1"></line>';
      body += '<text x="' + (pad.l - 8) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end" fill="#534e47" font-size="12">' + esc(text) + '</text>';
    });
    dates.forEach(function (date) {
      body += '<text x="' + x(date).toFixed(1) + '" y="' + (h - 8) + '" text-anchor="middle" fill="#534e47" font-size="12">' + esc(short(date)) + '</text>';
    });
    series.forEach(function (row) {
      const color = COLORS[row.store] || COLORS.cheapest;
      const pts = row.points.map(function (point) { return x(point.date).toFixed(1) + ',' + y(point.value).toFixed(1); }).join(' ');
      if (row.points.length > 1) body += '<polyline fill="none" stroke="' + color + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="' + pts + '"></polyline>';
      row.points.forEach(function (point) {
        body += '<circle cx="' + x(point.date).toFixed(1) + '" cy="' + y(point.value).toFixed(1) + '" r="5" fill="' + color + '"></circle>';
      });
    });
    return '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(label) + '">' + body + '</svg>';
  }

  function legend(series) {
    return '<ul class="legend">' + series.map(function (row) {
      const color = COLORS[row.store] || COLORS.cheapest;
      return '<li><span class="swatch" style="background:' + color + '"></span>' + esc(row.name) + '</li>';
    }).join('') + '</ul>';
  }

  function views(current) {
    return '<div class="views" role="group" aria-label="Price Watcher views">' +
      ['overview', 'items', 'categories', 'meals'].map(function (id) {
        const label = id === 'overview' ? 'Overview' : id === 'items' ? 'Items' : id === 'categories' ? 'Categories' : 'Meals';
        return '<button type="button" data-view="' + id + '" aria-pressed="' + (current === id ? 'true' : 'false') + '">' + label + '</button>';
      }).join('') + '</div>';
  }

  function head(state) {
    const dates = P.datesOf(doc);
    const when = dates.length === 1 ? pretty(dates[0]) : (dates.length ? pretty(dates[0]) + ' – ' + pretty(dates[dates.length - 1]) : 'no dates yet');
    return '<header class="watch-head"><p class="kicker">Price log</p><h1>Price Watcher</h1>' +
      '<p class="lede">Shelf prices from Publix, Walmart, and Target. ' + esc(when) + '. A price copied from another store stays flagged and is left out of trends and dinner totals.</p>' +
      views(state.view) + '</header>';
  }

  function dinnerTally() {
    const date = P.datesOf(doc).slice(-1)[0];
    let full = 0, partial = 0, none = 0;
    P.dinners(recipes).forEach(function (dinner) {
      const meal = P.mealOn(doc, recipeById(dinner.id), date, null);
      if (meal.cost == null) none += 1;
      else if (meal.partial) partial += 1;
      else full += 1;
    });
    return { date: date, full: full, partial: partial, none: none, total: P.dinners(recipes).length };
  }

  function overview() {
    const dates = P.datesOf(doc);
    const items = Object.keys(doc.items || {}).length;
    let prices = 0;
    Object.keys(doc.items || {}).forEach(function (key) {
      (doc.items[key].quotes || []).forEach(function (quote) { prices += (quote.points || []).length; });
    });
    const tally = dinnerTally();
    const moved = P.movers(doc, 8);
    let movers = '<p class="meta">One snapshot so far' + (dates[0] ? ', ' + esc(pretty(dates[0])) : '') + '. The biggest movers show up after the next weekly snapshot.</p>';
    if (dates.length > 1 && !moved.length) movers = '<p class="meta">No shelf price changed between ' + esc(short(dates[dates.length - 2])) + ' and ' + esc(short(dates[dates.length - 1])) + '.</p>';
    if (moved.length) {
      movers = '<ul class="lines">' + moved.map(function (row) {
        const sign = row.delta > 0 ? '+' : '';
        return '<li><div class="line-top"><span>' + esc(row.name) + '</span><span class="amt">' + sign + esc(P.money(row.delta)) + '</span></div>' +
          '<p class="meta">' + esc(P.STORE_NAMES[row.store] || row.store) + ' · ' + esc(row.product) + ' · ' + esc(P.money(row.from)) + ' to ' + esc(P.money(row.to)) + ' (' + (row.percent > 0 ? '+' : '') + row.percent + '%)</p></li>';
      }).join('') + '</ul>';
    }
    return '<section class="panel"><p class="stat">' + items + '</p><p class="meta">' + items + ' items and ' + prices + ' prices across ' + dates.length + ' snapshot' + (dates.length === 1 ? '' : 's') + '.</p>' +
      '<h2>Dinners today</h2><p>' + tally.full + ' of ' + tally.total + ' dinners have a full cost. ' + tally.partial + ' have a partial cost. ' + tally.none + ' ' + (tally.none === 1 ? 'has' : 'have') + ' no priced ingredients.</p>' +
      '<p class="meta">A dinner is partial when any shop or pantry ingredient has no price that day. Those ingredients are listed, and the missing amount is never guessed.</p>' +
      '<p><button type="button" class="btn" data-view="meals">Open meals</button></p>' +
      '<h2>Biggest movers</h2>' + movers + '</section>';
  }

  function itemList(selected) {
    const keys = Object.keys(doc.items || {}).filter(function (key) {
      const item = doc.items[key];
      const hay = (item.name + ' ' + key).toLowerCase();
      return !query || hay.indexOf(query.toLowerCase()) !== -1;
    }).sort(function (a, b) { return doc.items[a].name.localeCompare(doc.items[b].name); });
    const list = keys.length ? '<ul class="picks">' + keys.map(function (key) {
      const item = doc.items[key];
      return '<li><button type="button" data-item="' + esc(key) + '" aria-pressed="' + (key === selected ? 'true' : 'false') + '"><span>' + esc(item.name) + '</span><small>' + esc(item.category || '') + '</small></button></li>';
    }).join('') + '</ul>' : '<p class="meta">No item matches that search.</p>';
    return '<div class="finder"><label for="q">Search items</label><input id="q" type="search" enterkeyhint="search" autocomplete="off" value="' + esc(query) + '" placeholder="Ground beef, butter, coffee"></div>' + list;
  }

  function itemSeries(key) {
    const item = doc.items[key];
    if (!item) return [];
    return P.STORES.map(function (store) {
      const quotes = (item.quotes || []).filter(function (quote) { return quote.store === store; });
      const preferred = item.defaultId ? quotes.filter(function (quote) { return quote.id === item.defaultId; })[0] : null;
      const chosen = preferred || quotes[0];
      if (!chosen) return null;
      const points = (chosen.points || []).filter(function (point) { return point.estimated !== true; }).map(function (point) {
        return { date: point.date, value: point.price };
      });
      return points.length ? { store: store, name: P.STORE_NAMES[store] || store, points: points } : null;
    }).filter(Boolean);
  }

  function itemDetail(key) {
    const report = P.itemReport(doc, key);
    if (!report) return '';
    const series = itemSeries(key);
    let stats = '';
    report.quotes.forEach(function (quote) {
      const latest = quote.latest;
      const change = quote.delta == null ? 'No earlier snapshot.' : ((quote.delta > 0 ? '+' : '') + P.money(quote.delta) + ' since ' + short(quote.previous.date));
      const pay = latest && typeof latest.pay === 'number' ? ' You pay ' + P.money(latest.pay) + ' (' + (latest.deal || 'deal') + ').' : '';
      stats += '<li><div class="line-top"><span>' + esc(P.STORE_NAMES[quote.store] || quote.store) + '</span><span class="amt">' + (latest ? esc(P.money(latest.price)) : 'No shelf price') + '</span></div>' +
        '<p class="meta">' + esc(quote.name) + (quote.size ? ', ' + esc(quote.size) : '') + '. ' + esc(change) + (quote.lowest != null ? ' Lowest seen ' + esc(P.money(quote.lowest)) + '.' : '') + esc(pay) + '</p>';
      (quote.points || []).forEach(function (point) {
        if (point.estimated === true) {
          stats += '<p class="flag">Estimated from ' + esc(P.STORE_NAMES[point.estimatedFrom] || point.estimatedFrom) + ' on ' + esc(short(point.date)) + '. Not used in the chart.</p>';
        }
      });
    });
    const note = series.every(function (row) { return row.points.length < 2; }) ? '<p class="meta">One price so far, so the chart is a single point. A line appears after the next snapshot.</p>' : '';
    return '<section class="panel"><h2>' + esc(report.name) + '</h2>' + chart(series, true) + legend(series) + note + '<ul class="lines">' + stats + '</ul></section>';
  }

  function items(state) {
    return '<section class="panel">' + itemList(state.id) + '</section>' + (state.id ? itemDetail(state.id) : '');
  }

  function categories(state) {
    const current = state.id || (doc.categories[0] && doc.categories[0].id) || '';
    const chips = '<div class="cats" role="group" aria-label="Categories">' + (doc.categories || []).map(function (category) {
      return '<button type="button" data-category="' + esc(category.id) + '" aria-pressed="' + (category.id === current ? 'true' : 'false') + '">' + esc(category.title) + '</button>';
    }).join('') + '</div>';
    const trend = P.categoryTrend(doc, current);
    const title = ((doc.categories || []).filter(function (category) { return category.id === current; })[0] || {}).title || current;
    const series = trend.map(function (row) {
      return {
        store: row.store,
        name: P.STORE_NAMES[row.store] || row.store,
        points: row.points.filter(function (point) { return point.index != null; }).map(function (point) { return { date: point.date, value: point.index }; })
      };
    }).filter(function (row) { return row.points.length; });
    let sentence = '<p class="meta">No priced items in ' + esc(title) + ' yet.</p>';
    if (series.length) {
      const one = series.every(function (row) { return row.points.length < 2; });
      sentence = one
        ? '<p>With one snapshot, each store\'s index starts at 100. A change such as "up 6% this month" needs a later snapshot.</p>'
        : '<p>' + series.map(function (row) {
          const source = trend.filter(function (item) { return item.store === row.store; })[0];
          const last = source.points[source.points.length - 1];
          const change = last.change == null ? 'no earlier snapshot' : ((last.change > 0 ? 'up ' : 'down ') + Math.abs(last.change) + ' index points');
          return esc(row.name) + ' is ' + change;
        }).join('. ') + '.</p>';
    }
    const averages = trend.map(function (row) {
      const last = row.points[row.points.length - 1];
      if (!last || last.average == null) return '';
      return '<li>' + esc(P.STORE_NAMES[row.store]) + ' average package price ' + esc(P.money(last.average)) + ' across ' + last.items + ' items. Package sizes differ, so this is not a unit price.</li>';
    }).join('');
    return '<section class="panel"><h2>Categories</h2>' + chips + '<h2>' + esc(title) + '</h2>' + sentence +
      (series.length ? chart(series, false) + legend(series) : '') +
      (averages ? '<ul class="lines">' + averages + '</ul>' : '') + '</section>';
  }

  function ingredientLine(row) {
    if (row.missing) {
      const estimated = row.estimatedOnly ? ' Estimated from ' + (P.STORE_NAMES[row.estimatedFrom] || row.estimatedFrom) + ', not counted.' : '';
      return '<li><div class="line-top"><span>' + esc(row.name) + '</span><span class="flag">Missing</span></div><p class="meta">No price on this date.' + esc(estimated) + '</p></li>';
    }
    let how = row.basis === 'scaled'
      ? (row.amount + ' ' + row.unit + ' from the ' + (row.size || 'package') + ' at ' + (P.STORE_NAMES[row.store] || row.store))
      : ('Package price, not scaled to ' + (row.amount != null ? row.amount + ' ' + row.unit : 'the recipe amount'));
    if (row.ranged) how += '. Low end of ' + row.amount + '–' + row.amountMax + ' ' + row.unit;
    if (row.deal) how += '. Deal price (shelf ' + P.money(row.shelf) + ')';
    return '<li><div class="line-top"><span>' + esc(row.name) + '</span><span class="amt">' + esc(P.money(row.cost)) + '</span></div><p class="meta">' + esc(how) + '.</p></li>';
  }

  function meals(state) {
    const dinners = P.dinners(recipes).slice().sort(function (a, b) { return a.title.localeCompare(b.title); });
    const id = state.id && recipeById(state.id) ? state.id : (dinners[0] && dinners[0].id);
    const options = dinners.map(function (dinner) {
      return '<option value="' + esc(dinner.id) + '"' + (dinner.id === id ? ' selected' : '') + '>' + esc(dinner.title) + '</option>';
    }).join('');
    const recipe = recipeById(id);
    if (!recipe) return '<section class="panel"><h2>Meals</h2><p class="meta">No dinners in the cookbook.</p></section>';
    const series = P.mealSeries(doc, recipe);
    const latest = series[series.length - 1];
    const chartSeries = [{
      store: 'cheapest',
      name: 'Cheapest store',
      points: series.filter(function (point) { return point.cost != null; }).map(function (point) { return { date: point.date, value: point.cost }; })
    }];
    const cost = latest && latest.cost != null ? P.money(latest.cost) : 'No cost';
    const partial = latest && latest.partial;
    const serving = latest && latest.perServing != null
      ? (P.money(latest.perServing) + ' per serving' + (partial ? ' of the priced ingredients' : '') + (latest.servings ? ' (' + latest.servings + ' servings)' : ''))
      : 'This recipe has no serving count.';
    const stores = latest ? P.STORES.map(function (store) {
      const meal = latest.byStore[store];
      const amount = meal.cost != null ? P.money(meal.cost) : '—';
      const note = meal.cost == null ? 'No priced ingredients' : (meal.partial ? meal.missing.length + ' missing' : 'Full cost');
      return '<article><p class="who s-' + store + '">' + esc(P.STORE_NAMES[store]) + '</p><strong>' + amount + '</strong><p class="meta">' + esc(note) + (meal.partial && meal.cost != null ? ' · partial' : '') + '</p></article>';
    }).join('') : '';
    const priced = (latest ? latest.ingredients : []).filter(function (row) { return !row.missing; })
      .slice().sort(function (a, b) { return b.cost - a.cost; });
    const expensive = priced.length ? '<ul class="lines">' + priced.slice(0, 5).map(ingredientLine).join('') + '</ul>' : '<p class="meta">No ingredient has a price on this date.</p>';
    const missing = (latest ? latest.ingredients : []).filter(function (row) { return row.missing; });
    const missingList = missing.length ? '<ul class="lines">' + missing.map(ingredientLine).join('') + '</ul>' : '<p class="meta">Every shop and pantry ingredient has a price.</p>';
    const drivers = P.mealDrivers(series);
    let driverHtml = '<p class="meta">One snapshot so far, so nothing has driven a change yet.</p>';
    if (series.length > 1) {
      const changed = drivers.filter(function (row) { return row.kind === 'price' && row.delta; });
      driverHtml = changed.length ? '<ul class="lines">' + changed.map(function (row) {
        const sign = row.delta > 0 ? '+' : '';
        return '<li><div class="line-top"><span>' + esc(row.name) + '</span><span class="amt">' + sign + esc(P.money(row.delta)) + '</span></div><p class="meta">' + esc(P.money(row.from)) + ' to ' + esc(P.money(row.to)) + '</p></li>';
      }).join('') + '</ul>' : '<p class="meta">No ingredient cost changed between the last two snapshots.</p>';
    }
    const chartNote = chartSeries[0].points.length < 2 ? '<p class="meta">One snapshot, so the chart is a single point' + (partial ? ' and the cost is partial' : '') + '.</p>' : '';
    return '<section class="panel"><h2>Meals</h2><div class="finder"><label for="meal">Dinner</label><select id="meal">' + options + '</select></div>' +
      '<p class="pill">' + (partial ? 'Partial' : 'Full cost') + '</p><p class="stat">' + esc(cost) + '</p><p>' + esc(serving) + '</p>' +
      '<p class="meta">Cheapest store for each ingredient. ' + (latest ? esc(pretty(latest.date)) : '') + '.</p>' +
      '<div class="store-costs">' + stores + '</div>' +
      (chartSeries[0].points.length ? chart(chartSeries, true) + legend(chartSeries) + chartNote : '<p class="meta">No cost to chart.</p>') +
      '<h2>Most expensive ingredients</h2>' + expensive +
      '<h2>What changed the cost</h2>' + driverHtml +
      '<h2>Missing prices</h2>' + missingList +
      '<p class="meta">Shop and pantry ingredients are counted. On-hand ingredients and kids\' starch are left out. A package price is used only when the recipe amount and the package size cannot be converted, and that line says so.</p></section>';
  }

  function render() {
    const state = readHash();
    const body = state.view === 'items' ? items(state) : state.view === 'categories' ? categories(state) : state.view === 'meals' ? meals(state) : overview();
    app.innerHTML = head(state) + body;
    bind();
  }

  function onSearch(event) {
    query = event.target.value;
    const state = readHash();
    const panel = app.querySelector('.panel');
    if (!panel) return;
    panel.innerHTML = itemList(state.id);
    panel.querySelectorAll('[data-item]').forEach(function (button) {
      button.addEventListener('click', function () { go('item/' + encodeURIComponent(button.getAttribute('data-item'))); });
    });
    const again = panel.querySelector('#q');
    if (!again) return;
    again.addEventListener('input', onSearch);
    again.focus();
    again.setSelectionRange(query.length, query.length);
  }

  function bind() {
    app.querySelectorAll('[data-view]').forEach(function (button) {
      button.addEventListener('click', function () { go(button.getAttribute('data-view')); });
    });
    app.querySelectorAll('[data-item]').forEach(function (button) {
      button.addEventListener('click', function () { go('item/' + encodeURIComponent(button.getAttribute('data-item'))); });
    });
    app.querySelectorAll('[data-category]').forEach(function (button) {
      button.addEventListener('click', function () { go('category/' + encodeURIComponent(button.getAttribute('data-category'))); });
    });
    const input = app.querySelector('#q');
    if (input) input.addEventListener('input', onSearch);
    const meal = app.querySelector('#meal');
    if (meal) meal.addEventListener('change', function () { go('meal/' + encodeURIComponent(meal.value)); });
  }

  function showCurrentNav() {
    const current = document.querySelector('.nav a[aria-current="page"]');
    if (current && current.scrollIntoView) current.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }

  function boot() {
    showCurrentNav();
    Promise.all([
      fetch('../shopping/data/prices.json', { cache: 'no-cache' }).then(function (res) { if (!res.ok) throw new Error('prices'); return res.json(); }),
      fetch('../recipes/data/recipes.json', { cache: 'no-cache' }).then(function (res) { if (!res.ok) throw new Error('recipes'); return res.json(); })
    ]).then(function (pair) {
      doc = pair[0];
      recipes = pair[1];
      render();
      window.addEventListener('hashchange', render);
    }).catch(function () {
      app.innerHTML = '<p class="notice">The price log could not be loaded.</p>';
    });
  }
  boot();
})();

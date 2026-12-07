(function () {
  'use strict';
  const K = window.KitchenState;
  const S = window.KitchenShopping;
  const ST = window.KitchenStores;
  const $ = id => document.getElementById(id);
  let catalog = {};
  let weeksDoc = { weeks: [] };
  let listDoc = { weeks: {} };
  let store = S.emptyStore();
  let weekId = '';
  let planWeek = null;
  let list = null;
  let recovery = '';
  let storesDoc = null;
  const openSwaps = new Set();
  let today = '';
  let mealFilter = 'all';

  function announce(text) { $('live').textContent = ''; setTimeout(function () { $('live').textContent = text; }, 30); }

  function captureFocus() {
    const el = document.activeElement;
    if (!el || el === document.body || typeof el.closest !== 'function') return null;
    if (!el.closest('#app')) return null;
    return {
      id: el.id || '',
      act: el.getAttribute('data-act') || '',
      dataId: el.getAttribute('data-id') || '',
      dataStore: el.getAttribute('data-store') || ''
    };
  }

  function restoreFocus(token) {
    if (!token) return;
    const esc = window.CSS && CSS.escape ? CSS.escape : function (value) { return String(value); };
    let el = token.id ? document.getElementById(token.id) : null;
    if (!el && token.act && token.dataStore) el = document.querySelector('#app [data-act="' + esc(token.act) + '"][data-store="' + esc(token.dataStore) + '"]');
    if (!el && token.act && token.dataId) el = document.querySelector('#app [data-act="' + esc(token.act) + '"][data-id="' + esc(token.dataId) + '"]');
    if (!el && token.act) el = document.querySelector('#app [data-act="' + esc(token.act) + '"]');
    if (!el && token.act === 'remove') el = document.getElementById('newItem');
    if (!el || document.activeElement === el) return;
    const box = el.getBoundingClientRect();
    const inView = box.bottom > 0 && box.top < window.innerHeight && box.right > 0 && box.left < window.innerWidth;
    el.focus(inView ? { preventScroll: true } : undefined);
  }

  function bucket() {
    if (!store.weeks[weekId]) store.weeks[weekId] = { checked: {}, added: [], occ: [], picks: {} };
    if (!store.weeks[weekId].occ) store.weeks[weekId].occ = [];
    if (!store.weeks[weekId].picks) store.weeks[weekId].picks = {};
    if (store.weeks[weekId].allAt !== 'publix' && store.weeks[weekId].allAt !== 'walmart' && store.weeks[weekId].allAt !== 'target') store.weeks[weekId].allAt = '';
    return store.weeks[weekId];
  }

  function weekAllAt() { return bucket().allAt || ''; }

  function weekPicks() {
    return { schema: ST.PICKS_SCHEMA, schemaVersion: 1, picks: bucket().picks };
  }

  function priceDay() { return ST.shoppingDate(planWeek, today); }

  function load() {
    const raw = localStorage.getItem(S.STORAGE_KEY);
    try { store = S.readStore(raw); }
    catch (error) {
      localStorage.setItem(S.STORAGE_KEY + '.unreadable', raw);
      recovery = 'The saved checks on this device could not be read, so the list starts fresh. A copy is kept under ' + S.STORAGE_KEY + '.unreadable.';
      store = S.emptyStore();
    }
    if (!store.prefs) store.prefs = { hideChecked: false };
    if (store.prefs.sortBy !== 'department') store.prefs.sortBy = 'location';
  }

  function save() { localStorage.setItem(S.STORAGE_KEY, JSON.stringify(store)); }

  // Picks used to live in one list for every week. Keep them for the week that is open now, then drop that list.
  function takeOverOldPicks() {
    let raw = null;
    try { raw = localStorage.getItem(ST.PICKS_KEY); } catch (e) { return; }
    if (raw == null) return;
    const b = bucket();
    const adopted = ST.adoptLegacyPicks(b.picks, ST.readPicks(raw));
    if (JSON.stringify(adopted) !== JSON.stringify(b.picks)) {
      b.picks = adopted;
      save();
    }
    try { localStorage.removeItem(ST.PICKS_KEY); } catch (e) { /* this browser can keep the old key */ }
  }

  function manualItem(a) {
    return { checkKey: 'm|' + a.id, key: 'm|' + a.id, name: a.label, qty: '', for: ['Added by hand'], note: '', manual: true, manualId: a.id, sectionId: a.section, kind: 'manual' };
  }

  function onListKeys() {
    const keys = new Set();
    list.sections.forEach(function (s) { s.items.forEach(function (i) { keys.add(i.key); }); });
    bucket().occ.forEach(function (k) { keys.add(k); });
    return keys;
  }

  function occEntry(key) { return ((storesDoc && storesDoc.occasionally) || []).find(function (o) { return o.key === key; }) || null; }

  // Every line on this week's list: the planned items, anything tapped in from Occasionally, and items added by hand.
  function allItemRows() {
    const b = bucket();
    const rows = [];
    const planned = new Set();
    list.sections.forEach(function (s) {
      s.items.forEach(function (i) {
        planned.add(i.key);
        rows.push(Object.assign({}, i, { sectionId: s.id, kind: 'list' }));
      });
    });
    if (storesDoc) {
      b.occ.forEach(function (key) {
        const o = occEntry(key);
        const entry = ST.entryOf(storesDoc, key);
        if (!o || !entry || planned.has(key)) return;
        rows.push({ key: key, name: o.name, qty: '', note: entry.note || '', for: ['Occasionally' + (o.who ? ' · ' + o.who : '')], checkKey: 'occ|' + key, sectionId: entry.dept || 'pantry', kind: 'occ' });
      });
      rows.forEach(function (r) { r.info = ST.describe(storesDoc, weekPicks(), today, r.key, r.sectionId, priceDay(), weekAllAt()); });
    }
    b.added.forEach(function (a) { rows.push(manualItem(a)); });
    return rows;
  }

  function mealRows() {
    const rows = allItemRows();
    if (!mealFilter || mealFilter === 'all') return rows;
    return rows.filter(function (r) { return (r.mealIds || []).indexOf(mealFilter) !== -1; });
  }

  function storeIdsInOrder() {
    return storesDoc && storesDoc.stores ? Object.keys(storesDoc.stores) : [];
  }

  function activeStore() {
    if (!storesDoc) return 'all';
    return ST.chosenStoreFilter(store.prefs && store.prefs.storeFilter, ST.storeTallies(mealRows(), storeIdsInOrder()));
  }

  function visibleRows() {
    return ST.rowsForStore(mealRows(), activeStore());
  }

  function selectedMeal() {
    return (list.meals || []).find(function (m) { return m.id === mealFilter; }) || null;
  }

  function counts() {
    const b = bucket();
    const rows = visibleRows();
    const done = rows.filter(function (r) { return b.checked[r.checkKey]; }).length;
    return { done: done, total: rows.length };
  }

  function storeClass(id) { return 's-' + String(id || 'none').replace(/[^a-z0-9]/gi, ''); }
  function storeName(id) { return id && storesDoc.stores[id] ? storesDoc.stores[id].name : 'No store yet'; }
  function dealPill(label, kind) {
    const cls = kind === 'bogo' ? 'bogo' : kind === 'rollback' ? 'rollback' : kind === 'pricecut' ? 'pricecut' : 'sale';
    return '<span class="deal ' + cls + '">' + K.esc(label) + '</span>';
  }
  function storeBadge(id) {
    const short = storeName(id).split(' ')[0];
    return '<span class="store ' + storeClass(id) + '">' + K.esc(short) + '</span>';
  }
  function flagChips(option) {
    return (option.flags || []).filter(function (f) { return ST.FLAG_LABEL[f]; }).map(function (f) { return '<span class="flag f-' + K.esc(f) + '">' + K.esc(ST.FLAG_LABEL[f]) + '</span>'; }).join('');
  }
  function priceText(option, info) {
    if (info && info.priceFrom && typeof info.priceFrom.pay === 'number') {
      return '~' + ST.money(info.priceFrom.pay) + ', est. from ' + shortStore(info.priceFrom.store) + ' price';
    }
    return typeof option.price === 'number' ? ST.money(option.price) : 'price not checked';
  }

  function whereHtml(info, spell) {
    if (!info) return '';
    const loc = info.loc;
    if (loc.group === ST.NOT_LOOKED_UP) return '<span class="where unknown"><b>' + K.esc(ST.NOT_LOOKED_UP) + '</b></span>';
    return '<span class="where ' + storeClass(loc.store) + (loc.sure ? '' : ' unknown') + '"><b>' + K.esc(loc.group) + '</b>' +
      (loc.cat ? '<i>' + K.esc(loc.cat) + '</i>' : '') + (loc.sure || !spell ? '' : '<i>not looked up yet</i>') + '</span>';
  }

  function buyHtml(info) {
    if (!info || !info.entry) return '';
    const o = info.option;
    if (!o && info.forcedStore) {
      const from = info.swapFrom ? '<span class="from">' + K.esc(info.swapFrom.name) + '</span> — ' : '';
      const price = info.priceFrom ? K.esc(priceText(null, info)) : 'Price not checked';
      return '<span class="buy none">' + from + 'No ' + K.esc(shortStore(info.forcedStore)) + ' match in the lookup. ' + price + '.</span>';
    }
    if (!o) return '<span class="buy none">No default pick yet. Open Swap to choose.</span>';
    const warn = o.warn ? '<span class="warn">' + K.esc(o.warn) + '</span>' : '';
    const deal = info.deal ? dealPill(ST.dealLabel(info.deal), info.deal.kind) : '';
    const swapped = info.swapFrom ? '<span class="swapped"><span class="from">' + K.esc(info.swapFrom.name) + '</span> swapped for</span>' : '';
    return swapped + '<span class="buy"><span class="store ' + storeClass(o.store) + '">' + K.esc(storeName(o.store)) + '</span><strong>' + K.esc(o.name) + '</strong>' +
      (o.size ? '<span class="size">' + K.esc(o.size) + '</span>' : '') + '<span class="price">' + K.esc(priceText(o, info)) + '</span></span>' +
      (deal || flagChips(o) ? '<span class="tags">' + deal + flagChips(o) + '</span>' : '') + warn;
  }

  function alertsHtml(info) {
    if (!info || !info.alerts.length) return '';
    return '<span class="tags">' + alertPills(info) + '</span>';
  }

  // A deal on a different brand than the pick (alertOnly) reads as "Also on sale", and does not light up the row.
  function alertPills(info) {
    return info.alerts.map(function (a) {
      const store = storeName(a.store || 'publix').split(' ')[0];
      const prefix = a.alertOnly ? ('Also at ' + store + ': ') : (store + ' ');
      const thru = a.to ? ' · thru ' + ST.shortDate(a.to) : '';
      return dealPill(prefix + a.text + thru, a.alertOnly ? 'sale' : a.kind);
    }).join('');
  }

  function optionHtml(key, o, info) {
    const sel = !!info.option && info.option.id === o.id;
    const live = ST.liveDeal(o.deal, today, ST.storeAsOf(storesDoc, o.store), o.store, storesDoc);
    const def = ST.defaultOption(info.entry);
    const rid = 'sw-' + key.replace(/[^a-z0-9-]/gi, '-') + '-' + o.id;
    return '<label class="opt' + (sel ? ' sel' : '') + '"><input type="radio" id="' + K.esc(rid) + '" name="sw-' + K.esc(key) + '" value="' + K.esc(o.id) + '" data-key="' + K.esc(key) + '"' + (sel ? ' checked' : '') + '>' +
      '<span class="o-body"><span class="o-top"><span class="store ' + storeClass(o.store) + '">' + K.esc(storeName(o.store)) + '</span><span class="o-name">' + K.esc(o.name) + (o.size ? ' <small>' + K.esc(o.size) + '</small>' : '') + '</span></span>' +
      '<span class="o-meta"><span class="price">' + K.esc(priceText(o)) + '</span>' + (def && def.id === o.id ? '<span class="flag f-default">Family default</span>' : '') +
        (live ? dealPill(ST.dealLabel(live), live.kind) : '') + flagChips(o) + '</span>' +
      (o.aisle ? '<span class="o-aisle">' + K.esc(o.aisle) + '</span>' : '') +
      (o.warn ? '<span class="warn">' + K.esc(o.warn) + '</span>' : '') +
      (o.note ? '<span class="o-note">' + K.esc(o.note) + '</span>' : '') + '</span>' +
      (o.url ? '<a class="o-link" href="' + K.esc(o.url) + '" target="_blank" rel="noopener noreferrer" aria-label="Open ' + K.esc(o.name) + ' in a new tab">Open</a>' : '') + '</label>';
  }

  function swapFoot(key, info) {
    const stayed = 'A store you pick stays for this week on this device. Next week the list goes back to the cheapest store for this brand.';
    if (info.overridden) {
      return stayed + ' <button type="button" class="btn-quiet" data-act="pick-reset" data-key="' + K.esc(key) + '">Clear this week\'s pick</button>';
    }
    if (info.byPrice) return 'Showing the cheapest store for this brand. ' + stayed;
    return 'A store you pick stays for this week on this device. The family default comes from the kitchen repo.';
  }

  function swapHtml(key, label, info) {
    if (!info || !info.entry || info.optionCount < 2) return '';
    const names = info.carrying.map(function (s) { return storeName(s).split(' ')[0]; }).join(' · ');
    return '<details class="swap" data-key="' + K.esc(key) + '"' + (openSwaps.has(key) ? ' open' : '') + '><summary><span class="swap-label">Swap</span><span class="swap-count">' + info.optionCount + (info.optionCount === 1 ? ' option' : ' options') + '</span>' + (names ? '<span class="swap-stores">' + K.esc(names) + '</span>' : '') + '</summary>' +
      '<div class="opts" role="radiogroup" aria-label="Options for ' + K.esc(label) + '">' + info.entry.options.map(function (o) { return optionHtml(key, o, info); }).join('') +
      '<p class="swap-foot">' + swapFoot(key, info) + '</p></div></details>';
  }

  function itemHtml(item, b) {
    const on = !!b.checked[item.checkKey];
    const id = 'c-' + item.checkKey.replace(/[^a-z0-9-]/gi, '-');
    const info = item.info;
    const forLine = item.for && item.for.length ? '<span class="for">' + item.for.map(function (f) { return '<span>' + K.esc(f) + '</span>'; }).join('') + '</span>' : '';
    const note = item.note ? '<span class="note">' + K.esc(item.note) + '</span>' : '';
    const remove = item.manual ? '<button type="button" class="btn-quiet rm" data-act="remove" data-id="' + K.esc(item.manualId) + '" aria-label="Remove ' + K.esc(item.name) + '">Remove</button>'
      : item.kind === 'occ' ? '<button type="button" class="btn-quiet rm" data-act="occ-remove" data-key="' + K.esc(item.key) + '" aria-label="Take ' + K.esc(item.name) + ' off this week">Remove</button>' : '';
    return '<li class="item' + (on ? ' on' : '') + (info && info.onSale ? ' has-deal' : '') + '"><input type="checkbox" id="' + id + '" data-key="' + K.esc(item.checkKey) + '"' + (on ? ' checked' : '') + '>' +
      '<label for="' + id + '"><span class="box" aria-hidden="true"></span><span class="what">' + whereHtml(info) + '<span class="name">' + K.esc(item.name) + '</span>' +
      (item.qty ? '<span class="amt">' + K.esc(item.qty) + '</span>' : '') + buyHtml(info) + alertsHtml(info) + forLine + note + '</span></label>' + remove +
      swapHtml(item.key, item.name, info) + '</li>';
  }

  function sectionHtml(group, b) {
    const items = group.items;
    if (!items.length) return '';
    const left = items.filter(function (i) { return !b.checked[i.checkKey]; }).length;
    const hid = store.prefs.hideChecked && left === 0;
    let est = '';
    if (storesDoc) {
      const groupTally = ST.rowsCost(items, tallyOptions());
      if (groupTally.priced) est = ' · ' + estText(groupTally);
    }
    return '<section class="aisle' + (hid ? ' all-done' : '') + '" aria-labelledby="h-' + K.esc(group.id) + '"><div class="aisle-head"><h2 id="h-' + K.esc(group.id) + '">' + K.esc(group.title) + '</h2><span class="left">' + (left ? left + ' left' : 'Done') + K.esc(est) + '</span></div>' +
      (group.hint ? '<p class="hint">' + K.esc(group.hint) + '</p>' : '') +
      '<ul class="items">' + items.map(function (i) { return itemHtml(i, b); }).join('') + '</ul></section>';
  }

  function sectionOptions() {
    const ids = (listDoc.sections || []).map(function (s) { return s; });
    return ids.map(function (s) { return '<option value="' + K.esc(s.id) + '"' + (s.id === 'pantry' ? ' selected' : '') + '>' + K.esc(s.title) + '</option>'; }).join('');
  }

  // The store-section view the page always had: Produce, Meat and deli, Dairy, and so on.
  function groupsByDepartment(rows) {
    const known = new Set((listDoc.sections || []).map(function (s) { return s.id; }));
    const groups = (listDoc.sections || []).map(function (s) {
      return { id: s.id, title: s.title, hint: s.hint || '', items: rows.filter(function (r) { return r.sectionId === s.id; }) };
    });
    const loose = rows.filter(function (r) { return !known.has(r.sectionId); });
    if (loose.length) groups.push({ id: 'added', title: 'Added by hand', hint: '', items: loose });
    return groups.filter(function (g) { return g.id !== 'other' || g.items.length; });
  }

  function groupsForRender(rows) {
    const one = activeStore();
    // Publix has an aisle order. Another store's list is grouped by grocery section, since those items share one location name.
    const byAisle = storesDoc && store.prefs.sortBy === 'location' && (one === 'all' || one === 'publix');
    if (byAisle) {
      return ST.groupByLocation(storesDoc, rows).map(function (g) {
        const id = 'loc-' + g.id.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        const partial = g.items.some(function (r) { return r.info && r.info.loc && !r.info.loc.sure; });
        const hint = g.title === ST.NOT_LOOKED_UP ? 'No aisle in the lookup yet. Check the shelf or ask an associate.'
          : partial ? (g.place ? g.place + '. ' : '') + 'Department only for some items; exact spots not looked up yet.' : g.place;
        return { id: id, title: g.title, hint: hint || '', items: g.items };
      });
    }
    return groupsByDepartment(rows);
  }

  function cardHtml(o, b, onList) {
    const entry = ST.entryOf(storesDoc, o.key);
    const info = ST.describe(storesDoc, weekPicks(), today, o.key, entry.dept || 'pantry', priceDay(), weekAllAt());
    const mine = b.occ.indexOf(o.key) !== -1;
    const state = mine ? '<span class="c-state">On this week\'s list</span>' : onList.has(o.key) ? '<span class="c-state">Already on this week\'s list</span>'
      : '<button type="button" class="btn-ghost add-btn" data-act="occ-add" data-key="' + K.esc(o.key) + '" aria-label="Add ' + K.esc(o.name) + ' to this week">Add</button>';
    return '<li class="pick' + (info.onSale ? ' has-deal' : '') + '"><div class="c-row"><div class="c-main">' + whereHtml(info, true) +
      '<span class="c-name">' + K.esc(o.name) + (o.who ? '<span class="c-who">' + K.esc(o.who) + '</span>' : '') + '</span>' +
      (info.option && info.option.name !== o.name ? '<span class="buy"><span class="store ' + storeClass(info.option.store) + '">' + K.esc(storeName(info.option.store)) + '</span><strong>' + K.esc(info.option.name) + '</strong>' + (info.option.size ? '<span class="size">' + K.esc(info.option.size) + '</span>' : '') + '<span class="price">' + K.esc(priceText(info.option)) + '</span></span>' : '') +
      ((info.deal || info.alerts.length) ? '<span class="tags">' + (info.deal ? dealPill(ST.dealLabel(info.deal), info.deal.kind) : '') + alertPills(info) + '</span>' : '') +
      (info.option && info.option.warn ? '<span class="warn">' + K.esc(info.option.warn) + '</span>' : '') +
      '</div>' + state + '</div>' + swapHtml(o.key, o.name, info) + '</li>';
  }

  function occasionallyHtml(b) {
    if (!storesDoc) return '';
    const entries = ST.occasionallyEntries(storesDoc);
    const onList = onListKeys();
    const fav = entries.filter(function (o) { return o.group === 'favorites'; });
    const more = entries.filter(function (o) { return o.group === 'staples'; });
    if (!fav.length && !more.length) return '';
    return '<section class="extras occasionally no-print" aria-labelledby="h-occ"><div class="aisle-head"><h2 id="h-occ">Occasionally</h2><span class="left">' + fav.length + ' favorites</span></div>' +
      '<p class="hint">Not on the weekly list. Tap Add to put one on this week.</p>' +
      '<ul class="picks">' + fav.map(function (o) { return cardHtml(o, b, onList); }).join('') + '</ul>' +
      (more.length ? '<details class="more"><summary>More we sometimes buy <span>' + more.length + '</span></summary><ul class="picks">' + more.map(function (o) { return cardHtml(o, b, onList); }).join('') + '</ul></details>' : '') + '</section>';
  }

  function interestedSubhead(items) {
    const stores = [];
    let earliest = null;
    let hasUndated = false;
    items.forEach(function (d) {
      (d.offers || []).forEach(function (o) {
        if (o.store && stores.indexOf(o.store) === -1) stores.push(o.store);
        if (o.to) { if (!earliest || o.to < earliest) earliest = o.to; }
        else hasUndated = true;
      });
    });
    const names = stores.map(function (s) { return storeName(s).split(' ')[0]; });
    let text = names.join(' · ');
    if (earliest) text += ' · through ' + ST.shortDate(earliest);
    if (hasUndated) text += (earliest ? '. Undated deals last until the next store refresh' : ' · until the next store refresh');
    return text;
  }
  function offerHtml(o) {
    const bits = [storeBadge(o.store)];
    if (typeof o.price === 'number') bits.push('<span class="price">' + K.esc(ST.money(o.price)) + '</span>');
    if (o.size) bits.push('<span class="size">' + K.esc(o.size) + '</span>');
    bits.push(dealPill(ST.dealLabel(o), o.kind));
    return '<span class="c-offer">' + bits.join('') + '</span>';
  }
  function interestedHtml(b) {
    if (!storesDoc) return '';
    const items = ST.interestingFor(storesDoc, onListKeys(), today);
    if (!items.length) return '';
    return '<section class="extras interested no-print" aria-labelledby="h-int"><div class="aisle-head"><h2 id="h-int">You might be interested in</h2><span class="left">' + K.esc(interestedSubhead(items)) + '</span></div>' +
      '<p class="hint">Deals at the local Publix, Target, and Walmart, picked for keto and short ingredient lists. Read the label first.</p>' +
      '<ul class="picks">' + items.map(function (d) {
        const added = b.added.some(function (a) { return a.label === d.name; });
        const badges = (d.stores || []).map(storeBadge).join('');
        const offers = (d.offers || []).map(offerHtml).join('');
        return '<li class="pick has-deal"><div class="c-row"><div class="c-main"><span class="c-name">' + K.esc(d.name) + '</span>' +
          (badges ? '<span class="c-stores">' + badges + '</span>' : '') +
          (offers ? '<span class="c-offers">' + offers + '</span>' : '') +
          '<span class="c-why">' + K.esc(d.why) + '</span></div>' +
          (added ? '<span class="c-state">On the list</span>' : '<button type="button" class="btn-ghost add-btn" data-act="int-add" data-i="' + d.index + '" aria-label="Add ' + K.esc(d.name) + ' to this week">Add</button>') + '</div></li>';
      }).join('') + '</ul></section>';
  }

  function storeLineHtml() {
    if (!storesDoc) return '';
    const home = storesDoc.stores[storesDoc.defaultStore];
    const old = Math.floor((Date.parse(today + 'T12:00:00Z') - Date.parse(storesDoc.asOf + 'T12:00:00Z')) / 86400000) > 7;
    return '<p class="storeline"><span class="pin" aria-hidden="true"></span><span><strong>' + K.esc(home.name) + '</strong> · ' + K.esc(home.place) + '</span></p>' +
      '<p class="asof' + (old ? ' stale' : '') + '">Aisles, prices and deals checked ' + K.esc(ST.shortDate(storesDoc.asOf)) + '.' + (old ? ' Deals may have ended, so only ones still running are highlighted.' : '') + '</p>';
  }

  function shortStore(id) { return storeName(id).split(' ')[0]; }

  function tallyOptions() {
    const checked = bucket().checked || {};
    return { asOf: priceDay(), doc: storesDoc, checked: checked };
  }

  function estText(tally) {
    if (!tally || !tally.priced) return '';
    const partial = Math.round(tally.left * 100) !== Math.round(tally.amount * 100);
    return partial ? 'est. ' + ST.money(tally.left) + ' left' : 'est. ' + ST.money(tally.amount);
  }

  function missingNote(tally) {
    const n = tally.missingOpen != null && tally.open < tally.count ? tally.missingOpen : tally.missing;
    if (!n) return '';
    return n + (n === 1 ? ' item without a price' : ' items without a price');
  }

  function sumTallies(tallies) {
    const all = { id: 'all', count: 0, open: 0, amount: 0, left: 0, priced: 0, missing: 0, missingOpen: 0, borrowed: 0 };
    tallies.forEach(function (t) {
      all.count += t.count;
      all.open += t.open;
      all.amount += t.amount;
      all.left += t.left;
      all.priced += t.priced;
      all.missing += t.missing;
      all.missingOpen += t.missingOpen;
      all.borrowed += t.borrowed || 0;
    });
    all.amount = Math.round(all.amount * 100) / 100;
    all.left = Math.round(all.left * 100) / 100;
    return all;
  }

  function costSentence(tally) {
    if (!tally || !tally.priced) return '';
    const partial = Math.round(tally.left * 100) !== Math.round(tally.amount * 100);
    return partial ? 'About ' + ST.money(tally.left) + ' left of ' + ST.money(tally.amount) : 'About ' + ST.money(tally.amount);
  }

  function summaryText(base, tallies, all, active) {
    const focus = active === 'all' ? all : tallies.filter(function (t) { return t.id === active; })[0];
    const bits = [];
    const cost = costSentence(focus);
    if (cost) bits.push(cost);
    const missing = focus ? missingNote(focus) : '';
    if (missing) bits.push(missing);
    if (focus && focus.borrowed) bits.push(focus.borrowed + (focus.borrowed === 1 ? ' price estimated from another store' : ' prices estimated from another store'));
    if (active === 'all') {
      const assigned = tallies.reduce(function (n, t) { return n + t.count; }, 0);
      const loose = base.length - assigned;
      if (loose) bits.push(loose + (loose === 1 ? ' item is not assigned to a store' : ' items are not assigned to a store'));
      const breakdown = tallies.filter(function (t) { return t.priced; }).map(function (t) {
        return shortStore(t.id) + ' ' + estText(t);
      }).join(' · ');
      if (breakdown) bits.push(breakdown);
    }
    return bits.length ? bits.join('. ') + '.' : '';
  }

  function allAtHtml() {
    if (!storesDoc) return '';
    const current = weekAllAt();
    const choices = [
      { id: 'off', label: 'Cheapest' },
      { id: 'publix', label: 'Publix' },
      { id: 'walmart', label: 'Walmart' },
      { id: 'target', label: 'Target' }
    ];
    const buttons = choices.map(function (choice) {
      const on = choice.id === 'off' ? current === '' : current === choice.id;
      const cls = choice.id ? ' ' + storeClass(choice.id) : '';
      return '<button type="button" class="store-chip all-at-chip' + cls + '" data-act="all-at" data-store="' + K.esc(choice.id) + '" aria-pressed="' + on + '">' + K.esc(choice.label) + '</button>';
    }).join('');
    return '<div class="all-at no-print"><span class="all-at-label" id="allAtLabel">Get it all at</span><div class="store-chips" role="group" aria-labelledby="allAtLabel">' + buttons + '</div></div>';
  }

  function storeFilterHtml() {
    if (!storesDoc) return '';
    const base = mealRows();
    const tallies = ST.storeTallies(base, storeIdsInOrder(), tallyOptions());
    if (!tallies.length) return '';
    const active = activeStore();
    const all = sumTallies(tallies);
    all.count = base.length;
    function chip(id, label, tally, pressed) {
      const est = estText(tally);
      return '<button type="button" class="store-chip' + (id === 'all' ? '' : ' ' + storeClass(id)) + '" data-act="store-filter" data-store="' + K.esc(id) + '" aria-pressed="' + pressed + '">' +
        '<span class="who">' + K.esc(label) + ' <span class="n">' + tally.count + '</span></span>' +
        (est ? '<span class="est">' + K.esc(est) + '</span>' : '') + '</button>';
    }
    const chips = [chip('all', 'All', all, active === 'all')];
    tallies.forEach(function (t) { chips.push(chip(t.id, shortStore(t.id), t, active === t.id)); });
    const noteText = summaryText(base, tallies, all, active);
    const note = noteText ? '<p class="store-total" id="storeStatus">' + K.esc(noteText) + '</p>' : '';
    return '<div class="store-filter no-print"><div class="store-chips" role="group" aria-label="Shopping list for one store">' + chips.join('') + '</div>' + note + '</div>';
  }

  function mealFilterHtml() {
    const meals = list.meals || [];
    if (!meals.length) return '';
    const meal = selectedMeal();
    const options = ['<option value="all"' + (mealFilter === 'all' ? ' selected' : '') + '>All meals</option>']
      .concat(meals.map(function (m) {
        return '<option value="' + K.esc(m.id) + '"' + (mealFilter === m.id ? ' selected' : '') + '>' + K.esc(m.label) + '</option>';
      }));
    const status = meal
      ? 'Showing items for ' + meal.label + '.'
      : 'Showing the full list for this week.';
    return '<div class="meal-filter no-print"><label for="mealFilter">Show items for</label>' +
      '<select id="mealFilter" data-act="meal-filter" aria-describedby="mealStatus">' + options.join('') + '</select>' +
      '<p class="meal-status" id="mealStatus">' + K.esc(status) + '</p></div>';
  }

  function sortToggleHtml() {
    if (!storesDoc) return '';
    const loc = store.prefs.sortBy === 'location';
    return '<div class="seg no-print" role="group" aria-label="Sort the list"><button type="button" class="btn-ghost" data-act="sort" data-mode="location" aria-pressed="' + loc + '">By store location</button>' +
      '<button type="button" class="btn-ghost" data-act="sort" data-mode="department" aria-pressed="' + !loc + '">By section</button></div>';
  }

  function render() {
    today = K.easternISODate(new Date());
    const focus = captureFocus();
    const b = bucket();
    const c = counts();
    const pct = c.total ? Math.round(100 * c.done / c.total) : 0;
    const rows = visibleRows();
    const viewing = activeStore();
    const groups = groupsForRender(rows);
    const shownOnHand = (list.onHand || []).filter(function (o) {
      return mealFilter === 'all' || (o.mealIds || []).indexOf(mealFilter) !== -1;
    });
    const onHand = shownOnHand.length
      ? '<p class="on-hand"><strong>Already on hand, not listed:</strong> ' + shownOnHand.map(function (o) { return K.esc(o.name) + ' (' + K.esc(o.for) + ')'; }).join('; ') + '.</p>' : '';
    const meal = selectedMeal();
    let emptyMeal = '';
    if (!rows.length && meal && viewing !== 'all') {
      emptyMeal = '<p class="empty-meal">Nothing for ' + K.esc(meal.label) + ' is at ' + K.esc(shortStore(viewing)) + '. Those items still show under All stores or All meals.</p>';
    } else if (!rows.length && meal) {
      emptyMeal = '<p class="empty-meal">Nothing on this week\'s list is tagged for ' + K.esc(meal.label) + '. Those items still show under All meals.</p>';
    } else if (!rows.length && viewing !== 'all') {
      emptyMeal = '<p class="empty-meal">Nothing on this week\'s list is at ' + K.esc(shortStore(viewing)) + '. Those items still show under All stores.</p>';
    }
    const extras = mealFilter === 'all' && viewing === 'all' ? interestedHtml(b) + occasionallyHtml(b) : '';
    const scope = viewing === 'all' ? 'in the cart' : 'at ' + shortStore(viewing);
    $('app').innerHTML =
      (recovery ? '<div class="banner" role="alert">' + K.esc(recovery) + '</div>' : '') +
      '<section class="shop-head"><p class="kicker">' + K.esc(list.title) + '</p><h1>Shopping list</h1>' +
      '<p class="lede">' + K.esc(list.note) + '</p>' + storeLineHtml() +
      mealFilterHtml() +
      allAtHtml() +
      storeFilterHtml() +
      onHand +
      '<div class="progress" role="group" aria-label="Progress"><div class="count-row"><div class="count"><strong id="done">' + c.done + '</strong> of <span id="total">' + c.total + '</span> ' + K.esc(scope) + '</div>' +
        '<button type="button" class="btn-ghost toggle no-print" data-act="hide" aria-pressed="' + !!store.prefs.hideChecked + '"><span class="dot" aria-hidden="true"></span>Hide checked</button></div>' +
        '<div class="bar" aria-hidden="true"><span style="width:' + pct + '%"></span></div></div>' +
      '<div class="tools no-print">' +
        '<button type="button" class="btn-ghost" data-act="copy" aria-label="Copy the list as plain text">Copy</button>' +
        (navigator.share ? '<button type="button" class="btn-ghost" data-act="share" aria-label="Share the list as plain text">Share</button>' : '') +
        '<button type="button" class="btn-ghost" data-act="print">Print</button>' +
        sortToggleHtml() +
      '</div></section>' +
      '<div class="aisles' + (store.prefs.hideChecked ? ' hide-checked' : '') + '">' + emptyMeal + groups.map(function (g) { return sectionHtml(g, b); }).join('') + '</div>' +
      extras +
      '<form class="add no-print" id="addForm"><label for="newItem" class="add-label">Add an item</label><div class="add-row"><input id="newItem" type="text" maxlength="120" autocomplete="off" placeholder="Paper towels, coffee…" enterkeyhint="done"><label class="sr" for="newSection">Store section</label><select id="newSection">' + sectionOptions() + '</select><button type="submit" class="btn">Add</button></div></form>' +
      '<div class="reset-row no-print"><button type="button" class="btn-danger" data-act="clear"' + (c.done ? '' : ' disabled') + '>Clear checked</button><span class="meta">Unchecks everything for this week. Added items stay.</span></div>' +
      '<details class="banner device-note no-print"><summary>Checks and picks stay on this device</summary><p>Your checks, added items, and store picks are saved in this browser for the week you have open. A store pick does not carry into the next week. They do not sync to another phone. Use Copy or Share to send the list to someone else.</p></details>';
    restoreFocus(focus);
  }

  function updateCounts() {
    const c = counts();
    $('done').textContent = c.done;
    const bar = document.querySelector('.bar span');
    if (bar) bar.style.width = (c.total ? Math.round(100 * c.done / c.total) : 0) + '%';
    const clear = document.querySelector('[data-act="clear"]');
    if (clear) clear.disabled = !c.done;
    refreshEstimates();
  }

  function refreshEstimates() {
    if (!storesDoc) return;
    const opts = tallyOptions();
    const base = mealRows();
    const tallies = ST.storeTallies(base, storeIdsInOrder(), opts);
    const all = sumTallies(tallies);
    all.count = base.length;
    const active = activeStore();
    const byKey = {};
    base.forEach(function (row) { if (row.checkKey) byKey[row.checkKey] = row; });
    document.querySelectorAll('.store-chip').forEach(function (btn) {
      const id = btn.dataset.store;
      const tally = id === 'all' ? all : tallies.filter(function (t) { return t.id === id; })[0];
      const est = btn.querySelector('.est');
      if (est && tally) est.textContent = estText(tally);
    });
    const status = document.getElementById('storeStatus');
    if (status) status.textContent = summaryText(base, tallies, all, active);
    document.querySelectorAll('.aisle').forEach(function (sec) {
      const left = sec.querySelectorAll('.item:not(.on)').length;
      const rows = [];
      sec.querySelectorAll('.item input[type="checkbox"]').forEach(function (box) {
        if (byKey[box.dataset.key]) rows.push(byKey[box.dataset.key]);
      });
      const tally = ST.rowsCost(rows, opts);
      const est = tally.priced ? ' · ' + estText(tally) : '';
      const label = sec.querySelector('.left');
      if (label) label.textContent = (left ? left + ' left' : 'Done') + est;
      sec.classList.toggle('all-done', !!store.prefs.hideChecked && left === 0);
    });
  }

  function textCopy() {
    const filtered = S.filterList(list, mealFilter);
    const added = mealFilter === 'all' ? bucket().added : [];
    if (!storesDoc) return S.plainText(filtered, bucket().checked, added);
    const names = {};
    Object.keys(storesDoc.stores).forEach(function (id) { names[id] = storesDoc.stores[id].name; });
    return ST.plainText(filtered.title, groupsForRender(visibleRows()), bucket().checked, names);
  }

  function ask(title, body, okLabel) {
    $('gateTitle').textContent = title;
    $('gateBody').textContent = body;
    $('gateOk').textContent = okLabel;
    const info = okLabel === 'Done';
    $('gateOk').className = info ? 'btn' : 'btn-danger';
    $('gateCancel').hidden = info;
    $('gate').showModal();
    return new Promise(function (resolve) {
      $('gate').addEventListener('close', function () { resolve($('gate').returnValue === 'ok'); }, { once: true });
    });
  }

  async function copy() {
    const text = textCopy();
    try { await navigator.clipboard.writeText(text); announce('List copied as plain text.'); flash('copy', 'Copied'); }
    catch (e) {
      await ask('Copy this list', text, 'Done');
    }
  }

  function flash(act, label) {
    const btn = document.querySelector('[data-act="' + act + '"]');
    if (!btn) return;
    const was = btn.textContent;
    btn.textContent = label;
    setTimeout(function () { btn.textContent = was; }, 1600);
  }

  async function onClick(event) {
    const btn = event.target.closest('button');
    if (!btn || !btn.dataset.act) return;
    const act = btn.dataset.act;
    if (act === 'copy') copy();
    if (act === 'share') {
      try { await navigator.share({ title: 'Shopping list', text: textCopy() }); } catch (e) { /* cancelled */ }
    }
    if (act === 'print') window.print();
    if (act === 'all-at') {
      const id = btn.dataset.store || '';
      bucket().allAt = id === 'publix' || id === 'walmart' || id === 'target' ? id : '';
      save();
      render();
      announce(bucket().allAt ? 'Getting everything at ' + storeName(bucket().allAt) + ' this week.' : 'Back to the cheapest store for each item.');
    }
    if (act === 'store-filter') {
      const id = btn.dataset.store || 'all';
      store.prefs.storeFilter = id;
      save();
      render();
      announce(id === 'all' ? 'Showing every store.' : 'Showing the ' + storeName(id) + ' list.');
    }
    if (act === 'sort') {
      store.prefs.sortBy = btn.dataset.mode === 'department' ? 'department' : 'location';
      save(); render();
      announce(store.prefs.sortBy === 'location' ? 'Sorted by store location.' : 'Sorted by store section.');
    }
    if (act === 'occ-add') {
      const o = occEntry(btn.dataset.key);
      const b = bucket();
      if (o && b.occ.indexOf(o.key) === -1) b.occ.push(o.key);
      save(); render();
      announce((o ? o.name : 'Item') + ' added to this week.');
    }
    if (act === 'occ-remove') {
      const b = bucket();
      const o = occEntry(btn.dataset.key);
      b.occ = b.occ.filter(function (k) { return k !== btn.dataset.key; });
      delete b.checked['occ|' + btn.dataset.key];
      save(); render();
      announce((o ? o.name : 'Item') + ' taken off this week.');
    }
    if (act === 'int-add') {
      const d = storesDoc.interesting[Number(btn.dataset.i)];
      if (d) {
        const b = bucket();
        if (!b.added.some(function (a) { return a.label === d.name; })) b.added.push({ id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), label: d.name, section: d.dept || 'pantry' });
        save(); render();
        announce(d.name + ' added.');
      }
    }
    if (act === 'pick-reset') {
      delete bucket().picks[btn.dataset.key];
      save(); render();
      announce('Cleared this week\'s store pick.');
    }
    if (act === 'hide') {
      store.prefs.hideChecked = !store.prefs.hideChecked;
      save(); render();
      announce(store.prefs.hideChecked ? 'Checked items hidden.' : 'Checked items shown.');
    }
    if (act === 'clear') {
      const c = counts();
      const ok = await ask('Clear ' + c.done + ' checked item' + (c.done === 1 ? '' : 's') + '?', 'Every item goes back to unchecked for this week. Items you added by hand stay on the list.', 'Clear checked');
      if (!ok) return;
      bucket().checked = {};
      save(); render();
      announce('Checks cleared.');
    }
    if (act === 'remove') {
      const b = bucket();
      const item = b.added.find(function (a) { return a.id === btn.dataset.id; });
      b.added = b.added.filter(function (a) { return a.id !== btn.dataset.id; });
      delete b.checked['m|' + btn.dataset.id];
      save(); render();
      announce((item ? item.label : 'Item') + ' removed.');
    }
  }

  function onChange(event) {
    const input = event.target;
    if (input.id === 'mealFilter') {
      mealFilter = input.value || 'all';
      const meal = selectedMeal();
      render();
      announce(meal ? 'Showing items for ' + meal.label + '.' : 'Showing all meals.');
      return;
    }
    if (input.type === 'radio' && input.dataset.key && storesDoc) {
      const entry = ST.entryOf(storesDoc, input.dataset.key);
      bucket().picks[input.dataset.key] = input.value;
      save(); render();
      const chosen = ST.chosenOption(entry, weekPicks(), input.dataset.key, priceDay(), storesDoc);
      let swapped = chosen ? 'Swapped to ' + chosen.name + ' for this week.' : 'Swapped.';
      if (chosen && activeStore() !== 'all' && chosen.store !== activeStore()) swapped += ' It is on the ' + shortStore(chosen.store) + ' list now.';
      announce(swapped);
      return;
    }
    if (input.type !== 'checkbox' || !input.dataset.key) return;
    const b = bucket();
    if (input.checked) b.checked[input.dataset.key] = true;
    else delete b.checked[input.dataset.key];
    input.closest('.item').classList.toggle('on', input.checked);
    save();
    updateCounts();
  }

  function onSubmit(event) {
    if (event.target.id !== 'addForm') return;
    event.preventDefault();
    const label = ($('newItem').value || '').trim().slice(0, 120);
    if (!label) { $('newItem').focus(); return; }
    const section = $('newSection').value || 'pantry';
    bucket().added.push({ id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), label: label, section: section });
    save(); render();
    $('newSection').value = section;
    $('newItem').focus();
    announce(label + ' added.');
  }

  function pickWeek() {
    const today = K.easternISODate(new Date());
    const params = new URLSearchParams(location.search);
    const asked = params.get('week');
    const have = (weeksDoc.weeks || []).filter(function (w) { return listDoc.weeks && listDoc.weeks[w.id]; });
    if (asked && have.some(function (w) { return w.id === asked; })) return asked;
    const current = K.weekContaining(today, { weeks: have });
    if (current) return current.id;
    const id = K.defaultWeekId({ weeks: have.length ? have : weeksDoc.weeks }, today);
    return id;
  }

  async function boot() {
    const responses = await Promise.all([
      fetch('../recipes/data/recipes.json', { cache: 'no-cache' }),
      fetch('../planner/data/weeks.json', { cache: 'no-cache' }),
      fetch('data/lists.json', { cache: 'no-cache' }),
      fetch('data/stores.json', { cache: 'no-cache' }).catch(function () { return null; })
    ]);
    if (responses.slice(0, 3).some(function (r) { return !r.ok; })) throw new Error('load');
    const recipesDoc = await responses[0].json();
    weeksDoc = await responses[1].json();
    listDoc = await responses[2].json();
    // Store data is a bonus: if it is missing or unreadable the list still works by section.
    try { storesDoc = responses[3] && responses[3].ok ? await responses[3].json() : null; } catch (e) { storesDoc = null; }
    if (storesDoc && storesDoc.schema !== 'kitchen.stores') storesDoc = null;
    recipesDoc.recipes.forEach(function (r) { catalog[r.id] = r; });
    load();
    weekId = pickWeek();
    const week = (weeksDoc.weeks || []).find(function (w) { return w.id === weekId; });
    planWeek = week || null;
    takeOverOldPicks();
    if (!week) {
      $('app').innerHTML = '<section class="shop-head"><h1>Shopping list</h1><p class="lede">No week is published yet, so there is nothing to shop for. The list fills in from the meal plan.</p></section>';
      return;
    }
    list = S.buildList(week, catalog, listDoc);
    render();
    document.body.addEventListener('click', onClick);
    document.body.addEventListener('change', onChange);
    document.body.addEventListener('submit', onSubmit);
    document.body.addEventListener('toggle', function (e) {
      const d = e.target;
      if (!d || !d.classList || !d.classList.contains('swap')) return;
      if (d.open) openSwaps.add(d.dataset.key); else openSwaps.delete(d.dataset.key);
    }, true);
    window.addEventListener('storage', function (e) {
      if (e.key !== S.STORAGE_KEY && e.key !== ST.PICKS_KEY) return;
      load(); render();
    });
  }

  boot().catch(function () {
    $('app').innerHTML = '<p class="banner" role="alert">The shopping list could not be loaded. Check the connection and reopen this page.</p>';
  });
})();

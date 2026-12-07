/* Builds the week's shopping list from the planner week, the cookbook, and shopping/data/lists.json.
   Classic script in the browser (window.KitchenShopping) and CommonJS in tests. */
(function (root, factory) {
  const K = (typeof module === 'object' && module.exports) ? require('../kitchen/state.js') : root.KitchenState;
  const api = factory(K);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KitchenShopping = api;
})(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  const STORAGE_KEY = 'kitchen.shopping.v1';
  const SCHEMA = 'kitchen.shopping-checks';
  const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function dayShort(iso) { return DAY_SHORT[new Date(iso + 'T12:00:00Z').getUTCDay()]; }

  function shortText(value, max) {
    const text = String(value || '').replace(/\s+/g, ' ').trim();
    if (text.length <= max) return text;
    const cut = text.slice(0, max - 1);
    const at = cut.lastIndexOf(' ');
    return (at > 20 ? cut.slice(0, at) : cut).replace(/[.,;:]$/, '') + '…';
  }

  // "2026-11-13" is that day's dinner, "2026-11-11 breakfast" is a meal, anything else is shown as written.
  function forLabel(tag, week, short) {
    const m = /^(\d{4}-\d{2}-\d{2})(?: (\w+))?$/.exec(tag);
    if (!m) return tag;
    const day = (week.days || []).find(function (d) { return d.date === m[1]; });
    const meal = m[2] || 'dinner';
    if (meal === 'dinner') return dayShort(m[1]) + ' ' + ((short && short[m[1]]) || (day ? day.title : 'dinner'));
    return dayShort(m[1]) + ' ' + meal;
  }

  // One entry per breakfast, lunch, and dinner on the week's plan. SkipDates drop only that dinner.
  function weekMeals(week, plan) {
    const skip = new Set((plan && plan.skipDates) || []);
    const short = (plan && plan.dinnerShort) || {};
    const meals = [];
    (week.days || []).forEach(function (day) {
      if (day.breakfast && String(day.breakfast).trim()) {
        meals.push({
          id: day.date + '|breakfast',
          date: day.date,
          slot: 'breakfast',
          title: String(day.breakfast).trim(),
          label: dayShort(day.date) + ' breakfast · ' + shortText(day.breakfast, 52)
        });
      }
      if (day.lunch && String(day.lunch).trim()) {
        meals.push({
          id: day.date + '|lunch',
          date: day.date,
          slot: 'lunch',
          title: String(day.lunch).trim(),
          label: dayShort(day.date) + ' lunch · ' + shortText(day.lunch, 52)
        });
      }
      if (!skip.has(day.date)) {
        const title = short[day.date] || day.title || 'dinner';
        meals.push({
          id: day.date + '|dinner',
          date: day.date,
          slot: 'dinner',
          title: title,
          label: dayShort(day.date) + ' dinner · ' + shortText(title, 52)
        });
      }
    });
    return meals;
  }

  // Map a free-text for-tag such as "lunches" or "Yogurt breakfast" to a meal slot. Snack has no plan slot.
  function slotFromText(tag) {
    const lower = String(tag || '').toLowerCase();
    if (/\bbreakfasts?\b/.test(lower) || /weekday eggs/.test(lower)) return 'breakfast';
    if (/\blunches\b/.test(lower) || /roll-ups/.test(lower) || /^lunch\b/.test(lower) || /backup lunch/.test(lower)) return 'lunch';
    if (/\bdinners?\b/.test(lower)) return 'dinner';
    if (/\bsnacks?\b/.test(lower)) return 'snack';
    return null;
  }

  function mealIdsForTags(tags, meals) {
    const known = {};
    (meals || []).forEach(function (m) { known[m.id] = m; });
    const ids = [];
    function add(id) {
      if (known[id] && ids.indexOf(id) === -1) ids.push(id);
    }
    (tags || []).forEach(function (tag) {
      const m = /^(\d{4}-\d{2}-\d{2})(?: (\w+))?$/.exec(tag);
      if (m) {
        add(m[1] + '|' + (m[2] || 'dinner'));
        return;
      }
      const slot = slotFromText(tag);
      if (!slot) return;
      (meals || []).forEach(function (meal) {
        if (meal.slot === slot) add(meal.id);
      });
    });
    return ids;
  }

  function filterList(list, mealId) {
    if (!list || !mealId || mealId === 'all') return list;
    const sections = (list.sections || []).map(function (s) {
      return Object.assign({}, s, {
        items: (s.items || []).filter(function (i) { return (i.mealIds || []).indexOf(mealId) !== -1; })
      });
    }).filter(function (s) { return s.items.length; });
    const onHand = (list.onHand || []).filter(function (o) { return (o.mealIds || []).indexOf(mealId) !== -1; });
    const meal = (list.meals || []).find(function (m) { return m.id === mealId; }) || null;
    return Object.assign({}, list, { sections: sections, onHand: onHand, filter: mealId, filterMeal: meal });
  }

  function unmappedItems(list) {
    const out = [];
    (list.sections || []).forEach(function (s) {
      (s.items || []).forEach(function (i) {
        if (!i.mealIds || !i.mealIds.length) out.push(i);
      });
    });
    return out;
  }

  function sumQty(parts) {
    // parts: [{amount, amountMax, unit}] -> "10 cloves" or "1 1/2 cups + 2 oz"
    const byUnit = new Map();
    parts.forEach(function (p) {
      const cur = byUnit.get(p.unit) || { lo: 0, hi: 0, ranged: false };
      cur.lo += p.amount;
      cur.hi += p.amountMax != null ? p.amountMax : p.amount;
      if (p.amountMax != null) cur.ranged = true;
      byUnit.set(p.unit, cur);
    });
    return Array.from(byUnit.entries()).map(function (e) {
      const q = e[1];
      const n = q.ranged && Math.abs(q.hi - q.lo) > 0.02 ? K.formatQty(q.lo) + '–' + K.formatQty(q.hi) : K.formatQty(q.lo);
      return (n + ' ' + e[0]).trim();
    }).join(' + ');
  }

  function buildList(week, recipesById, listDoc) {
    const sections = (listDoc.sections || []).map(function (s) { return { id: s.id, title: s.title, hint: s.hint || '', items: [] }; });
    const sectionIds = new Set(sections.map(function (s) { return s.id; }));
    const sectionOf = listDoc.sectionOf || {};
    const plan = (listDoc.weeks || {})[week.id] || {};
    const skip = new Set(plan.skipDates || []);
    const short = plan.dinnerShort || {};
    const meals = weekMeals(week, plan);
    const items = new Map();
    const onHand = [];
    const dinners = [];

    (week.days || []).forEach(function (day) {
      const recipe = day.recipeId ? recipesById[day.recipeId] : null;
      if (!recipe || skip.has(day.date)) return;
      dinners.push(day.date);
      const scale = recipe.servings ? (day.servings || recipe.servings) / recipe.servings : 1;
      (recipe.ingredients || []).forEach(function (ing) {
        const key = ing.groceryKey || ing.id;
        if (ing.group === 'on-hand') {
          onHand.push({
            name: ing.groceryName || ing.name,
            for: forLabel(day.date, week, short),
            tags: [day.date],
            mealIds: mealIdsForTags([day.date], meals)
          });
          return;
        }
        if (ing.group !== 'shop' && ing.group !== 'pantry') return; // kid starch stays off unless the week adds it
        const item = items.get(key) || {
          key: key, name: ing.groceryName || ing.name, section: sectionOf[key] || (ing.group === 'pantry' ? 'spices' : 'produce'),
          parts: [], tags: [], note: '', qty: ''
        };
        if (typeof ing.amount === 'number' && ing.unit) {
          const f = ing.scalable === false ? 1 : scale;
          item.parts.push({ amount: ing.amount * f, amountMax: ing.amountMax != null ? ing.amountMax * f : null, unit: ing.unit });
        }
        if (item.tags.indexOf(day.date) === -1) item.tags.push(day.date);
        items.set(key, item);
      });
    });

    const hidden = new Set();
    (plan.items || []).forEach(function (entry) {
      const existing = items.get(entry.key);
      if (entry.hide) { hidden.add(entry.key); items.delete(entry.key); return; }
      const item = existing || { key: entry.key, name: entry.name || entry.key, section: entry.section || sectionOf[entry.key] || 'pantry', parts: [], tags: [], note: '', qty: '' };
      if (entry.name) item.name = entry.name;
      if (entry.section) item.section = entry.section;
      if (entry.qty) item.qty = entry.qty;
      if (entry.note) item.note = entry.note;
      (entry.for || []).forEach(function (tag) { if (item.tags.indexOf(tag) === -1) item.tags.push(tag); });
      items.set(entry.key, item);
    });

    (listDoc.regulars || []).forEach(function (entry) {
      if (!entry || !entry.key) return;
      if (hidden.has(entry.key)) return;
      const existing = items.get(entry.key);
      if (existing) {
        if (entry.name && (!existing.name || /sharp cheddar/i.test(existing.name))) existing.name = entry.name;
        if (entry.section && !existing.section) existing.section = entry.section;
        if (entry.qty && !existing.qty) existing.qty = entry.qty;
        if (entry.note && !existing.note) existing.note = entry.note;
        return;
      }
      items.set(entry.key, {
        key: entry.key,
        name: entry.name || entry.key,
        section: entry.section || sectionOf[entry.key] || 'pantry',
        parts: [],
        tags: entry.for || [],
        note: entry.note || '',
        qty: entry.qty || ''
      });
    });

    items.forEach(function (item) {
      const mealIds = mealIdsForTags(item.tags, meals);
      const out = {
        key: item.key,
        name: item.name.charAt(0).toUpperCase() + item.name.slice(1),
        qty: item.qty || sumQty(item.parts),
        note: item.note,
        tags: item.tags.slice(),
        mealIds: mealIds,
        for: item.tags.toSorted().map(function (tag) { return forLabel(tag, week, short); }),
        checkKey: 'item|' + item.key
      };
      let section = sections.find(function (s) { return s.id === item.section; });
      if (!section) {
        // Do not invent an Other bucket. An unknown section id is a data error and stays off this grouping.
        return;
      }
      section.items.push(out);
    });
    const order = new Map(((plan.items || []).map(function (e, i) { return [e.key, i]; })));
    sections.forEach(function (s) {
      s.items.sort(function (a, b) {
        const ai = order.has(a.key) ? order.get(a.key) : 1e6, bi = order.has(b.key) ? order.get(b.key) : 1e6;
        return ai - bi || a.name.localeCompare(b.name);
      });
    });
    return {
      weekId: week.id,
      title: week.title,
      note: plan.note || '',
      dinners: dinners.map(function (d) { return forLabel(d, week, short); }),
      meals: meals,
      onHand: onHand,
      sections: sections.filter(function (s) { return s.items.length; })
    };
  }

  function plainText(list, checks, added) {
    const lines = ['Shopping list · ' + list.title, ''];
    list.sections.forEach(function (s) {
      const extra = (added || []).filter(function (a) { return a.section === s.id; });
      lines.push(s.title.toUpperCase());
      s.items.concat(extra.map(function (a) { return { name: a.label, qty: '', for: [], checkKey: 'm|' + a.id }; })).forEach(function (item) {
        const box = checks && checks[item.checkKey] ? '[x] ' : '[ ] ';
        lines.push(box + item.name + (item.qty ? ' — ' + item.qty : '') + (item.for.length ? ' (' + item.for.join(', ') + ')' : ''));
      });
      lines.push('');
    });
    const loose = (added || []).filter(function (a) { return !list.sections.some(function (s) { return s.id === a.section; }); });
    if (loose.length) {
      lines.push('ADDED BY HAND');
      loose.forEach(function (a) { lines.push((checks && checks['m|' + a.id] ? '[x] ' : '[ ] ') + a.label); });
      lines.push('');
    }
    return lines.join('\n').trim() + '\n';
  }

  function emptyStore() { return { schema: SCHEMA, schemaVersion: 1, weeks: {} }; }

  function readStore(raw) {
    if (!raw) return emptyStore();
    const data = JSON.parse(raw);
    if (!data || data.schema !== SCHEMA || typeof data.weeks !== 'object' || !data.weeks) throw new Error('Not a shopping checklist');
    Object.keys(data.weeks).forEach(function (id) {
      const w = data.weeks[id] || {};
      const checked = {};
      Object.keys(w.checked || {}).forEach(function (k) { if (w.checked[k] === true && k.length < 160) checked[k] = true; });
      const added = (Array.isArray(w.added) ? w.added : []).filter(function (a) {
        return a && typeof a.id === 'string' && typeof a.label === 'string' && a.label.trim();
      }).map(function (a) { return { id: a.id.slice(0, 40), label: a.label.slice(0, 120), section: String(a.section || 'pantry') }; });
      const occ = (Array.isArray(w.occ) ? w.occ : []).filter(function (k, i, all) { return typeof k === 'string' && k.length < 80 && all.indexOf(k) === i; });
      const picks = {};
      Object.keys(w.picks || {}).forEach(function (k) {
        const v = w.picks[k];
        if (typeof v === 'string' && k.length < 80 && v.length < 120) picks[k] = v;
      });
      const allAt = w.allAt === 'publix' || w.allAt === 'walmart' || w.allAt === 'target' ? w.allAt : '';
      data.weeks[id] = { checked: checked, added: added, occ: occ, picks: picks, allAt: allAt };
    });
    return data;
  }

  return {
    STORAGE_KEY: STORAGE_KEY, SCHEMA: SCHEMA, MEALS: MEALS,
    buildList: buildList, plainText: plainText, readStore: readStore, emptyStore: emptyStore, forLabel: forLabel,
    weekMeals: weekMeals, mealIdsForTags: mealIdsForTags, filterList: filterList, unmappedItems: unmappedItems, slotFromText: slotFromText
  };
});

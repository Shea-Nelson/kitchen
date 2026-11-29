/* Food and exercise screen. Reads a private ledger the owner opens.
   The ledger and photos stay in this browser. This script does not upload them
   and does not request them from the kitchen site. */
(function () {
  'use strict';

  const T = window.KitchenTracker;
  const K = window.KitchenState;
  const app = document.getElementById('app');
  const live = document.getElementById('live');
  const ledgerInput = document.getElementById('ledger-file');
  const photoInput = document.getElementById('photo-files');
  const gate = document.getElementById('gate');
  const DB = 'kitchen.tracker.v1';
  const NS = 'http://www.w3.org/2000/svg';

  const state = {
    log: null,
    photos: new Map(),
    source: 'empty',
    folderName: '',
    handle: null,
    needsPrompt: false,
    error: '',
    canFolder: typeof window.showDirectoryPicker === 'function',
    people: {
      shea: blankUi(),
      nicole: blankUi()
    }
  };

  const opening = readQuery();
  const pageWho = pagePerson();
  if (pageWho) {
    state.people[pageWho].view = opening.view;
    state.people[pageWho].chart = opening.chart;
    if (opening.date) {
      state.people[pageWho].date = opening.date;
      state.people[pageWho].holdEmptyDate = true;
    }
  }

  function blankUi() {
    return { view: 'day', date: '', chart: 'all' };
  }

  function pagePerson() {
    const id = document.body ? document.body.getAttribute('data-person') : '';
    if (id === 'shea' || id === 'nicole') return id;
    return '';
  }

  function realDate(iso) {
    if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
    const p = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    return dt.getUTCFullYear() === p[0] && dt.getUTCMonth() === p[1] - 1 && dt.getUTCDate() === p[2];
  }

  function readQuery() {
    const params = new URLSearchParams(window.location.search);
    const view = params.get('view');
    const chart = params.get('chart');
    const date = params.get('date');
    return {
      view: view === 'week' || view === 'month' ? view : 'day',
      chart: chart === 'fuller' ? 'fuller' : 'all',
      date: realDate(date) ? date : ''
    };
  }

  function peopleRoot() {
    const path = window.location.pathname || '';
    if (/\/(shea|nicole)\/$/.test(path) || /\/(shea|nicole)\/index\.html$/.test(path)) return '../';
    return '';
  }

  function personPageHref(id, ui) {
    const params = new URLSearchParams();
    if (ui && ui.view && ui.view !== 'day') params.set('view', ui.view);
    if (ui && ui.chart === 'fuller') params.set('chart', 'fuller');
    if (ui && realDate(ui.date)) params.set('date', ui.date);
    const qs = params.toString();
    return peopleRoot() + id + '/' + (qs ? '?' + qs : '');
  }

  function say(text) {
    live.textContent = '';
    setTimeout(function () { live.textContent = text; }, 30);
  }

  function h(tag, props, kids) {
    const node = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (key) {
      const value = props[key];
      if (value == null || value === false) return;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else node.setAttribute(key, value === true ? '' : String(value));
    });
    (kids || []).forEach(function (kid) {
      if (kid == null || kid === false) return;
      node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    });
    return node;
  }

  function svg(tag, props, kids) {
    const node = document.createElementNS(NS, tag);
    if (props) Object.keys(props).forEach(function (key) {
      if (props[key] != null) node.setAttribute(key, String(props[key]));
    });
    (kids || []).forEach(function (kid) { if (kid) node.append(kid); });
    return node;
  }

  function idb() {
    return new Promise(function (resolve, reject) {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function idbGet(store, key) {
    return idb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(store, 'readonly');
        const req = tx.objectStore(store).get(key);
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function idbSet(store, key, value) {
    return idb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).put(value, key);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function idbDel(store, key) {
    return idb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).delete(key);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function idbKeys(store) {
    return idb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(store, 'readonly');
        const req = tx.objectStore(store).getAllKeys();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function revokePhotos() {
    state.photos.forEach(function (url) { URL.revokeObjectURL(url); });
    state.photos = new Map();
  }

  function rememberSelection() {
    const saved = { shea: state.people.shea, nicole: state.people.nicole };
    state.savedUi = saved;
  }

  function applyLog(log, source, folderName) {
    state.log = log;
    state.source = source;
    state.folderName = folderName || '';
    state.error = '';
    T.PEOPLE.forEach(function (id) {
      const days = log.people[id].days;
      const ui = state.people[id];
      const known = days.some(function (day) { return day.date === ui.date; });
      if (ui.date && (known || ui.holdEmptyDate)) return;
      const food = days.filter(T.foodLogged);
      ui.date = food.length ? food[food.length - 1].date : (days.length ? days[days.length - 1].date : '');
    });
  }

  function referencedPhotos() {
    return new Set(state.log ? T.photoNames(state.log) : []);
  }

  async function loadImportBlobs() {
    revokePhotos();
    const needed = referencedPhotos();
    const keys = await idbKeys('files');
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (typeof key !== 'string' || key.indexOf('photo:') !== 0) continue;
      const name = key.slice(6);
      if (!needed.has(name)) {
        await idbDel('files', key);
        continue;
      }
      const blob = await idbGet('files', key);
      if (blob) state.photos.set(name, URL.createObjectURL(blob));
    }
  }

  async function readDirectory(dir) {
    let fileHandle;
    try {
      fileHandle = await dir.getFileHandle('ledger.json');
    } catch (e) {
      state.error = e && e.name === 'NotFoundError'
        ? 'That folder has no ledger.json. Nothing was uploaded.'
        : 'The private folder could not be read. Nothing was uploaded.';
      say(state.error);
      render();
      return;
    }
    const file = await fileHandle.getFile();
    const parsed = T.parseLedger(await file.text());
    if (!parsed.ok) {
      state.error = parsed.errors[0] || 'That ledger could not be read. It was not kept.';
      say(state.error);
      render();
      return;
    }
    revokePhotos();
    let photoDir = dir;
    try { photoDir = await dir.getDirectoryHandle('photos'); } catch (e) { photoDir = dir; }
    const needed = new Set(T.photoNames(parsed.log));
    if (photoDir.entries) {
      const entries = photoDir.entries();
      for await (const pair of entries) {
        const name = pair[0];
        const child = pair[1];
        if (child.kind !== 'file' || !needed.has(name)) continue;
        const photo = await child.getFile();
        if (photo.size > 12 * 1024 * 1024) continue;
        state.photos.set(name, URL.createObjectURL(photo));
      }
    }
    await idbSet('meta', 'handle', dir);
    await idbDel('files', 'ledger');
    state.handle = dir;
    state.needsPrompt = false;
    applyLog(parsed.log, 'folder', dir.name);
    say('Private folder read on this device. Nothing was uploaded.');
    render();
  }

  async function openFolder() {
    if (!state.canFolder) return;
    try {
      const dir = await window.showDirectoryPicker({ mode: 'read', id: 'kitchen-tracker' });
      await readDirectory(dir);
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      state.error = 'The browser did not allow this page to read that folder.';
      say(state.error);
      render();
    }
  }

  async function reopenFolder() {
    if (!state.handle) return openFolder();
    try {
      const q = await state.handle.requestPermission({ mode: 'read' });
      if (q !== 'granted') {
        state.error = 'The browser did not allow this page to read that folder.';
        say(state.error);
        render();
        return;
      }
      await readDirectory(state.handle);
    } catch (e) {
      state.error = 'The private folder could not be read.';
      say(state.error);
      render();
    }
  }

  async function storePhotos(fileList) {
    if (!state.log || state.source === 'folder') return;
    const needed = referencedPhotos();
    const files = Array.prototype.slice.call(fileList || []);
    let matched = 0;
    for (let i = 0; i < files.length; i++) {
      const name = T.photoFileName(files[i].name);
      if (!name || !needed.has(name)) continue;
      if (files[i].size > 12 * 1024 * 1024) continue;
      await idbSet('files', 'photo:' + name, files[i]);
      matched += 1;
    }
    await loadImportBlobs();
    say(matched ? 'Photos saved on this device only.' : 'None of those file names are in the private log.');
    render();
  }

  async function openLedgerFile(file) {
    const text = await file.text();
    const parsed = T.parseLedger(text);
    if (!parsed.ok) {
      state.error = (parsed.errors[0] || 'That file is not a tracker log.') + ' It was not kept.';
      say(state.error);
      render();
      return;
    }
    await idbSet('files', 'ledger', text);
    await idbDel('meta', 'handle');
    state.handle = null;
    state.needsPrompt = false;
    applyLog(parsed.log, 'import', '');
    await loadImportBlobs();
    say('Ledger opened on this device. Nothing was uploaded.');
    render();
  }

  async function forgetAll() {
    revokePhotos();
    state.log = null;
    state.source = 'empty';
    state.folderName = '';
    state.handle = null;
    state.needsPrompt = false;
    state.error = '';
    try {
      const keys = await idbKeys('files');
      for (let i = 0; i < keys.length; i++) await idbDel('files', keys[i]);
      await idbDel('meta', 'handle');
    } catch (e) { /* storage may be blocked; the screen still clears */ }
    say('The log was forgotten on this device.');
    render();
  }

  async function restore() {
    try {
      const handle = await idbGet('meta', 'handle');
      if (handle && handle.queryPermission) {
        state.handle = handle;
        const q = await handle.queryPermission({ mode: 'read' });
        if (q === 'granted') {
          await readDirectory(handle);
          return;
        }
        state.needsPrompt = q === 'prompt';
      }
      const text = await idbGet('files', 'ledger');
      if (typeof text === 'string' && text) {
        const parsed = T.parseLedger(text);
        if (parsed.ok) {
          applyLog(parsed.log, 'import', '');
          await loadImportBlobs();
        }
      }
    } catch (e) {
      state.error = '';
    }
    render();
  }

  function ketoClass(status) {
    if (status === 'likely in') return 'keto in';
    if (status === 'likely out') return 'keto out';
    return 'keto mid';
  }

  function fact(label, value, sub) {
    const ddKids = [value];
    if (sub) ddKids.push(h('small', null, [sub]));
    return h('div', null, [h('dt', null, [label]), h('dd', null, ddKids)]);
  }

  function table(headers, rows) {
    const head = h('tr', null, headers.map(function (col) {
      return h('th', { class: col.num ? 'num' : null, scope: 'col' }, [col.label]);
    }));
    const body = rows.map(function (row) {
      return h('tr', null, row.map(function (cell, i) {
        return h('td', { class: headers[i].num ? 'num' : null }, [cell]);
      }));
    });
    return h('div', { class: 'track-scroll' }, [
      h('table', { class: 'track-table' }, [
        h('thead', null, [head]),
        h('tbody', null, body)
      ])
    ]);
  }

  let plotSeq = 0;

  function chartCard(title, unit, series, baseline) {
    const primary = series[0];
    const values = primary.points.map(function (p) { return p.value; });
    series.forEach(function (s) {
      s.points.forEach(function (p) { values.push(p.value); });
    });
    const frame = T.chartFrame(values, baseline);
    const width = 640;
    const height = 220;
    const pad = { l: 48, r: 12, t: 16, b: 32 };
    const innerW = width - pad.l - pad.r;
    const innerH = height - pad.t - pad.b;
    const n = primary.points.length;
    function xAt(i) { return pad.l + (n === 1 ? innerW / 2 : (innerW * i) / (n - 1)); }
    function yAt(v) { return pad.t + innerH - (v / frame.ceiling) * innerH; }
    plotSeq += 1;
    const titleId = 'chart-' + plotSeq;
    const desc = primary.points.map(function (p) {
      return T.shortLabel(p.date) + ' ' + T.fmtInt(p.value) + unit;
    }).join(', ');
    const parts = [
      svg('title', { id: titleId }, [title + ', estimates']),
      svg('desc', null, [desc + (baseline ? '. Dashed line at ' + baseline + ' kcal.' : '')])
    ];
    [0, 0.5, 1].forEach(function (t) {
      const y = yAt(frame.ceiling * t);
      parts.push(svg('line', { class: 'grid', x1: pad.l, x2: width - pad.r, y1: y, y2: y }));
      parts.push(svg('text', { x: 4, y: y + 4 }, [T.fmtInt(frame.ceiling * t)]));
    });
    if (baseline != null) {
      const y = yAt(baseline);
      parts.push(svg('line', { class: 'baseline', x1: pad.l, x2: width - pad.r, y1: y, y2: y }));
    }
    series.forEach(function (s) {
      const coords = s.points.map(function (p, i) { return xAt(i) + ',' + yAt(p.value); }).join(' ');
      if (s.points.length > 1) parts.push(svg('polyline', { class: 'series' + (s.net ? ' net' : ''), points: coords }));
      s.points.forEach(function (p, i) {
        parts.push(svg('circle', { class: 'dot' + (s.net ? ' net' : ''), cx: xAt(i), cy: yAt(p.value), r: 3.5 }));
      });
    });
    primary.points.forEach(function (p, i) {
      const show = n <= 8 || i === 0 || i === n - 1 || i === Math.round((n - 1) / 2);
      if (show) parts.push(svg('text', { x: xAt(i) - 16, y: height - 8 }, [T.shortLabel(p.date)]));
    });
    const plot = svg('svg', {
      class: 'track-chart',
      viewBox: '0 0 ' + width + ' ' + height,
      role: 'img',
      'aria-labelledby': titleId
    }, parts);
    const legend = h('p', { class: 'legend' }, series.map(function (s) {
      return h('span', null, [h('span', { class: 'swatch' + (s.net ? ' net' : ''), 'aria-hidden': 'true' }), s.name]);
    }).concat(baseline != null ? [h('span', null, [h('span', { class: 'swatch base', 'aria-hidden': 'true' }), '1,800 kcal baseline'])] : []));
    const numberRows = primary.points.map(function (p, i) {
      const cells = [T.dayLabel(p.date), T.fmtInt(p.value) + unit];
      if (series[1]) cells.push(T.fmtInt(series[1].points[i].value) + unit);
      return cells;
    });
    const numberHead = [{ label: 'Day' }, { label: series[0].name, num: true }];
    if (series[1]) numberHead.push({ label: series[1].name, num: true });
    return h('div', { class: 'track-chart-card' }, [
      h('h3', null, [title]),
      plot,
      legend,
      h('details', { class: 'numbers' }, [
        h('summary', null, ['Numbers']),
        table(numberHead, numberRows)
      ])
    ]);
  }

  function charts(days, mode) {
    const logged = T.chartDays(days, mode);
    if (!logged.length) {
      return h('p', { class: 'meta' }, ['No logged days in this view. Unlogged days are left out, not drawn as zero.']);
    }
    function points(field) {
      return logged.map(function (day) {
        return { date: day.date, value: T.dayTotals(day)[field] };
      });
    }
    const kcal = points('kcal');
    const protein = points('protein');
    const fat = points('fat');
    const carbs = points('carbs');
    const net = points('netCarbs');
    return h('div', { class: 'track-charts' }, [
      chartCard('Calories (est.)', ' kcal', [{ name: 'Calories', points: kcal }], T.BASELINE_KCAL),
      chartCard('Protein (est.)', ' g', [{ name: 'Protein', points: protein }], null),
      chartCard('Fat (est.)', ' g', [{ name: 'Fat', points: fat }], null),
      chartCard('Carbs (est.)', ' g', [
        { name: 'Total carbs', points: carbs },
        { name: 'Net carbs', points: net, net: true }
      ], null)
    ]);
  }

  function dayArticle(personId, day, iso) {
    if (!day) {
      return h('p', null, [iso ? T.dayLabel(iso) + ' has nothing in the private log.' : 'No day in the private log yet.']);
    }
    const totals = T.dayTotals(day);
    const keto = T.resolvedKetosis(day);
    const duration = T.exerciseDuration(day);
    const burn = T.exerciseBurn(day);
    const kids = [
      h('p', { class: 'kicker' }, [T.dayLabel(day.date)]),
      h('dl', { class: 'facts' }, [
        fact('Log', T.COMPLETENESS_LABEL[day.completeness] || day.completeness),
        foodLoggedNumbers(day, totals),
        fact('Ketosis (estimate)', h('span', { class: ketoClass(keto.status) }, [T.KETOSIS_LABEL[keto.status] || keto.status]), keto.source === 'log' ? 'From the private log' : 'From net carbs on this page'),
        fact('Duration', duration == null ? 'Not logged' : T.fmtNum(duration) + ' min'),
        fact('Burn (est.)', burn == null ? 'Not logged' : h('span', { class: 'figure' }, [T.fmtNum(burn) + ' kcal']))
      ].filter(Boolean)),
      h('p', null, [keto.note + ' Estimate only. Not a ketone test and not medical advice.'])
    ];
    if (day.steps != null || day.stepsNote) {
      kids.push(h('p', { class: 'meta' }, [
        'Steps' + (day.steps != null ? ': ' + day.steps.toLocaleString('en-US') : '') +
        (day.stepsNote ? ' (' + day.stepsNote + ')' : '') +
        '. Steps are not added to the burn.'
      ]));
    }
    const photos = day.items.filter(function (item) { return item.photo && state.photos.get(item.photo); });
    const missing = day.items.filter(function (item) { return item.photo && !state.photos.get(item.photo); });
    if (photos.length) {
      kids.push(h('div', { class: 'photos' }, photos.map(function (item) {
        const img = h('img', { alt: item.name + ', meal photo', loading: 'lazy', decoding: 'async' });
        img.src = state.photos.get(item.photo);
        return h('figure', null, [img, h('figcaption', null, [item.name])]);
      })));
    }
    missing.forEach(function (item) {
      kids.push(h('p', { class: 'meta' }, ['A photo named ' + item.photo + ' is in the log, and this browser does not have that file.']));
    });
    if (day.items.length) {
      kids.push(table(
        [
          { label: 'Time' }, { label: 'Food' }, { label: 'Assumed portion' },
          { label: 'kcal', num: true }, { label: 'Protein', num: true }, { label: 'Fat', num: true },
          { label: 'Carbs', num: true }, { label: 'Net', num: true }, { label: 'Basis' }
        ],
        day.items.map(function (item) {
          const counted = item.status === 'eaten';
          return [
            item.time || '—',
            item.name,
            item.portion || '—',
            counted ? T.fmtInt(item.kcal) : '—',
            counted ? T.fmtInt(item.protein) + ' g' : '—',
            counted ? T.fmtInt(item.fat) + ' g' : '—',
            counted ? T.fmtInt(item.carbs) + ' g' : '—',
            counted ? T.fmtInt(item.netCarbs) + ' g' : '—',
            counted ? (item.basis === 'label' ? 'Label' : 'Typical portion') : 'Not confirmed eaten'
          ];
        })
      ));
    }
    if (day.exercise.length) {
      kids.push(table(
        [
          { label: 'Exercise' }, { label: 'What was logged' }, { label: 'Duration' },
          { label: 'Burn (est.)', num: true }, { label: 'How estimated' }
        ],
        day.exercise.map(function (row) {
          const durationLogged = typeof row.durationMin === 'number';
          const burnCounted = durationLogged && typeof row.kcal === 'number';
          return [
            row.kind,
            row.detail || '—',
            durationLogged ? row.durationMin + ' min' : 'Not logged',
            burnCounted ? T.fmtNum(row.kcal) + ' kcal' : '—',
            row.basis || '—'
          ];
        })
      ));
      kids.push(h('p', { class: 'meta' }, ['Exercise logged on this day only. A missing duration or burn is left blank, not counted as zero. Burn is counted only when that entry also has a duration.']));
    } else {
      kids.push(h('p', { class: 'meta' }, ['No exercise logged for this day.']));
    }
    if (day.exerciseNote) kids.push(h('p', { class: 'meta' }, [day.exerciseNote]));
    return h('div', null, kids);
  }

  function foodLoggedNumbers(day, totals) {
    if (!T.foodLogged(day)) return null;
    return h('div', null, [
      h('dt', null, ['Calories (est.)']),
      h('dd', null, [
        h('span', { class: 'figure' }, [T.fmtInt(totals.kcal) + ' kcal']),
        h('small', null, [
          T.fmtInt(totals.protein) + ' g protein · ' + T.fmtInt(totals.fat) + ' g fat · ' +
          T.fmtInt(totals.carbs) + ' g carbs · ' + T.fmtInt(totals.netCarbs) + ' g net'
        ])
      ])
    ]);
  }

  function viewSwitch(personId, ui) {
    return h('div', { class: 'seg', role: 'group', 'aria-label': 'Range' }, ['day', 'week', 'month'].map(function (view) {
      const button = h('button', { type: 'button', 'aria-pressed': ui.view === view ? 'true' : 'false', 'data-act': 'view', 'data-person': personId, 'data-view': view }, [
        view.charAt(0).toUpperCase() + view.slice(1)
      ]);
      return button;
    }));
  }

  function dayControls(personId, days, ui) {
    const index = days.findIndex(function (day) { return day.date === ui.date; });
    const prev = h('button', { type: 'button', class: 'btn', 'data-act': 'step', 'data-person': personId, 'data-step': '-1' }, ['Previous day']);
    const next = h('button', { type: 'button', class: 'btn', 'data-act': 'step', 'data-person': personId, 'data-step': '1' }, ['Next day']);
    if (index <= 0) prev.disabled = true;
    if (index === -1 || index >= days.length - 1) next.disabled = true;
    const select = h('select', { 'data-act': 'pick-day', 'data-person': personId, 'aria-label': 'Day' });
    if (ui.date && index === -1) select.append(h('option', { value: ui.date }, [T.dayLabel(ui.date)]));
    days.forEach(function (day) {
      const opt = h('option', { value: day.date }, [T.dayLabel(day.date)]);
      if (day.date === ui.date) opt.selected = true;
      select.append(opt);
    });
    return h('div', { class: 'track-controls' }, [select, prev, next]);
  }

  function weekView(personId, days, ui) {
    const weeks = [];
    days.forEach(function (day) {
      const sunday = T.sundayOf(day.date);
      if (weeks.indexOf(sunday) === -1) weeks.push(sunday);
    });
    const sunday = T.sundayOf(ui.date || (days[0] && days[0].date) || K.easternISODate(new Date()));
    const select = h('select', { 'data-act': 'pick-week', 'data-person': personId, 'aria-label': 'Week of' });
    (weeks.length ? weeks : [sunday]).forEach(function (week) {
      const opt = h('option', { value: week }, ['Week of ' + T.dayLabel(week)]);
      if (week === sunday) opt.selected = true;
      select.append(opt);
    });
    const rows = T.weekDates(sunday).map(function (iso) {
      const day = T.findDay(days, iso);
      const open = h('button', { type: 'button', class: 'btn-quiet', 'data-act': 'open-day', 'data-person': personId, 'data-date': iso }, [T.dayLabel(iso)]);
      if (!day || !T.foodLogged(day)) {
        return [open, 'Not logged', '—', '—', '—', '—', '—', '—'];
      }
      const totals = T.dayTotals(day);
      const keto = T.resolvedKetosis(day);
      const burn = T.exerciseBurn(day);
      return [
        open,
        T.COMPLETENESS_LABEL[day.completeness] || day.completeness,
        T.fmtInt(totals.kcal),
        T.fmtInt(totals.protein),
        T.fmtInt(totals.fat),
        T.fmtInt(totals.carbs),
        T.fmtInt(totals.netCarbs),
        (T.KETOSIS_LABEL[keto.status] || keto.status) + (burn == null ? '' : ' · ' + T.fmtNum(burn) + ' kcal burned')
      ];
    });
    return h('div', null, [
      h('div', { class: 'track-controls' }, [select]),
      table(
        [
          { label: 'Day' }, { label: 'Log' }, { label: 'kcal', num: true }, { label: 'Protein', num: true },
          { label: 'Fat', num: true }, { label: 'Carbs', num: true }, { label: 'Net', num: true }, { label: 'Ketosis (est.)' }
        ],
        rows
      )
    ]);
  }

  function monthView(personId, days, ui) {
    const months = T.monthsIn(days);
    const month = (ui.date || '').slice(0, 7) || months[months.length - 1];
    const select = h('select', { 'data-act': 'pick-month', 'data-person': personId, 'aria-label': 'Month' });
    months.forEach(function (ym) {
      const opt = h('option', { value: ym }, [T.monthLabel(ym)]);
      if (ym === month) opt.selected = true;
      select.append(opt);
    });
    const today = K.easternISODate(new Date());
    const head = T.DOWS.map(function (dow) { return h('div', { class: 'dow' }, [dow]); });
    const cells = T.monthCells(month).map(function (iso) {
      if (!iso) return h('button', { type: 'button', disabled: 'disabled', 'aria-hidden': 'true' }, ['']);
      const day = T.findDay(days, iso);
      const logged = day && T.foodLogged(day);
      return h('button', {
        type: 'button',
        class: logged ? 'has' : null,
        'aria-current': iso === ui.date ? 'date' : null,
        'aria-label': T.dayLabel(iso) + (logged ? ', logged' : ', not logged') + (iso === today ? ', today' : ''),
        'data-act': 'open-day',
        'data-person': personId,
        'data-date': iso
      }, [String(Number(iso.slice(8)))]);
    });
    const inMonth = days.filter(function (day) { return day.date.slice(0, 7) === month; });
    const food = inMonth.filter(T.foodLogged);
    const fuller = food.filter(function (day) { return day.completeness === 'full' || day.completeness === 'most'; });
    function avg(list, field) {
      if (!list.length) return '—';
      const sum = list.reduce(function (n, day) { return n + T.dayTotals(day)[field]; }, 0);
      return T.fmtInt(sum / list.length);
    }
    const counts = { 'likely in': 0, borderline: 0, 'likely out': 0 };
    food.forEach(function (day) {
      const status = T.resolvedKetosis(day).status;
      if (counts[status] != null) counts[status] += 1;
    });
    return h('div', null, [
      h('div', { class: 'track-controls' }, [select]),
      h('div', { class: 'cal', role: 'group', 'aria-label': T.monthLabel(month) }, head.concat(cells)),
      h('dl', { class: 'facts' }, [
        fact('Days with food logged', String(food.length)),
        fact('Two or more meals', String(fuller.length), fuller.length ? 'Averaged ' + avg(fuller, 'kcal') + ' kcal (est.)' : ''),
        fact('Likely in / borderline / out', counts['likely in'] + ' / ' + counts.borderline + ' / ' + counts['likely out'], 'Estimates')
      ])
    ]);
  }

  function focusDate(days, ui) {
    if (realDate(ui.date)) return ui.date;
    if (days.length) return days[days.length - 1].date;
    return K.easternISODate(new Date());
  }

  function formatExtreme(extreme, unit) {
    if (!extreme) return '—';
    const dates = extreme.dates.map(function (iso) { return T.dayLabel(iso); }).join(', ');
    return T.fmtNum(extreme.value) + ' ' + unit + ' · ' + dates;
  }

  function measureBlock(title, stats, unit, empty) {
    const kids = [h('p', { class: 'kicker' }, [title])];
    if (!stats || !stats.days) {
      kids.push(h('p', null, [empty]));
      return h('div', null, kids);
    }
    kids.push(h('dl', { class: 'facts' }, [
      fact('Sum', T.fmtNum(stats.sum) + ' ' + unit, 'Total of what was logged'),
      fact('Average', T.fmtNum(stats.average) + ' ' + unit),
      fact('Median', T.fmtNum(stats.median) + ' ' + unit),
      fact('Highest', formatExtreme(stats.highest, unit)),
      fact('Lowest', formatExtreme(stats.lowest, unit))
    ]));
    return h('div', null, kids);
  }

  function exercisePeriod(days, view, ui) {
    const iso = focusDate(days, ui);
    let scoped = [];
    let title = 'Exercise';
    if (view === 'week') {
      const sunday = T.sundayOf(iso);
      title = 'Exercise this week';
      T.weekDates(sunday).forEach(function (date) {
        const day = T.findDay(days, date);
        if (day) scoped.push(day);
      });
    } else if (view === 'month') {
      const month = iso.slice(0, 7);
      title = 'Exercise in ' + T.monthLabel(month);
      scoped = days.filter(function (day) { return day.date.slice(0, 7) === month; });
    }
    const summary = T.exerciseSummary(scoped);
    const noun = summary.loggedDays === 1 ? 'day' : 'days';
    return h('div', { class: 'exercise-summary' }, [
      h('h3', null, [title]),
      h('p', null, [summary.loggedDays + ' ' + noun + ' had exercise logged.']),
      h('p', { class: 'meta' }, ['Days with no exercise logged are left out of the average, median, highest, and lowest. The sum is the total of the numbers that were written. A missing duration or burn is left out, not counted as zero. Burn is counted only when that entry also has a duration. Steps are not included.']),
      measureBlock('Duration', summary.duration, 'min', 'No duration logged.'),
      measureBlock('Burn (est.)', summary.burn, 'kcal', 'No burn logged with a duration.')
    ]);
  }

  function periodPhrase(days, view, iso) {
    const period = T.personPeriod(days, view, iso);
    if (!period.loggedDays) return 'Not logged';
    if (view === 'day') {
      const day = T.findDay(days, iso);
      const keto = day ? T.resolvedKetosis(day) : null;
      const label = keto ? (T.KETOSIS_LABEL[keto.status] || keto.status) : '';
      return T.fmtInt(period.kcal) + ' kcal (est.)' + (label ? ' · ' + label : '');
    }
    const avg = period.kcal / period.loggedDays;
    const noun = period.loggedDays === 1 ? 'day' : 'days';
    return period.loggedDays + ' ' + noun + ' with food logged · about ' + T.fmtInt(avg) + ' kcal a day (est.)';
  }

  function anchorDate(who) {
    const ui = state.people[who];
    if (realDate(ui.date)) return ui.date;
    const mine = state.log && state.log.people[who].days;
    if (mine && mine.length) return mine[mine.length - 1].date;
    const otherId = who === 'shea' ? 'nicole' : 'shea';
    const theirs = state.log && state.log.people[otherId].days;
    if (theirs && theirs.length) return theirs[theirs.length - 1].date;
    return K.easternISODate(new Date());
  }

  function compareBlock(who) {
    if (!state.log) return null;
    const ui = state.people[who];
    const view = ui.view === 'week' || ui.view === 'month' ? ui.view : 'day';
    const iso = anchorDate(who);
    const when = view === 'week'
      ? 'Week of ' + T.dayLabel(T.sundayOf(iso))
      : view === 'month'
        ? T.monthLabel(iso.slice(0, 7))
        : T.dayLabel(iso);
    const title = view === 'week' ? 'Same week' : view === 'month' ? 'Same month' : 'Same day';
    return h('div', { class: 'compare' }, [
      h('h3', null, [title]),
      h('p', { class: 'meta' }, [when + '. Each line is that person’s own estimate.']),
      h('dl', { class: 'facts' }, T.PEOPLE.map(function (id) {
        const link = h('a', { href: personPageHref(id, { view: view, date: iso, chart: ui.chart }) }, [T.PERSON_LABEL[id]]);
        return fact(link, periodPhrase(state.log.people[id].days, view, iso));
      }))
    ]);
  }

  function syncPersonLinks() {
    const row = document.getElementById('people');
    if (!row) return;
    const who = pagePerson();
    const ui = who ? state.people[who] : null;
    const links = row.querySelectorAll('a[data-person]');
    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      const id = link.getAttribute('data-person');
      if (ui) link.setAttribute('href', personPageHref(id, ui));
      if (who && id === who) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }

  function chooser() {
    return h('section', { class: 'card', 'aria-labelledby': 'who-h' }, [
      h('p', { class: 'kicker' }, ['Two pages']),
      h('h2', { id: 'who-h' }, ['Shea and Nicole']),
      h('p', { class: 'track-lead' }, ['Each person has a separate page for day, week, and month, estimates, charts, exercise, and meal photos. Both pages read the same private log on this device. Nicole’s page stays empty until her days are in that log.']),
      h('div', { class: 'track-actions' }, [
        h('a', { class: 'btn', href: 'shea/' }, ['Shea']),
        h('a', { class: 'btn', href: 'nicole/' }, ['Nicole'])
      ])
    ]);
  }

  function howSection() {
    return h('section', { class: 'card' }, [
      h('h2', null, ['How the estimates work']),
      h('p', null, ['Each food row is either a package label or a typical portion, and the row says which. Planned food that was not confirmed eaten is listed and left out of the totals. The ketosis line uses estimated net carbs: under 30 g is called likely in, 30 to 50 g borderline, and over 50 g likely out, and only when at least two main meals were logged. A partial day stays “too incomplete.” If the private log already has a ketosis note for that day, that note is shown instead. There is no ketone reading here.']),
      h('p', null, ['The calorie chart draws a dashed line at 1,800 kcal as a baseline to compare days with. It is not a prescription. Exercise calories are whatever the private log recorded. Groceries that were only bought stay on the Shopping page.']),
      h('p', null, ['This page totals one person. Exercise on the day is only that day’s entries. The week and the month show the sum, average, median, highest, and lowest for this person. Days with no exercise logged are left out of the average, median, highest, and lowest, and a missing burn is left out rather than counted as zero.'])
    ]);
  }

  function personSection(id) {
    const label = T.PERSON_LABEL[id];
    const ui = state.people[id];
    const days = state.log ? state.log.people[id].days : [];
    const body = [h('h2', { id: id + '-h' }, [label]), viewSwitch(id, ui)];
    if (!state.log) {
      body.push(h('p', null, [id === 'nicole'
        ? 'Nothing shared yet. This space fills in only with what Nicole chooses to share.'
        : 'No private log is open. Connect a folder or open a ledger file. Bought groceries stay on Shopping.']));
      return h('section', { class: 'card person-block', 'aria-labelledby': id + '-h' }, body);
    }
    if (!days.length) {
      body.push(h('p', null, [id === 'nicole'
        ? 'Nothing shared yet. This space fills in only with what Nicole chooses to share.'
        : 'Shea’s private log has no days yet.']));
      const compareEmpty = compareBlock(id);
      if (compareEmpty) body.push(compareEmpty);
      return h('section', { class: 'card person-block', 'aria-labelledby': id + '-h' }, body);
    }
    if (ui.view === 'week') {
      body.push(weekView(id, days, ui));
      body.push(exercisePeriod(days, 'week', ui));
    } else if (ui.view === 'month') {
      body.push(monthView(id, days, ui));
      body.push(exercisePeriod(days, 'month', ui));
    } else {
      body.push(dayControls(id, days, ui));
      body.push(dayArticle(id, T.findDay(days, ui.date), ui.date));
    }
    const compare = compareBlock(id);
    if (compare) body.push(compare);
    body.push(h('p', { class: 'kicker' }, ['Charts']));
    body.push(h('p', { class: 'meta' }, ['Every logged day in the private log, not only the week or month on screen.']));
    body.push(h('div', { class: 'seg', role: 'group', 'aria-label': 'Which days to chart' }, [
      h('button', { type: 'button', 'aria-pressed': ui.chart === 'all' ? 'true' : 'false', 'data-act': 'chart', 'data-person': id, 'data-chart': 'all' }, ['All logged days']),
      h('button', { type: 'button', 'aria-pressed': ui.chart === 'fuller' ? 'true' : 'false', 'data-act': 'chart', 'data-person': id, 'data-chart': 'fuller' }, ['Two or more meals logged'])
    ]));
    body.push(h('p', { class: 'meta' }, ['Logged days only. A partial day can pull a line down because missing meals are not zeros.']));
    body.push(charts(days, ui.chart));
    return h('section', { class: 'card person-block', 'aria-labelledby': id + '-h' }, body);
  }

  function connectPanel() {
    const actions = [];
    if (state.canFolder) {
      actions.push(h('button', { type: 'button', class: 'btn', 'data-act': 'folder' }, [
        state.handle ? 'Read private folder' : 'Connect private folder'
      ]));
    }
    actions.push(h('button', { type: 'button', class: 'btn', 'data-act': 'browse-ledger' }, ['Open ledger file']));
    if (state.source === 'import') {
      actions.push(h('button', { type: 'button', class: 'btn', 'data-act': 'browse-photos' }, ['Add photos']));
    }
    if (state.log || state.handle) {
      actions.push(h('button', { type: 'button', class: 'btn-quiet', 'data-act': 'forget' }, ['Forget this log on this device']));
    }
    const notes = [
      h('p', { class: 'kicker' }, ['Private log']),
      h('h2', null, ['On this device']),
      h('p', { class: 'track-lead' }, ['Calories, macros, ketosis, and exercise burn on this page are estimates from the private log, not measurements and not medical advice. The log is not part of this website. This page reads it on your device and does not upload it.'])
    ];
    if (!state.canFolder) {
      notes.push(h('p', { class: 'meta' }, ['This browser can open a ledger file. It cannot keep a folder connected, so open the file again after it changes.']));
    } else if (state.source === 'folder') {
      const where = state.folderName ? ' (' + state.folderName + ')' : '';
      notes.push(h('p', { class: 'track-source meta' }, ['Reading the private folder' + where + ' on this device.']));
    } else if (state.needsPrompt) {
      notes.push(h('p', { class: 'meta' }, ['A private folder was connected before. Read it again to show the latest log.']));
    } else if (state.source === 'import') {
      notes.push(h('p', { class: 'track-source meta' }, ['Showing the ledger file opened on this device. Open it again after the private file changes.']));
    }
    if (state.log && state.log.updated) notes.push(h('p', { class: 'meta' }, ['Log updated ' + state.log.updated + '.']));
    if (state.error) notes.push(h('p', { class: 'track-error', role: 'alert' }, [state.error]));
    notes.push(h('div', { class: 'track-actions' }, actions));
    return h('section', { class: 'card', 'aria-labelledby': 'connect-h' }, notes.map(function (node, i) {
      if (i === 1) node.id = 'connect-h';
      return node;
    }));
  }

  function render() {
    syncPersonLinks();
    const who = pagePerson();
    if (!who) {
      app.replaceChildren(chooser(), connectPanel());
      return;
    }
    app.replaceChildren(connectPanel(), personSection(who), howSection());
  }

  app.addEventListener('click', function (event) {
    const button = event.target.closest('[data-act]');
    if (!button || button.disabled) return;
    const act = button.getAttribute('data-act');
    const person = button.getAttribute('data-person');
    if (act === 'folder') { reopenFolder(); return; }
    if (act === 'browse-ledger') { ledgerInput.click(); return; }
    if (act === 'browse-photos') { photoInput.click(); return; }
    if (act === 'forget') { gate.showModal(); return; }
    if (act === 'view') { state.people[person].view = button.getAttribute('data-view'); render(); return; }
    if (act === 'chart') { state.people[person].chart = button.getAttribute('data-chart'); render(); return; }
    if (act === 'step') {
      const days = state.log.people[person].days;
      const index = days.findIndex(function (day) { return day.date === state.people[person].date; });
      const next = index + Number(button.getAttribute('data-step'));
      if (days[next]) state.people[person].date = days[next].date;
      render();
      return;
    }
    if (act === 'open-day') {
      state.people[person].date = button.getAttribute('data-date');
      state.people[person].view = 'day';
      render();
    }
  });

  app.addEventListener('change', function (event) {
    const input = event.target.closest('[data-act]');
    if (!input) return;
    const person = input.getAttribute('data-person');
    const act = input.getAttribute('data-act');
    if (act === 'pick-day') state.people[person].date = input.value;
    if (act === 'pick-week') state.people[person].date = input.value;
    if (act === 'pick-month') state.people[person].date = input.value + '-01';
    render();
  });

  ledgerInput.addEventListener('change', function () {
    const file = ledgerInput.files && ledgerInput.files[0];
    ledgerInput.value = '';
    if (file) openLedgerFile(file);
  });

  photoInput.addEventListener('change', function () {
    const files = photoInput.files;
    photoInput.value = '';
    if (files && files.length) storePhotos(files);
  });

  gate.addEventListener('close', function () {
    if (gate.returnValue === 'ok') forgetAll();
  });

  app.addEventListener('dragover', function (event) {
    if (event.dataTransfer && Array.prototype.some.call(event.dataTransfer.items || [], function (item) { return item.kind === 'file'; })) {
      event.preventDefault();
    }
  });

  app.addEventListener('drop', function (event) {
    const files = event.dataTransfer && event.dataTransfer.files;
    if (!files || !files.length) return;
    event.preventDefault();
    const json = Array.prototype.find.call(files, function (file) {
      return /\.json$/i.test(file.name) || file.type === 'application/json';
    });
    const images = Array.prototype.filter.call(files, function (file) { return /^image\//.test(file.type); });
    if (json) openLedgerFile(json);
    else if (images.length && state.source === 'folder') say('Photos come from the private folder. Add the file there, then read the folder again.');
    else if (images.length) storePhotos(images);
  });

  render();
  restore();
})();

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const K = require('../kitchen/state.js');

const root = path.join(__dirname, '..');
const recipesDoc = JSON.parse(fs.readFileSync(path.join(root, 'recipes/data/recipes.json'), 'utf8'));
const schedule = { days: {} };
const weeksDoc = JSON.parse(fs.readFileSync(path.join(root, 'planner/data/weeks.json'), 'utf8'));
const credits = JSON.parse(fs.readFileSync(path.join(root, 'recipes/assets/photos/credits.json'), 'utf8'));
const catalog = Object.fromEntries(recipesDoc.recipes.map(recipe => [recipe.id, recipe]));
const week = weeksDoc.weeks[0];
const removed = ['shrimp-scampi'];

test('Eastern time decides today, including the evening before midnight', () => {
  assert.equal(K.easternISODate(new Date('2026-11-09T04:30:00.000Z')), '2026-11-08');
  assert.equal(K.easternISODate(new Date('2026-11-09T05:00:00.000Z')), '2026-11-09');
  assert.equal(K.easternISODate(new Date('2026-11-09T17:00:00.000Z')), '2026-11-09');
  assert.equal(K.defaultWeekId(weeksDoc, '2026-11-09'), '2026-11-08');
  assert.equal(K.weekContaining('2026-11-09', weeksDoc).id, '2026-11-08');
  assert.equal(K.weekContaining('2026-11-15', weeksDoc).id, '2026-11-15');
  assert.equal(K.weekContaining('2026-11-22', weeksDoc).id, '2026-11-22');
  assert.equal(K.weekContaining('2026-11-29', weeksDoc).id, '2026-11-29');
  assert.equal(K.weekContaining('2026-12-06', weeksDoc).id, '2026-12-06');
  assert.equal(K.weekContaining('2026-12-13', weeksDoc).id, '2026-12-13');
  assert.equal(K.weekContaining('2026-12-20', weeksDoc).id, '2026-12-20');
  assert.equal(K.weekContaining('2026-12-26', weeksDoc).id, '2026-12-20');
  assert.equal(K.weekContaining('2026-12-27', weeksDoc).id, '2026-12-27');
  assert.equal(K.weekContaining('2027-01-02', weeksDoc).id, '2026-12-27');
  assert.equal(K.weekContaining('2027-01-03', weeksDoc).id, '2027-01-03');
  assert.equal(K.weekContaining('2027-01-09', weeksDoc).id, '2027-01-03');
  assert.equal(K.weekContaining('2027-01-10', weeksDoc), null);
});

test('this week matches the final dinner order and drops the removed dinners', () => {
  assert.deepEqual(week.days.map(day => day.recipeId), [
    null,
    null,
    'keto-pizza-bowls',
    'garlic-parmesan-chicken',
    'broccoli-ham-bake',
    'steak-bites',
    null
  ]);
  const blob = JSON.stringify(weeksDoc) + JSON.stringify(recipesDoc);
  removed.forEach(id => {
    assert.equal(catalog[id], undefined);
    assert.equal(week.days.some(day => day.recipeId === id), false);
  });
  assert.ok(catalog['tuscan-chicken']);
  assert.equal(week.days.some(day => day.recipeId === 'tuscan-chicken'), false);
  week.days.forEach(day => {
    assert.doesNotMatch(JSON.stringify(day), /shrimp|tuscan/i);
  });
  recipesDoc.recipes.forEach(recipe => {
    assert.doesNotMatch(recipe.id + recipe.title, /shrimp/i);
  });
  const nicoleNote = 'Grocery list edited by Nicole on Nov 27.';
  const nov29note = weeksDoc.weeks.find(w => w.id === '2026-11-29').groceryNote;
  assert.equal(nov29note.split(nicoleNote).length - 1, 1);
  const dec27 = weeksDoc.weeks.find(w => w.id === '2026-12-27');
  const nicoleLockNote = "Locked Sat Dec 26 with Nicole's final picks";
  const nicoleTonightNote = "Nicole already has meatballs and pasta on hand for tonight.";
  const nicoleTenderloinsNote = "Nicole has chicken tenderloins on hand";
  const nicoleBeefNote = "Nicole has plenty of ground beef in the freezer.";
  const nicoleFreezerNote = "Nicole has ground beef in the freezer";
  const nicoleYogurtNote = "confirm with Nicole";
  const nicoleYogurtConfirm = "Confirm with Nicole";
  const nicoleDentistNote = "Nicole dentist 4 PM";
  assert.match(dec27.groceryNote, /Locked Sat Dec 26 with Nicole's final picks/);
  assert.match(weeksDoc.weeks.find(w => w.id === '2026-12-20').days[6].dinnerNote, /Nicole already has meatballs and pasta on hand for tonight/);
  assert.match(dec27.days[0].dinnerNote, /Nicole has chicken tenderloins on hand/);
  assert.match(dec27.days[2].dinnerNote, /Nicole has plenty of ground beef in the freezer/);
  assert.doesNotMatch(
    blob.replaceAll(nicoleNote, '').replaceAll(nicoleLockNote, '').replaceAll(nicoleTonightNote, '').replaceAll(nicoleTenderloinsNote, '').replaceAll(nicoleBeefNote, '').replaceAll(nicoleFreezerNote, '').replaceAll(nicoleYogurtNote, '').replaceAll(nicoleYogurtConfirm, '').replaceAll(nicoleDentistNote, ''),
    /Nicole|Shea|Scorpy|discord/i
  );
  assert.match(week.days[0].dinnerNote, /Vital/);
  assert.match(week.days[0].dinnerNote, /Already eaten/);
  assert.match(week.days[1].lunch, /Turkey and cheese roll-ups/);
  assert.match(week.days[4].lunch, /pickles and string cheese/);
  assert.match(week.days[6].lunch, /Out of town/);
  assert.match(week.days[6].dinnerNote, /Out of town/);
});

test('each dinner has a temperature or a cooked-meat note, kid side, and timers', () => {
  const expectTimers = {
    'keto-pizza-bowls': { 'brown-meat': 480, 'bake-bowls': 720 },
    'garlic-parmesan-chicken': { 'bake-20': 1200 },
    'steak-bites': { 'sear-batch': 120, 'rest-steak': 180 },
    'broccoli-ham-bake': { 'bake-casserole': 1500 }
  };
  week.days.forEach(day => {
    assert.ok(day.breakfast);
    assert.ok(day.lunch);
    if (!day.recipeId) return;
    const recipe = catalog[day.recipeId];
    assert.equal(recipe.servings, 6);
    const text = JSON.stringify(recipe);
    assert.match(text, /°F|already cooked|no longer pink|doneness/i);
    const kidSide = recipe.kidSide || recipe.ingredients.some(item => item.group === 'kids-starch' || item.group === 'kids');
    assert.ok(kidSide);
    assert.ok(recipe.steps.length >= 4);
    recipe.steps.forEach((step, index) => {
      assert.match(step.text, /\S/);
      assert.equal(index >= 0, true);
    });
    const timers = {};
    recipe.steps.forEach(step => (step.timers || []).forEach(timer => { timers[timer.id] = timer.seconds; }));
    Object.keys(expectTimers[day.recipeId]).forEach(id => {
      assert.equal(timers[id], expectTimers[day.recipeId][id], day.recipeId + ' ' + id);
    });
  });
  assert.match(catalog['garlic-parmesan-chicken'].safety, /165°F/);
  assert.match(JSON.stringify(catalog['steak-bites']), /doneness you want/);
  assert.match(JSON.stringify(catalog['keto-pizza-bowls']), /no longer pink/);
  assert.match(JSON.stringify(catalog['broccoli-ham-bake']), /already cooked/i);
  assert.match(JSON.stringify(catalog['keto-pizza-bowls']), /400°F/);
  assert.match(JSON.stringify(catalog['broccoli-ham-bake']), /375°F/);
  assert.match(JSON.stringify(catalog['steak-bites']), /425°F/);
  assert.equal(catalog['garlic-parmesan-chicken'].ingredients.find(item => item.id === 'chicken').group, 'on-hand');
  assert.equal(catalog['keto-pizza-bowls'].ingredients.some(item => item.group === 'kids-starch'), true);
  assert.equal(catalog['tuscan-chicken'].ingredients.some(item => item.id === 'chicken'), true);
});

test('the written grocery list is grouped and checkable', () => {
  const sections = K.grocerySections(week);
  assert.deepEqual(sections.map(section => section.id), ['meat', 'dairy', 'produce', 'pantry', 'frozen-store', 'snacks', 'kids']);
  const labels = sections.flatMap(section => section.items.map(item => item.label)).join('\n');
  ['Sirloin', 'already on hand', 'Rao', "Kids' pizza", 'Vital frozen pizza', "Kevin's Natural Foods", 'Broccoli, 3 lb', 'Do not buy more'].forEach(bit => {
    assert.match(labels, new RegExp(bit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  });
  assert.doesNotMatch(labels, /shrimp|lemon|zucchini|sun-dried|spinach|pork shoulder|hot dog buns/i);
  const keys = [];
  sections.forEach(section => {
    assert.equal(section.pantry === true || section.id !== 'pantry', true);
    section.items.forEach(item => {
      assert.match(item.key, /^list\|[a-z0-9-]+\|[a-z0-9-]+$/);
      keys.push(item.key);
      if (section.id === 'pantry') assert.equal(item.pantry, true);
    });
  });
  assert.equal(new Set(keys).size, keys.length);
  const empty = { days: [{ date: '2026-11-16', recipeId: 'garlic-parmesan-chicken', servings: 6 }] };
  assert.deepEqual(K.grocerySections(empty), []);
});

test('a later week can be added without code changes', () => {
  const next = {
    id: '2027-01-10',
    startsOn: '2027-01-10',
    endsOn: '2027-01-16',
    title: 'Sun Jan 10 – Sat Jan 16, 2027',
    days: [
      { date: '2027-01-10', weekday: 'Sunday', title: 'No dinner', recipeId: null, servings: 6 },
      { date: '2027-01-11', weekday: 'Monday', title: 'Garlic Parmesan chicken', recipeId: 'garlic-parmesan-chicken', servings: 6 }
    ]
  };
  const doc = { weeks: weeksDoc.weeks.concat([next]) };
  assert.equal(K.recipeIdForDate('2027-01-11', schedule, doc), 'garlic-parmesan-chicken');
  assert.equal(K.recipeIdForDate('2026-11-09', schedule, doc), null);
  assert.equal(K.recipeIdForDate('2026-11-11', schedule, doc), 'garlic-parmesan-chicken');
  assert.equal(K.recipeIdForDate('2026-11-10', schedule, doc), 'keto-pizza-bowls');
  assert.equal(K.recipeIdForDate('2027-01-10', schedule, doc), null);
  assert.equal(K.defaultWeekId(doc, '2027-01-13'), '2027-01-10');
  assert.equal(K.weekContaining('2026-11-08', doc).days[0].title, 'Vital frozen pizza');
  assert.equal(K.recipeIdForDate('2026-11-18', schedule, doc), 'keto-pizza-bowls');
  assert.equal(K.defaultWeekId(doc, '2026-11-18'), '2026-11-15');
  assert.equal(K.recipeIdForDate('2026-11-30', schedule, doc), 'bacon-cheeseburger-casserole');
  assert.equal(K.defaultWeekId(doc, '2026-12-02'), '2026-11-29');
  assert.equal(K.recipeIdForDate('2026-12-13', schedule, weeksDoc), 'slow-cooker-beef-taco-bowls');
  assert.equal(K.defaultWeekId(weeksDoc, '2026-12-16'), '2026-12-13');
  assert.equal(K.recipeIdForDate('2026-12-20', schedule, weeksDoc), null);
  assert.equal(K.defaultWeekId(weeksDoc, '2026-12-23'), '2026-12-20');
  assert.equal(K.recipeIdForDate('2026-12-27', schedule, weeksDoc), 'slow-cooker-crack-chicken');
  assert.equal(K.defaultWeekId(weeksDoc, '2026-12-30'), '2026-12-27');
  assert.equal(K.recipeIdForDate('2027-01-03', schedule, weeksDoc), 'mississippi-pot-roast');
  assert.equal(K.defaultWeekId(weeksDoc, '2027-01-06'), '2027-01-03');
});

test('pages share a kitchen nav and images are credited', () => {
  const recipeHtml = fs.readFileSync(path.join(root, 'recipes/index.html'), 'utf8');
  const plannerHtml = fs.readFileSync(path.join(root, 'planner/index.html'), 'utf8');
  const recipeApp = fs.readFileSync(path.join(root, 'recipes/app.js'), 'utf8');
  const plannerApp = fs.readFileSync(path.join(root, 'planner/app.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'kitchen/hearth.css'), 'utf8');
  assert.match(recipeHtml, /aria-label="Kitchen"/);
  assert.match(plannerHtml, /aria-label="Kitchen"/);
  assert.match(recipeHtml, /href="\.\.\/planner\/"/);
  assert.match(plannerHtml, /href="\.\.\/recipes\/"/);
  assert.match(recipeApp, /easternISODate/);
  assert.match(plannerApp, /easternISODate/);
  assert.equal(recipeApp.includes('keto-pizza-bowls'), false);
  assert.equal(recipeApp.includes('schedule.json'), false);
  assert.equal(plannerApp.includes('steak-bites'), false);
  assert.equal(fs.existsSync(path.join(root, 'recipes/data/schedule.json')), false);
  assert.match(css, /prefers-reduced-motion/);
  const credited = new Set(credits.photos.map(photo => photo.file));
  recipesDoc.recipes.forEach(recipe => {
    const file = path.join('recipes', recipe.photo.src);
    assert.equal(credited.has(file), true, file);
    assert.ok(recipe.photo.caption);
    assert.ok(recipe.photo.author);
  });
  assert.equal(credited.has('recipes/assets/photos/shrimp-scampi.jpg'), false);
  assert.equal(credited.has('recipes/assets/photos/tuscan-chicken.jpg'), true);
});

test('weekday mornings stay in the cookbook and are not a dinner slot', () => {
  const section = (recipesDoc.sections || []).find(item => item.id === 'weekday-mornings');
  assert.ok(section);
  assert.equal(section.title, 'Weekday Mornings');
  assert.match(section.note, /Weekday morning game plan/);
  assert.match(section.note, /400°F/);
  assert.match(section.note, /bacon/i);
  assert.match(section.note, /last/i);
  ['scrambled-eggs', 'fried-eggs'].forEach(id => {
    const recipe = catalog[id];
    assert.ok(recipe, id);
    assert.equal(recipe.section, 'weekday-mornings');
    assert.equal(recipe.illustration, 'skillet');
    assert.doesNotMatch(JSON.stringify(recipe), /toast|—|shrimp|seafood/i);
    weeksDoc.weeks.forEach(weekItem => {
      assert.equal(weekItem.days.some(day => day.recipeId === id), false, id);
    });
    assert.equal(Object.values(schedule.days || {}).some(day => day.recipeId === id), false);
  });
  const scrambled = catalog['scrambled-eggs'];
  assert.equal(scrambled.servings, 4);
  assert.equal(scrambled.defaultPortions, 3);
  assert.equal(scrambled.ingredients.find(item => item.id === 'eggs').amount, 8);
  assert.equal(scrambled.ingredients.find(item => item.id === 'butter').amount, 2);
  assert.equal(K.formatIngredient(scrambled.ingredients.find(item => item.id === 'eggs'), 3, scrambled.servings).qty, '6');
  assert.equal(K.formatIngredient(scrambled.ingredients.find(item => item.id === 'butter'), 3, scrambled.servings).qty, '1 1/2 tbsp');
  assert.match(scrambled.tips.items.join('\n'), /8 or more eggs/);
  const fried = catalog['fried-eggs'];
  assert.equal(fried.servings, 2);
  assert.equal(fried.defaultPortions, 3);
  assert.equal(fried.ingredients.find(item => item.id === 'eggs').amount, 4);
  assert.equal(fried.ingredients.find(item => item.id === 'fat').amount, 2);
  assert.equal(K.formatIngredient(fried.ingredients.find(item => item.id === 'eggs'), 3, fried.servings).qty, '6');
  assert.equal(K.formatIngredient(fried.ingredients.find(item => item.id === 'fat'), 3, fried.servings).qty, '3 tbsp');
  assert.match(fried.tips.title, /fall apart/);
  assert.ok(fried.tips.items.some(item => /cup/i.test(item)));
  assert.ok(fried.tips.items.some(item => /lid/i.test(item)));
  assert.ok(fried.tips.items.some(item => /10 inch pan/.test(item)));
  const session = K.emptyRecipeSession('weekday-mornings');
  K.ensureRecipeState(session, scrambled, new Date('2026-11-11T12:00:00.000Z'));
  K.ensureRecipeState(session, fried, new Date('2026-11-11T12:00:00.000Z'));
  K.ensureRecipeState(session, catalog['garlic-parmesan-chicken'], new Date('2026-11-11T12:00:00.000Z'));
  assert.equal(session.recipes['scrambled-eggs'].portions, 3);
  assert.equal(session.recipes['fried-eggs'].portions, 3);
  assert.equal(session.recipes['garlic-parmesan-chicken'].portions, 6);
  assert.equal(catalog['garlic-parmesan-chicken'].defaultPortions, undefined);
  const recipeApp = fs.readFileSync(path.join(root, 'recipes/app.js'), 'utf8');
  assert.equal(recipeApp.includes('scrambled-eggs'), false);
  assert.equal(recipeApp.includes('fried-eggs'), false);
  assert.match(recipeApp, /standingHtml/);
});

test('the week of Nov 22 has seven planned days, dinners except Thanksgiving at Dawn\'s, and the regular yogurts', () => {
  const nov22 = weeksDoc.weeks.find(w => w.id === '2026-11-22');
  assert.ok(nov22);
  assert.equal(nov22.days.length, 7);
  nov22.days.forEach(day => {
    assert.equal(K.weekdayName(day.date), day.weekday);
    assert.ok(day.breakfast && day.lunch && day.dinnerNote);
    assert.doesNotMatch(JSON.stringify(day), /shrimp|salmon|scampi|fish|seafood/i);
    if (!day.recipeId) return;
    assert.ok(catalog[day.recipeId], day.recipeId);
    const recipe = catalog[day.recipeId];
    assert.match(JSON.stringify(recipe), /°F/);
    assert.ok(recipe.steps.length >= 4);
    assert.doesNotMatch(JSON.stringify(recipe), /shrimp|salmon|scampi|fish|seafood/i);
  });
  const dinners = {
    '2026-11-22': { title: 'Mississippi pot roast', recipeId: 'mississippi-pot-roast' },
    '2026-11-23': { title: 'Grilled burgers with Pop Pop', recipeId: null },
    '2026-11-24': { title: 'Bacon cheeseburger casserole', recipeId: 'bacon-cheeseburger-casserole' },
    '2026-11-25': { title: 'Pizza night', recipeId: 'keto-pizza-bowls' },
    '2026-11-26': { title: 'Thanksgiving at Dawn\'s in Cocoa Beach', recipeId: null },
    '2026-11-27': { title: 'Garlic butter pork chops', recipeId: 'garlic-butter-pork-chops' },
    '2026-11-28': { title: 'Sheet-pan chicken fajitas', recipeId: 'sheet-pan-chicken-fajitas' }
  };
  nov22.days.forEach(day => {
    assert.equal(day.title, dinners[day.date].title, day.date);
    assert.equal(day.recipeId, dinners[day.date].recipeId, day.date);
    assert.notEqual(day.recipeId, 'lemon-garlic-chicken-thighs', day.date);
  });
  const mon = nov22.days[1];
  assert.equal(mon.date, '2026-11-23');
  assert.equal(mon.recipeId, null);
  assert.match(mon.title, /Grilled burgers with Pop Pop/);
  assert.match(mon.dinnerNote, /lettuce wraps or bunless/i);
  assert.match(mon.dinnerNote, /No written recipe from Pop Pop/);
  assert.match(mon.breakfast, /Cabot plain Greek yogurt/);
  assert.match(mon.lunch, /Leftover Mississippi pot roast/);
  assert.match(nov22.days[2].lunch, /Leftover grilled burgers \(if any\)/);
  assert.equal(nov22.days.some(day => day.recipeId === 'lemon-garlic-chicken-thighs'), false);
  assert.ok(catalog['lemon-garlic-chicken-thighs']);
  assert.match(nov22.groceryNote, /unassigned/i);
  assert.match(nov22.groceryNote, /not rescheduled/i);
  assert.match(weeksDoc.authoring, /unassigned, not rescheduled/);
  const thu = nov22.days[4];
  assert.equal(thu.date, '2026-11-26');
  assert.equal(thu.recipeId, null);
  assert.match(thu.title, /Dawn/);
  assert.match(thu.dinnerNote, /Cocoa Beach/);
  assert.match(thu.dinnerNote, /No dinner at home/);
  assert.match(nov22.days[5].lunch, /Deli turkey and cheese roll-ups/);
  assert.match(nov22.days[6].lunch, /hot dogs/i);
  assert.doesNotMatch(nov22.days[5].lunch + nov22.days[6].lunch, /Leftover Thanksgiving|turkey Cobb/i);
  assert.match(catalog['thanksgiving-turkey-breast'].safety, /165°F/);
  assert.match(catalog['garlic-butter-pork-chops'].safety, /145°F/);
  const labels = nov22.grocery.flatMap(s => s.items.map(i => i.label)).join('\n');
  assert.match(labels, /Cabot/);
  assert.match(labels, /Ratio/);
  assert.match(labels, /Deli turkey, 3 lb/);
  assert.doesNotMatch(labels, /OPTI-FREE/i);
  assert.doesNotMatch(labels, /turkey breasts/i);
  assert.doesNotMatch(labels, /Cauliflower/);
  assert.doesNotMatch(labels, /Brussels/);
  assert.doesNotMatch(labels, /cranberr/i);
  assert.doesNotMatch(labels, /Pumpkin pie/i);
  assert.doesNotMatch(labels, /Chicken broth/);
  assert.doesNotMatch(labels, /Cream cheese/);
});

test('the week of Nov 29 has seven days, real recipes, and leftover lunches', () => {
  const S = require('../shopping/list.js');
  const listDoc = JSON.parse(fs.readFileSync(path.join(root, 'shopping/data/lists.json'), 'utf8'));
  const nov29 = weeksDoc.weeks.find(w => w.id === '2026-11-29');
  assert.ok(nov29);
  assert.equal(nov29.startsOn, '2026-11-29');
  assert.equal(nov29.endsOn, '2026-12-05');
  assert.equal(nov29.title, 'Sun Nov 29 – Sat Dec 5, 2026');
  assert.equal(nov29.days.length, 7);
  assert.deepEqual(weeksDoc.weeks.map(w => w.id), ['2026-11-08', '2026-11-15', '2026-11-22', '2026-11-29', '2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27', '2027-01-03']);
  const dinners = {
    '2026-11-29': { title: 'Slow-cooker beef chili', recipeId: 'slow-cooker-beef-chili', servings: 8 },
    '2026-11-30': { title: 'Bacon cheeseburger casserole', recipeId: 'bacon-cheeseburger-casserole', servings: 6 },
    '2026-12-01': { title: 'Sheet-pan Italian sausage with peppers and onions', recipeId: 'sheet-pan-italian-sausage-peppers', servings: 6 },
    '2026-12-02': { title: 'Pizza night', recipeId: 'keto-pizza-bowls', servings: 6 },
    '2026-12-03': { title: 'Garlic butter steak bites', recipeId: 'garlic-butter-steak-bites', servings: 6 },
    '2026-12-04': { title: 'Slow-cooker crack chicken', recipeId: 'slow-cooker-crack-chicken', servings: 8 },
    '2026-12-05': { title: "Jacob's wedding reception", recipeId: null, servings: 6 }
  };
  const lunches = [
    'After church: chef salads with deli turkey, ham, hard-boiled eggs, cheddar, grape tomatoes, cucumber, and ranch (before gingerbread houses at 1)',
    'Leftover beef chili (if any); backup: deli turkey and cheese roll-ups with pickles and string cheese',
    'Leftover Bacon cheeseburger casserole (if any); backup: chef salads with deli turkey and ham',
    'Leftover sheet-pan sausage and peppers (if any); backup: turkey and cheese roll-ups with pickles and string cheese',
    'Leftover pizza bowls (if any); backup: chef salads with deli turkey and ham',
    'Leftover steak bites (if any); backup: deli turkey and cheese roll-ups with pickles and string cheese',
    'Leftover crack chicken lettuce wraps (if any), early before the 1 PM wedding; backup: deli turkey and cheese roll-ups'
  ];
  nov29.days.forEach((day, index) => {
    assert.equal(K.weekdayName(day.date), day.weekday);
    assert.equal(day.title, dinners[day.date].title, day.date);
    assert.equal(day.recipeId, dinners[day.date].recipeId, day.date);
    assert.equal(day.servings, dinners[day.date].servings, day.date);
    assert.equal(day.lunch, lunches[index], day.date);
    assert.ok(day.breakfast && day.dinnerNote);
    assert.doesNotMatch(JSON.stringify(day), /shrimp|salmon|scampi|seafood/i);
    if (index > 0) assert.match(day.lunch, /^Leftover /);
    if (!day.recipeId) return;
    const recipe = catalog[day.recipeId];
    assert.ok(recipe, day.recipeId);
    // Cookbook card is 8 (family plus grandparents); this week's Monday is sized for about 6.
    if (day.recipeId === 'bacon-cheeseburger-casserole') {
      assert.equal(recipe.servings, 8);
      assert.equal(day.servings, 6);
    } else {
      assert.equal(recipe.servings, day.servings);
    }
    assert.match(JSON.stringify(recipe), /°F/);
    assert.ok(recipe.steps.length >= 4);
    const kidSide = recipe.kidSide || recipe.ingredients.some(item => item.group === 'kids-starch' || item.group === 'kids');
    assert.ok(kidSide);
    assert.equal(recipe.photo.src.startsWith('http'), false);
    assert.doesNotMatch(JSON.stringify(recipe), /shrimp|salmon|scampi|seafood/i);
  });
  assert.match(catalog['slow-cooker-beef-chili'].safety, /160°F/);
  assert.match(JSON.stringify(catalog['slow-cooker-beef-chili']), /165°F/);
  assert.equal(catalog['slow-cooker-beef-chili'].ingredients.find(item => item.id === 'beef').amount, 4);
  assert.match(catalog['bacon-cheeseburger-casserole'].safety, /160°F/);
  assert.match(catalog['chicken-cordon-bleu-bake'].safety, /165°F/);
  assert.match(catalog['sheet-pan-italian-sausage-peppers'].safety, /160°F/);
  assert.equal(catalog['sheet-pan-italian-sausage-peppers'].ingredients.find(item => item.id === 'sausage').amount, 3.5);
  assert.match(catalog['garlic-butter-steak-bites'].safety, /145°F/);
  assert.match(JSON.stringify(catalog['garlic-butter-steak-bites']), /3 minutes/);
  assert.equal(catalog['garlic-butter-steak-bites'].ingredients.find(item => item.id === 'sirloin').amount, 4);
  assert.match(catalog['slow-cooker-crack-chicken'].safety, /165°F/);
  assert.match(JSON.stringify(catalog['slow-cooker-crack-chicken']), /within 2 hours/);
  assert.equal(catalog['keto-pizza-bowls'].ingredients.find(item => item.id === 'sausage').amount, 1.5);
  assert.equal(catalog['keto-pizza-bowls'].ingredients.find(item => item.id === 'sauce').amount, 1.5);
  assert.equal(catalog['keto-pizza-bowls'].ingredients.find(item => item.id === 'cheese').amount, 3);
  assert.equal(catalog['steak-bites'].ingredients.find(item => item.id === 'sirloin').amount, 2.5);
  assert.equal(K.recipeIdForDate('2026-11-29', schedule, weeksDoc), 'slow-cooker-beef-chili');
  assert.equal(K.recipeIdForDate('2026-12-05', schedule, weeksDoc), null);
  assert.deepEqual(nov29.grocery.map(section => section.id), ['produce', 'meat', 'dairy', 'pantry', 'snacks', 'kids']);
  const labels = nov29.grocery.flatMap(section => section.items.map(item => item.label)).join('\n');
  assert.match(labels, /7 3\/4 lb/);
  assert.match(labels, /4 lb — Fri/);
  assert.match(labels, /3 1\/2 lb/);
  assert.match(nov29.groceryNote, /Jacob's reception/);
  assert.doesNotMatch(labels, /shrimp|salmon|seafood/i);
  assert.match(labels, /Shredded mild cheddar cheese, 8 cups/);
  assert.match(labels, /Ratio protein yogurt cups, vanilla \(kids\), 1 pack \(4 cups\)/);
  assert.match(labels, /Ratio yogurt strawberry, 4 cups/);
  assert.match(labels, /Starbucks unsweetened brewed coffee/);
  assert.match(labels, /Starbucks zero sugar caramel creamer, 1/);
  assert.match(nov29.groceryNote, /Fresh plan for review/);
  assert.match(nov29.groceryNote, /Grocery list edited by Nicole on Nov 27\./);
  assert.doesNotMatch(nov29.groceryNote, /Crystal Light/);
  assert.doesNotMatch(nov29.groceryNote, /buns/i);
  assert.equal(listDoc.weeks['2026-11-29'].note, nov29.groceryNote);
  assert.ok(listDoc.weeks['2026-11-29']);
  const built = S.buildList(nov29, catalog, listDoc);
  const by = key => built.sections.flatMap(section => section.items).find(item => item.key === key);
  assert.equal(by('ground-beef').qty, '7 3/4 lb');
  assert.equal(by('chicken-breasts').qty, '4 lb');
  assert.equal(by('italian-sausage-links').qty, '3 1/2 lb');
  assert.equal(by('sirloin').qty, '4 lb');
  assert.equal(by('italian-sausage'), undefined);
  assert.equal(by('pita'), undefined);
  assert.doesNotMatch(JSON.stringify(built), /shrimp|salmon|seafood/i);
  assert.deepEqual(built.sections.map(section => section.id), ['produce', 'meat', 'dairy', 'beverages', 'pantry', 'snacks', 'kids']);
});

test('Nicole\'s Nov 27 grocery edits for the week of Nov 29', () => {
  const S = require('../shopping/list.js');
  const listDoc = JSON.parse(fs.readFileSync(path.join(root, 'shopping/data/lists.json'), 'utf8'));
  const nov29 = weeksDoc.weeks.find(w => w.id === '2026-11-29');
  const planItems = listDoc.weeks['2026-11-29'].items;
  const built = S.buildList(nov29, catalog, listDoc);
  const builtItem = key => built.sections.flatMap(section => section.items).find(item => item.key === key);
  const planItem = key => planItems.find(item => item.key === key);
  const groceryItem = id => nov29.grocery.flatMap(section => section.items).find(item => item.id === id);
  const grocerySection = id => {
    const section = nov29.grocery.find(s => s.items.some(item => item.id === id));
    return section && section.id;
  };
  const builtSection = key => {
    const section = built.sections.find(s => s.items.some(item => item.key === key));
    return section && section.id;
  };

  const removedIds = [
    'garlic', 'tomatoes', 'deli-turkey', 'cheddar', 'string-cheese', 'crystal-light', 'kids-pizza',
    'dinner-rolls', 'hoagie-rolls', 'rice', 'slider-buns', 'hot-dog-buns', 'parmesan', 'butter',
    'olive-oil', 'salt', 'black-pepper', 'coffee', 'chili-powder', 'cumin', 'oregano',
    'smoked-paprika', 'garlic-powder', 'italian-seasoning'
  ];
  const generatedRemoved = [
    'garlic', 'cheddar', 'parmesan', 'butter', 'olive-oil', 'salt', 'black-pepper',
    'chili-powder', 'cumin', 'oregano', 'smoked-paprika', 'garlic-powder', 'italian-seasoning'
  ];
  removedIds.forEach(id => {
    assert.equal(groceryItem(id), undefined, id);
    assert.equal(builtItem(id), undefined, id);
  });
  generatedRemoved.forEach(key => {
    assert.equal(planItem(key) && planItem(key).hide, true, key);
  });
  ['tomatoes', 'deli-turkey', 'string-cheese', 'crystal-light', 'kids-pizza', 'dinner-rolls', 'hoagie-rolls', 'rice', 'slider-buns', 'hot-dog-buns', 'coffee'].forEach(key => {
    assert.equal(planItems.some(item => item.key === key && !item.hide), false, key);
  });

  const labels = nov29.grocery.flatMap(section => section.items.map(item => item.label)).join('\n');
  const builtText = JSON.stringify(built.sections);
  [
    'Garlic, 2 heads', 'Grape tomatoes', 'Deli turkey', 'Shredded sharp cheddar', 'String cheese',
    'Crystal Light Raspberry', "Kids' pizza", 'Dinner rolls', 'Hoagie rolls', 'Slider buns',
    'Hot dog buns', 'Grated Parmesan', 'Kerrygold', 'Olive oil', 'Chili powder', 'Ground cumin',
    'Dried oregano', 'Smoked paprika', 'Garlic powder', 'Italian seasoning'
  ].forEach(text => {
    assert.equal(labels.includes(text), false, text);
    assert.equal(builtText.includes(text), false, text);
  });
  assert.equal(built.sections.flatMap(section => section.items).some(item => item.name === 'Garlic'), false);
  assert.equal(built.sections.flatMap(section => section.items).some(item => item.name === 'Rice'), false);
  assert.equal(built.sections.flatMap(section => section.items).some(item => item.name === 'Salt'), false);
  assert.equal(built.sections.flatMap(section => section.items).some(item => item.name === 'Black pepper'), false);
  assert.equal(built.sections.flatMap(section => section.items).some(item => item.name === 'Coffee'), false);
  assert.equal(built.sections.flatMap(section => section.items).some(item => item.name === 'Butter'), false);

  assert.equal(groceryItem('minced-garlic').label, 'Minced garlic, 1 jar — Replaces fresh garlic (Sun chili, Mon casserole, Tue, Thu).');
  assert.equal(grocerySection('minced-garlic'), 'produce');
  assert.equal(groceryItem('mild-cheddar').label, 'Shredded mild cheddar cheese, 8 cups — Replaces the sharp cheddar. Covers Sun chili, 2 1/4 cups Mon casserole, Wed egg bake, Fri chicken, lunches.');
  assert.equal(grocerySection('mild-cheddar'), 'dairy');
  assert.equal(groceryItem('ratio-yogurt').label, 'Ratio protein yogurt cups, vanilla (kids), 1 pack (4 cups) — Same as the Nov 16 order; confirm.');
  assert.equal(groceryItem('ratio-yogurt-strawberry').label, 'Ratio yogurt strawberry, 4 cups');
  assert.equal(grocerySection('ratio-yogurt-strawberry'), 'dairy');
  assert.equal(groceryItem('crystal-light-different').label, 'Crystal Light (a different flavor)');
  assert.equal(grocerySection('crystal-light-different'), 'snacks');
  assert.equal(groceryItem('starbucks-brewed-coffee').label, 'Starbucks unsweetened brewed coffee — Refrigerated');
  assert.equal(grocerySection('starbucks-brewed-coffee'), 'dairy');
  assert.equal(groceryItem('starbucks-caramel-creamer').label, 'Starbucks zero sugar caramel creamer, 1');
  assert.equal(grocerySection('starbucks-caramel-creamer'), 'dairy');

  const cheddarFor = ['2026-11-29', '2026-11-30', '2026-12-02 breakfast', '2026-12-04', 'lunches'];
  assert.deepEqual(planItem('mild-cheddar').for, cheddarFor);
  assert.equal(planItem('mild-cheddar').name, 'Shredded mild cheddar cheese');
  assert.equal(planItem('mild-cheddar').qty, '8 cups');
  assert.equal(planItem('mild-cheddar').section, 'dairy');
  assert.equal(planItem('mild-cheddar').note, 'Replaces the sharp cheddar. Covers Sun chili, 2 1/4 cups Mon casserole, Wed egg bake, Fri chicken, lunches.');
  assert.equal(planItem('minced-garlic').qty, '1 jar');
  assert.equal(planItem('minced-garlic').note, 'Replaces fresh garlic (Sun chili, Mon casserole, Tue, Thu).');
  assert.equal(planItem('ratio-yogurt').name, 'Ratio protein yogurt cups, vanilla (kids)');
  assert.equal(planItem('ratio-yogurt').qty, '1 pack (4 cups)');
  assert.equal(planItem('ratio-yogurt-strawberry').name, 'Ratio yogurt strawberry');
  assert.equal(planItem('ratio-yogurt-strawberry').qty, '4 cups');
  assert.equal(planItem('ratio-yogurt-strawberry').section, 'dairy');
  assert.match(planItem('ratio-yogurt').qty, /4 cups/);
  assert.equal(planItem('ratio-yogurt-strawberry').qty, '4 cups');
  assert.equal(planItem('crystal-light-different').name, 'Crystal Light (a different flavor)');
  assert.equal(planItem('crystal-light-different').qty, undefined);
  assert.equal(planItem('crystal-light-different').section, 'beverages');
  assert.equal(planItem('starbucks-brewed-coffee').name, 'Starbucks unsweetened brewed coffee');
  assert.equal(planItem('starbucks-brewed-coffee').qty, undefined);
  assert.equal(planItem('starbucks-brewed-coffee').note, 'Refrigerated');
  assert.equal(planItem('starbucks-brewed-coffee').section, 'beverages');
  assert.equal(planItem('starbucks-caramel-creamer').name, 'Starbucks zero sugar caramel creamer');
  assert.equal(planItem('starbucks-caramel-creamer').qty, '1');
  assert.equal(planItem('starbucks-caramel-creamer').section, 'beverages');

  assert.equal(builtItem('minced-garlic').name, 'Minced garlic');
  assert.equal(builtItem('minced-garlic').qty, '1 jar');
  assert.equal(builtSection('minced-garlic'), 'produce');
  assert.equal(builtItem('mild-cheddar').name, 'Shredded mild cheddar cheese');
  assert.equal(builtItem('mild-cheddar').qty, '8 cups');
  assert.deepEqual(builtItem('mild-cheddar').for, ['Sun chili', 'Mon cheeseburger casserole', 'Wed breakfast', 'Fri crack chicken', 'lunches']);
  assert.equal(builtSection('mild-cheddar'), 'dairy');
  assert.equal(builtItem('ratio-yogurt').name, 'Ratio protein yogurt cups, vanilla (kids)');
  assert.equal(builtItem('ratio-yogurt').qty, '1 pack (4 cups)');
  assert.equal(builtItem('ratio-yogurt-strawberry').name, 'Ratio yogurt strawberry');
  assert.equal(builtItem('ratio-yogurt-strawberry').qty, '4 cups');
  assert.equal(builtSection('ratio-yogurt-strawberry'), 'dairy');
  assert.equal(builtItem('crystal-light-different').name, 'Crystal Light (a different flavor)');
  assert.equal(builtItem('crystal-light-different').qty, '');
  assert.equal(builtSection('crystal-light-different'), 'beverages');
  assert.equal(builtItem('starbucks-brewed-coffee').name, 'Starbucks unsweetened brewed coffee');
  assert.equal(builtItem('starbucks-brewed-coffee').qty, '');
  assert.equal(builtItem('starbucks-brewed-coffee').note, 'Refrigerated');
  assert.equal(builtSection('starbucks-brewed-coffee'), 'beverages');
  assert.equal(builtItem('starbucks-caramel-creamer').name, 'Starbucks zero sugar caramel creamer');
  assert.equal(builtItem('starbucks-caramel-creamer').qty, '1');
  assert.equal(builtSection('starbucks-caramel-creamer'), 'beverages');
  const cheeseLines = built.sections.flatMap(section => section.items).filter(item => /cheddar/i.test(item.name) && !/cracker/i.test(item.name));
  assert.deepEqual(cheeseLines.map(item => item.name), ['Shredded mild cheddar cheese']);
});

test('the week of Dec 6 is locked with the review picks', () => {
  const dec6 = weeksDoc.weeks.find(w => w.id === '2026-12-06');
  assert.deepEqual(dec6.days.map(d => d.recipeId), [
    'mississippi-pot-roast', 'garlic-butter-pork-chops', 'egg-roll-bowl', 'keto-pizza-bowls',
    null, 'broccoli-ham-bake', 'pork-carnitas'
  ]);
  assert.equal(dec6.days[4].title, 'Leftovers night');
  assert.ok(dec6.days.every(d => d.servings >= 6));
  assert.ok(!dec6.days.some(d => d.recipeId === 'garlic-parmesan-chicken' || d.recipeId === 'sheet-pan-chicken-fajitas'));
  assert.match(dec6.days[2].lunch, /pork chops/);
  assert.match(dec6.days[6].lunch, /broccoli ham bake/);
  const ids = dec6.grocery.flatMap(s => s.items.map(i => i.id));
  for (const gone of ['minced-garlic', 'bell-peppers', 'avocados', 'butter-lettuce', 'chicken-breasts', 'salad-greens', 'sour-cream', 'salsa',
    'ham', 'breakfast-sausage', 'pepperoni', 'mozzarella', 'pepperoncini', 'onion-powder', 'dry-mustard',
    'ranch', 'caesar-dressing', 'pickles', 'walnuts']) {
    assert.ok(!ids.includes(gone), gone + ' should be off the list');
  }
  // Mon Dec 7 grocery changes (via Giles): Monday's dinner ingredients are off the list; the dinner stays planned.
  assert.ok(!ids.includes('pork-chops'), 'pork chops should be off the list');
  assert.match(dec6.grocery.flatMap(s => s.items).find(i => i.id === 'romaine').label, /^Romaine hearts, 1 three-pack/);
  assert.ok(ids.includes('hand-warmers'));
  assert.ok(ids.includes('chocolate-chips'));
  const dec6List = JSON.parse(require('node:fs').readFileSync(require('node:path').join(root, 'shopping/data/lists.json'), 'utf8')).weeks['2026-12-06'];
  for (const gone of ['ham', 'pepperoni', 'mozzarella', 'caesar-dressing', 'walnuts']) {
    assert.ok(!dec6List.items.some(i => i.key === gone && !i.hide), gone + ' should be off the shopping list');
    assert.ok(dec6List.items.some(i => i.key === gone && i.hide), gone + ' should be hidden');
  }
  assert.equal(dec6List.note, dec6.groceryNote);
  assert.deepEqual(dec6List.skipDates, ['2026-12-07']);
  assert.ok(dec6List.items.some(i => i.key === 'pork-chops' && i.hide));
  assert.equal(dec6List.items.find(i => i.key === 'romaine').qty, '1 three-pack');
  assert.equal(dec6List.items.find(i => i.key === 'hand-warmers').section, 'paper');
  assert.equal(dec6List.items.find(i => i.key === 'chocolate-chips').qty, '1 bag');
  assert.doesNotMatch(JSON.stringify(dec6), /swiss/i);
});

test('the week of Dec 13 keeps its planned dinners and list', () => {
  const dec13 = weeksDoc.weeks.find(w => w.id === '2026-12-13');
  assert.deepEqual(dec13.days.map(d => d.recipeId), [
    'slow-cooker-beef-taco-bowls', 'lemon-garlic-chicken-thighs', null,
    'keto-pizza-bowls', 'garlic-butter-salmon', 'bacon-ranch-chicken-bake', 'tuscan-chicken'
  ]);
  assert.ok(dec13.days.every(d => d.servings === 6));
  assert.match(dec13.groceryNote, /Locked Mon Dec 7 with the review picks/);
  assert.doesNotMatch(dec13.days[3].dinnerNote, /C418|c418/);
  assert.match(dec13.days[0].dinnerNote, /rehearsal at 6:30/);
  assert.match(dec13.days[1].dinnerNote, /youth group/);
  assert.match(dec13.days[2].dinnerNote, /basketball/);
  assert.match(dec13.days[3].dinnerNote, /Route 56/);
  const ids = dec13.grocery.flatMap(s => s.items.map(i => i.id));
  for (const need of ['chuck-roast', 'chicken-thighs', 'salmon-fillets', 'asparagus', 'chicken-breasts']) {
    assert.ok(ids.includes(need), need + ' should be on the list');
  }
  assert.ok(!ids.includes('minced-garlic'));
  assert.doesNotMatch(JSON.stringify(dec13), /swiss/i);
  const listDoc = JSON.parse(require('node:fs').readFileSync(require('node:path').join(root, 'shopping/data/lists.json'), 'utf8'));
  assert.equal(listDoc.weeks['2026-12-13'].note, dec13.groceryNote);
  assert.deepEqual(Object.keys(listDoc.weeks['2026-12-13'].dinnerShort), dec13.days.map(d => d.date));
});

test('the week of Dec 13 is locked with every dinner approved', () => {
  const dec13 = weeksDoc.weeks.find(w => w.id === '2026-12-13');
  assert.deepEqual(dec13.days.map(d => d.title), [
    'Slow-cooker shredded beef taco bowls', 'Lemon garlic chicken thighs', 'Away in Viera (no dinner at home)',
    'Pizza night', 'Garlic butter salmon and asparagus', 'Bacon ranch chicken bake', 'Tuscan chicken'
  ]);
  assert.deepEqual(dec13.days.map(d => d.recipeId), [
    'slow-cooker-beef-taco-bowls', 'lemon-garlic-chicken-thighs', null,
    'keto-pizza-bowls', 'garlic-butter-salmon', 'bacon-ranch-chicken-bake', 'tuscan-chicken'
  ]);
  assert.ok(dec13.days.every(d => d.servings >= 6));
  assert.match(dec13.groceryNote, /^Locked Mon Dec 7/);
  assert.doesNotMatch(dec13.groceryNote, /not locked|proposed/i);
  assert.doesNotMatch(JSON.stringify(dec13), /swiss/i);
});

test('the week of Dec 20 is locked with the review picks', () => {
  const dec20 = weeksDoc.weeks.find(w => w.id === '2026-12-20');
  assert.equal(dec20.startsOn, '2026-12-20');
  assert.equal(dec20.endsOn, '2026-12-26');
  assert.deepEqual(dec20.days.map(d => d.title), [
    'Out of town (no dinner at home)', 'Garlic Parmesan chicken', 'Bacon cheeseburger casserole',
    'Meatballs, Carbe Diem pasta, and garlic bread', 'Christmas Eve (no dinner at home)',
    'Christmas ham', 'Meatballs, Carbe Diem pasta, and garlic bread'
  ]);
  assert.deepEqual(dec20.days.map(d => d.recipeId), [
    null, 'garlic-parmesan-chicken', 'bacon-cheeseburger-casserole',
    'meatballs-carbe-diem-pasta', null, 'christmas-ham', 'meatballs-carbe-diem-pasta'
  ]);
  assert.ok(dec20.days.every(d => d.servings >= 6));
  assert.equal(dec20.days[6].servings, 6);
  assert.match(dec20.days[6].dinnerNote, /already has meatballs and pasta on hand/);
  assert.match(dec20.days[6].dinnerNote, /moved to Sun Dec 27/);
  assert.match(dec20.groceryNote, /^Locked Sat Dec 19 with the review picks/);
  assert.doesNotMatch(dec20.groceryNote, /not locked|proposed/i);
  assert.match(dec20.groceryNote, /Christmas Eve/);
  assert.match(dec20.groceryNote, /Christmas ham/);
  assert.match(dec20.groceryNote, /meatballs and pasta already on hand/);
  assert.match(dec20.groceryNote, /grocery list is unchanged/);
  assert.match(dec20.days[3].dinnerNote, /No Route 56/);
  assert.doesNotMatch(dec20.days[6].dinnerNote, /C418|c418/);
  assert.match(dec20.days[0].dinnerNote, /Out of town/);
  assert.match(dec20.days[0].lunch, /Palm Beach Shores/);
  assert.match(dec20.days[1].lunch, /Ham and cheese roll-ups with pickles and string cheese/);
  assert.match(dec20.days[3].lunch, /Leftover bacon cheeseburger casserole/);
  assert.match(dec20.days[4].lunch, /Leftover meatballs and Carbe Diem pasta/);
  assert.match(dec20.days[5].lunch, /Ham and cheese roll-ups with pickles and string cheese, or light snacks before Christmas dinner/);
  assert.match(dec20.days[6].lunch, /Leftover Christmas ham/);
  const ids = dec20.grocery.flatMap(s => s.items.map(i => i.id));
  for (const need of ['ground-beef', 'chicken-breasts', 'christmas-ham', 'carbe-diem-pasta', 'garlic-bread-loaf', 'tomato-paste', 'almond-flour', 'cauliflower', 'bacon', 'mild-cheddar']) {
    assert.ok(ids.includes(need), need + ' should be on the list');
  }
  for (const gone of ['tomatoes', 'red-onion', 'bell-peppers', 'brussels-sprouts', 'rosemary', 'italian-sausage-links', 'pork-loin', 'prime-rib', 'pepperoni', 'cheddar-slices', 'mozzarella', 'sour-cream', 'mayo', 'caesar-dressing', 'marinara', 'horseradish', 'minced-garlic']) {
    assert.ok(!ids.includes(gone), gone + ' should be off the list');
  }
  const labels = dec20.grocery.flatMap(s => s.items.map(i => i.label)).join('\n');
  assert.match(labels, /Butter lettuce, 2 heads/);
  assert.match(labels, /Romaine hearts, 1 three-pack/);
  assert.match(labels, /Yellow onions, 1/);
  assert.match(labels, /Fresh green beans, 2 lb/);
  assert.match(labels, /5 1\/2 lb/);
  assert.match(labels, /Bacon, 4 1\/2 lb/);
  assert.match(labels, /8 cups/);
  assert.match(labels, /5 1\/2–6 dozen/);
  assert.match(labels, /Chicken breasts, 7 lb|chicken breasts, 7 lb/);
  assert.doesNotMatch(JSON.stringify(dec20), /swiss/i);
  const listDoc = JSON.parse(require('node:fs').readFileSync(require('node:path').join(root, 'shopping/data/lists.json'), 'utf8'));
  const dec20List = listDoc.weeks['2026-12-20'];
  assert.equal(dec20List.note, dec20.groceryNote);
  assert.deepEqual(Object.keys(dec20List.dinnerShort), dec20.days.map(d => d.date));
  assert.deepEqual(dec20List.skipDates, ['2026-12-20', '2026-12-24']);
  assert.equal(dec20List.items.find(i => i.key === 'ground-beef').qty, '5 1/2 lb');
  assert.equal(dec20List.items.find(i => i.key === 'christmas-ham').qty, '8–10 lb');
  assert.equal(dec20List.items.find(i => i.key === 'butter-lettuce').qty, '2 heads');
  assert.ok(dec20List.items.some(i => i.key === 'marinara' && i.hide));
  assert.equal(catalog['smash-burgers'].safety.includes('160°F'), true);
  assert.match(catalog['herb-crusted-pork-loin'].safety, /145°F/);
  assert.match(catalog['prime-rib'].safety, /145°F/);
  assert.match(catalog['bacon-cheeseburger-casserole'].safety, /160°F/);
  assert.match(catalog['meatballs-carbe-diem-pasta'].safety, /160°F/);
  assert.match(catalog['christmas-ham'].safety, /140°F/);
  assert.equal(catalog['meatballs-carbe-diem-pasta'].ingredients.find(item => item.id === 'sauce').group, 'on-hand');
  assert.equal(catalog['garlic-parmesan-chicken'].ingredients.find(item => item.id === 'chicken').group, 'on-hand');
  const S = require('../shopping/list.js');
  const built = S.buildList(dec20, catalog, listDoc);
  const builtKeys = built.sections.flatMap(section => section.items.map(item => item.key));
  for (const gone of ['marinara', 'prime-rib', 'pork-loin', 'italian-sausage-links', 'pepperoni', 'mozzarella']) {
    assert.equal(builtKeys.includes(gone), false, gone + ' should stay off the shopping list');
  }
  assert.ok(builtKeys.includes('christmas-ham'));
  assert.ok(builtKeys.includes('carbe-diem-pasta'));
  assert.ok(built.onHand.some(item => /sauce already on hand/i.test(item.name)));
});

test('the week of Dec 27 is locked with the final dinner picks', () => {
  const dec27 = weeksDoc.weeks.find(w => w.id === '2026-12-27');
  assert.equal(dec27.startsOn, '2026-12-27');
  assert.equal(dec27.endsOn, '2027-01-02');
  assert.equal(dec27.title, 'Sun Dec 27 – Sat Jan 2, 2027');
  assert.equal(dec27.days.length, 7);
  assert.deepEqual(dec27.days.map(d => d.title), [
    'Slow-cooker crack chicken', 'Broccoli ham bake', 'Slow-cooker beef chili',
    'Pizza night', 'Sheet-pan chicken fajitas', 'Smoked pulled pork', 'Pork carnitas'
  ]);
  assert.deepEqual(dec27.days.map(d => d.recipeId), [
    'slow-cooker-crack-chicken', 'broccoli-ham-bake', 'slow-cooker-beef-chili',
    'keto-pizza-bowls', 'sheet-pan-chicken-fajitas', 'smoked-pulled-pork', 'pork-carnitas'
  ]);
  dec27.days.forEach(day => {
    assert.equal(K.weekdayName(day.date), day.weekday);
    assert.ok(day.breakfast && day.lunch && day.dinnerNote);
    assert.ok(catalog[day.recipeId], day.recipeId);
    assert.doesNotMatch(day.dinnerNote, /Proposed for review/);
  });
  assert.equal(dec27.days[0].servings, 8);
  assert.equal(dec27.days[1].servings, 6);
  assert.equal(dec27.days[2].servings, 8);
  assert.equal(dec27.days[5].servings, 6);
  assert.match(dec27.groceryNote, /^Locked Sat Dec 26 with Nicole's final picks/);
  assert.doesNotMatch(dec27.groceryNote, /not locked|proposed/i);
  assert.match(dec27.groceryNote, /New Year's Eve/);
  assert.match(dec27.groceryNote, /New Year's Day/);
  assert.match(dec27.groceryNote, /slow-cooker crack chicken/);
  assert.match(dec27.groceryNote, /broccoli ham bake/);
  assert.match(dec27.groceryNote, /slow-cooker beef chili/);
  assert.match(dec27.groceryNote, /smoked pulled pork/);
  assert.match(dec27.groceryNote, /tenderloins already on hand/);
  assert.match(dec27.days[0].dinnerNote, /Church 10/);
  assert.match(dec27.days[0].dinnerNote, /tenderloins on hand/);
  assert.match(dec27.days[0].dinnerNote, /3 to 4 hours until 165°F/);
  assert.match(dec27.days[1].dinnerNote, /Emery license/);
  assert.match(dec27.days[1].dinnerNote, /broccoli ham bake/i);
  assert.match(dec27.days[2].dinnerNote, /ground beef in the freezer/);
  assert.match(dec27.days[3].dinnerNote, /No Route 56/);
  assert.match(dec27.days[4].dinnerNote, /New Year's Eve/);
  assert.match(dec27.days[5].dinnerNote, /New Year's Day/);
  assert.match(dec27.days[5].dinnerNote, /8–10 lb bone-in pork butt/i);
  assert.match(dec27.days[5].dinnerNote, /200–205°F/);
  assert.doesNotMatch(dec27.days[5].dinnerNote, /provolone/i);
  assert.doesNotMatch(dec27.days[6].dinnerNote, /C418|c418/);
  assert.match(dec27.days[0].lunch, /Leftover meatballs and pasta or Christmas ham/);
  assert.match(dec27.days[1].lunch, /Leftover slow-cooker crack chicken/);
  assert.match(dec27.days[2].lunch, /Leftover broccoli ham bake/);
  assert.match(dec27.days[3].lunch, /Leftover slow-cooker beef chili/);
  assert.match(dec27.days[4].lunch, /Applegate hot dogs/);
  assert.match(dec27.days[5].lunch, /Leftover sheet-pan chicken fajitas/);
  assert.match(dec27.days[6].lunch, /extra smoked pulled pork beyond the reserved portions/);
  assert.equal(dec27.days.some(d => d.recipeId === 'garlic-butter-pork-chops' || d.recipeId === 'garlic-butter-steak-bites'), false);
  assert.match(catalog['slow-cooker-crack-chicken'].tips.items.join('\n'), /tenderloins/);
  assert.match(catalog['slow-cooker-crack-chicken'].tips.items.join('\n'), /3 to 4 hours until 165°F/);
  assert.deepEqual(dec27.grocery.map(section => section.id), [
    'produce', 'meat', 'dairy', 'beverages', 'pantry', 'snacks', 'spices', 'kids'
  ]);
  const ids = dec27.grocery.flatMap(s => s.items.map(i => i.id));
  for (const need of [
    'broccoli', 'pork-butt', 'green-beans', 'butter', 'mustard', 'apple-cider-vinegar', 'bell-peppers', 'green-onions', 'chicken-breasts', 'ground-beef',
    'pork-shoulder', 'hot-dogs', 'mild-cheddar', 'ratio-yogurt', 'cream-cheese', 'sour-cream',
    'diced-tomatoes', 'tomato-sauce', 'tomato-paste', 'ranch-seasoning',
    'greek-yogurt', 'starbucks-brewed-coffee', 'starbucks-caramel-creamer',
    'onion-powder', 'dry-mustard', 'quest', 'dinner-rolls', 'corn-tortillas',
    'slider-buns', 'tortilla-chips', 'flour-tortillas', 'rice'
  ]) {
    assert.ok(ids.includes(need), need + ' should be on the list');
  }
  for (const gone of [
    'pork-chops', 'sirloin', 'romaine', 'mushrooms', 'cauliflower', 'salad-greens',
    'chicken-thighs', 'lemons', 'caesar-dressing', 'ranch',
    'chuck-roast', 'provolone', 'pepperoncini',
    'beef-broth', 'pork-rinds', 'dijon'
  ]) {
    assert.ok(!ids.includes(gone), gone + ' should be off the list');
  }
  const labels = dec27.grocery.flatMap(s => s.items.map(i => i.label)).join('\n');
  assert.match(labels, /Broccoli, 4 1\/2 lb/);
  assert.match(labels, /Bell peppers, 5/);
  assert.match(labels, /Yellow onions, 4/);
  assert.match(labels, /Green onions, 1–2 bunches/);
  assert.match(labels, /Butter lettuce, 3 heads/);
  assert.match(labels, /Cucumbers, 3/);
  assert.match(labels, /Garlic, 1–2 heads/);
  assert.match(labels, /chicken breasts, 3 lb/);
  assert.match(labels, /tenderloins already on hand/);
  assert.match(labels, /Bone-in pork butt, 1 \(8–10 lb\)/);
  assert.doesNotMatch(labels, /chicken thighs|lemons/i);
  assert.match(labels, /Ground beef 80\/20 .*, 5 1\/2 lb/);
  assert.match(labels, /Check freezer first/);
  assert.match(labels, /deli ham, 1 1\/4 lb/);
  assert.match(labels, /3 3\/4–4 lb/);
  assert.match(labels, /9 1\/2 cups \/ ~38–40 oz/);
  assert.match(labels, /three 8 oz blocks \/ 20 oz needed/);
  assert.match(labels, /Grated Parmesan, 1\/2 cup \/ 1 small tub/);
  assert.match(labels, /Sour cream, 24 oz/);
  assert.match(labels, /Ratio protein yogurt cups, 8 cups/);
  assert.match(labels, /Cabot 10% milkfat plain Greek yogurt/);
  assert.match(labels, /Starbucks refrigerated unsweetened brewed coffee/);
  assert.match(labels, /Starbucks zero sugar caramel creamer/);
  assert.match(labels, /Mild, not sharp/);
  assert.match(labels, /Optional for Sun crack chicken/);
  assert.match(labels, /Optional for Mon/);
  assert.match(labels, /Optional for Tue chili/);
  assert.match(labels, /Optional for Thu/);
  assert.match(labels, /Optional for Fri/);
  assert.doesNotMatch(JSON.stringify(dec27), /swiss/i);
  assert.doesNotMatch(
    JSON.stringify(dec27)
      .replaceAll("Locked Sat Dec 26 with Nicole's final picks", '')
      .replaceAll("Nicole has chicken tenderloins on hand", '')
      .replaceAll("Nicole has plenty of ground beef in the freezer.", '')
      .replaceAll("Nicole has ground beef in the freezer", ''),
    /Nicole|Shea|Scorpy|discord/i
  );
  const listDoc = JSON.parse(require('node:fs').readFileSync(require('node:path').join(root, 'shopping/data/lists.json'), 'utf8'));
  const dec27List = listDoc.weeks['2026-12-27'];
  assert.equal(dec27List.note, dec27.groceryNote);
  assert.deepEqual(Object.keys(dec27List.dinnerShort), dec27.days.map(d => d.date));
  assert.equal(dec27List.dinnerShort['2026-12-27'], 'crack chicken');
  assert.equal(dec27List.dinnerShort['2026-12-28'], 'broccoli ham bake');
  assert.equal(dec27List.dinnerShort['2026-12-29'], 'beef chili');
  assert.equal(dec27List.dinnerShort['2026-12-31'], 'chicken fajitas');
  assert.equal(dec27List.dinnerShort['2027-01-01'], 'pulled pork');
  const S = require('../shopping/list.js');
  const built = S.buildList(dec27, catalog, listDoc);
  const builtKeys = built.sections.flatMap(section => section.items.map(item => item.key));
  for (const gone of [
    'italian-sausage', 'cheddar', 'lime-juice', 'yellow-onion', 'ham',
    'pork-chops', 'sirloin', 'romaine', 'mushrooms', 'cauliflower', 'salad-greens',
    'chicken-thighs', 'lemons', 'caesar-dressing', 'ranch',
    'chuck-roast', 'provolone', 'pepperoncini',
    'beef-broth', 'pork-rinds', 'dijon'
  ]) {
    assert.equal(builtKeys.includes(gone), false, gone + ' should stay off the shopping list');
  }
  assert.ok(builtKeys.includes('broccoli'));
  assert.equal(builtKeys.includes('lemons'), false);
  assert.equal(builtKeys.includes('chicken-thighs'), false);
  assert.ok(builtKeys.includes('chicken-breasts'));
  assert.ok(builtKeys.includes('ground-beef'));
  assert.ok(builtKeys.includes('green-onions'));
  assert.ok(builtKeys.includes('ranch-seasoning'));
  assert.ok(builtKeys.includes('diced-tomatoes'));
  assert.ok(builtKeys.includes('tomato-sauce'));
  assert.ok(builtKeys.includes('tomato-paste'));
  assert.ok(builtKeys.includes('onion-powder'));
  assert.ok(builtKeys.includes('dry-mustard'));
  assert.ok(builtKeys.includes('ratio-yogurt'));
  assert.ok(builtKeys.includes('slider-buns'));
  assert.ok(builtKeys.includes('tortilla-chips'));
  assert.ok(dec27List.items.some(i => i.key === 'ham' && i.hide));
  assert.equal(built.sections.flatMap(s => s.items).find(i => i.key === 'chicken-breasts').qty, '3 lb');
  assert.match(built.sections.flatMap(s => s.items).find(i => i.key === 'chicken-breasts').note, /tenderloins already on hand/);
  assert.equal(built.sections.flatMap(s => s.items).find(i => i.key === 'broccoli').qty, '4 1/2 lb');
  assert.equal(built.sections.flatMap(s => s.items).find(i => i.key === 'pork-butt').qty, '1 (8–10 lb)');
  assert.equal(built.sections.flatMap(s => s.items).find(i => i.key === 'ground-beef').qty, '5 1/2 lb');
  assert.equal(built.sections.flatMap(s => s.items).find(i => i.key === 'bell-peppers').qty, '5');
  assert.equal(built.sections.flatMap(s => s.items).find(i => i.key === 'yellow-onions').qty, '4');
  assert.equal(built.sections.flatMap(s => s.items).find(i => i.key === 'butter-lettuce').qty, '3 heads');
  assert.equal(built.sections.flatMap(s => s.items).find(i => i.key === 'ratio-yogurt').qty, '8 cups');
  assert.equal(built.sections.flatMap(s => s.items).find(i => i.key === 'rice').note, 'Check first. Optional for Fri.');
  for (const need of ['pork-butt', 'green-beans', 'butter', 'mustard', 'apple-cider-vinegar', 'kosher-salt', 'cayenne', 'bbq-sauce']) {
    assert.ok(builtKeys.includes(need), need + ' should be on the shopping list');
  }
});

test('the week of Jan 3 is locked for decided nights, with Tuesday pending a pick', () => {
  const jan3 = weeksDoc.weeks.find(w => w.id === '2027-01-03');
  assert.ok(jan3);
  assert.equal(jan3.startsOn, '2027-01-03');
  assert.equal(jan3.endsOn, '2027-01-09');
  assert.equal(jan3.title, 'Sun Jan 3 – Sat Jan 9, 2027');
  assert.equal(jan3.days.length, 7);
  assert.equal(Object.prototype.hasOwnProperty.call(jan3, 'status'), false);
  assert.match(weeksDoc.authoring, /Week of Jan 3–9, 2027 added as a proposed plan for review, not locked/);
  assert.match(jan3.groceryNote, /^Locked Thu Dec 31 with the review picks/);
  assert.deepEqual(jan3.days.map(d => d.title), [
    'Mississippi pot roast', 'Tuscan chicken', 'Pick pending – options sent for review',
    'Pizza night', 'Away game – no dinner at home',
    'Garlic butter pork chops', 'Bacon ranch chicken bake'
  ]);
  assert.deepEqual(jan3.days.map(d => d.recipeId), [
    'mississippi-pot-roast', 'tuscan-chicken', null,
    'keto-pizza-bowls', null,
    'garlic-butter-pork-chops', 'bacon-ranch-chicken-bake'
  ]);
  assert.equal(jan3.days[5].title, 'Garlic butter pork chops');
  assert.equal(jan3.days[5].recipeId, 'garlic-butter-pork-chops');
  jan3.days.forEach((day, index) => {
    assert.equal(K.weekdayName(day.date), day.weekday);
    assert.ok(day.breakfast && day.lunch && day.dinnerNote);
    if (index === 2) {
      assert.equal(day.recipeId, null);
      assert.match(day.dinnerNote, /^Pick pending; not locked\./);
      for (const option of ['steak bites', 'turkey burger lettuce wraps', 'smash burgers']) assert.ok(day.dinnerNote.includes(option), option);
    } else if (index === 4) {
      assert.equal(day.recipeId, null);
      assert.match(day.dinnerNote, /^Locked as a skipped dinner\./);
      assert.match(day.dinnerNote, /No dinner at home/);
    } else {
      assert.ok(catalog[day.recipeId], day.recipeId);
      assert.match(day.dinnerNote, /^Approved and locked\./);
    }
  });
  assert.match(weeksDoc.authoring, /week of Jan 3–9, 2027 locked with the review picks/);

  assert.equal(jan3.days[0].servings, 8);
  assert.ok(jan3.days.slice(1).every(d => d.servings === 6));
  assert.match(jan3.days[0].dinnerNote, /Church 10/);
  assert.match(jan3.days[0].dinnerNote, /Orlando Magic game/);
  assert.match(jan3.days[0].dinnerNote, /4:30 PM/);
  assert.match(jan3.days[1].dinnerNote, /Christmas break/);
  assert.match(jan3.days[2].dinnerNote, /teacher in-service/);
  assert.match(jan3.days[3].dinnerNote, /Mamma Mia/);
  assert.match(jan3.days[4].dinnerNote, /Nicole dentist 4 PM/);
  assert.match(jan3.days[4].dinnerNote, /West Melbourne/);
  assert.match(jan3.days[5].dinnerNote, /Royal Palm/);
  assert.match(jan3.days[5].dinnerNote, /Garlic butter pork chops/);
  assert.match(jan3.days[5].dinnerNote, /145°F/);
  assert.match(jan3.days[6].dinnerNote, /Band Olympics/);
  assert.match(jan3.days[6].dinnerNote, /C418/);
  assert.match(jan3.days[1].lunch, /Leftover Mississippi pot roast/);
  assert.match(jan3.days[2].lunch, /Leftover Tuscan chicken/);
  assert.match(jan3.days[3].lunch, /Remaining leftover Mississippi pot roast or Tuscan chicken/);
  assert.match(jan3.days[4].lunch, /Leftover pizza bowls/);
  assert.match(jan3.days[5].lunch, /Remaining leftover pizza bowls/);
  assert.match(jan3.days[6].lunch, /Leftover garlic butter pork chops/);
  assert.deepEqual(jan3.grocery.map(section => section.id), [
    'produce', 'meat', 'dairy', 'beverages', 'pantry', 'snacks', 'spices', 'kids'
  ]);
  const ids = jan3.grocery.flatMap(s => s.items.map(i => i.id));
  for (const need of [
    'green-beans', 'spinach', 'chuck-roast', 'chicken-breasts',
    'ground-beef', 'pork-chops', 'mild-cheddar', 'ratio-yogurt',
    'greek-yogurt', 'starbucks-brewed-coffee', 'starbucks-caramel-creamer',
    'pepperoncini', 'beef-broth', 'dinner-rolls', 'potatoes-mash', 'rice', 'pita',
    'hot-dog-buns', 'smoked-paprika'
  ]) {
    assert.ok(ids.includes(need), need + ' should be on the list');
  }
  for (const gone of ['coleslaw-mix', 'ginger', 'avocados', 'cilantro', 'limes', 'ground-pork', 'coconut-aminos', 'rice-vinegar', 'sesame-oil', 'salsa', 'chili-powder', 'cumin', 'oregano', 'onion-powder', 'flour-tortillas', 'bell-peppers', 'yellow-onions', 'italian-sausage-links', 'hoagie-rolls']) {
    assert.equal(ids.includes(gone), false, gone + ' should be off the grocery list');
  }
  const labels = jan3.grocery.flatMap(s => s.items.map(i => i.label)).join('\n');
  assert.match(labels, /Mild, not sharp/);
  assert.match(labels, /Ratio protein yogurt cups, 8 cups/);
  assert.match(labels, /Cabot 10% milkfat plain Greek yogurt/);
  assert.match(labels, /Starbucks refrigerated unsweetened brewed coffee/);
  assert.match(labels, /Starbucks zero sugar caramel creamer/);
  assert.match(jan3.groceryNote, /Mild cheddar only; no Swiss/);
  assert.doesNotMatch(JSON.stringify(jan3).replaceAll('no Swiss', ''), /swiss/i);
  assert.doesNotMatch(
    JSON.stringify(jan3)
      .replaceAll('confirm with Nicole', '')
      .replaceAll('Confirm with Nicole', '')
      .replaceAll('Nicole dentist 4 PM', ''),
    /Nicole|Shea|Scorpy|discord/i
  );
  assert.match(catalog['tuscan-chicken'].safety, /165°F/);
  assert.match(catalog['tuscan-chicken'].kidSide, /Potatoes for mashing/);
  assert.match(catalog['keto-pizza-bowls'].kidSide, /Kids' pizza/);
  assert.match(JSON.stringify(catalog['keto-pizza-bowls']), /160°F/);
  const listDoc = JSON.parse(require('node:fs').readFileSync(require('node:path').join(root, 'shopping/data/lists.json'), 'utf8'));
  const jan3List = listDoc.weeks['2027-01-03'];
  assert.ok(jan3List);
  assert.equal(jan3List.note, jan3.groceryNote);
  assert.deepEqual(Object.keys(jan3List.dinnerShort), jan3.days.map(d => d.date));
  assert.equal(jan3List.dinnerShort['2027-01-03'], 'pot roast');
  assert.equal(jan3List.dinnerShort['2027-01-04'], 'Tuscan chicken');
  assert.equal(jan3List.dinnerShort['2027-01-05'], 'pick pending');
  assert.equal(jan3List.dinnerShort['2027-01-06'], 'pizza night');
  assert.equal(jan3List.dinnerShort['2027-01-07'], 'away game');
  assert.equal(jan3List.dinnerShort['2027-01-08'], 'pork chops');
  assert.equal(jan3List.dinnerShort['2027-01-09'], 'bacon ranch chicken bake');
  const S = require('../shopping/list.js');
  const built = S.buildList(jan3, catalog, listDoc);
  const builtKeys = built.sections.flatMap(section => section.items.map(item => item.key));
  for (const gone of ['coleslaw-mix', 'ginger', 'avocados', 'cilantro', 'limes', 'ground-pork', 'coconut-aminos', 'rice-vinegar', 'sesame-oil', 'salsa', 'chili-powder', 'cumin', 'oregano', 'onion-powder', 'flour-tortillas', 'sirloin', 'ground-turkey', 'italian-sausage', 'cheddar', 'yellow-onion', 'mozzarella-kids', 'bell-peppers', 'yellow-onions', 'italian-sausage-links', 'hoagie-rolls']) {
    assert.equal(builtKeys.includes(gone), false, gone + ' should stay off the shopping list');
  }
  assert.doesNotMatch(JSON.stringify(built), /sausage and peppers/i);
  assert.ok(builtKeys.includes('chuck-roast'));
  assert.ok(builtKeys.includes('chicken-breasts'));
  assert.ok(builtKeys.includes('ground-beef'));
  assert.ok(builtKeys.includes('pork-chops'));
  assert.ok(builtKeys.includes('smoked-paprika'));
  assert.ok(builtKeys.includes('mild-cheddar'));
  assert.ok(builtKeys.includes('ratio-yogurt'));
  assert.ok(builtKeys.includes('dinner-rolls'));
  assert.ok(builtKeys.includes('potatoes-mash'));
  assert.equal(built.sections.flatMap(s => s.items).find(i => i.key === 'chuck-roast').qty, '5 lb');
  assert.equal(built.sections.flatMap(s => s.items).find(i => i.key === 'chicken-breasts').qty, '6 1/2 lb');
  assert.equal(built.sections.flatMap(s => s.items).find(i => i.key === 'ratio-yogurt').qty, '8 cups');
  assert.equal(built.sections.flatMap(s => s.items).find(i => i.key === 'rice').note, 'Check first. Optional for Fri.');
  assert.deepEqual(jan3List.skipDates, ['2027-01-05', '2027-01-07']);
  const qty = key => built.sections.flatMap(s => s.items).find(i => i.key === key).qty;
  assert.equal(qty('green-onions'), '1 bunch');
  assert.equal(qty('romaine'), '2 three-packs');
  assert.equal(qty('garlic'), '1 head');
  assert.equal(qty('mild-cheddar'), 'about 5 1/2 cups / ~22 oz');
  assert.equal(qty('sour-cream'), '8 oz');
  for (const item of jan3List.items) {
    assert.equal((item.for || []).some(tag => tag === '2027-01-05' || tag === '2027-01-07'), false, item.key);
  }
});

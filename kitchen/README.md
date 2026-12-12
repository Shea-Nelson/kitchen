# Family kitchen data: quick start

The recipe page (`/recipes/`) and the week planner (`/planner/`) read JSON. Adding next week's plan is a data change: new recipe objects, then one new week object. No JavaScript change is required. Older weeks stay in `planner/data/weeks.json` and remain browsable.

Both pages treat "today" as the calendar date in `America/New_York`.

Do not put nutrition numbers, names, health notes, credentials, or private messages in these files. The food and exercise screen reads a private log that is not one of these files. Do not add that log here (see [Privacy](#privacy)).

The field-by-field details (recipe and week objects, the Shopping page, the Price Watcher, the tracker) are in [`REFERENCE.md`](REFERENCE.md). This page is the short path.

## Files

| File | Role |
| --- | --- |
| `recipes/data/recipes.json` | Cookbook. One object per recipe. |
| `planner/data/weeks.json` | Weeks, daily breakfast / lunch / dinner, and the shopping list. |
| `recipes/data/schedule.json` | Optional one-off date that is not part of a week. The Nov 5 salmon card lives here. Prefer `weeks.json` for a normal week. |
| `recipes/assets/photos/` | Local images only. No remote `src`. |
| `recipes/assets/photos/credits.json` | Attribution for every image file. |

`schedule.json` is checked before the week file. Leave a date out of `schedule.json` when that date is already on a week, or the schedule entry hides the week entry.

## Add a week (Friday update)

1. Add any new recipes to `recipes/data/recipes.json`, including amounts that the plan actually states, numbered steps, timers on timed steps, and the safe internal temperature. Leave every standing section and its recipes in the file.
2. Add the image files and a `credits.json` entry.
3. Append the next week to `weeks` in `planner/data/weeks.json`, with seven days, breakfast, lunch, dinner, and a grocery list by store section.
4. Leave every earlier week in the array. Do not drop weekday morning recipes, or any other recipe whose `section` is set, when the dinner list changes.
5. Run `node --test tests/*.test.js`.

The recipe page lists the days of the week you are viewing. The planner opens on today's date in Eastern time. A dinner link looks like `recipes/?date=2026-11-16&recipe=garlic-parmesan-chicken`.

Where the details are:

- Recipe fields, ingredients, steps and timers: [Recipe object](REFERENCE.md#recipe-object).
- Week fields, the seven days, and the grocery list: [Week object](REFERENCE.md#week-object).
- Shopping list data (`shopping/data/lists.json`, `stores.json`): [Shopping page](REFERENCE.md#shopping-page).
- Weekly price snapshot (`node shopping/append-prices.js`): [Add a weekly snapshot](REFERENCE.md#add-a-weekly-snapshot).
- Photos must be small web images: at most 1280 px on the long side, recompressed, under about 350 KB each. A test fails on a bigger file. Credit rules: [Photos](REFERENCE.md#photos).

## Testing and publishing

- `node --test tests/*.test.js` runs every test file. Run it before you commit.
- The site publishes from `main` through `.github/workflows/pages.yml`. The workflow runs the same tests first and stops without publishing if any fail.
- Only the site folders are published. `node scripts/build-site.js` copies them into `_site/` (ignored by git). Tests, READMEs, scripts and `shopping/append-prices.js` are left out. A new top-level site folder must be added to the `SITE` list in `scripts/build-site.js`, or it will not be published.

## Privacy

GitHub Pages publishes the site. A log committed here would be public. Do not add `ledger.json`, meal photos, calorie or macro numbers, ketosis notes, or exercise logs anywhere in this repo, a pull request, a test fixture, or a sample that could be mistaken for a real day. The full tracker rules are in [Food and exercise tracker](REFERENCE.md#food-and-exercise-tracker).

# Family kitchen data

The recipe page (`/recipes/`) and the week planner (`/planner/`) read JSON. Adding next week's plan is a data change: new recipe objects, then one new week object. No JavaScript change is required. Older weeks stay in `planner/data/weeks.json` and remain browsable.

Both pages treat "today" as the calendar date in `America/New_York`.

Do not put nutrition numbers, names, health notes, credentials, or private messages in these files. The food and exercise screen reads a private log that is not one of these files. The rules for that log are at the bottom of this document. Do not add that log here.

## Files

| File | Role |
| --- | --- |
| `recipes/data/recipes.json` | Cookbook. One object per recipe. |
| `planner/data/weeks.json` | Weeks, daily breakfast / lunch / dinner, and the shopping list. |
| `recipes/data/schedule.json` | Optional one-off date that is not part of a week. The Nov 5 salmon card lives here. Prefer `weeks.json` for a normal week. |
| `recipes/assets/photos/` | Local images only. No remote `src`. |
| `recipes/assets/photos/credits.json` | Attribution for every image file. |

`schedule.json` is checked before the week file. Leave a date out of `schedule.json` when that date is already on a week, or the schedule entry hides the week entry.

## Recipe object

`recipes/data/recipes.json`:

```json
{
  "schema": "kitchen.recipes",
  "schemaVersion": 1,
  "authoring": "Short note about where the amounts came from. No nutrition figures.",
  "recipes": [
    {
      "id": "garlic-parmesan-chicken",
      "version": 1,
      "title": "Garlic Parmesan chicken",
      "summary": "One or two sentences.",
      "servings": 6,
      "servingsNote": "What the amounts mean. The portion control scales from servings.",
      "style": "Oven, 400°F.",
      "illustration": "oven",
      "authoring": "Household plan for that date.",
      "safety": "Chicken is done at 165°F in the thickest part.",
      "kidSide": "Optional kid side, or say there is none.",
      "photo": {
        "src": "assets/photos/garlic-parmesan-chicken.jpg",
        "alt": "What a cook sees in the picture.",
        "caption": "Say plainly if the picture is not this exact plate.",
        "author": "Name",
        "license": "CC0 1.0",
        "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
        "sourceUrl": "https://commons.wikimedia.org/wiki/File:Example.jpg",
        "changes": "What you changed, such as a resize."
      },
      "ingredients": [],
      "steps": [],
      "tasks": []
    }
  ]
}
```

`illustration` is one of `oven`, `skillet`, `bowl`, `pot`.

`id` values match `^[a-z0-9][a-z0-9-]{0,63}$`. Bump `version` when ingredients or steps change so a phone can keep old checks and show that the cookbook moved on.

`defaultPortions` is optional. The recipes page opens the portion control on that number and scales the written amounts from `servings`. Leave it off for dinners so they still open at `servings` (usually 6). Weekday morning eggs set it to 3.

### Standing sections

`sections` is optional on the cookbook. A recipe with `"section": "weekday-mornings"` is listed in that section on the recipes page every week. It is not a dinner slot. Adding a week does not remove it, and it does not move into "Also saved."

```json
"sections": [
  {
    "id": "weekday-mornings",
    "title": "Weekday Mornings",
    "note": "A short note shown with the recipe buttons."
  }
]
```

`tips` is optional on a recipe: `{ "title": "Tips", "items": ["One plain tip."] }`. Leave it off when a recipe has no tips.

### Ingredients

```json
{
  "id": "butter",
  "name": "butter",
  "amount": 3,
  "unit": "tbsp",
  "note": "melted",
  "scalable": true,
  "group": "shop",
  "groceryKey": "butter",
  "groceryName": "butter"
}
```

- `amount` and `unit` are optional. Leave them off when the plan names a food and does not give a measure. Do not invent a teaspoon amount.
- `amountMax` is optional and makes a range, such as `1` to `2`.
- `scalable: false` keeps the amount fixed when the portion control changes. Use it for "to taste" and for kid sides that are not part of the adult batch.
- `group` is `shop`, `pantry`, `on-hand`, `kids-starch`, or `kids`.
  - `on-hand` shows on the recipe and stays out of the summed shop list.
  - `kids-starch` and `kids` stay off the adult plate.
  - `pantry` is for staples.
- The same `groceryKey` plus the same `unit` plus the same group are added together when a week has no written grocery list. `bag` and `bags` do not add together. The written list on the week is what the planner prints when it is present.

### Steps, timers, temperatures

```json
{
  "id": "bake",
  "text": "Bake at 400°F for 20 to 30 minutes, until the thickest part is 165°F.",
  "timers": [
    {
      "id": "bake-20",
      "label": "Bake chicken",
      "seconds": 1200,
      "note": "Start with 20 minutes. It may need up to 30. 165°F decides, not the timer."
    }
  ]
}
```

Put a timer on every step that states a duration. For a range, start the timer at the short end and put the long end in `note`. A timer's `seconds` must be from 1 to 43200 (12 hours). A running timer stores an end timestamp in the session file, so it keeps counting after a reload.

Put the safe internal temperature in `safety` and in the step that cooks the meat. Do not add calorie, protein, carb, or other nutrition fields.

`tasks` are the planner's prep checklist: `{ "id": "chicken-pound", "label": "Pound the breasts to an even thickness" }`.

## Week object

Append to the `weeks` array. Do not remove past weeks.

```json
{
  "schema": "kitchen.weeks",
  "schemaVersion": 1,
  "authoring": "Where the plan came from. No nutrition figures.",
  "household": "Family of five. Dinners are about 6 adult portions. Adults eat keto or low-carb. Kid starch is listed on its own.",
  "weeks": [
    {
      "id": "2026-11-15",
      "startsOn": "2026-11-15",
      "endsOn": "2026-11-21",
      "title": "Sun Nov 15 – Sat Nov 21, 2026",
      "groceryNote": "Check the pantry before buying. This list does not order food.",
      "days": [
        {
          "date": "2026-11-15",
          "weekday": "Sunday",
          "title": "No dinner",
          "recipeId": null,
          "servings": 6,
          "breakfast": "What breakfast is.",
          "lunch": "What lunch is.",
          "dinnerNote": "Why there is no dinner, if that is the plan."
        },
        {
          "date": "2026-11-16",
          "weekday": "Monday",
          "title": "Garlic Parmesan chicken",
          "recipeId": "garlic-parmesan-chicken",
          "servings": 6,
          "breakfast": "What breakfast is.",
          "lunch": "What lunch is.",
          "dinnerNote": "One line a cook can read on the plan."
        }
      ],
      "grocery": [
        {
          "id": "meat",
          "title": "Meat",
          "items": [
            { "id": "chicken", "label": "Boneless skinless chicken breasts, about 3 lb — already on hand. Do not buy more." }
          ]
        },
        {
          "id": "pantry",
          "title": "Pantry",
          "pantry": true,
          "items": [
            { "id": "oregano", "label": "Oregano" }
          ]
        }
      ]
    }
  ]
}
```

Rules:

- `id`, `startsOn`, and the Sunday `date` are the Sunday of that week, `YYYY-MM-DD`. `endsOn` is the Saturday.
- `weekday` must match the date. The app checks this in tests.
- `recipeId` is an `id` from the cookbook, or `null` when that day has no dinner. Do not leave a removed dinner's id in place.
- `servings` is the batch size for that day, usually `6`.
- `breakfast`, `lunch`, and `dinnerNote` are shown on the plan and on that day's recipe. They are optional on older weeks.
- `grocery` is the printed, checkable list, grouped by store section. Section `id` and item `id` match `^[a-z0-9][a-z0-9-]{0,63}$`. The checkbox key is `list|{section id}|{item id}`.
- `"pantry": true` on a section shows a have / need control for each item. Checks stay on the phone.
- If `grocery` is omitted, the planner sums dinner ingredients instead. That sum misses breakfast, lunch, and "already on hand" notes, so write the list when you have one.
- A swapped dinner on a phone does not rewrite this published list.

## Photos

Use a licensed local JPEG (or other real local image) with credit, or original art. The caption has to say when the picture is not the dish on the page. Wikimedia Commons files need the author, license, license URL, and source URL in both the recipe and `credits.json`.

Do not point `photo.src` at another website.

## Friday update

1. Add any new recipes to `recipes/data/recipes.json`, including amounts that the plan actually states, numbered steps, timers on timed steps, and the safe internal temperature. Leave every standing section and its recipes in the file.
2. Add the image files and a `credits.json` entry.
3. Append the next week to `weeks` in `planner/data/weeks.json`, with seven days, breakfast, lunch, dinner, and a grocery list by store section.
4. Leave every earlier week in the array. Do not drop weekday morning recipes, or any other recipe whose `section` is set, when the dinner list changes.
5. Run `node --test tests/*.test.js`.

The recipe page lists the days of the week you are viewing. The planner opens on today's date in Eastern time. A dinner link looks like `recipes/?date=2026-11-16&recipe=garlic-parmesan-chicken`.

## Shopping page

`/shopping/` builds the week's checkable list from three files, so a new week is a data change only:

1. `planner/data/weeks.json` says which dinner each day has.
2. `recipes/data/recipes.json` supplies the ingredients. `shop` and `pantry` items are listed and added together by `groceryKey` and unit. `on-hand` items show only in the "Already on hand" note. `kids-starch` and `kids` items stay off unless the week adds them. Days with `recipeId: null` (store-bought, away) add nothing.
3. `shopping/data/lists.json` has the store sections, a `sectionOf` map from `groceryKey` to section, and one entry per week under `weeks["YYYY-MM-DD"]` (the Sunday id):
   - `items`: `{ "key", "name", "qty", "note", "section", "for": [...] }`. A `key` that matches a recipe ingredient overrides its name or amount. Any other key is an extra item, such as breakfast, lunch, snacks, or the kids' pizza. `{ "key": "x", "hide": true }` removes a generated item.
   - `for` tags: `"2026-11-13"` is that day's dinner, `"2026-11-13 breakfast"` is a meal, and any other text is shown as written.
   - `dinnerShort`: optional short dinner names for the tags.
   - `skipDates`: optional dates whose dinner should not be shopped for.
   - Sections (the "By section" grouping) are Produce, Meat and deli, Dairy and eggs, Beverages, Frozen, Pantry, Spices and oils, Snacks, For the kids, Paper & household, and Pets. Every item, including Occasionally cards and "You might be interested in" suggestions, has one of these. There is no Other bucket.

The Shopping page has a "Show items for" menu with All meals plus each breakfast, lunch, and dinner on that week's plan. Picking a meal keeps only the items that meal needs, still in Publix walking order, with aisles, deals, and swaps. An item used by more than one meal appears whenever any of those meals is selected. All meals restores the full list. Occasionals and "You might be interested in" are hidden while a single meal is selected, so they stay out of the way. Meal mapping is derived from recipe dinners and each item's `for` tags; items that cannot be mapped (for example drinks, snack-only tags when the plan has no snack slot, or an unassigned dinner) stay on the full list only.

Checks and hand-added items stay in this browser under `kitchen.shopping.v1`, keyed by week. They do not sync between phones. Copy or Share sends a plain-text copy.

### Store data: aisles, deals, and swaps

`shopping/data/stores.json` (schema `kitchen.stores`, version 1) is looked-up store data. The page reads it on load; if it is missing the list falls back to the plain sections above. It never changes a week's list or `weeks.json`.

- `asOf`: the day the file was last checked overall. The page shows "checked Dec 7" and warns when that is over seven days old. Each store also has its own `asOf`, so a Thursday Publix refresh does not reset Target or Walmart windows.
- `refresh`: per store, `{ weekday, hour }` in Eastern time (Sunday is 0). Publix refreshes Thursday at 8, Target Sunday at 7, Walmart Sunday at 8. A weekly refresh routine should update only that store's `asOf`, option `deal`s, and `interesting` offers, and drop deals that are no longer on the store's page.
- `stores`: store id to `{ name, place, asOf }`. `defaultStore` is the one the aisle order follows; `walkOrder.publix` lists Publix aisle and department names in walking order (assumed from the aisle numbers, not a map). Items with no aisle fall to "Not looked up yet" and are never given a guessed aisle.
- `items`: one entry per list key (`groceryKey` or an extra item `key` in `lists.json`): `{ name, dept, who, note, default, options[] }`.
  - `options` has at most ten: `{ id, store, name, size, price, deal, url, aisle, flags, warn, note }`. `aisle` is only for Publix, as `Aisle N - Category`, `Produce`, `Meat`, `Deli`, `Bakery`, or `Rear Left - Milk`. Leave `price`, `aisle`, or `deal` out when not looked up; the page then says so.
  - `deal`: `{ kind: bogo | sale | multi | rollback | pricecut | deal, text, from, to, price, was }`. Only deals live today are highlighted. Walmart badges use `rollback`, `pricecut` ("Price cut"), or `deal` ("Deal"), and show the was-price when we have one. Dated deals hide after `to`. Undated deals hide at that store's next scheduled refresh after its `asOf`. If a deal has no store refresh schedule, it falls back to a 14-day window from `asOf`.
  - `flags`: `clean`, `brand` (family brand), `grass-fed`, `wild`, `allulose`.
  - `default`: the option `id` the family buys by default. `null` means no default is chosen yet. If `default` is left out, the first option is the default.
- `occasionally`: `[{ key, group: favorites | staples, name, who }]`. These are the "Occasionally" cards. They are not on the weekly list until someone taps Add for that week.
- `interesting`: deal cards for "You might be interested in", from the local Publix, Target, and Walmart. Shape: `{ name, why, keys, dept, alertOnly, offers: [{ store, kind, text, from, to, price, was, save, size, url }] }`. Legacy single-store fields (`store`, `kind`, `from`, `to`, `save`) still work and are treated as one offer. If the same product is on deal at more than one store, use one card with an offer per store (each with that store's price and deal). `keys` ties a deal to list items; a card hides when any of those keys is already on this week's list. `alertOnly` shows the deal on those items (as "Also at {store}") without lighting up the row or appearing in the suggestions. Only keto, clean, or short-ingredient deals belong here; never invent a deal or a date. Walmart has no weekly ad, so its deals are Rollbacks from the Keylime Dr store. When a Walmart refresh runs, add or drop Rollbacks from the Savings page that still meet that bar.

Swaps: each item's dropdown shows its options with the stores that carry them, price, and deal. When another store carries the same brand as the family's option and the prices can be compared, the list opens on the cheapest of those for the meal-plan week that is open. It does not switch to a different brand, or to a store brand such as Marketside, Great Value, or Good & Gather. The brand is the first word of the product name, ignoring case and punctuation, so Philadelphia matches Philadelphia Original and Rao's matches Raos. When that first word is shared by more than one brand (Good, Great, Vital, and similar), the second word has to match too, so Vital Farms does not match Vital Pursuit. If no other store has that brand at a comparable price, the list stays on the family default. A live sale, rollback, or BOGO counts (a plain BOGO is half the shelf price, and "BOGO 25% off" averages the full price with the discounted second item). "2 for $X" counts as the per-item price of that offer. Different package sizes are compared per ounce, per fluid ounce, or per piece when the size can be read. A variable-weight range such as "0.7–2.3 lb" is not treated as a unit price. A tie keeps the family's current option, then that option's store, then `defaultStore`. If that option is already at the cheapest store and it beats the other stores on its own, the list keeps it instead of switching to a larger pack at the same store. A missing price does not count as zero, and a store with no price does not win. If fewer than two stores can be compared, the list stays on the family default.

A store someone picks in the dropdown is saved on this device for that meal-plan week only, in `kitchen.shopping.v1` next to that week's checks. The week is the planner week (`id`, `startsOn`, `endsOn`). The page opens the week that contains today in Eastern time, or the week in `?week=`. The next week has no pick, so the list goes back to whichever store is cheapest for that same brand on a day in that week (today, if it falls in the week; otherwise the first or last day). "Clear this week's pick" drops the choice early. "Get it all at" can send the whole week to Publix, Walmart, or Target. The same brand and size at that store is used when it is in the lookup. Otherwise the closest match there is used, preferring a clean or grass-fed option and a family brand, and the row says what it was swapped for. Cheapest turns that off. The choice is saved on the week with the store picks (`allAt`) and does not carry into the next week. If the chosen store has no price, the estimate uses the price from the store the item came from and the row says so. A missing price stays missing only when no store has one. The shopping page can also show one store at a time: All, plus each store that has at least one item this week, with that store's count. The filter uses the week's effective store and is remembered on this device (`prefs.storeFilter`). A Publix list stays in aisle order; another store's list is grouped by grocery section. Copy follows the filter. Each store chip shows its item count and an estimate: the chosen package's deal price (a plain BOGO counts as half, "2 for $X" as the per-item price) times the list quantity when the units match, otherwise one package, or that many packages when the quantity is a count of bags or jars. The All chip is the overall total, with a per-store breakdown under the chips. Checked items drop out of the remaining estimate. Items with no price stay in the count and are named as without a price. The family default in `stores.json` is still the tie-break and the fallback when prices cannot be compared. To change that fallback for everyone, edit `default`. Occasionally adds are stored per week in `kitchen.shopping.v1` as `occ`.

Refreshing: each weekly routine updates only its store. Set that store's `asOf` to the refresh day, update its option `deal`s and `interesting` offers from the store site, and drop deals that are gone. Leave the other stores alone. Then run `node --test tests/*.test.js`. Dated deals stop showing after `to`. Undated deals stop showing at that store's next refresh after the last `asOf`, even if the routine did not run.

## Price Watcher

`/prices/` is the Price Watcher tab. It reads `shopping/data/prices.json` (schema `kitchen.prices`, version 1) and the cookbook. It does not change the shopping list.

The file is one snapshot per pricing date. Each point is `{ date, price, pay?, was?, deal?, estimated?, estimatedFrom? }`. `price` is the shelf price on that store that day. `pay` is what one package costs when a BOGO or "N for $X" is live that day; a rollback or sale is already in `price`. A `was` amount is the tag's old price, not an earlier snapshot, and it is never given its own date. `estimated: true` with `estimatedFrom` means this store had no price and the number was copied from another store. Those points stay in the file and stay flagged. Trends, movers, and dinner totals skip them.

Git history of `stores.json` is all December 7, 2026, and no shelf price changed between those commits, so the seed is a single snapshot for `stores.json`'s `asOf`. Do not invent a second date.

An item's chart uses the shelf price of the family's default option at that store, or the first option there. A category index is the average of each item's price divided by its first logged price at that store, times 100. With one date every index is 100. The dollar average next to it mixes package sizes and is labeled that way. Movers compare shelf prices on the last two snapshot dates.

Dinner cost uses shop and pantry ingredients. On-hand ingredients and kids' starch are left out. For each snapshot date, each ingredient takes the cheapest store that has a real (not estimated) price that day. The recipe amount is scaled to the package when both sides share a unit (weight, volume, or count). A tablespoon or cup scales only against a fluid-ounce package. When they do not share a unit, the line uses one package and says so. The low end of a range is used. Servings come from the recipe. A shop or pantry ingredient with no price is listed as missing and the dinner is partial. The missing amount is never filled in. Each store's own total is shown beside the cheapest total and is partial when that store is missing an ingredient. What moved the cost is the ingredient-by-ingredient change between the last two snapshots.

### Add a weekly snapshot

1. Update `shopping/data/stores.json` for the store you checked. Set that store's `asOf`, and set the file's `asOf` to the snapshot date when this run is the day's snapshot. Prices, deals, and new options go in the same file as usual.
2. If a price was copied from another store because this store had none, set `estimated: true` and `estimatedFrom` to that store's id (`publix`, `walmart`, or `target`). Leave both off a real shelf price. Do not invent a number, and do not turn a `was` amount into an older snapshot.
3. From the repo root run `node shopping/append-prices.js`. It reads `stores.json` and `shopping/data/prices.json`. For the date in `stores.json`'s `asOf` it replaces that date's point on each option that has a price above zero. The same date is one snapshot: running it again the same day overwrites that day. A new date appends a point. An option with no price is skipped. An estimated option is stored with the flag.
4. Commit `shopping/data/stores.json` and `shopping/data/prices.json` together.
5. Run `node --test tests/*.test.js`.

## Food and exercise tracker

`/tracker/` is the door in the kitchen app, next to Plan, Recipes, and Shopping. Shea’s page is `/tracker/shea/`. Nicole’s page is `/tracker/nicole/`. Each page shows that person’s day, week, and month, estimated calories and macros, a ketosis estimate, exercise, and meal photos. The same period is listed on two separate lines so the pages can be compared. Those lines are not added together, and the charts stay on each person’s own page.

Nicole’s page stays empty until her days are in the log. An empty person stays empty. Her days stay out of Shea’s calorie, macro, and ketosis totals, and his days stay out of hers.

Both pages read one private log: `people.shea.days` and `people.nicole.days` in the same `ledger.json`, and pictures in the same `photos/` folder. Connecting the private folder, or opening the ledger file, is once per browser. The other page reads that same on-device copy. Forgetting the log clears it for both pages and does not change the private folder.

On the day view, exercise is only the entries logged that day. The week and the month show five figures for this person: sum, average, median, highest, and lowest, for duration and for burn. Highest and lowest name the day. Days with no exercise logged are left out of the average, median, highest, and lowest. The count of days with exercise logged is still shown. The sum is the total of the numbers that were written. A missing duration or burn is left out, not counted as zero. Burn is counted only when that entry also has a duration. The page does not invent either number.

GitHub Pages publishes this whole repository. A log committed here would be public, including a file that was only gitignored and then added by mistake. Do not add `ledger.json`, meal photos, calorie or macro numbers, ketosis notes, or exercise logs anywhere in this repo, a pull request, a test fixture, or a sample that could be mistaken for a real day. Tests use the word “Placeholder” only.

The screen ships with no log. It reads one only after Shea opens it on his own device. The page does not upload the file, and it does not fetch a log from this site.

### Where the private log lives

Keep a folder that is not inside `Shea-Nelson/kitchen`. Name the file `ledger.json`. Put pictures in a `photos/` folder next to it. That folder is the only copy the kitchen screen reads.

Zhaan already keeps a private Food & Exercise page outside this repo. Keep that page private. Do not copy its text or its pictures into this repo, and do not put its address in this repo. The kitchen screen cannot open that page. It reads `ledger.json` from the folder Shea connects.

Bought groceries stay on the Shopping page. Do not add an item to the tracker just because it was purchased.

### What Shea does

There is no account and no sign-in.

- On Chrome or Edge on a computer: open Tracker, choose Shea or Nicole, and choose **Connect private folder**, then the private folder (the one that contains `ledger.json`, not a folder inside this repo). The browser asks permission to read it. The page stores that permission on this browser only, and reads the folder again on later visits. After Zhaan updates the file, reload that person’s page.
- On iPhone (and any browser that cannot keep a folder connected): choose **Open ledger file** and pick `ledger.json` from the Files app. If there are pictures, choose **Add photos** and pick the image files. The page matches them by file name. Opening a file keeps a copy in this browser until **Forget this log on this device**. Open the file again after the private log changes. Nothing is sent to the site.

### What Zhaan writes

When Shea says what he ate or what exercise he did, update the private `ledger.json` and, if he took a picture, the private `photos/` folder. Do not commit, attach, or paste either one into this repo, a pull request, email, Discord, or any other shared channel.

1. Open the private folder. Do not open a path inside `Shea-Nelson/kitchen`.
2. Under `people.shea.days`, add or replace the object whose `date` is that day (`YYYY-MM-DD`). One object per date.
3. Set `completeness` to `full` (breakfast, lunch, and dinner logged), `most` (two main meals), `partial` (anything less), or `none` (nothing eaten logged). Use `none` with an empty `items` list.
4. For each food, add an item: `time`, `name`, `portion` (the portion you assumed), `kcal`, `protein`, `fat`, `carbs`, `netCarbs`, `basis` (`label` or `typical`), and `status` (`eaten` or `planned`). `planned` is shown and left out of the totals. Optional `meal` is `breakfast`, `lunch`, `dinner`, `snack`, or `other`.
5. If there is a picture, save a jpeg, png, webp, gif, or heic in `photos/` and set `photo` to the file name only, such as `photos/placeholder-bowl.jpg`. Do not use a web address, and do not embed the image in the JSON.
6. For exercise, add `kind`, `detail`, `durationMin` (or null), `kcal` (the burn you estimated, or null), and `basis` (how you estimated it). If you have no duration, leave `kcal` null. Do not invent a body weight in this repo. The page does not calculate burn itself. Optional `steps` and `stepsNote` are shown and are not added to the burn. Optional `exerciseNote` is one line.
7. Optional `ketosis.status` and `ketosis.note` if you already judged the day. Status is one of `likely in`, `borderline`, `likely out`, `too incomplete`, `not logged`. If you leave `ketosis` off, the page estimates it and says so: under 30 g net carbs is “likely in”, 30 to 50 g is “borderline”, over 50 g is “likely out”, and only when completeness is `full` or `most`. A `partial` day stays “too incomplete.” A `most` day adds that a main meal is missing. This is not a ketone test and not medical advice.
8. Leave `people.nicole.days` as `[]` unless Nicole asked to share a day. Her days never mix into Shea’s charts, totals, or exercise figures, and his days never mix into hers.
9. Set `updated` to a short timestamp if you want the page to show when the file last changed.
10. Save the private file. If that folder is connected, reloading the person’s page shows it. If the file was opened on a phone, open the new file once. Do not copy the file into this repository.

Empty shape, with no days:

```json
{
  "schema": "kitchen.tracker",
  "schemaVersion": 1,
  "updated": "",
  "people": {
    "shea": { "days": [] },
    "nicole": { "days": [] }
  }
}
```

A day with no food uses `"completeness": "none"` and `"items": []`. Numbers on a real day are estimates. The calorie chart draws a dashed line at 1,800 kcal as a baseline to compare days with. It is not a prescription. Days with no food logged are left off the lines, not drawn as zero.

The page will refuse a file that is not `schema` `kitchen.tracker` version 1, a photo that is a web address, an image embedded in the JSON, a second person besides Shea and Nicole, or two entries for the same date.

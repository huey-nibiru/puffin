# Wholesale CRM specification

Reverse-engineered from `wholesale-crm.html` (title: **Wholesale CRM dashboard**, 731 lines). This document describes the artifact as it exists. It does not propose a replacement architecture.

Function names refer to the inline script in that file. Items marked **uncertain** are inferred, incomplete in the source, or depend on Claude runtime behavior that is not defined in the HTML.

---

## 1. Product shape

A single-page wholesale CRM for a Shopify merchant. Layout is a left sidebar plus one scrolling sheet. Data lives in three Claude `db` collections: `customers`, `shipments`, `sites`. Wholesale accounts are the subset of `customers` with `wholesale === true`.

Copy in the header: “Every account we have sampled, our sites and every pallet on the road. Edits here are shared with the whole team.”

The page is meant to run inside Claude (`claude.use("db")`, `claude.use("mcp")`, `claude.use("sample")`). Outside that runtime it shows connection banners and cannot save.

---

## 2. Screens, drawers, dialogs, buttons, empty states

### 2.1 Sidebar

Workspace mark: yellow **W**, title **Wholesale**, subtitle **Account and inventory map**.

Nav (`#nav`, click scrolls via `data-go`):

| Label | Target | Count id | Count source |
| --- | --- | --- | --- |
| Customers | `#sec-cust` | `#nCust` | `cust.length` (`renderCust`) |
| Monthly goal | `#sec-goal` | `#nGoal` | `{wins}/{GOAL}` (`renderGoal`); class `hot` when behind pace |
| Map | `#sec-map` | `#nMap` | wholesale accounts with coordinates (`renderSide`) |
| Shipments | `#moves` | `#nShip` | shipments `onRoad` at `Date.now()` |
| Delivery route | `#sec-route` | `#nRoute` | `route.size` |
| Team to-do | `#sec-todo` | `#nTodo` | `todos().length`; class `hot` when > 0 |
| All accounts | `#sec-accounts` | `#nAccount` | `all.length` |

Status group (not clickable):

- **Shared list** (`#dDb`, `#vDb`): Connecting → time of last snapshot, or Offline / Unavailable / Error (`dbState`).
- **Gmail** (`#dGm`, `#vGm`): Checking / Connected / Wrong inbox / Not connected (`renderAttn`).
- **On the road** (`#dRoad`, `#vRoad`): count of `onRoad` shipments; dot class `run` when > 0.

Footer identity (`#meAv`, `#meName`): `me()` from `localStorage` key `wcrm-me`, default `"team"`. Display name **Team** when that default is used. Subtitle always **Sales team**. Avatar shows a green presence dot.

At `max-width: 860px` the nav groups and identity footer are hidden. Only the workspace mark remains.

### 2.2 Sheet header

- Title: **Account and inventory map**
- Subtitle `#sub` as above
- Static label: **Not synced yet**
- **Sync Shopify**: inline handler. Toast: `Shopify sync isn't connected yet`. No API call.
- **Import Shopify CSV**: `<label class="btn">` wrapping hidden `#csv` (`accept=".csv"`)
- **Log a shipment** (`#addShip`) → `openShip(null)`
- **Add an account** (`#addBtn`, primary) → `openDlg(null)`

Banner `#banner` / `#bannerTx` (`banner()`): shown when the shared list cannot be reached.

Toast `#toast` (`toast()`): 2200 ms, except the Sync Shopify handler uses 2500 ms.

### 2.3 Monthly goal (`#sec-goal`, `renderGoal`)

Two-column card (stacks at 1000px).

Left:

- Heading: `{Month} goal: close 10 accounts`
- Tag: **Goal hit** / **On track** / **Behind pace**
- Big number: `{n} of 10 ordering`
- Progress bar with a vertical pace marker at `day / daysInMonth`
- Meta: remaining count and weekly pace, or “Done for {Month}…”
- “Pace for today: {expected}”
- History chips for the previous three months
- This month’s winning account names, if any

Right: **Closest to closing**

- Count of warm accounts
- Up to 10 chips (`data-gid`) that open the account drawer
- Note: “Tasting accounts first, oldest touch first. An account counts toward the goal the day its stage is set to Ordering.”
- Empty: “Accounts at Interested, Sample sent or Tasting show up here. Send samples to move more accounts in.”

### 2.4 KPI row (`#kpis`, `renderKPI`)

Four cards:

1. **Accounts tracked** — `all.filter(isLA).length` (currently every wholesale account, because `isLA` is `() => true`)
2. **Warm accounts** — Interested + Sample sent + Tasting among those
3. **Waiting on us** — `all.filter(r => r.waitingOn === "us")` (does **not** use `isLA`)
4. **Shipments on the road** — `onRoad(s, Date.now())` (ignores the shipment clock)

### 2.5 Map (`#sec-map`)

Header note: “LA, SoCal, California or the whole US”.

Map card:

- SVG `#map`
- View segmented control `#views` (`renderViews`): LA, SoCal, California, USA. Default **USA**, persisted in `wcrm-view`.
- Chips: **Pins** (`#mPins`), **Density grid** (`#mDen`), **Shipments** (`#mShip`, toggle `showShips`), **Place a pin** (`#mPlace`)
- Legend `#legend`: all pipeline stages, first three site kinds (Warehouse, Production, Home base), Truck (estimated)
- Hint `#maphint` (`hint()`): either “Click the map at the right spot.” or the pin/diamond/truck explanation

Side list (`renderLA`):

- Heading **Accounts** plus `#lacount`
- Hint: “Tick accounts to add them to today's delivery route.”
- Rows: checkbox (disabled without coordinates), name, stage pill, area, “Our move”, next step
- Click row: select, force map view to **LA**, redraw, open account drawer
- Checkbox: add/remove from `route`, then `renderRoute`, `drawMap`, `renderSide`
- Empty: `Accounts you add show up here. Use "Add an account" or "Place a pin" to start.`
- Initial placeholder before db connects: `Loading the team's accounts…`

Map drawing (`drawMap`, `proj`):

- Equirectangular projection of the current `VIEWS` bounds
- US land polygon always; CA dashed outline when view ≠ USA; LA coast fill when view === LA
- Place labels from `PLACES`, filtered by view tier; some LA labels hidden when map width < 520
- Pins mode: colored circles by stage; selected pin larger; LA view shows name labels; `approx` ring only in LA view
- Density mode: bins sized 4 / 10 / 30 / 120 km by view
- Route polyline from warehouse through `routeOrder()`
- Shipment lanes and estimated truck markers when `showShips` and the shipment is on the road (or future pickup if filter is active)
- Site diamonds with `short || name`
- Click pin → account drawer; truck → shipment drawer; site → site drawer
- Place-a-pin mode: click stores lat/lng to 4 decimals and invokes the pending callback

**Place a pin** with no other drawer: `pickOnMap` then `openDlg(null, pos)`.

### 2.6 Shipments (`#moves`, `renderShips`)

Header: **Inventory on the move**. Note: truck positions are estimated, not carrier GPS.

- Filter chips: **On the road or booked** (`#fAct`, default `shipF="active"`), **All shipments** (`#fAll`)
- **Add a site** (`#addSite`) → `openSite(null)`

Clock card:

- Date `#cDate`, range `#cTime` 0–1439 step 5, label `#cLbl`
- **Now** (`#cNow`): live clock
- **Play day** (`#cPlay`): advances 10 minutes every 120 ms until 1439

Shipment cards: lane name, status pill, mode/carrier/ref/pallets, contents, progress bar from `shipPos`, pickup/ETA or delivered time, last check-in, **Check in**, **Edit**, **Show on map**, optional **Carrier tracking** (https only).

**Show on map**: chooses view by haversine distance (`<60` LA, `<350` SoCal, `<1000` California, else USA). If the shipment is not on the road at the current clock, jumps the clock to the midpoint of pickup and ETA/delivery.

Site chips under the cards open the site drawer. Approx sites show “approx. pin”.

Empty: `Nothing on the road at {time}.` Optional last-delivery sentence. Hint to switch to All shipments or Log a shipment.

A 60s interval refreshes the clock when `clockT === null`.

### 2.7 Delivery route (`#sec-route`, `renderRoute`)

Note: “Starts at your warehouse and visits ticked accounts nearest first”.

Left card:

- **Planned route**
- Summary `#rsum`: `{n} stops · about {mi} mi · {min} min`, or **No stops yet**
- Note: distances are straight line × 1.3
- **Open in Google Maps** (`#glink`) when there are stops
- **Copy stop list** (`#rcopy`)
- **Clear route** (`#rclear`), two-click confirm via `arm(..., "Confirm clear route")`

Right card: ordered stop list `#stops`. First row is the warehouse (`W`). Later rows show name, address or area, and miles for that leg.

Copy format: `W. {warehouse}…` then `1. {name}, {address or area}`.

### 2.8 Team to-do and pipeline (`#sec-todo`)

Left: **Team to-do**. Note: “Replies go out from your connected inbox”.

- Filter chips `#tdf` (`renderAttn`): All, Reply owed, Ask feedback, Follow-up due, Last bump, Shipments. A kind chip appears only when its count > 0, except All.
- Cards: account todos have **Reply by email** (only if `email`), **Open**, **Mark handled** (two-click `arm(..., "Confirm handled")`). Shipment todos have **Check in**.
- **Show all N** / **Show fewer** when more than 8 items (`tdMore`)
- Gmail status line `#gstat`
- Empty: “Replies owed, follow-ups due and shipments to confirm show up here. Nothing needs you right now.”

Right: **Pipeline**, note “accounts per stage” (`renderPipe`).

- City segmented control: LA, NYC, SF, All (`cityP`, default All)
- Bar per `STAGES` entry, width relative to the max stage count

### 2.9 All accounts (`#sec-accounts`, `renderTable`)

Note: “click a row to open it”.

Filters: search `#q` (name, area, notes, next step, address), `#fcity`, `#fstage`, `#fowner`.

Table columns: Account, City, Stage, Owner, Last touch, Next step. City shows `(guess)` when `verified === false`.

Sort: LA first, then `lastTouch` descending.

Empty row: “No accounts match these filters. Clear the search or pick "All" to see everything.”

Footer `#foot`: `{shown} of {all.length} shown.`

On viewports ≤ 600px, `.stack` tables hide the header and prefix cells with `data-l` labels (MutationObserver).

### 2.10 Customers (`#sec-cust`, `renderCust`)

Note: “Add or remove wholesale accounts”.

- **Scan for wholesale accounts** (`#scan`) → `scan()`
- `#scanStat` default: “The scan asks Claude, using your own Claude account. It sends names, companies, email domains, tags, order counts and spend.”
- Search `#cq` over name, email, company
- Table: Customer, Orders, Spent, Why, Wholesale (**Add** / **Remove**)
- Sorted by `spent` descending
- Renders at most 300 rows
- Empty: “Import a Shopify customer export to get started.”

### 2.11 Account drawer (`#dlg`, `openDlg`)

Title: account name, or **Add an account**.

Links `#dLinks`: stage pill; **Email thread** if `thread` is https; **Google Maps** if address exists and does not match `/not given/`; first contact and source, or a tip to use Place a pin.

Fields: Name (required), Stage, Whose move (Theirs / Ours), Owner (`list="owners"`), City, Neighborhood, Street address, Latitude, Longitude, Next step, Notes, Contact email.

Log `#dLog`: last 6 entries, newest first. Meta `#dMeta`: last edited, approx pin note.

Buttons: **Save**, **Email from Gmail** (existing account with email), **Add to route** / **Remove from route** (existing account with coordinates), **Remove from wholesale** (existing), **Close**.

If `live` is false, `#dErr` warns that shared saving is unavailable.

New-account defaults: stage Outreach sent, waitingOn them, city LA, `approx: true`. Owner defaults to `wcrm-me`.

### 2.12 Shipment drawer (`#sdlg`, `openShip`)

Title: lane name, or **Log a shipment**.

From / To options (`placeOpts`): sites with coordinates (`◆ {name}`), wholesale accounts with coordinates (`{name} (account)`), **Pick on map…**.

Other fields: Carrier or broker, Mode (LTL, FTL, Box truck, Sprinter, Parcel, Own vehicle), BOL / PRO #, Pallets, What's on it, Pickup, ETA, Status (`SSTAT`), Delivered at, Tracking link (https), Notes.

Buttons: **Save**, **Close**.

New shipment defaults: mode LTL, status Booked, from = first site if present.

Choosing **Pick on map…** closes the drawer, waits for a map click, then reopens with a custom place named `Pin {lat},{lng}`.

### 2.13 Check-in drawer (`#kdlg`, `openCheck`)

Title: `Check in: {lane}`.

Fields: What's happening (required), Status now, When (defaults to now), Where (optional: Unknown / don't place, plus `placeOpts()`).

Hint: choose Pick on map to click the truck’s spot.

If current status is Booked, status defaults to **Picked up**.

Buttons: **Add check-in**, **Close**.

### 2.14 Site drawer (`#tdlg`, `openSite`)

Title: site name, or **Add a site**.

Fields: Name (required), Kind (Warehouse, Production, Home base, Office, Other), Contact, Address, Latitude, Longitude.

Buttons: **Save**, **Pick on map**, **Close**.

New site default kind: Warehouse. Opening an existing site with no kind in the form uses Other as the select fallback (`d.kind||"Other"`), which only applies when `openSite` is called with a partial draft.

### 2.15 Mail drawer (`#mdlg`, `openMail`)

Title: `Reply to {name}` or `Email {name}`.

Fields: To, Subject (hidden when `isThread(r.id)`), Message. Note: Gmail signature is added automatically. After sending: stage and next step.

Buttons: **Send from Gmail**, **Save as draft**, **Cancel**. Send and draft are disabled when Gmail is not usable.

Templates `TPL`: `follow`, `last`, `feedback`, `reply`. Sign-off is `me()` unless team, then “Sales team”.

Default after-send stage: Followed up when kind is follow, otherwise current stage. Default next step: “Wait for feedback” or “Wait for reply”.

Account drawer **Email from Gmail** uses kind `reply` if waiting on us, `follow` if stage is Outreach sent, else `reply`.

### 2.16 First-run dialog (`#wdlg`, `firstRun`)

Title: **Find your wholesale accounts**.

Body depends on whether `cust.length` is 0.

Buttons: **Scan customers** (hidden when there are no customers), **Import Shopify CSV**, **Not now**.

Shown when `asked` is false and no customer has a non-manual boolean `wholesale`. After CSV import, `asked` is reset and `firstRun` runs again after 800 ms.

### 2.17 Other chrome

- `#owners` datalist exists and is **never populated**
- Dialogs close on backdrop click outside the panel
- Confirm pattern `arm()`: first click arms for 5 seconds; second click runs the action

### 2.18 Empty and loading states (complete list)

| Where | Copy / behavior |
| --- | --- |
| Map account list, no wholesale accounts | Accounts you add show up here… |
| Map account list, before db | Loading the team's accounts… |
| Map account list, db failed | Cleared to empty string |
| Goal warm list | Accounts at Interested, Sample sent or Tasting… |
| Todos | Replies owed, follow-ups due… Nothing needs you right now. |
| Accounts table | No accounts match these filters… |
| Customers table | Import a Shopify customer export to get started. |
| Shipments | Nothing on the road at {time}… |
| Route summary | No stops yet |
| Scan, nothing to scan | No customers to scan. Import a Shopify CSV first. |
| Scan, sample unavailable | Scanning isn't available in this view… |
| Save without db | Can't save: shared storage isn't connected in this view. |
| Header sync label | Not synced yet |

---

## 3. Data models

Runtime arrays:

- `cust`: every `customers` document
- `all`: `cust.filter(r => r.wholesale === true)`
- `ships`: `shipments`
- `sites`: `sites`

Document id: snapshot uses `d.data().id || d.id`.

### 3.1 Customer / account (`customers/{id}`)

One collection holds Shopify customers and wholesale accounts. CRM screens other than Customers use `all`.

| Field | Type | Written by | Notes |
| --- | --- | --- | --- |
| `id` | string | all writers | Manual: `"c" + Date.now()`. CSV: `"c_" + email` with non `[a-z0-9]` replaced by `_`. **Uncertain:** Gmail-thread accounts may use a 16-hex id (`isThread`). |
| `email` | string | form, CSV, mail | CSV lowercases. |
| `name` | string | form, CSV | CSV fallback: company fields, billing name, first+last, else email. Existing name is kept on merge. |
| `company` | string | CSV | From Default Address Company, Company, or Billing Company. Existing kept. |
| `tags` | string | CSV | Shopify Tags; existing kept if CSV empty. |
| `orders` | number | CSV | Order export: unique order `Name` count. Customer export: `Total Orders`. |
| `orderIds` | string[] | CSV order export | Unique order names, last 200. |
| `spent` | number | CSV | Order export: add `Total` unless that order name was already counted. Customer export: `Total Spent`. |
| `stage` | string | form, CSV, mail send | One of `STAGES`. CSV forces **Ordering** when the row is an order export or `Total Orders > 0`. |
| `waitingOn` | `"them"` \| `"us"` | form, mail send, mark handled | Default `"them"`. |
| `owner` | string | form | Free text. Also stored as `updatedBy` on account save. |
| `city` | string | form, CSV default | One of `CITIES`. New manual default **LA**. CSV default **Other**. |
| `area` | string | form, CSV | CSV uses city fields. Existing kept. |
| `address` | string | form, CSV | CSV joins address1, city, province code. Existing kept. |
| `lat` | number \| null | form, place-a-pin | `has()` requires a finite number. |
| `lng` | number \| null | form, place-a-pin | Same. |
| `approx` | boolean | form | Set true when lat/lng change. New accounts start true. |
| `nextStep` | string | form, mail send | |
| `notes` | string | form | |
| `lastTouch` | `YYYY-MM-DD` | form, mail, handled, CSV default | Form updates it when stage, waitingOn, nextStep, or notes change, or on create. |
| `firstContact` | `YYYY-MM-DD` | form, CSV | Set on create if missing. |
| `source` | string | form, CSV | Manual default `"Added in portal"`. CSV `"Shopify import"`. |
| `orderedAt` | `YYYY-MM-DD` | `stampOrder`, CSV | See goal rules. |
| `updatedAt` | `YYYY-MM-DD` | form, mail, handled | Account dates are date-only. |
| `updatedBy` | string | form, mail, handled | Form uses owner or `"team"`. Mail/handled use `me()`. |
| `thread` | string | form | If email is newly added: Gmail search URL for that email. Drawer link requires https. |
| `log` | `{at, by, type, text}[]` | mail, handled | `at` is epoch ms. Mail `text` is body slice 0–280. Handled text is `"Marked handled"`. |
| `verified` | boolean | **never written in this file** | Table shows `(guess)` when `=== false`. **Uncertain** origin: leftover from an earlier data load. |
| `wholesale` | boolean | manual add, setW, scan, CSV does not set it | Accounts list requires `=== true`. |
| `wholesaleManual` | boolean | manual add, setW | Scan skips these records. |
| `wholesaleWhy` | string | setW (`"Set by hand"`), scan | Shown in Customers table. |

Log `type` values observed: `"handled"`, `"draft"`, `"sent"`.

### 3.2 Shipment (`shipments/{id}`)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | `"s" + Date.now()` on create |
| `from` | `{name, lat, lng, ref}` | `ref` is `site:{id}`, `account:{id}`, or `"custom"` |
| `to` | same | Required with `from` on save |
| `carrier` | string | |
| `mode` | string | One of the Mode options |
| `ref` | string | BOL / PRO # |
| `pallets` | string | Stored as trimmed input, not coerced to number |
| `contents` | string | From “What's on it” |
| `pickupAt` | number \| null | Epoch ms from datetime-local |
| `etaAt` | number \| null | |
| `deliveredAt` | number \| null | If set and status ≠ Delivered, save forces status Delivered |
| `status` | string | One of `SSTAT` |
| `trackUrl` | string | Must be empty or `https://…` |
| `notes` | string | |
| `checkins` | check-in[] | Appended, never edited |
| `updatedBy` | string | `me()` |
| `updatedAt` | number | Epoch ms |

Check-in object:

| Field | Type | Notes |
| --- | --- | --- |
| `at` | number | Epoch ms |
| `note` | string | Required |
| `by` | string | `me()` |
| `lat` | number? | Only if a place with coordinates was chosen |
| `lng` | number? | Same |

### 3.3 Site (`sites/{id}`)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | `"t" + Date.now()` on create |
| `name` | string | Required |
| `kind` | string | Warehouse, Production, Home base, Office, Other |
| `contact` | string | |
| `address` | string | |
| `lat` | number \| null | |
| `lng` | number \| null | |
| `approx` | boolean | Set **false** when lat/lng change (opposite of accounts) |
| `short` | string | **Never written in this file.** Read for map labels and shipment place names (`short \|\| name`). **Uncertain** origin. |
| `updatedBy` | string | `me()` |
| `updatedAt` | number | Epoch ms |

Warehouse for routing: first site with `kind === "Warehouse"` and coordinates (`WH()`). Fallback: name `Warehouse (add a site)`, address `United States`, lat 39.83, lng -98.58.

### 3.4 Client-only state

| Key | Storage | Purpose |
| --- | --- | --- |
| `wcrm-route` | localStorage | Set of account ids on today’s route |
| `wcrm-view` | localStorage | Map view name |
| `wcrm-me` | localStorage | Display / log identity |

Also in memory: `mode`, `showShips`, `placing`, `sel`, `editing`, `cityP`, `shipF`, `sEditing`, `kFor`, `tEditing`, `tick`, `clockT`, `tdMore`, `tdF`, `gmail`, `gAcct`, `mFor`, `asked`, `scanning`, `live`, `db`.

---

## 4. Business rules

### 4.1 Pipeline stages

`STAGES` in order:

1. Outreach sent  
2. Followed up  
3. Interested  
4. Sample sent  
5. Tasting  
6. Ordering  
7. Not now  
8. Declined  

Colors `SC` and tag classes `STAG` are fixed per stage. Account list sorts by this stage order, then name.

`waitingOn === "us"` means the team owes a reply. It is independent of stage.

There is no enforced transition graph. Any stage can be saved from the drawer.

### 4.2 Monthly goal and pace

Constants: `GOAL = 10`, `WARM = ["Tasting", "Sample sent", "Interested"]`.

`closedOn(r)`: if stage is Ordering, `orderedAt || lastTouch || updatedAt || ""`; otherwise `""`.

`stampOrder(old, rec)`: if the new stage is Ordering and the old stage was not, set `orderedAt` to `today()`.

`monthWins(mk)`: wholesale accounts (`isLA`) whose `closedOn` starts with month key `YYYY-MM`.

Pace:

- `dim` = days in current month
- `day` = today’s date
- `expected = Math.round(GOAL * day / dim)`
- Status: Goal hit if `n >= GOAL`; else On track if `n >= expected`; else Behind pace
- Remaining weekly pace: `need / (daysLeft / 7)`, or `need` if no days left
- Nav count is hot when `n < expected` (behind pace), including when the goal is not yet hit

Warm list: wholesale accounts in `WARM`, sorted by `WARM` index then oldest `lastTouch`. First 10 shown.

History: previous three calendar months, chip turns green when that month’s wins `>= GOAL`.

**Important CSV interaction:** imported ordering accounts get `orderedAt = "2000-01-01"` unless already set, so they do not count toward the current month.

### 4.3 To-do triggers and ordering

`daysAgo(d)` uses local midnight of a `YYYY-MM-DD` string. Missing date → 0.

For each wholesale account, **first matching rule wins**:

1. `waitingOn === "us"` → kind `reply`. Why: `nextStep` or “They replied; we owe an answer”
2. else stage Outreach sent and `daysAgo(lastTouch) >= 7` → `follow`
3. else stage Tasting and `daysAgo >= 5` → `feedback` (“Samples landed N days ago…”)
4. else stage Followed up and `daysAgo >= 10` → `last`

Then every shipment with `status === "Check status"` → kind `ship`, age 0.

Sort: rank `{reply:0, feedback:1, ship:2, follow:3, last:4}`, then older `age` first.

Mark handled: `waitingOn = "them"`, `lastTouch` and `updatedAt` today, append handled log. Does not change stage.

Accounts in Interested, Sample sent, Ordering, Not now, Declined generate a todo only when `waitingOn === "us"`.

### 4.4 Shipment position estimates

`shipPos(s, t)` returns null unless both ends have coordinates.

`eta` used for interpolation: `deliveredAt || etaAt`.

1. If `deliveredAt` and `t >= deliveredAt`: position = destination, `f = 1`, state Delivered  
2. If no pickup or `t < pickup`: position = origin, `f = 0`, state Delayed if status is Delayed, else Not picked up  
3. Else start from origin at pickup time, or from the latest check-in with coordinates at or before `t`  
4. Fraction `f = (t - t0) / (eta - t0)` if eta > t0, else 0.5  
5. Clamp to `[0, 1]`, except if past ETA and not delivered, cap at **0.97**  
6. Linear interpolate lat/lng from the start point to destination  
7. Returned `f` is recomputed as progress along the **original** origin→destination haversine, not the check-in segment  
8. State: Past ETA, From last check-in, or Estimated  

`onRoad(s, t)`:

- `pickupAt` exists and `pickupAt <= t`
- not (`deliveredAt` and `deliveredAt <= t`)
- not (`status === "Delivered"` and no `deliveredAt`)
- `status !== "Check status"`

Active list filter keeps a shipment if it is on the road, Booked, or has a future pickup.

Check-in side effects: status Picked up sets `pickupAt` if missing; status Delivered sets `deliveredAt` if missing.

### 4.5 Route ordering and distance

`routeOrder()`: greedy nearest neighbor. Start at `WH()`. Repeatedly pick the remaining ticked account with coordinates that has the smallest haversine distance from the current point.

Accounts without coordinates cannot be ticked.

Displayed leg length: `hav(km) * 1.3 * 0.621` miles. Summary miles: total km-equivalent × 0.621, rounded. Time: `round(mi / 22 * 60 + stops * 10)` minutes.

Google Maps URL: `https://www.google.com/maps/dir/{warehouse address}/{stop}…` with at most **9** account stops. A stop uses `address` unless it matches `/not given/`, otherwise `lat,lng`.

Route membership is per browser (`wcrm-route`), not shared through `db`.

### 4.6 Shopify CSV import and merging

Parser: PapaParse 5.4.1, header row, skip empty lines.

Row kept only if `Email` is present. Order-export rows (`"Financial Status" in d`) are also skipped when `Total` is empty.

Id: `c_` + lowercase email with non-alphanumerics → `_`. In-file duplicates merge into `up[id]` before write.

New record defaults: stage Outreach sent, waitingOn them, city Other, lastTouch today, source Shopify import, firstContact today.

Field helper `g(...keys)` returns the first truthy column.

Merge:

- `company`, `name`, `area`, `address`: keep existing if already set
- `tags`: CSV value or existing
- Order export: union `orderIds`, `orders = unique count`, add `Total` to `spent` only when that order name was not already in `orderIds`
- Customer export: `orders = Total Orders`, `spent = Total Spent`
- If order export **or** `Total Orders > 0`: set `stage = "Ordering"` and `orderedAt = old.orderedAt || "2000-01-01"`

Writes every merged record with `put("customers/"+id, o)`. Toast: `{n} customers imported`. Does not set `wholesale`, coordinates, owner, or `wholesaleManual`.

Does not geocode. Does not delete customers missing from the file.

### 4.7 Wholesale scan and manual overrides

Manual paths always set `wholesaleManual = true`:

- Customers table Add/Remove (`setW`): also `wholesaleWhy = "Set by hand"`
- Account drawer **Remove from wholesale**: `setW(id, false)`
- New account save: `wholesale = true`, `wholesaleManual = true`

`scan()`:

- Candidates: `cust.filter(r => !r.wholesaleManual)`
- Requires `claude.use("sample")`
- Batches of 50
- Payload per row: `{n, name, company, domain, tags, orders, spent}` (`domain` = email host)
- Prompt asks for JSON `[{n, wholesale, why}]`, `modelTier: "quick"`
- Before write, re-reads the live record and **skips if `wholesaleManual`**
- Writes `wholesale: x.wholesale === true` and `wholesaleWhy`
- Does not set `wholesaleManual`

`firstRun` treats the workspace as already classified if any customer has `typeof wholesale === "boolean" && !wholesaleManual`.

---

## 5. Design tokens, layout, responsive breakpoints

### 5.1 Tokens (`:root`)

| Token | Value |
| --- | --- |
| `--bg` | `#f6f6f4` |
| `--panel` | `#fff` |
| `--side` | `#fbfbfa` |
| `--ink` | `#111` |
| `--ink2` | `#3f3f3c` |
| `--mute` | `#7a7a75` |
| `--faint` | `#a3a39e` |
| `--line` | `#ebebe8` |
| `--line2` | `#e2e2de` |
| `--hover` | `#f2f2ef` |
| `--sel` | `#ededea` |
| `--y` | `#FFDD04` |
| `--green` / `--green-bg` | `#16a34a` / `#e9f7ee` |
| `--red` / `--red-bg` | `#e5484d` / `#fdecec` |
| `--blue` / `--blue-bg` | `#2563eb` / `#eaf1fe` |
| `--violet` / `--violet-bg` | `#7c3aed` / `#f1ebfe` |
| `--amber` / `--amber-bg` | `#b45309` / `#fef4e2` |
| `--r` | `12px` |
| `--r-sm` | `8px` |
| `--sh` | `0 1px 2px rgba(16,16,12,.04), 0 1px 1px rgba(16,16,12,.03)` |

`color-scheme: light` only.

Type: `13.5px/1.45` system UI stack (`-apple-system`, SF Pro Text, Inter, Segoe UI, Helvetica, Arial). Headings weight 600, tracking `-0.01em`. Focus ring `#93b5fb`. Reduced motion disables animation.

Map palette `M`: sea `#e8eef2`, land `#fff`, coast `#b9cbd6`, CA dash `#d6d2c6`.

Stage colors: see `SC`. Site kinds: Warehouse `#111`, Production `#2563eb`, Home base `#7c3aed`, Office `#b45309`, Other `#a3a39e`.

### 5.2 Layout

- `.app`: `grid-template-columns: 248px minmax(0,1fr)`, `height: 100vh`
- Sidebar padding 14×12, sheet padding 22×26×40, sheet radius 16, min height `100vh - 24px`
- Drawers: `dialog` fixed to the right, width `min(520px, 94vw)`, slide-in 0.25s
- Goal grid `1.1fr / 1fr`; map grid `1.55fr / 1fr`; route and todo/pipeline two columns
- KPI: 4 columns
- Shipment cards: `auto-fill`, min 280px

### 5.3 Breakpoints

| Query | Effect |
| --- | --- |
| `max-width: 1200px` | KPIs become 2 columns |
| `max-width: 1100px` | Todo + pipeline stack |
| `max-width: 1000px` | Goal stacks; map + account list stack |
| `max-width: 900px` | Route cards stack |
| `max-width: 860px` | App becomes one column; sidebar nav and identity hidden; tighter sheet padding |
| `max-width: 600px` | Accounts table stacks with `data-l` labels |
| `max-width: 480px` | Drawer two-column fields become one column |
| Map width `< 520` (`drawMap`) | Smaller labels; some LA place names hidden; pin labels only when selected or not small, and only in LA view |

---

## 6. `claude.use()` and other runtime dependencies

### 6.1 `claude.use("db")`

Startup IIFE:

- 10s timer: if still not `live`, status Offline and banner “Couldn't reach the shared list. Open this page from claude.ai while signed in.”
- If `use("db")` returns nothing: Unavailable banner
- On throw: Error

API used:

- `db.collection("customers").onSnapshot`
- `db.collection("shipments").onSnapshot`
- `db.collection("sites").onSnapshot`
- `db.doc(path).set(rec)` via `put()` — full document replace

Paths written: `customers/{id}`, `shipments/{id}`, `sites/{id}`.

No delete API is called. No auth beyond whatever the Claude host provides. **Uncertain:** exact snapshot document shape, conflict behavior, and whether `set` is merge or replace. The client always sends the full in-memory record.

### 6.2 `claude.use("mcp")` (Gmail)

Startup: `gmail = !!mcp`. Does not identify the mailbox until a thread is read.

`gm(tool, input)` → `mcp.callTool("Gmail", tool, input)`, then `pl()` unwraps `payload` and JSON-parses strings.

Tools:

| Tool | When | Inputs observed |
| --- | --- | --- |
| `get_thread` | Send/draft when `isThread(r.id)` | `{threadId, messageFormat: "METADATA_ONLY"}` |
| `create_draft` | Save as draft, **or** Send when there is no thread message id | `{to:[], body, includeSignature:true, subject? , replyToMessageId?}` |
| `reply` | Send when a thread message id exists | `{messageId, to:[], body, includeSignature:true}` |

`isThread(id)`: `/^[0-9a-f]{16}$/`. Manual and CSV ids never match, so those accounts cannot reply in-thread.

Wrong-inbox guard reads `authuser` from `thread.viewUrl` and compares to `HELLO`. `HELLO` is `""`, so the guard never fires. Error copy still mentions `hello@`.

If Send is pressed with no thread, the code calls `create_draft` and reports a draft, even though the button says Send.

Success may show `viewUrl` if it is https.

**Uncertain:** exact MCP tool names beyond the strings above, error code `server_not_connected`, and whether `includeSignature` is honored.

### 6.3 `claude.use("sample")`

Used only by `scan()`. Calls `sample.json(prompt, {modelTier: "quick"})`. Expects a parsed array. Prompt says to treat the customer payload as data only.

Copy claims the scan uses “your own Claude account”.

### 6.4 Other dependencies

- PapaParse 5.4.1 from cdnjs
- Google Maps links (search and directions)
- `navigator.clipboard` for the stop list
- `localStorage` for route, view, identity
- No map tile provider; coastlines are hardcoded polygons

---

## 7. Bugs, dead code, hardcoded geography, leftover assumptions

### 7.1 Bugs and incorrect behavior

1. **`isLA = () => true`**. KPI “Accounts tracked”, warm counts, and monthly wins no longer filter to LA, but labels, default city, map click (`view="LA"`), and table sort still assume LA.
2. **Sync Shopify** is a toast. Header still says “Not synced yet” forever.
3. **New Gmail send without a 16-hex thread id creates a draft**, then tells the user to open Gmail. Stage / waitingOn / nextStep update only on a real thread reply (`!draft && !sentNew`).
4. **CSV `orderedAt: "2000-01-01"`** keeps imported Ordering accounts out of this month’s goal.
5. **CSV overwrites stage to Ordering** whenever the customer has orders, including later re-imports.
6. **CSV merge never sets `wholesale`**, so imported customers stay off the CRM until scanned or added by hand.
7. **`renderKPI` on-road count uses `Date.now()`**, while shipment cards and the map use `clockT`. Scrubbing the clock does not change the KPI or sidebar On the road count (`renderSide` also uses `Date.now()`).
8. **`HELLO=""`** disables the wrong-inbox check. Status can show Connected for any Gmail MCP.
9. **`#owners` datalist is empty**, so the Owner field has no suggestions.
10. **Account `approx` is set true on any lat/lng edit**; site `approx` is set false on the same kind of edit.
11. **Full `set` writes** can clobber concurrent edits.
12. **Route is not shared** across the team, despite the header claiming edits are shared.
13. **Google Maps directions drop stops after 9.**
14. **Customers table silently hides rows after 300.**
15. **`pallets` stored as string.**
16. **Shipment save can set Delivered from `deliveredAt` without adding a check-in.**
17. **`onRoad` treats Check status as not on the road**, so those trucks disappear from the live map filter.
18. **Mail drawer email regex** is a simple `local@domain` check.
19. **Place-a-pin for a new account** opens the drawer with coordinates but default city LA even if the pin is elsewhere.
20. **`firstRun` will not reopen** after a scan that classified everyone, even if the merchant later imports more customers, unless CSV import resets `asked`. Manual-only wholesale flags do not count as classified, so the dialog can reappear.

### 7.2 Dead or leftover code

- `isLA` stub
- `HELLO` empty string and `hello@` error text
- `verified` read, never written
- `short` read, never written
- `#owners` unused
- Header “Not synced yet” never updates
- `claude:search` meta is artifact-only
- Pipeline city chips omit Orange County, Other, Unverified even though those are valid `CITIES`
- Legend omits Office and Other site kinds (`Object.entries(KIND).slice(0,3)`)

### 7.3 Hardcoded geography

- Map views bounded to LA / SoCal / California / contiguous USA
- Coastlines `LACOAST`, `CA`, `US` are hand-drawn point lists
- `PLACES` is a fixed city list, mostly Southern California plus a few US cities
- Default new-account city **LA**
- Account-list click forces **LA** view
- Approx rings and pin labels only in LA view
- Density longitude correction uses `Math.cos(0.6)` instead of the current latitude
- Warehouse fallback is the geographic center of the contiguous US
- Cities enum: LA, NYC, SF, Orange County, Other, Unverified
- Distances converted with `0.621` and a 22 mph planning speed
- UI copy still says “LA, SoCal, California or the whole US”

### 7.4 Leftover product assumptions

- Built for one merchant team inside Claude, not multi-tenant auth
- Identity is a typed owner name in localStorage
- Sampling / tasting pipeline language (samples, tasting) is baked into stages, todos, and email templates
- Wholesale detection is an LLM scan over customer attributes, not Shopify B2B company records
- Shipments are pallets on a lane between sites and accounts, not Shopify fulfillments
- No inventory quantities, invoices, or price lists
- Gmail is the only outbound channel
- Dates for accounts are local `YYYY-MM-DD`; shipments use epoch ms
- “Any Shopify merchant” in the artifact description conflicts with LA-first defaults and US-only map views

### 7.5 Uncertain items

- Whether live Claude data already contains `verified`, `short`, 16-hex Gmail thread ids, or seeded sites
- Exact `db.doc().set` merge semantics
- Exact Gmail MCP response shapes (`messages[].id`, `viewUrl`)
- Whether `sample.json` always returns an array or sometimes a string
- Timezone: all `today()` / clock math uses the browser local zone
- Whether order-export `Name` values are unique across the shop

---

## 8. Function index

| Function | Role |
| --- | --- |
| `$`, `esc`, `safeUrl`, `pill`, `pad`, `today`, `dayLbl`, `tm`, `fmtD`, `fmtT`, `toLocalInput`, `fromInput` | DOM and date helpers |
| `hav`, `has`, `isLA`, `WH` | Geo and warehouse |
| `toast`, `banner`, `arm`, `dbState` | Chrome |
| `proj`, `poly`, `drawMap`, `hint`, `setPinMode`, `pickOnMap`, `renderViews` | Map |
| `shipPos`, `onRoad` | Shipment estimate |
| `routeOrder`, `renderRoute` | Route |
| `renderLA`, `renderKPI`, `closedOn`, `stampOrder`, `monthWins`, `renderGoal`, `renderSide` | Dashboard |
| `daysAgo`, `todos`, `renderAttn` | Todos |
| `pl`, `gm`, `isThread`, `openMail`, `sendMail` | Gmail |
| `renderPipe`, `fill`, `renderTable` | Pipeline and accounts table |
| `openDlg`, `me`, `put` | Account drawer and persistence |
| `placeOpts`, `placeOf`, `laneName` | Places |
| `renderShips`, `setClock`, `clockFromInputs` | Shipments and clock |
| `openShip`, `openCheck`, `openSite` | Other drawers |
| `renderCust`, `setW`, `scan`, `firstRun` | Customers and wholesale |
| `renderAll` | Full refresh |

CSV import is an anonymous `#csv` `onchange` handler, not a named function.

---

## 9. Out of scope for this phase

No replacement stack, schema, or API is specified here. Phase 2 starts only after this spec is reviewed.

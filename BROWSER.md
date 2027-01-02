# Ostoslista in a browser

Open [Ostoslista](https://n1ghtime.github.io/Ostoslista/) in a permitted current Chrome or Edge profile. No install or sign-in is required. The public app uses separate Cloudflare Workers for recipe links and optional shared lists. The local PC edition uses its own reader. These are separate browser origins and have separate local data. Back up before changing devices, origins or profiles.

## Version 34.0 — start and reuse lists

- Search for products or saved meals at the top of the list. Tap a meal to add a copy. Both layouts support this. **Yksinkertainen** is the default unless you have saved a layout.
- Under **Arkistoidut listat**, open a template, choose products, adjust pack counts and the new name, then select **Käytä pohjana**. Closing the preview discards edits. An existing nonempty list stays available. A changed quantity that cannot be split across all meal batches becomes a separate product.
- **Tyhjennä lista** asks for confirmation, then removes all contents and any checkout for the list. It keeps the list and its sharing connection. This also clears it for linked devices. It creates no archive or purchase history.
- **Uusi lista** suggests the local ISO week and two-digit week-year, e.g. **Lista - 1/27**. Names already in the archive or in use get a numeric suffix. An inline warning allows duplicate archive names. Only empty lists with default names roll over automatically.

## Version 33.0 — reuse the corrected purchase

After opening the basket with **Avaa S-kaupassa**, return to **Ostokset tehty** and compare **Ostetut tuotteet** with your S-kaupat order. Adjust quantities with − and +, choose **Vaihda** to substitute a product, **Poista** to remove it or **Kumoa** to restore it. **Lisää tuote** opens the catalogue. Selecting a product already included adds to its quantity.

**Vahvista ostokset** saves the same confirmed products and quantities in purchase history and the archived template. **Käytä pohjana** creates an independent list of the packs purchased, including additions and substitutions. Meal ingredients appear as individual products, so reusing the template never adds the meal quantities twice. Saved meals and earlier archives stay unchanged. Corrections stay in this dialog until confirmation. Cancelling leaves the last basket available for another attempt. The app cannot see or change orders on the retailer's website.

## Version 31.0 — finish or discard a list

- Choose **Tarkista ostokset → Avaa S-kaupassa** to open the basket. Opening it does not record a purchase. After ordering, return and choose **Ostokset tehty → Vahvista ostokset** from the review or **Listan toiminnot (…)**.
- Confirmation saves a reusable template and clears the active list. If you opened the basket, **Ostohistoria** also gains one purchase per distinct product with the date and confirmed pack count. The initial quantities come from the last basket opened for this list. The confirmation shows those products. Changes and payments on the external site are invisible to the app. No receipt amount is assumed.
- Without a basket handoff, completion saves the original list and its meal groups as a template without recording a purchase. **Poista lista** discards the active list after confirmation, without adding an archive or a purchase. An empty list remains when discarding the only list. Existing history and saved templates stay intact.
- In family mode the active basket travels with the list. Update all devices to 31.0 for cross-device completion. History only syncs if enabled for the family.

## Version 30.0 — departments and display choices

Use **+ → Osastot ja suodattimet** to browse a department without opening the keyboard. Tap the search field to type, then tap a product to adjust its quantity with − and +. On a touch device, selecting, adding and cancelling leave the keyboard closed. The picker sizes itself to the visible area above the keyboard.

Shopping lists, in-store mode and checkout use the same Finnish department names. Local rules use the catalogue category first and the product name as a fallback. Ambiguous names can land in a different department from the store. Existing custom aisle positions carry over to the new groups.

Under **Asetukset → Ulkoasu**, choose **Monipuolinen** or **Yksinkertainen** (default) for fewer shortcuts and details. In the simpler view the list menu still offers cost and pantry tools and the Ateriat tab has the recipe tools. Choose **Valkoinen · musta teksti** for black on white independently of the layout. These preferences are local to the browser and included in settings backups.

## Version 29.0 — archive a completed shopping list

- The archive and the cleared list are saved together. The active list keeps its name, while other lists, saved meals and the catalogue are unchanged. Browse **Arkistoidut listat** on the empty screen or in **Listan toiminnot**. Search by product or list name and review the quantities recorded at archive time.
- Choose **Käytä pohjana** to start with a fresh editable copy including groups and pending rows. An existing non-empty list stays available under **Vaihda listaa**. Photos and collection marks are excluded. The copy uses current product availability and pack sizes. Removing an archived template leaves copies intact.
- Update all family devices to 29.0 or later before archiving. The first archived list upgrades the encrypted family document so older clients cannot overwrite archives. Archives sync as lists even when purchase history is off. Legacy single-list sharing clears the linked list and keeps the archive on the initiating device. Full browser backups include archives. Merging backups deduplicates them by ID.

## Version 28.0 — family sync

1. On the device with the authoritative catalogue, export a backup first. Open **Asetukset → Jakaminen → Perhe ja synkronointi → Luo uusi perhe**. Pick a unique device nickname, review the data choices and select **Aloita synkronointi**. This browser profile manages invitations and removal. Keep its browser data. Credentials are excluded from backups. There is no password reset.
2. Keep the app open during the first catalogue transfer. When the cloud button shows **Ajan tasalla**, open it and choose **Kutsu perheenjäsen**. Send the link privately, scan the QR with the other phone or paste its code under **Liity perheeseen**. Use a fresh invitation for each device. It works once for 15 minutes. A new invitation invalidates the previous unused one. Anyone with an unused invitation can join and edit. Up to eight profiles can connect.
3. Join from the browser you intend to use. Check the name and choose whether to merge existing local data. By default the incoming shared data replaces the corresponding fields, with a local recovery copy. When enabled, the family catalogue replaces the joining device's catalogue even during merge. Existing single-list connections pause locally. Disconnecting restores their prior state if present.
4. All lists, collection marks and pickup store sync. The creator selects meals and weekly plans, pantry, favourites and remembered choices including spelling corrections, product data with thumbnails and optional purchase history. The scope stays fixed for that family. History is off by default. Local appearance, list photos, handwriting samples and credentials stay separate. Recipe links and meal thumbnails are shared with their meal. Avoid multiple tabs editing the same browser profile.
5. The cloud button opens status, activity, nicknames, manual refresh and recovery. Active devices check about every 2.3 seconds, slowing to 12 seconds when idle. Hidden tabs pause polling. Reopening or reconnecting checks for updates. Finish editing to apply waiting changes. Use **Vaihda listaa** to switch lists independently. Keep the app visible for long transfers. Interrupted catalogue transfers reuse verified blocks. Offline saves stay in IndexedDB and reconcile with the last acknowledged version on return.
6. Independent edits merge. Concurrent changes to the same entry favour the version already on the server. Find the local copy under **Palautus ja yhteyden poisto → Ennen ristiriitaa**. Export it or review the restore options. Restoring affects all connected devices. For a catalogue conflict use **Edellinen luettelo**. Recovery points roll over. Continue exporting backups separately.
7. Only the creator can invite, revoke other devices or delete the family. Membership removal stops future requests, and cannot erase past copies or keys. To change the family key, delete the family and create another. Other members can leave. Back up before clearing browser storage. Losing the creator's profile loses administrative access.

The hosted app uses the existing Cloudflare Workers Free deployment with a separate SQLite Durable Object per family. Browsers encrypt data before upload. The invitation secret stays in the URL fragment. The service processes device tokens and sees connection metadata, opaque identifiers, ciphertext sizes, membership, revisions and timing. It retains shared data until family deletion. Uploaded blocks are referenced by a versioned manifest only after a complete transfer. Unreferenced interrupted uploads can be reclaimed on a later transfer. Limits include 100,000 products, 128 MiB of product and unique picture data, and 1,500,000 encoded characters for compressed encrypted non-catalogue state. Storage pressure or free quotas can delay syncing. Check status and keep a local backup. No private catalogue is part of the site, repository or CI.

Use Node 24 for `node --test tools/browser.test.mjs tools/family.unit.mjs`. After building, `node tools/family.test.mjs` uses three isolated Chrome profiles and a synthetic in-memory SQLite service. Deploy `household/wrangler.toml` with migration v2 before publishing the web client. The earlier **Jaa lista** service remains available outside family mode.

## Version 27.0

- Tap **?** next to the camera for Finnish instructions, examples and FAQs. Help opens on the current topic and works offline after the first successful load. **Asetukset** shows setup status, backup age and expandable sections. Change text size and colour scheme under **Ulkoasu**. Under **Tietoja sovelluksesta**, check **Mitä uutta?** and local storage.
- On **Ostoslista**, collapse a department or use **Listan toiminnot → Tiivis näkymä**. Tap an item to change its match. Swipe left to remove and use **Kumoa** to restore it. Prices depend on the imported data. An asterisk marks a stale price. In search, tap an existing standalone product to change its quantity. Repeated additions from search update that row. Recipe quantities are managed separately. Clear the last six search terms with **Tyhjennä haut**.
- Under the camera button, select images or use the camera. **Kuvaa rajaimella** offers an optional live guide on supported browsers with camera permission. Use one image per page. Check the corners after **Rajaa automaattisesti**. Edge detection, blur and exposure warnings are estimates. Check all items, especially the rows under **Tarkista**. Potential repeats start unchecked. **Valitse kaikki** also includes repeats. Meal notes and optional lines require manual selection.
- **Ateriat** supports list and grid views. Sort by cost per portion, cooking time, protein, recent cooking or additions to the shopping list. **Tiedot ja annokset** adjusts the copy or starts a duplicate template. Use **Jatka myöhemmin** to pause a meal or recipe editor while switching tabs inside Ostoslista. Resume with **Jatka** before refreshing or closing the browser. Save a draft for longer storage.
- In **Viikko**, choose lunch or dinner. Tap a planned meal to move or copy it to a date. **Kopioi aiempi viikko** replaces the displayed week after confirmation if it contains meals. **Luo viikon ostoslista** previews combined quantities and unresolved ingredients. Confirm with **Luo uusi lista**.
- In **Kauppatila**, **Kumoa** reverses the last local check or uncheck. The department order is saved per pickup store. Shared lists show the collecting device name beside each checked item. Set a recognisable nickname before sharing. The name travels with collection marks in shared lists, file copies and backups that include lists. Keep both browsers updated.

## Quick start

1. Open **Asetukset → Lisäasetukset → Testaa selain**. Check file download and import, paste and persistent storage on the managed device. Close and reopen the same URL. Private browsing and device policy can clear storage.
2. **Tuo luettelo** reads the legacy v1 product list or checksummed v2 full or delta file. The browser limit is 128 MiB / 100,000 rows. Export the catalogue separately from your backup. The public starter contains 43 products. Store prices are dated observations.
3. **Ateriat → Tuo resepti linkistä** accepts a supported HTTPS link. Press **Tuo resepti**, confirm the base yield and select **Tarkista ainekset**. The public app sends the cleaned recipe URL to the reader when you request it. Cloudflare receives the usual connection metadata, including your IP address. The reader receives no lists, photos or product history. If a site refuses retrieval, paste ingredients or use **Tuo tiedosto** for saved HTML or an exported .resepti file.
4. Tap a suggested product or the text-only row to search. Change the query to search all catalogue products. Choose **Muista valinta** to remember an explicit substitution. Confirm quantities, alternatives and any changes of unit. Use **Aseta paketit käsin** if the ingredient and pack units cannot be compared. Review dietary declarations on the actual product.
5. Save the meal or add an independent shopping copy. Text-only rows can stay in the meal and list. In **Tarkista ostokset → Muokkaa**, change the count, replace a product or remove it. Editing a pooled total can move that quantity to a standalone list item. Saved templates stay unchanged. Resolve, exclude or mark pending items at home before transfer. Only active KPL items with SOK identifiers are transferred. The app does not order or pay for anything.
6. **Asetukset → Suosikit ja tuotevalinnat → Ostohistoria → Tuo ZIP tai CSV** accepts an S Group export. Choose a report and tick individual products. The reader opens only the selected entry from the two supported paths and extracts product fields. An EAN can find a local product but cannot create a checkout identifier. Historical quantities are never repeated as new purchases automatically.
7. For handwriting, use **Asetukset → Käsiala ja sanakirja → Valmistele tunnistus** online before working offline if the app shows that recognition is unavailable. About 24 MB of additional assets are cached locally. Review the proposed words, spellings and quantities. A new picture is processed locally and discarded after review. Opting in to samples keeps up to 100 corrected row crops on this device. Review or delete these in settings. Samples stay outside backups and sharing. Corrections influence later matches. Collecting samples does not retrain the model.
8. **Vie varmuuskopio** writes a private .ostosweb file with personal settings, lists, meals, the week plan, pantry and imported history. Export the catalogue separately. Sharing credentials are excluded. **Palauta** can still import legacy .ostoslista files for migration. **Palauta** previews conflicts and lets you merge or replace. A local safety copy is saved in the same transaction. Export a separate copy before clearing site storage.

### Private handwriting dictionary

Import the catalogue first, then choose **Asetukset → Muistetut valinnat → Tuo sanakirja**. Review the product names and missing matches. Keep existing preferences or choose the imported ones on conflict. Missing or filtered products are skipped. Repeat the import after adding them. Remove individual choices, corrections or pack sizes in settings. Browser backups include these local settings.

A dictionary is a UTF-8 JSON file up to 1 MiB with a maximum of 2,000 matches. Each term points to a catalogue SOK ID. The following example uses a fictitious ID.

```json
{"format":"ostoslista-dictionary-v1","matches":[{"term":"mehu","sokId":"987654321","corrections":["mebu"],"piecesPerPack":6}]}
```

Both optional fields apply to scans. A saved spelling corrects the recognised term. For a selected SKU with a piece count, a written number at least as large as one pack is treated as pieces and rounded up to whole packs. Smaller numbers count packs. Review and adjust the displayed pack count before adding. A different product uses its own pack rule.

The scanner reads headings and nearby quantities. Mixed lists leave meal notes, alternatives and question marks unchecked for review, even with **Valitse kaikki**. Tap an individual checkbox to include one. A meal-only list can still use saved groups.

## Catalogue and shopping

### Personal catalogue

Choose **Asetukset → Tuoteluettelo → Tuo luettelo** and select the ZIP directly. Keep the app open while it reads one JSON part at a time. The progress bar shows the part number, percentage and number of products checked. **Peruuta** cancels reading. Review the combined preview and tap **Yhdistä luetteloon** once. The browser saves the complete merge in a single transaction. Closing the preview or cancelling leaves the original catalogue unchanged. If interrupted before saving, select the ZIP again. Repeating the import keeps existing product IDs and avoids adding overlapping purchases twice.

The browser reads ordinary stored or deflated ZIPs locally. Use up to 128 catalogue JSON entries, each at most 48 MiB, with up to 128 MiB of JSON in total. Keep numbered sets complete. Personal parts and sets of full v2 catalogues merge. A single ordinary catalogue in a ZIP follows the same confirmation and replacement rules as its JSON file. Encrypted archives and multi-part delta updates are unsupported. For a purchase report use **Ostohistoria → Tuo ZIP tai CSV**. Only use files you trust and keep private packages off public hosting.

Use **Asetukset → Kauppa ja tuoteluettelo → Tuo luettelo** to open a personal catalogue JSON file. The **Tuo oma luettelo** preview shows additions, history updates and conflicting identifiers. Clear **Tuo myös ostohistoria ja ostokerrat** to import only products. Choose **Yhdistä luetteloon** to keep existing choices and merge products by SOK ID. The importer skips conflicting barcodes. It saves the previous catalogue and browser state locally in the same transaction. An ordinary full v2 catalogue file still replaces the entire catalogue.

On the next export from S Group, choose **Tuo ZIP tai CSV → Ostot ja EAN-koodit**. Select the entries you want to keep, or use **Valitse kaikki hakutulokset** with the search field empty. Save with **Tallenna valitut**. Cumulative reports can overlap. The app keeps the larger purchase count for each barcode, falling back to the name only for records without a barcode. Imports of separate date ranges may therefore undercount purchases. Purchase counts influence sorting and never set the quantity to buy.

Search the shopping list by product name, an earlier receipt name or a barcode. Unlinked entries appear under **Ostohistoria** when no product filters are active. Open a row to choose an eligible product. **Oma tuoteluettelo → Ryhmittele tuotteet** groups similar names across brands and sizes for browsing. Products retain their individual identities. **Yhdistä yleisimmät** walks through the most frequent unresolved entries. Choose **Ohita** to skip one. Saved product pages must match the expected barcode. Only the retailer link you open sends a product query or page request.

**Vie oma luettelo** downloads an unencrypted personal file containing the product catalogue, purchase names and counts, available dates and prices, barcodes, weight flags, the optional pickup preference and available retailer page paths. Keep it private. The checksum detects damage. Lists, manual mappings and preferences are backed up separately through **Vie varmuuskopio**. Keep the private file and raw exports outside the repository.

### Product maintenance

- In **Asetukset → Suosikit ja tuotevalinnat → Ostohistoria → Oma tuoteluettelo**, review missing or ambiguous EANs. Choose **Yhdistä** for an explicit link or **Tuo tuotesivu** to review a saved S-kaupat product HTML file. The importer reads supported embedded product data without running page scripts. Following a search link opens the retailer with the displayed name or barcode.
- Use **Huolla luetteloa** for inactive products, duplicate or missing codes and price maintenance. Select the store for price estimates. Favourites, past purchases, remembered choices, text, pack sizes and prices help rank eligible products. A required diet label excludes products without that declaration. Verify current packaging before relying on a label.
- Stay in search to add multiple items. Swipe a list row left to remove it and use **Kumoa** to undo. A price subtotal can be incomplete. Checkout opens the retailer for final verification.

### Matching and pickup

Set **Oletusnouto** locally or accept the suggested store when importing a personal file. An existing pickup setting stays in place unless you select the new one. **Hintatietojen myymälä** determines which dated prices are used. Confirm the store, pickup slot, availability and final prices at S-kaupat. A cart link carries quantities and product IDs only.

Finnish inflections and common abbreviations help search. A spelling suggestion needs review. After two matching selections, the app offers to remember the product. Turn off prompts or clear recent choices in **Muistetut valinnat**. A full browser backup includes these settings and learning history. Shared shopping lists exclude them.

## Meals and weekly planning

Choose **Ateriat** to create or edit a template, including its image, time and portions. Review suggested matches and leave uncertain ingredients as text. Nutrition and cost estimates depend on pack measurements, price and the available product data. Partial figures identify missing coverage. Set a class with **Luokka** and star favourite meals. **Valmistin tänään** records the latest cooking date. Search by several ingredients together or use **Mitä tänään syötäisiin?** to prioritise meals with ingredients at home, favourites and meals cooked less recently. Pantry matches count ingredients without checking quantities. The app warns about duplicate recipe links, names or identical multi-line ingredient sets.

Select **Perusainekset** in the pantry or recipe importer to mark chosen ingredients as already at home for new recipes. The selection starts empty. Check quantities and use **Osta** for exceptions. Simple count ranges start at the upper value. Mixed alternatives and uncertain measurements still need confirmation. Unmeasured frying fat and optional ingredients start excluded.

Open **Viikko**, choose the week and add meals and portions to days. Check **Kotivarasto** before generating a combined list. Review any staples marked as already at home. Replenish below-target stock separately. **Optimoi pakkaukset** pools measured quantities for the same product. Matching sizes of the same branded product are considered together. You can allow different brands with the same ingredient term or add individual alternatives. Compare waste, known prices, preferred products or package count. Review and apply one or all results. The last applied strategy becomes the default. This turns the selected quantities into independent purchases on this list. Templates stay unchanged.

## Shopping, costs and device status

- **Lisää vakio-ostokset** adds missing regular products once. Customise the set or use the initial favourites and frequent purchases. Suggestions use at least three distinct purchase dates and the median interval over up to nine visits. Ignore them or hide individual suggestions for a week. No automatic purchases occur.
- In **Kauppatila**, tap or swipe products to move them below the remaining items. Choose an aisle order, request screen wake lock where supported and optionally record a receipt. Actual spending from imports and manual receipts appears separately because the same visit can appear in both.
- **Hinnat ja kulut** compares known quantities in grams or millilitres within product families. Inspect the specific variant, contents and pack count before switching. Prices older than 30 days are excluded from cheaper alternatives. Offers require a recent observation and an active validity period. Check actual prices at checkout.
- In **Viikko**, set optional **Päivätavoitteet**. The daily estimate uses one serving of each planned meal, and the weekly average weights by servings. Missing nutrient data reduces coverage.
- **Asetukset** shows the local guide, version, changes, estimated site storage, offline and handwriting readiness. The network indicator reports browser connectivity. An in-app reminder appears 14 days after setup or the last export started, with a one-week snooze. Verify that downloads completed. **Kumoa** restores the latest supported removal before further edits. **Turvakopio** opens the previous local snapshot.
- Run `node tools/scale.mjs` to measure synthetic 10,000 and 100,000 product indexing and ranking without rendering. The browser workflow tests the mobile UI, desktop layout and two separate contexts with an in-memory sharing service. Keep handwriting benchmarks local and use new samples to check accuracy beyond calibration images.

## Single-list sharing between phones

1. Open a list and tap **Jaa lista**. **Jaa tai lataa** sends an independent, unencrypted .ostoslist file. The recipient uses **Jaa lista → Tuo lista**. Use a private channel.
2. For ongoing updates on the hosted site use **Aloita jako**, confirm the list and send the invitation privately. The other person opens the link and chooses **Liity listalle**. Anyone with the invitation can read and edit the list. Connect up to eight lists per browser profile. Under **Jaa myös muita tietoja** you can additionally share saved groups, meal plans, pantry or remembered choices. This includes all existing and future records of each selected kind in both directions. Each kind may be shared through one list at a time. Both users must agree. Update both devices before using these features. Both devices need their own compatible catalogue for product details and checkout.
3. The browser encrypts the title, rows, quantities, groups, collection marks, device name and selected additional data before sending them. The invitation key is in the URL fragment. Treat the whole link as a secret. The service receives ciphertext, revision and expiry information, an access token derived from the key and normal network metadata. It receives no catalogue file, images, recipe links, purchase history or spelling corrections. The browser stores sharing credentials locally.
4. Keep the list open for automatic checks every 15 seconds (other lists about once a minute, checks pause during editing) or use **Päivitä nyt**. Independent changes merge by product, group name, day and setting. If edits to the same entry conflict, the browser keeps a separate local copy and shows the shared version. Compare the copies and reapply desired changes. The service accepts a list payload up to 119,900 bytes before encryption.
5. The creating browser can use **Lopeta jako** to delete the remote copy. Do this before clearing site storage or disconnecting. **Irrota tästä laitteesta** only disconnects that browser. Local copies remain. The service expires the remote list 30 days after its last change. A backup restores list contents without the invitation or owner credential.

The optional service lives in `household/`. Deploy on Workers Free with `wrangler deploy --config household/wrangler.toml` after confirming the account plan. It uses SQLite-backed Durable Objects, conditional updates and per-IP rate limits. Quota exhaustion can interrupt sync. The local PC site supports file exchange only.

## Local build

Use Node 24, Python 3.10+ and tar. From the repository root run

```sh
node tools/vendor.mjs
python ocr/assets.py
node tools/build.mjs
node tools/server.mjs
```

Open [the local app](http://127.0.0.1:4173/). Stop the process with Ctrl+C. The local server binds only to loopback. It accepts a user-requested public recipe on an allowlisted host, checks the destination, rejects redirects, bounds response size and returns ingredients without executing publisher scripts. Never expose this development server directly to the network. Use only material you may import for private use.

The public reader lives separately in `reader/`. After testing any change to the shared parser, deploy with `wrangler deploy --config reader/wrangler.toml`. Check the Workers plan and target account first. The reader accepts JSON requests from the Pages origin, limits request rate, checks the recipe host and path, and returns the name, yield, ingredient text and total preparation time when available. The origin restriction is a browser control and does not authenticate callers. No persistent data store is configured. A change of domain requires updating the app endpoint and its content security policy.

The browser uses JavaScript modules, service workers, IndexedDB and a dedicated ONNX Web worker. S-ryhmä is the sole active retailer. Recipe source domains do not change the shopping destination.

## Recipe coverage

The generic reader supports Recipe JSON-LD arrays and graphs, section labels in certain tables or lists, a Martat paragraph layout, and pasted text. Publisher pages vary over time. One accessible example each was parsed from Myllyn Paras, Yhteishyvä, Valio, Snellman, Kotikokki, Soppa365, Meillä kotona, Kinuskikissa, Martat, Arla, Jalotofu, HK and Hellapoliisi. K-Ruoka and Atria refused direct retrieval in testing. Use pasted ingredients or a locally saved page there. Other registered URL patterns are candidates only. No ranking of publisher traffic is assumed.

## Verification and releases

Run `node --test tools/browser.test.mjs` and `node tools/smoke.mjs` with Chrome and Playwright installed. The browser workflow builds the static site and exercises the mobile and desktop layouts in Chrome on Linux. Run `node tools/scale.mjs` and `node tools/household.test.mjs` for the search benchmark and shared list checks. No household data is needed.

Only reviewed static assets go on the separate gh-pages branch with .nojekyll. The private catalogue, source archives, browser profiles, photographs, exported files and local benchmark inputs must remain outside source control, site assets and CI logs. Publish the generated sw.js with its matching module set, verify the live revision and check an upgrade from the previous cached version. A managed Android phone still requires an on-device check for file exchange, camera permissions, storage retention, model memory and navigation to S-kaupat.

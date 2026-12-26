# Ostoslista

[Open the browser companion](https://n1ghtime.github.io/Ostoslista/) · [Browser instructions, local recipe reader and backup compatibility](BROWSER.md)

Finnish grocery list editor for Windows and Android. Create a list with the plus icon, rename it with the pencil, and switch between lists using the history icon. Changes are saved in SQLite under the app support directory.

Tap **Hae tuotteita** to open catalogue search. Tap a result, adjust the quantity, then press green **Lisää** or swipe right. The red cross or a left swipe cancels the pending selection. The result list stays open. Use **Kumoa** for the last addition and **Valmis** to return. Enter confirms and Escape cancels. The same controls add to an unsaved group draft.

Use the corner camera to take or choose a photo on Android or select a file on Windows. The same menu opens an existing photo for zooming, recognition, replacement or removal. Match or skip each suggestion. Repair older unmatched entries before checkout. Review quantities under **Siirry S-kauppaan**, then copy the link or open it.

Use **Suodattimet** in search to combine origin, organic status, dietary declarations and current store offers. Filters persist until cleared within a session. Existing list items stay visible. Select the store in settings. Open the information icon for product details. See [private catalogue setup and format](CATALOGUE.md) for v2 imports, coverage, updates and limits.

Data stays on the device until you share a link or open it in S-kaupat. Anyone with a link can see its product selection. The app does not place orders or handle account credentials.

See [development notes](DEVELOPMENT.md) and [the transfer experiment](browser-transfer.md).

## Offline recognition on Windows x64

Extract the complete Actions archive together. Choose **Valitse kuva** or
**Tunnista tuotteet** for an existing photo. Review the original text,
edit the suggested name and piece count (default 1), and check the rows
to keep. **Valitse kauppatuote** explicitly links a row to a supported
pack. Use **Ohita** for unwanted rows. Closing review discards edits,
but the attached photo remains in the list. Repeating an import adds
the selected quantities again.

The Windows job runs ocr/package.ps1 after dependency setup. It builds
an isolated Python 3.12 runtime, runs a generated blank and printed
sample through the engine, then exercises the review UI with that sample.
To add OCR to a local Windows build, run the script with -Destination
pointing to the directory containing the application executable.
Building requires Internet access. Recognition reads the image over stdin
and returns JSON locally. Android uses the on-device engine below.

### Android handwriting recognition (8A)

Choose a photo or take a picture. Tap **Tunnista tuotteet** to repeat
recognition. The app detects lines and reads Latin text locally with ONNX
Runtime, then checks Finnish vocabulary, quantity marks, saved spellings,
preferences and groups. Correct the names and counts before confirming.
A missing quantity defaults to one. Uncertain terms may be unchecked.
The detector can miss faint text, merge columns or misread a number.
Use a close, well-lit, straight photo. Only the rows you confirm are added.

Run `python3 ocr/android_assets.py` before local Android builds. CI stages
the same checksum-verified detector, recognizer, alphabet and dictionary.
No network is needed for recognition after install. The Android emulator
test uses synthetic text, not personal photos.

The detector comes from [RapidOCR](https://github.com/RapidAI/RapidOCR)
and recognition uses [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR)
Latin PP-OCRv5 via [ONNX conversion](https://huggingface.co/ogkalu/ppocr-v5-onnx).
The dictionary and heuristics are intended for short Finnish grocery
lines. Headings, clipping, detached digits, units and similar spellings
can cause errors. Only the first 150 detected regions are processed.

### Local spelling corrections

Edit a suggested name and tick **Muista kirjoitusasu** before confirming
the list. Choose the spelling before linking its product. Closing the review
discards pending corrections. The SQLite dictionary matches the raw OCR
text ignoring case, extra spaces, leading bullets and trailing quantities.
A remembered spelling is marked **Muistettu korjaus** and keeps the new
scan's count. A different OCR error may need a separate correction.
Edit and remember again to replace it, or remove it in **Asetukset**.
This does not assign a shop product, change old lists or train a model.

### Offline catalogue (Windows and Android)

In Settings, **Vie tuoteluettelo (JSON)** saves a new Windows file.
**Jaa tuoteluettelo** on Android opens the share sheet. Save the JSON
on the other device before importing it. Export includes retired rows,
weight units and embedded images, excluding shopping history and personal
preferences. Share only data you have permission to redistribute.
Version 1 accepts up to 100,000 rows and 32 MiB. A partial file updates
only listed IDs. Supply complete rows for changed products and set active
to false to retire one. Missing IDs and local preferences stay intact.


Open **Asetukset → Tuo tuoteluettelo (JSON)**. Select a trusted UTF-8
file and review the import before confirming. Browse with
**Hae tuotteita** or **Valitse kauppatuote** during photo review.
Example using an existing starter item:

```json
{
  "version": 1,
  "products": [
    {"sokId":"100000646","name":"Makaroni","pack":"Myllyn Paras · 400 g",
     "ean":"6417700050725","brand":"Myllyn Paras","category":"Pastat",
     "unit":"KPL","active":true}
  ]
}
```

Required fields are sokId (1–18 decimal digits as text), name and pack.
Optional fields are ean (8, 12, 13 or 14 digits), brand, category,
imageRef (optional inline thumbnail), unit (KPL by default, KG or KGM for weight)
and active (default true). Strings are trimmed and limited to 512 characters except imageRef (131072).
Use verified SOK IDs. No online verification or image downloads occur.
Only active KPL records are selectable and transferable.

The v1 limit is 32 MiB and 100,000 rows per file. Unknown fields, malformed
rows or duplicate IDs reject the batch. Each supplied record replaces all
fields of its ID in one SQLite transaction. Omitted products remain intact.
Use active=false to retire a record. Existing lists keep their saved name
and quantity and use current catalogue details when linked. The separate
catalogue.db beside ostoslista.sqlite starts with 43 products including the original
five demonstration products. Use **Hae tuotteita** to search the
full selection. Existing imported rows take precedence, including inactive
products. The additional 38 entries include retail barcodes and SOK IDs. No full retailer dataset or live pricing is bundled.

### Product picker

Click a list item's name or image, **Hae tuotteita**, or the product
button in photo review. Refine the original term, pick an alternative,
adjust 1–999 pieces and use **Vahvista valinta**. Closing discards the
pending selection. Replacing with an existing product adds the quantities.
Search covers name, pack, category, brand, EAN and SOK ID. All typed words
must match. Clear the query to browse the catalogue.

For offline pictures, set imageRef to a data URI such as
`data:image/webp;base64,` followed by the base64-encoded thumbnail.
Use small PNG, JPEG or WebP images you have permission to use.
Missing, unsupported or invalid images show an icon. External URLs
and file paths are never fetched. No retailer images or prices are bundled.

### Personal product choices

Open a list item, choose a product and tick **Muista valinta** before
confirming. The displayed key is the original list term, even if you
refine the search. In catalogue search, saved terms pin the preferred product when it matches the filters. Leaving the box off
makes a one-time choice without overwriting an existing preference.

Search terms and photo suggestions match saved terms after
case and whitespace normalization. Photo recognition applies spelling
corrections first. Counts come from the current list or scan. Unchecked
photo rows stay unchecked. Photo choices are saved only with the final
list confirmation. No matches are guessed for unfamiliar terms.

In **Asetukset → Omat tuotevalinnat**, tap a term to replace its
preferred product or use **Unohda valinta**. These changes apply to
future matches. Inactive, missing or weight-only products are left
unlinked until a usable product is available. Preferences stay in
the personal SQLite database, separate from the product catalogue.


### Reusable shopping groups

Use **Omat ryhmät → Luo ryhmä**. Choose an icon and name, then add catalogue
items. Set quantities per batch and save. **Lisää listalle**
inserts a separate copy. Use the group minus and plus buttons to change
its multiplier, or the pencil on the list to change that copy's contents.
The editor shows per-batch quantities and totals for multiple batches.
Tap a product to replace it. Closing the editor discards pending edits.

The library pencil edits the template for future copies. Deleting a
template leaves existing copies intact. Checkout combines identical SOK
IDs across standalone items and groups, shows unlinked items separately
and blocks unlinked items and totals above 999. Groups and templates stay in the local user
database. No catalogue download or account sign-in is required.


### Meals and servings

Enter servings per batch with **Annoksia / ryhmä**. If the catalogue has a net quantity, use **Käytä osa** for grams or millilitres per batch. A recipe can share packs across groups. Checkout pools these amounts by product before rounding up. Whole packs remain additive. **Ravintoarvio** gives the known subtotal and per-serving estimates with coverage for each nutrient. Products marked as non-food are excluded. Check the original package.

### Recognizing groups from photos

Write a saved group name on one line, optionally followed by a count
(e.g. Tortillat 2 or Tortillat 2x). Review shows a matching group and its
multiplied contents. Confirming adds an editable list copy and keeps
the template unchanged. Use **Käsittele tuotteena** to keep an ordinary
item or **Valitse ryhmä** to choose a template manually. Closing review
discards pending additions. No group labels are sent to a service.

Matching uses the local OCR readings or a remembered spelling, ignoring
case, spaces and hyphens. Similar spellings require review, as do
duplicates and conflicts with saved product choices. Names split into
multiple OCR regions may require manual selection. Avoid department
headings and names ending in digits, which can be treated as counts.

### Personal backup on Windows and Android

Choose **Asetukset → Varmuuskopiointi → Vie tiedot** and select a new
filename. Existing files are never replaced. Export always includes
the package display setting, saved templates with IDs and quantities,
term-to-SOK-ID choices and learned spelling corrections. The catalogue
and runtime assets are excluded. Retain your catalogue source separately.
Only the list history option exports list titles, entries, independent
group copies, modification times and the selected list ID. The independent
photos option exports original attachments including any embedded metadata,
keyed by source list ID. Without history, photos have no corresponding list
titles or contents. Both switches default to off each time.

Keep the resulting file private. It is compressed, **not encrypted**.
On Android use **Jaa tiedosto** in the backup dialog and select Quick Share,
WhatsApp or email. Save the attachment on the receiving phone. On either
platform use **Tuo tiedosto** to review a trusted file before applying it.
This is a one-time transfer. Both phones need compatible versions.

**Yhdistä** adds new settings and keeps local conflicts by default. Switch
to incoming values to overwrite conflicting mappings and same-name templates.
Each history import appends copies. Photos without history get separate lists.
**Korvaa** replaces settings, templates and mappings. It clears existing lists
and their photos only when importing history. Before either overwrite the app
creates a verified full backup under application support/recovery. Choose
**Palauta turvakopio** to reopen one by date. These unencrypted files remain
on the device until removed. Keep an external copy before uninstalling.
Import limits are 512 MiB compressed, 768 MiB expanded, 48 MiB per record
and 64 megapixels per photo. Safety copies must also pass these checks.

#### Portable format v1

The .ostoslista file is gzip-compressed UTF-8 JSON Lines. Its first record
has format=ostoslista, version=1, createdUtc, history and photos flags,
and record counts. Subsequent records use type=settings, preferences,
spellings (each with a values map), template (id and group), optional
list (id, title, updatedMicros, items and groups), optional photo (listId
and base64) and a final end marker. Product IDs are strings. List and
template IDs are local to the source backup. The writer compares SHA-256
of the outgoing compressed bytes with a readback before publishing.

### Android beta and upgrades (7C)

Download **Ostoslista-Beta** from a successful package run. Extract the ZIP
and open **Ostoslista-Beta.apk** on each phone. Ignore the unsigned CI input
and the older upgrade fixture. Future beta versions install over the same
package, `fi.ostoslista.ostoslista.beta`. Choose Update. If Android refuses,
keep the installed copy and check the package, version and signing certificate.

The earlier 7A test packages used temporary keys. Beta installs alongside
the old app. On each phone export a backup from the old copy with lists
and photos selected. Save it outside both apps. In a fresh Beta installation
choose **Tuo tiedosto** then **Korvaa**. Check the restored lists, templates,
photos and preferences before removing the old copy. The imported catalogue
is separate from backups. Retain the source file for any custom catalogue.

#### Signing and release checks

Push a trusted `[package]` commit on `feature/chunk-*` or push to main.
For the emulator upgrade check use `[package] [upgrade]`. Two release APKs
from the same source use consecutive version codes, derived from the workflow
run number. Keep this workflow's numbering when migrating CI. A rerun
reuses its code. Use a new run for each update.

The Android builder has no signing credentials. A fresh runner without
checkout signs via the android-signing environment. Pull requests cannot
trigger this signing job. Restrict changes to trusted workflow branches.
Keep the original PKCS12 key (alias ostoslista) and password in secure
backup storage. Reprovision BETA_KEYSTORE as base64 of the original file
and BETA_PASSWORD as its password. Never commit either. The pinned
certificate fingerprint is checked for every signed APK. Changing the key
would break in-place updates. Uninstalling clears private app storage.

To check sharing, save a distinctive group with quantities on phone A and
a different group on B. Share a settings-only backup from A following the
instructions above. Cancel the preview on B once to check nothing changes.
Repeat and merge, then check both groups after restarting. Change a quantity
on B's template and import again to check the conflict choice. Test replacement
only with disposable data and check that the dated recovery copy restores B.

### Continuous integration (7B)

Push feature work to `feature/**`. All runs resolve the lockfile, analyze
the app and run database, link and widget tests on Windows. The desktop job
continues with OCR smoke tests and native Windows integration tests unless
the push contains a single commit changing only `test/`, `docs/` or
`README.md`. A new branch or uncertain diff gets full integration coverage.

- Add `[integration]` to the tip commit message to force native checks.
- Add `[package]` to the tip commit message to build both the Windows ZIP
  and signed Android beta APK on eligible branches. Use this for completed chunks and phone tests.
- Pull requests to main also compile and verify Android. Pushes to main
  build both packages. Manual runs can request packages once the workflow
  is on the default branch. Main always builds both.
- A newer run on the same ref cancels obsolete work. Check individual job
  results as they arrive. A failed Windows test can be fixed immediately.

Windows uses the checksum-verified SDK archive. Linux reuses its extracted
Flutter SDK for Android. Pub caches follow the platform and lockfile, Gradle
caches follow build configuration and dependency versions, and the bundled
OCR environment follows the OCR sources. Restored OCR still runs smoke
tests and recreates the integration fixture. Signing keys are excluded from
the cache. A new feature branch may start cold until main has matching caches.

#### 7B benchmark

Seconds from job start to completion on GitHub runners, excluding queue
time. Windows and Android run concurrently. Compare the longer job for
full delivery time. The first cold run preceded a Pub cache path fix.

| Run | Windows | Android |
| --- | ---: | ---: |
| [7A baseline](https://github.com/N1ghtime/Ostoslista/actions/runs/51154293548) | 491 | 475 |
| [7B cold](https://github.com/N1ghtime/Ostoslista/actions/runs/51160104284/attempts/1) | 321 | 330 |
| [7B warm except Pub](https://github.com/N1ghtime/Ostoslista/actions/runs/51162416671/attempts/1) | 252 | 219 |
| [7B all five cache hits](https://github.com/N1ghtime/Ostoslista/actions/runs/51162416671/attempts/2) | 208 | 256 |

Repeat a package run with **Re-run all jobs** and check for cache hits in
both logs. Include post-job cache saves in timings. Runner speed varies and
the Android host OS changed, so these numbers measure the whole workflow.

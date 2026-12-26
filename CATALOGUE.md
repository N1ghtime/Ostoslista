# Private offline catalogue

The app starts with the existing small selection. For a full replacement, use a trusted v2 export from another installation or convert a permitted product feed locally. Keep originals, conversion files and backups outside the checkout. The catalogue and personal backup are separate. A catalogue file is readable JSON, so use a private transfer channel. The checksum detects damage. It cannot authenticate the publisher.

## Source and coverage

Confirm store scope, permitted offline storage, thumbnail rights, update frequency and device sharing with the provider. Identify each item by SOK ID. EAN alone cannot construct the shopping link. Count each SOK ID once across stores and report omissions. [S-kaupat pricing](https://www.s-kaupat.fi/tuki/hinnat-palvelumaksut) depends on the store and delivery date. [GS1 Synkka](https://gs1.fi/fi/asiakastuki/synkka/gs1-synkka-osioiden-esittely-tiedon-vastaanottajalle) describes recipient access to supplier data. This project has no live retailer feed. The local converter makes no network requests.

## Prepare a file

Normalize to UTF-8 JSON Lines, one complete record per line. Use a unique snapshot ID for each version, a consistent scope and source and an independent count of source records. Run from the project directory with Python 3.10+ and use paths outside the repository.

```powershell
python pack_catalogue.py "$HOME\Private\records.jsonl" "$HOME\Private\new.json" --source Supplier --scope StoreSet --snapshot run-001 --expected 50000
```

The converter reports coverage counts. Rejected rows or unexpected totals stop generation. Missing IDs also stop generation unless explicitly excluded with `--allow-missing-ids`. The app validates all fields before activating the data. A full file replaces the selection, including defaults. Products omitted from the source become unresolved in old lists. Export a copy first. A v1 file updates only listed products, replaces their metadata and breaks the existing delta chain.

To update only specific IDs use a new snapshot ID and `--base run-001`. Use the same source and scope. Provide complete product details, thumbnail and changed store observations. Other stores remain unchanged. Set active to false to retire an ID. Older observations cannot overwrite newer prices. Share the latest delta only with a device on its exact base, otherwise export a full copy.

## Product fields

- Required text fields are sokId (1–18 decimal digits), name and pack. The optional v1 fields ean, brand, category, unit and active still work. Only active KPL products can be chosen. KG and KGM are stored for exchange.
- Optional imageRef is a PNG, JPEG or WebP data URI of up to 131072 characters. The converter emits a picture hash and includes each image once per snapshot. Use small trusted thumbnails.
- Optional details supports net with measure g or ml, food, origins, manufactured, ingredientOrigins, variable, organic, claims, declarationSource and nutrition. Use arrays of two-letter uppercase country codes. A variable origin or multiple countries gets a separate filter. Supply declarationSource for organic or claims. Claims are G, L, M and V. Missing claims satisfy no positive filter.
- Nutrition uses basis g or ml per 100 units and state asSold or prepared. Optional values are kcal, kJ, protein, carbohydrate, sugars, fat, saturates, fibre and salt. Nutrient masses use grams. Only asSold values with a matching net unit contribute to the subtotal.
- Optional prices contains one observation per store. Supply store, currency EUR, positive integer cents and observed in UTC. Optional unitCents requires basis kg, l or kpl. Optional available false disables offers. Campaigns require from, until and terms, including any membership or multi-buy requirements. Times use UTC ISO 8601 with seconds and Z. The end is exclusive. A sale must be in date and observed within 48 hours.

## Wire format and limits

A v2 file is a JSON object in a streaming layout. The first line starts with `{"version":2,` and ends with `,"products":[`. Its header includes snapshot, source, scope, date, count, mode (full or delta) and base for deltas. Product objects occupy one line each with a leading comma after the first. The last line has the form `],"sha256":"…"}`. Hash the header and product lines including LF after each. Do not reformat after creation.

The v2 reader caps input at 2 GiB, 1 million records and 512 KiB per line. These are safety ceilings. Available space and performance vary. Allow space for the source, database, temporary indices and rollback journal. Android stages the selected file privately. Keep the app open during a transfer. If validation or import fails, SQLite rolls back the transaction. Reopen search after updating. Run the synthetic Windows benchmark by including `[scale]` in a CI commit message. Run `./guard.ps1` against the staged files before committing.

# Ostoslista

[Open Ostoslista](https://n1ghtime.github.io/Ostoslista/) in a browser. Create Finnish shopping lists, recognise a handwritten list locally, import recipes, plan meals and prepare a reviewed transfer to S-kaupat. A separate service supports optional shared lists.

The browser is the only supported app. The public starter contains 43 products. Import a private catalogue and your own dictionary in **Asetukset**. Keep photos, product files, purchase history, dictionaries and backups outside the checkout.

- [Browser guide, offline use, development and release checks](BROWSER.md)
- [Private catalogue format and conversion](CATALOGUE.md)

The browser source lives in `companion/`. Build with `node tools/vendor.mjs`, `python ocr/assets.py` and `node tools/build.mjs`. Start the local site with `node tools/server.mjs`. Use `node --test tools/browser.test.mjs` for the unit suite.

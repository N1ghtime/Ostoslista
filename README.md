# Ostoslista

Finnish grocery list editor for Windows and Android. Create a list with the plus icon, rename it with the pencil, and switch between lists using the history icon. Changes are saved in SQLite under the app support directory.

Attach a reference photo with **Valitse kuva** or take one on Android with **Ota kuva**. Tap the image to zoom. This version uses manual entry. Handwriting recognition is planned.

Choose one of five known products or enter a free-text item. Repeat a product to increase its piece count. Under **Siirry S-kauppaan**, review the items, then copy the link or open it. Only matched products transfer. Free-text items remain visible for manual shopping. Bananas are sold by piece in this example. Check availability and quantities before adding to the basket.

Data stays on the device until you share a link or open it in S-kaupat. Anyone with a link can see its product selection. The app does not place orders or handle account credentials.

See [development notes](DEVELOPMENT.md) and [the transfer experiment](browser-transfer.md).

## Offline recognition on Windows x64

Extract the complete Actions archive together. Choose **Valitse kuva** or
**Tunnista tuotteet** for an existing photo. Review the original text,
edit the suggested name and piece count (default 1), and check the rows
to keep. **Valitse kauppatuote** explicitly links a row to a supported
pack. Other rows stay as local notes. Closing review discards edits,
but the attached photo remains in the list. Repeating an import adds
the selected quantities again.

The Windows job runs ocr/package.ps1 after dependency setup. It builds
an isolated Python 3.12 runtime, runs a generated blank and printed
sample through the engine, then exercises the review UI with that sample.
To add OCR to a local Windows build, run the script with -Destination
pointing to the directory containing the application executable.
Building requires Internet access. Recognition reads the image over stdin
and returns JSON locally. Android currently supports manual entry only.

The detector comes from [RapidOCR](https://github.com/RapidAI/RapidOCR)
and recognition uses [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR)
Latin PP-OCRv5 via [ONNX conversion](https://huggingface.co/ogkalu/ppocr-v5-onnx).
The dictionary and heuristics are intended for short Finnish grocery
lines. Headings, clipping, detached digits, units and similar spellings
can cause errors. Only the first 150 detected regions are processed.

### Local spelling corrections

Edit a suggested name and tick **Muista kirjoitusasu** before confirming
the list. Only checked, unlinked edits are learned. Closing the review
discards pending corrections. The SQLite dictionary matches the raw OCR
text ignoring case, extra spaces, leading bullets and trailing quantities.
A remembered spelling is marked **Muistettu korjaus** and keeps the new
scan's count. A different OCR error may need a separate correction.
Edit and remember again to replace it, or remove it in **Asetukset**.
This does not assign a shop product, change old lists or train a model.

"""Read one photograph from stdin. Return review candidates as UTF-8 JSON."""
import json
import re
import sys
from pathlib import Path
from difflib import SequenceMatcher

import cv2 as cv
import numpy as np
import onnxruntime as ort
from rapidocr_onnxruntime import RapidOCR

ROOT = Path(__file__).resolve().parent
WORDS = (ROOT / 'words.txt').read_text('utf8').split()
CHARS = [''] + (ROOT / 'ppocrv5_latin_dict.txt').read_text('utf8').splitlines() + [' ']
OPTIONS = ort.SessionOptions()
OPTIONS.intra_op_num_threads = 3
MODEL = ort.InferenceSession(str(ROOT / 'latin_PP-OCRv5_rec_mobile_infer.onnx'),
                             OPTIONS, providers=['CPUExecutionProvider'])


def recognize(image):
    h, w = image.shape[:2]
    width = max(1, min(2048, round(w * 48 / h)))
    tensor = np.zeros((1, 3, 48, max(320, width)), np.float32)
    tensor[0, :, :, :width] = cv.resize(image, (width, 48)).transpose(2, 0, 1) / 127.5 - 1
    tokens = MODEL.run(None, {'x': tensor})[0][0].argmax(1)
    return ''.join(CHARS[t] for i, t in enumerate(tokens)
                   if t and (not i or t != tokens[i-1])).strip()


def views(image):
    blue, _, red = cv.split(image.astype(np.float32))
    gray = cv.cvtColor(image, cv.COLOR_BGR2GRAY).astype(np.float32)
    level = cv.GaussianBlur(gray, (0, 0), 15)
    ink = np.maximum((level - gray - 17) * 4, (blue - red - 14) * 6)
    clean = cv.cvtColor((255 - np.clip(ink, 0, 255)).astype('uint8'), cv.COLOR_GRAY2BGR)
    return [recognize(image), recognize(clean)]


def key(text):
    return re.sub('[^a-zäöå]', '', text.lower())


def amount(text):
    match = re.search(r'(\d+) *[xX×]?$', text.strip())
    return int(match[1]) if match and len(match[1]) <= 3 else None


def scan(image):
    scale = min(1, 3669 / max(image.shape[:2]))
    if scale < 1:
        image = cv.resize(image, None, fx=scale, fy=scale)
    detector = RapidOCR(intra_op_num_threads=3, inter_op_num_threads=1, max_side_len=3000)
    boxes, _ = detector(image, use_rec=False, use_cls=False)
    rows = []
    for box in list(boxes or [])[:150]:
        x, y, w, h = cv.boundingRect(np.array(box, dtype=np.float32))
        texts = views(image[max(y-4, 0):y+h+4, max(x-4, 0):x+w+4])
        rows.append((x, y, w, h, texts))

    headers = {'MAITO', 'HEVI', 'LIHA', 'TEOLLINEN', 'LAPSET', 'PAKASTE',
               'RUOAT', 'RYHMÄT', 'ATERIAT', 'PAKASTEET', 'KUIVAT', 'JUOMAT', 'KALA JA LIHA', 'MUUT'}
    # Reverse-side print tends to disappear in the enhanced view.
    # Compare against this page's contrast to retain faint pages.
    def contrast(row):
        x, y, w, h, _ = row
        gray = cv.cvtColor(image[y:y+h, x:x+w], cv.COLOR_BGR2GRAY)
        return np.median(gray) - np.percentile(gray, 3)

    if rows:
        contrasts = list(map(contrast, rows))
        threshold = np.median(contrasts) * .55
        rows = [row for row, value in zip(rows, contrasts)
                if value >= threshold or row[4][1]]
    titles = [y for _, y, _, _, texts in rows if headers.intersection(texts)]
    # Multiple headings locate the list below unrelated background print.
    top = min(titles) if len(titles) >= 2 else 0
    consumed = set()
    for x, y, w, h, texts in rows:
        if y + h < top or (x, y) in consumed or headers.intersection(texts):
            continue
        if (len(titles) >= 2 and any(abs(y-t) < h*.55 for t in titles)
                and any(s.isupper() and max(SequenceMatcher(None, s, title).ratio()
                                            for title in headers) >= .55 for s in texts)):
            continue
        # A hyphen can split a short prefix from the rest of a compound.
        if key(texts[0]) == 'wc':
            for a, b, c, d, suffix in rows:
                if 0 <= a-x-w < h/2 and abs(b-y) < h/2 and len(key(suffix[0])) >= 2:
                    consumed.add((a, b))
                    w = a+c-x
                    h = max(y+h, b+d) - min(y, b)
                    y = min(y, b)
                    texts = views(image[max(0, y-4):y+h+4, max(0, x-4):x+w+4])
                    break
        raw = next((s for s in texts if len(key(s)) >= 2), '')
        if not raw or raw.strip('• .') in headers:
            continue
        right = sorted((a, other[0]) for a, b, _, d, other in rows
                       if a > x+w and abs(b+d/2-y-h/2) < .6*h)
        end = min([x+w+round(1.45*h)] + [a-6 for a, s in right if len(key(s)) > 1])
        variants = texts + views(image[y:y+h, max(0, x-3):end])
        count = next((amount(s) for s in variants if amount(s) is not None), None)
        if count is None and right and right[0][0]-x-w < 1.6*h and re.fullmatch(r'\d+[xX]?', right[0][1]):
            count = amount(right[0][1])
        scores = sorted((max(SequenceMatcher(None, key(word), key(s)).ratio()
                             for s in variants), word) for word in WORDS)
        best, word = scores[-1]
        confident = best >= .70 and best - scores[-2][0] >= .05
        # Repeated letters and diacritics often disappear in small crops.
        if not confident and len(key(raw)) >= 4:
            def folded(s):
                return re.sub(r'(.)\1+', r'\1', key(s).translate(str.maketrans('äöå', 'aoa')))
            matches = [w for w in WORDS if folded(w) == folded(raw)]
            if len(matches) == 1:
                word, confident = matches[0], True
        if not confident:
            word = re.sub(r'\d+ *[xX×]?$', '', raw).strip('• .-')
        if word:
            yield dict(raw=raw, variants=variants, name='konetiskitabletit' if word == 'konetiskitbl' else word,
                       count=1 if count is None else count,
                       selected=confident and (word != "maito" or raw.islower() or count is not None) and x+w < image.shape[1]-2)


if __name__ == '__main__':
    photo = cv.imdecode(np.frombuffer(sys.stdin.buffer.read(), np.uint8), cv.IMREAD_COLOR)
    print(json.dumps(list(scan(photo))))

#!/usr/bin/env python3
"""Stage pinned offline recognition assets. Never download models on a phone."""
import hashlib
from pathlib import Path
import shutil
import tempfile
import urllib.request
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
assets = root / 'android/app/src/main/assets/recognition'
assets.mkdir(parents=True, exist_ok=True)
latin = 'https://huggingface.co/ogkalu/ppocr-v5-onnx/resolve/main/'
wheel = ('https://files.pythonhosted.org/packages/ba/12/1e5497183bdbe782dbb91bad1d0d2297dba4d2831b2652657f7517bfc6df/'
         'rapidocr_onnxruntime-1.4.4-py3-none-any.whl')


def verify(file, digest):
    if hashlib.sha256(file.read_bytes()).hexdigest() != digest:
        raise ValueError(f'Checksum mismatch for {file.name}')


def fetch(url, target, digest):
    for attempt in range(3):
        try:
            urllib.request.urlretrieve(url, target)
            verify(target, digest)
            return
        except OSError:
            if attempt == 2:
                raise


with tempfile.TemporaryDirectory() as tmp:
    archive = Path(tmp) / 'rapidocr.whl'
    fetch(wheel, archive, '971d7d5f223a7a808662229df1ef69893809d8457d834e6373d3854bc1782cbf')
    with ZipFile(archive) as source:
        detector = next(n for n in source.namelist() if n.endswith('/ch_PP-OCRv4_det_infer.onnx'))
        (assets / 'detect.onnx').write_bytes(source.read(detector))
    verify(assets / 'detect.onnx', 'd2a7720d45a54257208b1e13e36a8479894cb74155a5efe29462512d42f49da9')
fetch(latin + 'latin_PP-OCRv5_rec_mobile_infer.onnx', assets / 'latin.onnx',
      'b20bd37c168a570f583afbc8cd7925603890efbcdc000a59e22c269d160b5f5a')
fetch(latin + 'ppocrv5_latin_dict.txt', assets / 'chars.txt',
      '3c0a8a79b612653c25f765271714f71281e4e955962c153e272b7b8c1d2b13ff')
shutil.copyfile(root / 'ocr/words.txt', assets / 'words.txt')

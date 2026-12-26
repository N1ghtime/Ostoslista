"""Build a private v2 JSON file from normalized UTF-8 product records. No network."""
import argparse
import collections
import datetime
import hashlib
import json
import pathlib
import re
import sqlite3
import tempfile


def encode(data):
    return json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def pack(args):
    counts = collections.Counter()
    if args.output.exists() or args.source_file.resolve() == args.output.resolve():
        raise ValueError("Choose a new output file")
    with tempfile.TemporaryDirectory(dir=args.output.parent) as temp:
        staging = pathlib.Path(temp)
        db = sqlite3.connect(staging / "stage.db")
        try:
            db.execute("CREATE TABLE ids(id TEXT PRIMARY KEY)")
            db.execute("CREATE TABLE photos(hash TEXT PRIMARY KEY)")
            with args.source_file.open("r", encoding="utf-8-sig") as src, (staging / "rows").open("wb") as spool:
                for line in src:
                    counts["source"] += 1
                    try:
                        item = json.loads(line)
                        if not isinstance(item, dict):
                            raise ValueError()
                        key = item.get("sokId")
                        if not isinstance(key, str) or not re.fullmatch(r"[0-9]{1,18}", key):
                            counts["excluded_missing_id"] += 1
                            continue
                        if not all(isinstance(item.get(k), str) and item[k].strip() for k in ("name", "pack")):
                            raise ValueError()
                        db.execute("INSERT INTO ids VALUES (?)", [key])
                        if "picture" in item:
                            raise ValueError()
                        if "imageRef" in item:
                            uri = item["imageRef"]
                            if not uri.startswith(("data:image/png;base64,", "data:image/jpeg;base64,",
                                                   "data:image/webp;base64,")) or len(uri) > 131072:
                                raise ValueError()
                            digest = hashlib.sha256(uri.encode()).hexdigest()
                            item["picture"] = digest
                            counts["pictured"] += 1
                            if db.execute("INSERT OR IGNORE INTO photos VALUES (?)", [digest]).rowcount == 0:
                                del item["imageRef"]
                        meta = item.get("details", {})
                        if not isinstance(meta, dict):
                            raise ValueError()
                        for k in ("origins", "nutrition", "claims", "net"):
                            counts[k] += int(bool(meta.get(k)))
                        counts["priced"] += int(bool(item.get("prices")))
                        counts["inactive"] += int(item.get("active") is False)
                        counts["unsupported_unit"] += int(item.get("unit", "KPL") != "KPL")
                        data = (("," if counts["packed"] else "") + encode(item) + "\n").encode()
                        if len(data) > 524288:
                            raise ValueError()
                        spool.write(data)
                        counts["packed"] += 1
                    except (ValueError, sqlite3.IntegrityError, AttributeError, TypeError):
                        counts["rejected"] += 1
            print(encode(dict(counts)))
            if (not counts["packed"] or counts["rejected"] or counts["packed"] > 1000000 or
                    (counts["excluded_missing_id"] and not args.allow_missing_ids) or
                    (args.expected is not None and counts["source"] != args.expected)):
                raise ValueError("Check coverage, duplicates, expected count and excluded rows")
            header = dict(version=2, snapshot=args.snapshot, source=args.source, scope=args.scope,
                          date=datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z"),
                          count=counts["packed"], mode="delta" if args.base else "full")
            if args.base:
                header["base"] = args.base
            first = (encode(header)[:-1] + ',"products":[\n').encode()
            if len(first) + (staging / "rows").stat().st_size + 96 > 2**31:
                raise ValueError("File exceeds the 2 GiB limit")
            checksum = hashlib.sha256(first)
            with (staging / "rows").open("rb") as src, args.output.open("xb") as dest:
                dest.write(first)
                while block := src.read(65536):
                    dest.write(block)
                    checksum.update(block)
                dest.write(('],"sha256":"' + checksum.hexdigest() + '"}\n').encode())
        finally:
            db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source_file", type=pathlib.Path)
    parser.add_argument("output", type=pathlib.Path)
    for field in ("source", "scope", "snapshot"):
        parser.add_argument("--" + field, required=True)
    parser.add_argument("--base")
    parser.add_argument("--expected", type=int)
    parser.add_argument("--allow-missing-ids", action="store_true")
    pack(parser.parse_args())

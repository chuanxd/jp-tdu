"""Compare the four bundled law revisions against e-Gov without changing lesson data."""
import argparse
import concurrent.futures
import datetime
import json
from pathlib import Path
import sys
from urllib.parse import urlencode
from urllib.request import urlopen

def check(entry, day):
    query = urlencode({"asof": day.isoformat(), "elm": "LawTitle", "response_format": "json"})
    url = "https://laws.e-gov.go.jp/api/2/law_data/" + entry["id"] + "?" + query
    with urlopen(url, timeout=45) as response:
        data = json.load(response)
    if data["law_info"]["law_id"] != entry["id"]:
        raise ValueError("法令識別碼不符")
    revision = data["revision_info"]["law_revision_id"]
    changed = revision != entry["revision"]
    return {"法規": entry["title"], "教材版本": entry["revision"], "查核版本": revision,
            "需複審": changed, "來源": url}

def main():
    parser = argparse.ArgumentParser(description="依基準日核對 e-Gov 版次。回傳碼 0 相同，1 有修訂，2 查核失敗。")
    parser.add_argument("--date", type=datetime.date.fromisoformat, default=datetime.date.today())
    args = parser.parse_args()
    source = (Path(__file__).resolve().parent.parent / "public" / "data" / "rules.js").read_text(encoding="utf-8")
    start = source.index("const LAW_SOURCES = ") + len("const LAW_SOURCES = ")
    entries, _ = json.JSONDecoder().raw_decode(source[start:])
    rows = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        pending = [(entry, pool.submit(check, entry, args.date)) for entry in entries]
        for entry, job in pending:
            try:
                rows.append(job.result())
            except (ValueError, OSError, KeyError) as error:
                rows.append({"法規": entry["title"], "錯誤": str(error)})
    print(json.dumps({"基準日": args.date.isoformat(), "紀錄": rows}, ensure_ascii=False, indent=2))
    return 2 if any("錯誤" in r for r in rows) else int(any(r["需複審"] for r in rows))

if __name__ == "__main__":
    sys.exit(main())

"""Export e-Gov supplementary provisions and attachments for the bundled revisions."""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
from urllib.request import urlopen
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "public" / "data"
LAW_API = "https://laws.e-gov.go.jp/api/2/law_data/"

def text(node):
    if node is None or node.tag == "Rt":
        return ""
    if node.tag == "Table":
        return "\n".join(text(child) for child in node)
    if node.tag == "TableRow":
        return " ｜ ".join(text(child) for child in node)
    return (node.text or "").strip() + "".join(text(child)+(child.tail or "").strip() for child in node)

def content(node, ignore=()):
    return "\n".join(filter(None, (text(child) for child in node if child.tag not in ignore)))

def fetch(source):
    url = LAW_API + source["revision"] + "?response_format=json&law_full_text_format=xml"
    with urlopen(url, timeout=90) as response:
        return json.load(response)

def extract(source, data):
    if data["revision_info"]["law_revision_id"] != source["revision"]:
        raise ValueError("Unexpected revision for " + source["id"])
    body = ET.fromstring(base64.b64decode(data["law_full_text"])).find("LawBody")
    records = []
    for index, provision in enumerate(body.findall("SupplProvision"), 1):
        amendment = provision.get("AmendLawNum", "")
        title = "附則" + ("（" + amendment + "）" if amendment else "")
        if provision.get("Extract") == "true":
            title += " 抄"
        paragraphs = []
        for child in provision:
            if child.tag == "Article":
                for p in child.findall("Paragraph"):
                    caption = text(child.find("ArticleCaption"))
                    label = text(child.find("ArticleTitle"))
                    paragraphs.append([child.get("Num","")+"/"+p.get("Num",""),caption+label,content(p,("ParagraphNum",))])
            elif child.tag == "Paragraph":
                paragraphs.append([child.get("Num",""),text(child.find("ParagraphNum")),content(child,("ParagraphNum",))])
            elif child.tag != "SupplProvisionLabel":
                paragraphs.append([f"other-{len(paragraphs)+1}",child.tag,text(child)])
        if paragraphs:
            records.append({"law":source["id"],"id":f"S{index}","kind":"附則","title":title,"parts":paragraphs})
    for index, appendix in enumerate((x for x in body if x.tag.startswith("Appdx")), 1):
        title_node = next((x for x in appendix if x.tag.endswith("Title")), None)
        title = text(title_node) or appendix.tag
        relation = text(appendix.find("RelatedArticleNum"))
        records.append({"law":source["id"],"id":f"A{index}","kind":"附件","title":title+relation,
                        "parts":[["body","",content(appendix,(title_node.tag if title_node is not None else "", "RelatedArticleNum"))]],
                        "files":list(dict.fromkeys(x.attrib["src"] for x in appendix.findall(".//Fig") if "src" in x.attrib))})
    return records

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DATA_DIR / "national-material.js")
    args = parser.parse_args()
    start = (DATA_DIR / "rules.js").read_text(encoding="utf-8").split("const LAW_SOURCES = ", 1)[1]
    sources = json.JSONDecoder().raw_decode(start)[0]
    with ThreadPoolExecutor(max_workers=4) as pool:
        records = [item for source, document in zip(sources, pool.map(fetch, sources)) for item in extract(source, document)]
    result = "// e-Gov XML, pinned to LAW_SOURCES revision IDs.\nconst NATIONAL_MATERIAL = [\n"
    result += ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",",":")) for r in records) + "\n];\n"
    args.output.write_text(result, encoding="utf-8")
    print(f"Exported {len(records)} supplementary provisions and attachments")

if __name__ == "__main__":
    main()

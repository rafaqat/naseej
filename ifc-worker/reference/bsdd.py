"""Which IFC concepts exist in the bSDD IFC 4.3 dictionary (docs/contracts.md §7a).

Lists every class and property of the dictionary through the bSDD API (a few paged calls) and caches the
answer. A concept gets the URI the API returned for its code, never one built from a pattern.
"""

from __future__ import annotations

import json
import urllib.parse
import urllib.request
from pathlib import Path

API = "https://api.bsdd.buildingsmart.org/api/Dictionary/v1/{kind}"
DICTIONARY = "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3"
PAGE = 1000
KINDS = {"Classes": "classes", "Properties": "properties"}


def fetch_page(kind: str, offset: int) -> dict:
    query = urllib.parse.urlencode({"Uri": DICTIONARY, "Offset": offset, "Limit": PAGE})
    request = urllib.request.Request(
        f"{API.format(kind=kind)}?{query}",
        headers={"Accept": "application/json", "User-Agent": "naseej-reference"},
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.load(response)


def codes_from_pages(kind: str, pages: list[dict]) -> dict[str, str]:
    """code -> URI, from the API's own answers."""
    key = KINDS[kind]
    return {item["code"]: item["uri"] for page in pages for item in page.get(key) or () if item.get("uri")}


def dictionary_codes(kind: str, cache: Path) -> dict[str, str]:
    """Every code of one kind in the dictionary, from `cache` when an earlier build saved it."""
    path = cache / f"bsdd-ifc-4.3-{kind.lower()}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    key = KINDS[kind]
    pages = [fetch_page(kind, 0)]
    total = pages[0][f"{key}TotalCount"]
    while sum(len(p.get(key) or ()) for p in pages) < total:
        pages.append(fetch_page(kind, PAGE * len(pages)))
        if not pages[-1].get(key):
            break
    codes = codes_from_pages(kind, pages)
    if len(codes) < total:
        raise RuntimeError(f"bSDD listed {len(codes)} of {total} {key}")
    cache.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(codes, indent=0, sort_keys=True), encoding="utf-8")
    return codes

"""Add online review summaries to the catalog CSV (its optional `reviews` column).

Runs on the host (the devcontainer firewall blocks shop domains), after extract.py.
Usage: python3 -I tools/catalog-csv/reviews.py CATALOG_CSV RAW_DIR

Rewrites CATALOG_CSV in place. A row whose reviews changed gets today's `updated_at`, so
installed apps pick it up (they only replace rows with a newer date).

For every row with a product URL, reads only the aggregate a page publishes for that product:
average rating, best possible rating and the number of reviews, plus where it came from. Review
texts and reviewer names are never stored. Sources:
- schema.org `aggregateRating` (JSON-LD or microdata) on the product page
- review widgets rendered into the page: Judge.me badge, Loox, WooCommerce star rating
- the WooCommerce Store API (`average_rating`, `review_count`) for WooCommerce shops
Pages are cached in RAW_DIR/reviews (delete it to refetch); requests are throttled.
"""
import csv, datetime, gzip, hashlib, html, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

CATALOG, RAW = sys.argv[1:3]
CACHE = os.path.join(RAW, "reviews")
os.makedirs(CACHE, exist_ok=True)
UA = {"User-Agent": "CupLog-catalog/0.1 (personal, non-commercial; +https://www.hohenegger.eu/CuppaScore/)"}
DELAY = 1.5
WOO = {"kaffee-muenchen.de", "vits.coffee", "vitsderkaffee.de", "sweetspotkaffee.de", "kaffeeroesterei-viktualienmarkt.de"}
TODAY = datetime.date.today().isoformat()


def get(url):
    """The page body, cached; None for a missing page."""
    out = os.path.join(CACHE, hashlib.md5(url.encode()).hexdigest() + ".html")
    if os.path.exists(out):
        body = open(out, encoding="utf-8").read()
        return body or None
    body = ""
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                b = r.read()
            body = (gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b).decode("utf-8", "ignore")
            break
        except urllib.error.HTTPError as e:
            if e.code < 500:
                print("  ", e.code, url)
                break
        except (TimeoutError, OSError) as e:
            print("  ", e, url)
        time.sleep(DELAY * 4 * (i + 1))
    time.sleep(DELAY)
    open(out, "w", encoding="utf-8").write(body)
    return body or None


def num(s):
    try:
        return float(str(s).replace(",", "."))
    except (TypeError, ValueError):
        return None


def summary(rating, count, best=5):
    r, n, b = num(rating), num(count), num(best) or 5.0
    if r is None or n is None or n < 1 or not 0 < r <= b:
        return None
    return {"rating": round(r, 2), "best": b, "count": int(n)}


def walk(x):
    if isinstance(x, dict):
        yield x
        for v in x.values():
            yield from walk(v)
    elif isinstance(x, list):
        for v in x:
            yield from walk(v)


def from_jsonld(page):
    for m in re.finditer(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>', page, re.S | re.I):
        try:
            data = json.loads(m.group(1).strip())
        except ValueError:
            continue
        for node in walk(data):
            t = node.get("@type")
            types = t if isinstance(t, list) else [t]
            if "Product" in types or "ProductGroup" in types:
                a = node.get("aggregateRating")
                if isinstance(a, dict):
                    s = summary(a.get("ratingValue"), a.get("reviewCount") or a.get("ratingCount"), a.get("bestRating") or 5)
                    if s:
                        return s
    return None


def attr(tag, name):
    m = re.search(name + r"""\s*=\s*["']([^"']*)["']""", tag)
    return html.unescape(m.group(1)) if m else None


def from_widgets(page):
    # microdata
    rv = re.search(r'itemprop=["\']ratingValue["\'][^>]*?(?:content=["\']([\d.,]+)|>\s*([\d.,]+))', page)
    rc = re.search(r'itemprop=["\'](?:reviewCount|ratingCount)["\'][^>]*?(?:content=["\'](\d+)|>\s*(\d+))', page)
    if rv and rc:
        s = summary(rv.group(1) or rv.group(2), rc.group(1) or rc.group(2))
        if s:
            return s
    # Judge.me preview badge / widget (elements only, not the CSS selectors that mention them)
    for tag in re.findall(r"<div[^>]+class=[\"'][^\"']*jdgm-(?:prev-badge|rev-widg)\b[^>]*>", page):
        s = summary(attr(tag, "data-average-rating"), attr(tag, "data-number-of-reviews"))
        if s:
            return s
    # Loox
    for tag in re.findall(r"<div[^>]+class=[\"'][^\"']*loox-rating\b[^>]*>", page):
        s = summary(attr(tag, "data-rating"), attr(tag, "data-raters"))
        if s:
            return s
    # WooCommerce single product rating
    m = re.search(r'woocommerce-product-rating.*?<strong class="rating">([\d.,]+)</strong>.*?<span class="rating">(\d+)</span>', page, re.S)
    if m:
        return summary(m.group(1), m.group(2))
    return None


def woo_api(host, url):
    """Store API rating for a WooCommerce product URL (looked up by its slug)."""
    slug = urllib.parse.urlsplit(url).path.rstrip("/").split("/")[-1]
    body = get(f"https://{host}/wp-json/wc/store/v1/products?slug={urllib.parse.quote(slug)}")
    try:
        items = json.loads(body) if body else []
    except ValueError:
        return None
    for p in items if isinstance(items, list) else []:
        return summary(p.get("average_rating"), p.get("review_count"))
    return None


def cell(host, s):
    """`4.67/5 (3) ninefine.de`, the format core's `parseReviewCell` reads"""
    fmt = lambda x: f"{x:g}"
    return f"{fmt(s['rating'])}/{fmt(s['best'])} ({s['count']}) {host}"


with open(CATALOG, encoding="utf-8", newline="") as f:
    reader = csv.DictReader(f)
    fields, rows = list(reader.fieldnames), list(reader)
if "reviews" not in fields:
    fields.append("reviews")
found = changed = missing = 0
for i, r in enumerate(rows):
    url = r["url"]
    old = r.get("reviews") or ""
    if url:
        host = urllib.parse.urlsplit(url).netloc.removeprefix("www.")
        page = get(url)
        if page is None:
            missing += 1
            continue  # gone for now: keep what the row had
        s = from_jsonld(page) or from_widgets(page) or (woo_api(host, url) if host in WOO else None)
        r["reviews"] = cell(host, s) if s else ""
    else:
        r["reviews"] = old
    found += bool(r["reviews"])
    if r["reviews"] != old:
        changed += 1
        r["updated_at"] = max(r["updated_at"], TODAY)
        print(f"{i + 1}/{len(rows)} {r['id']}: {r['reviews'] or '(none)'}")

with open(CATALOG, "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fields, lineterminator="\r\n")
    w.writeheader()
    w.writerows(rows)
print(f"{found} of {len(rows)} coffees have reviews ({changed} changed); {missing} product pages are gone")

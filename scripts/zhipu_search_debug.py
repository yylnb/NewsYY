#!/usr/bin/env python3
"""
Debug Zhipu web_search results without going through the daily brief pipeline.

Usage:
  python scripts/zhipu_search_debug.py OpenAI
  python scripts/zhipu_search_debug.py "2026-05-13 最近24小时 今日 最新 苹果" --count 10
  python scripts/zhipu_search_debug.py "OpenAI" --no-recency --raw
  python scripts/zhipu_search_debug.py OpenAI --site openai.com/news
  python scripts/zhipu_search_debug.py 苹果 --site apple.com/newsroom --query-hint Apple
  python scripts/zhipu_search_debug.py OpenAI --site openai.com/news --dry-run
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any


API_URL = "https://open.bigmodel.cn/api/paas/v4/web_search"
BEIJING_TZ = timezone(timedelta(hours=8))


def main() -> int:
    args = parse_args()
    load_dotenv(Path(args.env))

    api_key = os.environ.get("ZHIPU_API_KEY", "").strip()
    if not api_key:
        print("Missing ZHIPU_API_KEY. Put it in .env or pass --env.", file=sys.stderr)
        return 2

    query = build_query(args.query, args.site, args.query_hint)
    if not query:
        print("Query is empty.", file=sys.stderr)
        return 2

    request_body: dict[str, Any] = {
        "search_query": query,
        "search_engine": args.engine or os.environ.get("ZHIPU_SEARCH_ENGINE", "").strip() or "search_std",
        "search_intent": args.search_intent,
        "count": args.count,
        "content_size": args.content_size,
    }
    if args.recency:
        request_body["search_recency_filter"] = args.recency

    if args.dry_run:
        print_header(request_body, [])
        return 0

    payload = request_zhipu(api_key, request_body)

    if args.raw:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 0

    items = extract_search_items(payload)
    print_header(request_body, items)

    for index, item in enumerate(items, start=1):
        print_item(index, item, fresh_hours=args.fresh_hours, show_keys=args.show_keys)

    if not items:
        print("No search_result items found in the response.")

    return 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Call Zhipu web_search and print raw-ish diagnostics.")
    parser.add_argument("query", nargs="+", help="Search query. Quote it if it contains spaces.")
    parser.add_argument("--env", default=".env", help="Path to .env file. Default: .env")
    parser.add_argument(
        "--site",
        default="",
        help="Directed site target. Supports domain or domain+path, for example openai.com/news or apple.com/newsroom",
    )
    parser.add_argument(
        "--query-hint",
        default="",
        help="Optional extra terms inserted between site:... and the query, for example 'Apple' or 'OpenAI News'",
    )
    parser.add_argument("--count", type=int, default=10, help="Result count to request. Default: 10")
    parser.add_argument("--engine", default="", help="Search engine. Default: ZHIPU_SEARCH_ENGINE or search_std")
    parser.add_argument("--recency", default="oneDay", help="search_recency_filter. Default: oneDay")
    parser.add_argument("--no-recency", action="store_const", const="", dest="recency", help="Do not send recency filter")
    parser.add_argument("--content-size", default="medium", choices=["low", "medium", "high"], help="Default: medium")
    parser.add_argument("--search-intent", action="store_true", help="Set search_intent=true. Default: false")
    parser.add_argument("--fresh-hours", type=int, default=24, help="Freshness threshold for diagnostics. Default: 24")
    parser.add_argument("--dry-run", action="store_true", help="Print request body and exit without calling the API")
    parser.add_argument("--raw", action="store_true", help="Print full JSON response and exit")
    parser.add_argument("--show-keys", action="store_true", help="Print raw keys for each result item")
    return parser.parse_args()


def build_query(query_parts: list[str], site: str, query_hint: str) -> str:
    base_query = " ".join(query_parts).strip()
    normalized_site = normalize_site_target(site)
    normalized_hint = collapse_space(query_hint)

    if not normalized_site:
        return base_query

    return " ".join(part for part in [f"site:{normalized_site}", normalized_hint, base_query] if part)


def normalize_site_target(value: str) -> str:
    raw = value.strip()
    if not raw:
        return ""

    normalized = raw.rstrip("/")
    if re.match(r"^[a-z]+://", normalized, flags=re.IGNORECASE):
        normalized = normalized.split("://", 1)[1]

    normalized = re.sub(r"^www\.", "", normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"\s+", "", normalized)

    domain = normalized.split("/", 1)[0]
    if not re.match(r"^[a-z0-9.-]+\.[a-z]{2,}$", domain, flags=re.IGNORECASE):
        raise SystemExit(f"Invalid --site target: {value}")

    return normalized


def load_dotenv(path: Path) -> None:
    if not path.exists():
        return

    for line in path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue

        key, value = stripped.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        os.environ.setdefault(key, value)


def request_zhipu(api_key: str, body: dict[str, Any]) -> dict[str, Any]:
    request = urllib.request.Request(
        API_URL,
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            text = response.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as error:
        text = error.read().decode("utf-8", errors="replace")
        print(f"HTTP {error.code}: {text}", file=sys.stderr)
        raise SystemExit(1) from error
    except urllib.error.URLError as error:
        print(f"Network error: {error}", file=sys.stderr)
        raise SystemExit(1) from error

    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        print(text, file=sys.stderr)
        raise

    if not isinstance(parsed, dict):
        raise TypeError(f"Expected JSON object, got {type(parsed).__name__}")

    return parsed


def extract_search_items(payload: dict[str, Any]) -> list[dict[str, Any]]:
    candidates = [
        payload.get("search_result"),
        get_nested(payload, ["data", "search_result"]),
        get_nested(payload, ["data", "results"]),
        payload.get("results"),
    ]

    items: list[dict[str, Any]] = []
    for candidate in candidates:
        items.extend(expand_items(candidate))

    return items


def expand_items(value: Any) -> list[dict[str, Any]]:
    if isinstance(value, list):
        expanded: list[dict[str, Any]] = []
        for item in value:
            expanded.extend(expand_items(item))
        return expanded

    if isinstance(value, dict):
        nested = []
        for key in ("search_result", "results", "items", "data"):
            nested.extend(expand_items(value.get(key)))
        return nested or [value]

    return []


def get_nested(value: dict[str, Any], path: list[str]) -> Any:
    current: Any = value
    for key in path:
        if not isinstance(current, dict):
            return None
        current = current.get(key)
    return current


def print_header(request_body: dict[str, Any], items: list[dict[str, Any]]) -> None:
    safe_body = dict(request_body)
    print("Request:")
    print(json.dumps(safe_body, ensure_ascii=False, indent=2))
    print(f"\nFound {len(items)} search_result item(s).\n")


def print_item(index: int, item: dict[str, Any], fresh_hours: int, show_keys: bool) -> None:
    title = read_first_string(item, ["title", "name"]) or "(no title)"
    url = read_first_string(item, ["url", "link"]) or "(no url)"
    source = read_first_string(item, ["site_name", "source", "media", "hostname"]) or "(no source)"
    published = read_first_string(item, ["publish_date", "published_at", "date", "time"]) or ""
    snippet = read_first_string(item, ["content", "summary", "snippet", "description"]) or ""
    freshness = describe_freshness(published, f"{title} {snippet}", fresh_hours)

    print(f"[{index}] {title}")
    print(f"    source: {source}")
    print(f"    url: {url}")
    print(f"    published: {published or '(empty)'}")
    print(f"    freshness: {freshness}")
    if snippet:
        print(f"    snippet: {collapse_space(snippet)[:500]}")
    if show_keys:
        print(f"    keys: {', '.join(sorted(item.keys()))}")
    print()


def read_first_string(item: dict[str, Any], keys: list[str]) -> str:
    for key in keys:
        value = item.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return ""


def describe_freshness(published: str, text: str, fresh_hours: int) -> str:
    now = datetime.now(BEIJING_TZ)
    parsed = parse_published_at(published, now) or extract_date_from_text(text)

    if parsed is None:
        return "undated"

    age = now - parsed
    if parsed > now + timedelta(minutes=10):
        return f"future ({parsed.isoformat()})"
    if age <= timedelta(hours=fresh_hours):
        return f"fresh ({parsed.isoformat()}, age={format_timedelta(age)})"
    return f"stale ({parsed.isoformat()}, age={format_timedelta(age)})"


def parse_published_at(value: str, now: datetime) -> datetime | None:
    normalized = value.strip()
    if not normalized:
        return None

    relative = re.match(r"^(\d+)\s*(分钟|小时|天|分|时|日)前$", normalized)
    if relative:
        amount = int(relative.group(1))
        unit = relative.group(2)
        if unit in ("分钟", "分"):
            return now - timedelta(minutes=amount)
        if unit in ("小时", "时"):
            return now - timedelta(hours=amount)
        return now - timedelta(days=amount)

    chinese = re.match(r"^(\d{4})年(\d{1,2})月(\d{1,2})日(?:\s*(\d{1,2}):(\d{2}))?", normalized)
    if chinese:
        return datetime(
            int(chinese.group(1)),
            int(chinese.group(2)),
            int(chinese.group(3)),
            int(chinese.group(4) or 0),
            int(chinese.group(5) or 0),
            tzinfo=BEIJING_TZ,
        )

    iso_date = re.match(r"^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?", normalized)
    if iso_date:
        return datetime(
            int(iso_date.group(1)),
            int(iso_date.group(2)),
            int(iso_date.group(3)),
            int(iso_date.group(4) or 0),
            int(iso_date.group(5) or 0),
            tzinfo=BEIJING_TZ,
        )

    try:
        parsed = datetime.fromisoformat(normalized.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=BEIJING_TZ)
        return parsed.astimezone(BEIJING_TZ)
    except ValueError:
        return None


def extract_date_from_text(value: str) -> datetime | None:
    chinese = re.search(r"(\d{4})年(\d{1,2})月(\d{1,2})日", value)
    if chinese:
        return datetime(int(chinese.group(1)), int(chinese.group(2)), int(chinese.group(3)), tzinfo=BEIJING_TZ)

    iso_date = re.search(r"(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", value)
    if iso_date:
        return datetime(int(iso_date.group(1)), int(iso_date.group(2)), int(iso_date.group(3)), tzinfo=BEIJING_TZ)

    return None


def collapse_space(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip()


def format_timedelta(value: timedelta) -> str:
    seconds = max(int(value.total_seconds()), 0)
    days, remainder = divmod(seconds, 86400)
    hours, remainder = divmod(remainder, 3600)
    minutes, _ = divmod(remainder, 60)
    if days:
        return f"{days}d{hours}h"
    if hours:
        return f"{hours}h{minutes}m"
    return f"{minutes}m"


if __name__ == "__main__":
    raise SystemExit(main())

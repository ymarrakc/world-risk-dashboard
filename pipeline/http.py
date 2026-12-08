"""Shared HTTP helper for every fetch module.

What it does:
- GET with a generic User-Agent, a timeout, and retries with exponential backoff
  for transient failures (connection errors, HTTP 429, HTTP 5xx).
- Fails fast on other 4xx (e.g. 401 "token required", 403 "access denied"):
  retrying those never helps, and CLAUDE.md says a blocked source must be
  reported, not worked around.
- Caches successful responses on disk under data/raw/http_cache/ so pipeline
  re-runs are fast and reproducible. Failed or unparseable responses are never cached.
- Returns a FetchResult carrying the URL and fetch time, so callers can record
  provenance (source + as_of) for every value.
"""

from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Mapping, Optional

import requests

USER_AGENT = "world-risk-dashboard/0.1 (student data pipeline)"
DEFAULT_CACHE_DIR = Path(__file__).resolve().parent.parent / "data" / "raw" / "http_cache"
RETRY_STATUSES = frozenset({429, 500, 502, 503, 504})


class FetchError(RuntimeError):
    """A request failed for good (non-retryable status, retries exhausted, or bad body)."""

    def __init__(self, url: str, message: str, status: Optional[int] = None):
        self.url = url
        self.status = status
        super().__init__(f"{message} [{url}]")


@dataclass(frozen=True)
class FetchResult:
    data: Any  # parsed JSON, or str for text fetches
    url: str  # full request URL including query string
    fetched_at: str  # ISO-8601 UTC timestamp of the original network fetch
    from_cache: bool


def cache_key(url: str, params: Optional[Mapping[str, Any]] = None, kind: str = "json",
              headers: Optional[Mapping[str, str]] = None) -> str:
    """Stable key: the same request gives the same key, whatever order the params are in."""
    payload = json.dumps(
        {
            "url": url,
            "params": sorted((str(k), str(v)) for k, v in (params or {}).items()),
            "kind": kind,
            "headers": sorted((str(k).lower(), str(v)) for k, v in (headers or {}).items()),
        },
        separators=(",", ":"),
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _fetch(
    url: str,
    params: Optional[Mapping[str, Any]],
    kind: str,
    *,
    headers: Optional[Mapping[str, str]],
    use_cache: bool,
    refresh: bool,
    cache_dir: Optional[Path],
    session: Optional[Any],
    retries: int,
    backoff: float,
    timeout: float,
    sleep: Callable[[float], None],
    curl_fallback: bool = False,
    runner: Optional[Callable[..., str]] = None,
) -> FetchResult:
    cache_dir = Path(cache_dir) if cache_dir is not None else DEFAULT_CACHE_DIR
    cache_path = cache_dir / f"{cache_key(url, params, kind, headers)}.json"

    if use_cache and not refresh and cache_path.exists():
        entry = json.loads(cache_path.read_text(encoding="utf-8"))
        return FetchResult(entry["data"], entry["url"], entry["fetched_at"], from_cache=True)

    http = session if session is not None else requests
    req_headers = {"User-Agent": USER_AGENT}
    req_headers.update(headers or {})

    last_problem = "no attempt made"
    for attempt in range(retries + 1):
        if attempt > 0:
            sleep(backoff * 2 ** (attempt - 1))
        try:
            resp = http.get(url, params=params, headers=req_headers, timeout=timeout)
        except (requests.ConnectionError, requests.Timeout) as exc:
            last_problem = f"network error: {exc}"
            continue

        if resp.status_code in RETRY_STATUSES:
            last_problem = f"HTTP {resp.status_code}"
            continue
        if resp.status_code >= 400:
            raise FetchError(
                getattr(resp, "url", url) or url,
                f"HTTP {resp.status_code} (not retried): {resp.text[:200]!r}",
                status=resp.status_code,
            )

        full_url = getattr(resp, "url", None) or url
        if kind == "json":
            try:
                data = resp.json()
            except ValueError as exc:
                raise FetchError(full_url, f"response is not valid JSON: {resp.text[:200]!r}",
                                 status=resp.status_code) from exc
        else:
            data = resp.text

        fetched_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        if use_cache:
            cache_dir.mkdir(parents=True, exist_ok=True)
            tmp = cache_path.with_suffix(".tmp")
            tmp.write_text(json.dumps({"url": full_url, "fetched_at": fetched_at, "data": data}),
                           encoding="utf-8")
            tmp.replace(cache_path)  # atomic: never leave a half-written cache file
        return FetchResult(data, full_url, fetched_at, from_cache=False)

    if curl_fallback and kind == "text" and last_problem.startswith("network error"):
        # Some servers reset TLS connections from old local OpenSSL/LibreSSL builds; curl
        # (system TLS stack) is a legitimate alternate client with the same User-Agent.
        data = (runner or _curl_get)(url, params, req_headers, timeout)
        fetched_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        if use_cache:
            cache_dir.mkdir(parents=True, exist_ok=True)
            cache_path.write_text(json.dumps({"url": url, "fetched_at": fetched_at, "data": data}),
                                  encoding="utf-8")
        return FetchResult(data, url, fetched_at, from_cache=False)

    raise FetchError(url, f"gave up after {retries + 1} attempts; last problem: {last_problem}")


def _curl_get(url: str, params: Optional[Mapping[str, Any]], headers: Mapping[str, str],
              timeout: float) -> str:
    if not shutil.which("curl"):
        raise FetchError(url, "requests failed and curl is not available")
    full = requests.Request("GET", url, params=params).prepare().url or url
    cmd = ["curl", "-sS", "-L", "--fail", "--max-time", str(int(timeout))]
    for k, v in headers.items():
        cmd += ["-H", f"{k}: {v}"]
    proc = subprocess.run(cmd + [full], capture_output=True, text=True)
    if proc.returncode != 0:
        raise FetchError(url, f"curl fallback failed: {proc.stderr.strip()[:200]}")
    return proc.stdout


def fetch_json(url: str, params: Optional[Mapping[str, Any]] = None, *,
               headers: Optional[Mapping[str, str]] = None, use_cache: bool = True,
               refresh: bool = False, cache_dir: Optional[Path] = None,
               session: Optional[Any] = None, retries: int = 3, backoff: float = 1.0,
               timeout: float = 60.0, sleep: Callable[[float], None] = time.sleep) -> FetchResult:
    """GET a URL and parse the body as JSON. See module docstring for retry/cache rules."""
    return _fetch(url, params, "json", headers=headers, use_cache=use_cache, refresh=refresh,
                  cache_dir=cache_dir, session=session, retries=retries, backoff=backoff,
                  timeout=timeout, sleep=sleep)


def fetch_text(url: str, params: Optional[Mapping[str, Any]] = None, *,
               headers: Optional[Mapping[str, str]] = None, use_cache: bool = True,
               refresh: bool = False, cache_dir: Optional[Path] = None,
               session: Optional[Any] = None, retries: int = 3, backoff: float = 1.0,
               timeout: float = 60.0, sleep: Callable[[float], None] = time.sleep,
               curl_fallback: bool = False, runner: Optional[Callable[..., str]] = None) -> FetchResult:
    """GET a URL and return the body as text (e.g. CSV). With curl_fallback=True, a page that
    fails only at the connection level is retried once with the system curl."""
    return _fetch(url, params, "text", headers=headers, use_cache=use_cache, refresh=refresh,
                  cache_dir=cache_dir, session=session, retries=retries, backoff=backoff,
                  timeout=timeout, sleep=sleep, curl_fallback=curl_fallback, runner=runner)


def download_file(url: str, dest: "Path", refresh: bool = False) -> "Path":
    """Stream a (large or binary) file to dest once; later runs reuse it. Returns the path."""
    from pathlib import Path
    import requests

    dest = Path(dest)
    if dest.exists() and not refresh:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    with requests.get(url, headers={"User-Agent": USER_AGENT}, stream=True, timeout=300) as r:
        if r.status_code >= 400:
            raise FetchError(url, f"HTTP {r.status_code}", status=r.status_code)
        tmp = dest.with_suffix(dest.suffix + ".part")
        with open(tmp, "wb") as fh:
            for chunk in r.iter_content(1 << 20):
                fh.write(chunk)
        tmp.replace(dest)
    return dest

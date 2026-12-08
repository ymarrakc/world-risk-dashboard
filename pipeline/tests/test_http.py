"""Tests for pipeline/http.py. Fully offline: a fake session stands in for the network."""

from __future__ import annotations

import json

import pytest
import requests

from pipeline.http import (
    USER_AGENT,
    FetchError,
    cache_key,
    fetch_json,
    fetch_text,
)


class FakeResponse:
    def __init__(self, status_code=200, body=None, text=None, url="https://example.test/api"):
        self.status_code = status_code
        self._body = body
        self.text = text if text is not None else (json.dumps(body) if body is not None else "")
        self.url = url

    def json(self):
        return json.loads(self.text)


class FakeSession:
    """Returns queued responses (or raises queued exceptions) in order and records each call."""

    def __init__(self, *outcomes):
        self.outcomes = list(outcomes)
        self.calls = []

    def get(self, url, params=None, headers=None, timeout=None):
        self.calls.append({"url": url, "params": params, "headers": headers, "timeout": timeout})
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


@pytest.fixture
def no_sleep():
    delays = []
    return delays, delays.append


def test_parses_json_and_sends_user_agent(tmp_path, no_sleep):
    _, sleep = no_sleep
    session = FakeSession(FakeResponse(body={"ok": 1}))
    res = fetch_json("https://example.test/api", {"a": 1}, cache_dir=tmp_path,
                     session=session, sleep=sleep)
    assert res.data == {"ok": 1}
    assert res.from_cache is False
    assert res.fetched_at.endswith("Z")
    assert session.calls[0]["headers"]["User-Agent"] == USER_AGENT
    assert session.calls[0]["params"] == {"a": 1}


def test_second_call_is_served_from_cache(tmp_path, no_sleep):
    _, sleep = no_sleep
    session = FakeSession(FakeResponse(body=[1, 2, 3]))
    first = fetch_json("https://example.test/api", cache_dir=tmp_path, session=session, sleep=sleep)
    second = fetch_json("https://example.test/api", cache_dir=tmp_path, session=session, sleep=sleep)
    assert len(session.calls) == 1  # network hit only once
    assert second.from_cache is True
    assert second.data == first.data
    assert second.fetched_at == first.fetched_at  # provenance keeps the original fetch time


def test_refresh_bypasses_cache(tmp_path, no_sleep):
    _, sleep = no_sleep
    session = FakeSession(FakeResponse(body={"v": 1}), FakeResponse(body={"v": 2}))
    fetch_json("https://example.test/api", cache_dir=tmp_path, session=session, sleep=sleep)
    res = fetch_json("https://example.test/api", cache_dir=tmp_path, session=session,
                     sleep=sleep, refresh=True)
    assert res.data == {"v": 2}
    assert res.from_cache is False
    assert len(session.calls) == 2


def test_use_cache_false_writes_nothing(tmp_path, no_sleep):
    _, sleep = no_sleep
    session = FakeSession(FakeResponse(body={}))
    fetch_json("https://example.test/api", cache_dir=tmp_path, session=session, sleep=sleep,
               use_cache=False)
    assert list(tmp_path.iterdir()) == []


def test_cache_key_ignores_param_order_but_not_values():
    a = cache_key("https://x.test", {"a": 1, "b": 2})
    b = cache_key("https://x.test", {"b": 2, "a": 1})
    c = cache_key("https://x.test", {"a": 1, "b": 3})
    assert a == b
    assert a != c
    assert cache_key("https://x.test", kind="json") != cache_key("https://x.test", kind="text")
    assert cache_key("https://x.test", headers={"Accept": "a"}) != cache_key("https://x.test")


def test_retries_5xx_with_exponential_backoff_then_succeeds(tmp_path, no_sleep):
    delays, sleep = no_sleep
    session = FakeSession(FakeResponse(503, text="busy"), FakeResponse(429, text="slow down"),
                          FakeResponse(body={"ok": True}))
    res = fetch_json("https://example.test/api", cache_dir=tmp_path, session=session,
                     sleep=sleep, backoff=0.5)
    assert res.data == {"ok": True}
    assert len(session.calls) == 3
    assert delays == [0.5, 1.0]


def test_retries_connection_errors(tmp_path, no_sleep):
    _, sleep = no_sleep
    session = FakeSession(requests.ConnectionError("reset"), requests.Timeout("slow"),
                          FakeResponse(body={"ok": True}))
    res = fetch_json("https://example.test/api", cache_dir=tmp_path, session=session, sleep=sleep)
    assert res.data == {"ok": True}


@pytest.mark.parametrize("status", [401, 403, 404])
def test_client_errors_fail_fast_and_are_not_cached(tmp_path, no_sleep, status):
    # e.g. UCDP 401 "token required", IMF DataMapper 403 "Access Denied": report, don't retry.
    _, sleep = no_sleep
    session = FakeSession(FakeResponse(status, text="Access Denied"))
    with pytest.raises(FetchError) as exc:
        fetch_json("https://example.test/api", cache_dir=tmp_path, session=session, sleep=sleep)
    assert exc.value.status == status
    assert "Access Denied" in str(exc.value)
    assert len(session.calls) == 1
    assert list(tmp_path.iterdir()) == []


def test_gives_up_after_retries_exhausted(tmp_path, no_sleep):
    delays, sleep = no_sleep
    session = FakeSession(*[FakeResponse(500, text="err")] * 3)
    with pytest.raises(FetchError, match="gave up after 3 attempts"):
        fetch_json("https://example.test/api", cache_dir=tmp_path, session=session,
                   sleep=sleep, retries=2)
    assert len(session.calls) == 3
    assert list(tmp_path.iterdir()) == []


def test_invalid_json_raises_and_is_not_cached(tmp_path, no_sleep):
    # e.g. an HTML error page served with HTTP 200
    _, sleep = no_sleep
    session = FakeSession(FakeResponse(200, text="<HTML>Access Denied</HTML>"))
    with pytest.raises(FetchError, match="not valid JSON"):
        fetch_json("https://example.test/api", cache_dir=tmp_path, session=session, sleep=sleep)
    assert list(tmp_path.iterdir()) == []


def test_fetch_text_returns_raw_body(tmp_path, no_sleep):
    _, sleep = no_sleep
    csv = "entity,code,year\nBrazil,BRA,2025\n"
    session = FakeSession(FakeResponse(text=csv))
    res = fetch_text("https://example.test/data.csv", cache_dir=tmp_path, session=session,
                     sleep=sleep)
    assert res.data == csv
    again = fetch_text("https://example.test/data.csv", cache_dir=tmp_path, session=session,
                       sleep=sleep)
    assert again.from_cache and again.data == csv


def test_result_url_is_the_resolved_request_url(tmp_path, no_sleep):
    _, sleep = no_sleep
    full = "https://example.test/api?a=1&format=json"
    session = FakeSession(FakeResponse(body={}, url=full))
    res = fetch_json("https://example.test/api", {"a": 1, "format": "json"}, cache_dir=tmp_path,
                     session=session, sleep=sleep)
    assert res.url == full


def test_curl_fallback_only_after_network_failures(tmp_path, no_sleep):
    _, sleep = no_sleep
    calls = []

    def runner(url, params, headers, timeout):
        calls.append((url, headers["User-Agent"]))
        return "<html>ok</html>"

    session = FakeSession(requests.ConnectionError("reset"), requests.ConnectionError("reset"))
    res = fetch_text("https://example.test/p", cache_dir=tmp_path, session=session, sleep=sleep,
                     retries=1, curl_fallback=True, runner=runner)
    assert res.data == "<html>ok</html>"
    assert calls == [("https://example.test/p", USER_AGENT)]  # same honest User-Agent

    # an HTTP error (e.g. 403) is a refusal, not a network failure: no fallback, fail loudly
    session = FakeSession(FakeResponse(403, text="denied"))
    with pytest.raises(FetchError):
        fetch_text("https://example.test/q", cache_dir=tmp_path, session=session, sleep=sleep,
                   curl_fallback=True, runner=runner)
    assert len(calls) == 1

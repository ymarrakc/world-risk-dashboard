# World Risk Dashboard

An interactive 3D globe for country risk and geopolitics: macro data, governance, conflicts, sanctions, trade disputes and alliances, combined into a transparent, adjustable risk score.

> Final project for CSCI-B 490 (Agentic Programming), Indiana University, Fall 2026.

**Live site:** _coming soon_ · **Demo:** _coming soon_

![tests](../../actions/workflows/tests.yml/badge.svg)

## What it does
_TODO_

## How the risk score works
See [METHODOLOGY.md](METHODOLOGY.md).

## Validation
See [VALIDATION.md](VALIDATION.md).

## Data sources
See [DATA_SOURCES.md](DATA_SOURCES.md).

## Running it locally
```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m pipeline.build     # fetch + process data
pytest                       # run the validation suite
cd web && npm install && npm run dev
```

## How coding agents were used
See [AGENT_LOG.md](AGENT_LOG.md).

## Limitations
_TODO_

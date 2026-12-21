# Contagion exposure matrices (information only, never part of the risk score)

These files feed the **Contagion** sub-mode of the Networks view: a stylized exposure model, not a forecast. It uses
2024 trade shares and ignores prices, stocks, rerouting and substitution. Nothing here enters the risk score, its
pillars, its weights or the Disruption ("what if") math.

**Source.** CEPII BACI (HS 2022, version 202601), from UN Comtrade, year 2024; license Etalab Open Licence 2.0. Values in
US$, not tonnes, matching the Networks view. Networks: Trade (all goods) and six commodities (crude oil, natural gas,
coal, wheat, soybeans, maize; same HS codes as the Networks view). Not energy (mixes fuels), sanctions or alliances (not
dependence).

**Import side (`W_<network>_import.json`, the default).** Row i, column j = the share of what country i buys in this
network that comes from country j: imports of i from j divided by i's total imports from *all* partners. If j cannot
supply, this is the share of i's supply that is at stake. The total includes partners that are not nodes (Hong Kong
SAR, Taiwan, territories), so each row sums to at most 1 without rescaling.

**Export side (`W_<network>_export.json`, sensitivity sweep only).** Row i, column j = the share of what country i sells
that goes to j: exports of i to j divided by i's total exports to all partners (a demand-side channel).

**What a row looks like.** `rows["EGY"] = [[j_index, w], ...]`, with `j_index` into `nodes`. Countries with no flows in
the network have no row and are listed in `no_data` ("no data in this network", never "zero impact").

**Dropped entries.** Weights below 1e-6 are dropped and the others are rounded down to 6 decimals (so rows never sum above 1); `dropped_entries` and `dropped_max_row_weight` (the largest total
dropped from any one row) are recorded in each file and in `index.json`.

Built by `python -m pipeline.contagion`.

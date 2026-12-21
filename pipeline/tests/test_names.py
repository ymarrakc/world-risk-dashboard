"""B6: display names are the UN M49 English names, with a source; Naoero keeps its UN name and its former name."""

import json

from pipeline.config import OUTPUT_DIR
from pipeline.countries import CURATED_DIR, display_names, former_names, load_un_members
from pipeline.names_patch import renames

M49 = json.loads((CURATED_DIR / "m49_names.json").read_text(encoding="utf-8"))
DOC = json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))


def test_m49_list_covers_all_193_members_and_has_a_source():
    page = json.loads((CURATED_DIR / "un_members.json").read_text(encoding="utf-8"))["members"]
    assert {m["iso3"] for m in page} == set(M49["names"]) and len(M49["names"]) == 193
    assert M49["source"].startswith("https://unstats.un.org/") and M49["as_of"]


def test_built_names_are_the_m49_names():
    names = display_names()
    assert load_un_members() == names
    for c in DOC["countries"]:
        assert c["name"] == names[c["iso3"]], c["iso3"]


def test_naoero_keeps_its_un_name_with_its_former_name():
    nru = next(c for c in DOC["countries"] if c["iso3"] == "NRU")
    assert nru["name"] == "Naoero" and nru["former_name"] == "Nauru" == former_names()["NRU"]
    assert M49["former_names"]["NRU"]["source"].startswith("https://")


def test_no_old_page_name_is_left_in_the_outputs():
    old = [json.dumps(o, ensure_ascii=False) for o in renames()]
    assert "\"Guinea Bissau\"" in old
    for path in OUTPUT_DIR.rglob("*.json"):
        text = path.read_text(encoding="utf-8")
        for q in old:
            assert q not in text, (path.name, q)

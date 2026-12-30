import csv

from app.import_electoral_bonds import load_purchases, load_redemptions, parse_amount, parse_disclosure_date
from app.import_fcra_bulk import determine_sector, parse_year
from app.parties import party_id_for


def test_fiscal_year_runs_april_to_march():
    assert parse_disclosure_date("12/Apr/2019") == ("2019-04-12", 2019)
    assert parse_disclosure_date("15/Mar/2020") == ("2020-03-15", 2019)
    assert parse_disclosure_date("garbage") == (None, None)


def test_indian_grouped_amounts():
    assert parse_amount("1,00,00,000") == 10_000_000
    assert parse_amount(" 10,00,000 ") == 1_000_000


def test_one_party_under_several_labels_gets_one_id():
    from app.import_myneta import _party_id
    from app.parties import PARTIES_MASTER, SAME_PARTY
    assert all(pid in PARTIES_MASTER for pid in SAME_PARTY.values())
    ids = set(PARTIES_MASTER)
    for label in ("Lok Janshakti Party(Ram Vilas)", "Lok Janshakti Party (Ram Vilas)"):
        assert _party_id(label, None, ids) == "LJPR"
    assert _party_id("Kerala Congress (M)", None, ids) == "KC(M)" != _party_id("Kerala Congress", None, ids)
    # a full name on MyNeta is never filed as a second party beside the one Raven already lists
    assert [n for pid, n in PARTIES_MASTER.items() if _party_id(n, None, ids) != pid] == []


def test_party_lookup_ignores_spacing_and_case():
    assert party_id_for("YSR  CONGRESS PARTY  (YUVAJANA SRAMIKA RYTHU CONGRESS PARTY)") == "YSRCP"
    assert party_id_for("bharatiya janata party") == "BJP"
    assert party_id_for("NOT A PARTY") is None


def test_redemptions_join_purchases_on_bond_number(tmp_path):
    purchases = tmp_path / "p.csv"
    with open(purchases, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Sr", "URN", "Journal", "Purchase", "Expiry", "Name", "Prefix", "Number", "Denom", "Branch", "Teller", "Status"])
        w.writerow([1, "u", "12/Apr/2019", "12/Apr/2019", "26/Apr/2019", "acme ltd", "TL", "11448", "10,00,000", "1", "1", "Paid"])

    redemptions = tmp_path / "r.csv"
    with open(redemptions, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Sr", "Date", "Party", "Acct", "Prefix", "Number", "Denom", "Branch", "Teller"])
        w.writerow([1, "20/Apr/2019", "BIJU JANATA DAL", "x", "TL", "11448", "10,00,000", "00800", "1"])
        w.writerow([2, "20/Apr/2019", "BIJU JANATA DAL", "x", "TL", "11448", "10,00,000", "00800", "1"])  # duplicate
        w.writerow([3, "20/Apr/2019", "BIJU JANATA DAL", "x", "OC", "1", "1,00,000", "00800", "1"])

    bought = load_purchases(str(purchases))
    encashed = load_redemptions(str(redemptions))

    assert len(encashed) == 2
    assert bought.get(encashed[0]["bond_key"]) == "ACME LTD"
    assert bought.get(encashed[1]["bond_key"]) is None  # unmatched -> UNKNOWN DONOR, never guessed


def test_fcra_year_is_fiscal_start_year():
    assert parse_year("2020-2021") == 2020
    assert parse_year("") is None


def test_sector_is_name_based_and_has_no_religion_category():
    from app.import_fcra_bulk import SECTOR_KEYWORDS
    assert "Faith-based" not in [sector for sector, _ in SECTOR_KEYWORDS]
    # A name that only signals a faith falls into the default, whichever faith it is
    for name in ("ST. MARY'S CHURCH TRUST", "SHRI RAM MANDIR SAMITI", "JAMA MASJID COMMITTEE", "GURUDWARA SEVA SOCIETY",
                 "RAMAKRISHNA MISSION ASHRAM", "ANANDA MISSION CHARITABLE TRUST"):
        assert determine_sector(name) == "Social Relief / Other", name
    # ...but what an organisation says it does still counts
    assert determine_sector("GURU NANAK MISSION HOSPITAL TRUST") == "Healthcare & Research"
    assert determine_sector("ST. XAVIER'S SCHOOL SOCIETY") == "Education"
    assert determine_sector("RURAL HEALTH SOCIETY") == "Healthcare & Research"
    assert determine_sector("AADHAR") == "Social Relief / Other"


def test_sector_keywords_match_whole_words_only():
    # Substrings of longer words must not count: PRESS in DEPRESSED, NEWS in GOODNEWS, MEDIA in MEDIAN
    for name in ("DEPRESSED PEOPLE'S WELFARE TRUST", "KARUNYA GOODNEWS CHURCH TRUST", "MEDIAN FOUNDATION",
                 "COMMISSION ON SOCIAL WELFARE", "ADMISSION AID SOCIETY", "IMPRESSION TRUST", "THEATRE OF THE OPPRESSED"):
        assert determine_sector(name) == "Social Relief / Other", name
    # Whole words, plurals and the listed inflections still match, in any case and next to punctuation
    assert determine_sector("village schools trust") == "Education"
    assert determine_sector("RURAL ENVIRONMENTAL FOUNDATION") == "Environmental Advocacy"
    assert determine_sector("ALL INDIA JOURNALISTS ASSOCIATION") == "Media & Policy"
    assert determine_sector("PRESS CLUB (REGD.)") == "Media & Policy"
    assert determine_sector("HUMAN RIGHTS LAW NETWORK") == "Human Rights Advocacy"
    assert determine_sector("") == "Social Relief / Other"
    assert determine_sector(None) == "Social Relief / Other"


def test_state_names_are_canonical():
    from app.states import canonical_state
    assert canonical_state("Jammu & Kashmir") == "Jammu and Kashmir"
    assert canonical_state("Jammu And Kashmir") == "Jammu and Kashmir"
    assert canonical_state("ORISSA") == "Odisha"
    assert canonical_state("Andaman & Nicobar") == "Andaman and Nicobar Islands"
    assert canonical_state("Pondicherry") == "Puducherry"
    assert canonical_state("DELHI (NCT)") == "Delhi"
    assert canonical_state("Chattisgarh") == "Chhattisgarh"
    assert canonical_state(None) == "Unknown"


def test_entity_resolution_merges_spellings_not_distinct_entities():
    from collections import Counter
    from app.entities import resolve
    m = resolve(Counter({
        "VEDANTA LIMITED": 380, "VEDANTA LTD": 42,
        "MEGHA ENGINEERING AND INFRASTRUCTURES LI MITED": 803,
        "MEGHA ENGINEERING & INFRASTRUCTURES LIMITED": 72,
        "B G SHIRKE CONSTRUCTION TECHNOLOGY PVT L TD": 113, "BG SHIRKE CONSTRUCTION TECHNOLOGY PVT LTD": 6,
        "WARORA CHANDRAPUR BALLARPUR TOLLRO": 3, "WARORA CHANDRAPUR BALLARPUR TOLLROA": 5,
        "KISHAN M AGARWAL": 1, "KISHAN M AGARWAL HUF": 1,
        "FUTURE GAMING AND HOTEL SERVICES PR": 1180,
        "FUTURE GAMING AND HOTEL SERVICES PRIVATE LIMITED": 93, "FUTURE GAMING AND HOTEL SERVICES PVT LTD": 64,
    }))
    # Cut off mid-"PRIVATE": still the same company
    assert m["FUTURE GAMING AND HOTEL SERVICES PR"] == m["FUTURE GAMING AND HOTEL SERVICES PVT LTD"] \
        == "FUTURE GAMING AND HOTEL SERVICES PRIVATE LIMITED"
    assert m["VEDANTA LTD"] == m["VEDANTA LIMITED"] == "VEDANTA LIMITED"
    assert m["MEGHA ENGINEERING & INFRASTRUCTURES LIMITED"] == "MEGHA ENGINEERING AND INFRASTRUCTURES LIMITED"
    assert m["BG SHIRKE CONSTRUCTION TECHNOLOGY PVT LTD"] == m["B G SHIRKE CONSTRUCTION TECHNOLOGY PVT L TD"]
    assert m["WARORA CHANDRAPUR BALLARPUR TOLLRO"] == "WARORA CHANDRAPUR BALLARPUR TOLLROA"  # truncated in source
    assert m["KISHAN M AGARWAL"] != m["KISHAN M AGARWAL HUF"]  # an HUF is a separate legal entity


def test_myneta_rupee_parsing():
    from app.import_myneta import parse_rupees
    assert parse_rupees("Rs\xa02,74,39,170 ~ 2\xa0Crore+") == 27439170
    assert parse_rupees("Nil") == 0


def test_fcra_status_list_column_detection():
    from app.import_fcra_status import extract_registration_numbers
    rows = [
        ["List of associations whose registration is cancelled"],
        ["S.No", "Name of Association", "FCRA Registration No.", "State"],
        ["1", "Some Trust", "231650112", "Delhi"],
        ["2", "Other Society", " 075900983 ", "Tamil Nadu"],
        ["", "", "", ""],
    ]
    assert extract_registration_numbers(rows) == ["231650112", "075900983"]


def test_myneta_constituency_page_marks_winner_and_defers_image_figures():
    from app.import_myneta import parse_constituency_page, election_url
    html = """<html><head><title>List of Candidates in WEST DELHI : DELHI (NCT) Lok Sabha 2024</title></head><body><table>
      <tr><th>SNo</th><th>Candidate</th><th>Party</th><th>Criminal Cases</th><th>Education</th><th>Age</th>
          <th>Total Assets</th><th>Liabilities</th></tr>
      <tr><td>3</td><td><a href=candidate.php?candidate_id=7624>Winning Person</a><b>&nbsp<font> Winner </font></td>
          <td>BJP</td><td><span><b> 1 </b></span></td><td>10th Pass</td><td>53</td>
          <td><img src=x.png></td><td><img src=y.png></td></tr>
      <tr><td>1</td><td><a href=candidate.php?candidate_id=8727>Other Person</a><b></td>
          <td>IND</td><td>0</td><td>12th Pass</td><td>63</td>
          <td>Rs&nbsp;54,42,410<br><span> ~ 54&nbsp;Lacs+</span></td><td>Rs&nbsp;17,00,000</td></tr>
    </table></body></html>"""
    constituency, region, rows = parse_constituency_page(html, election_url("LokSabha2024"), "LokSabha2024")
    assert (constituency, region) == ("West Delhi", "DELHI (NCT)")
    multi_word = html.replace("WEST DELHI : DELHI (NCT) Lok Sabha 2024", "LUCKNOW : UTTAR PRADESH Lok Sabha 2024")
    assert parse_constituency_page(multi_word, election_url("LokSabha2024"), "LokSabha2024")[:2] == ("Lucknow", "UTTAR PRADESH")
    winner, other = rows
    assert winner["is_winner"] and winner["criminal_cases"] == 1 and winner["assets"] is None
    assert not other["is_winner"] and other["assets"] == 5442410 and other["liabilities"] == 1700000
    assert winner["source_url"] == "https://myneta.info/LokSabha2024/candidate.php?candidate_id=7624"


def test_myneta_prefers_the_elections_own_candidate_link():
    from app.import_myneta import parse_summary_page, election_url
    html = """<table>
      <tr><th>Sno</th><th>Candidate</th><th>Constituency</th><th>Party</th><th>Criminal Case</th>
          <th>Education</th><th>Total Assets</th><th>Liabilities</th></tr>
      <tr><td>1</td><td><a href=/candidate.php?candidate_id=7087><a href=/Karnataka2023/candidate.php?candidate_id=7087>M.Y.Patil</a></a></td>
          <td>AFZALPUR</td><td>INC</td><td>0</td><td>Graduate</td><td>Rs 4,69,32,109 ~ 4 Crore+</td><td>Rs 0 ~</td></tr>
    </table>"""
    [row] = parse_summary_page(html, base_url=election_url("Karnataka2023"), slug="Karnataka2023")
    assert row["source_url"] == "https://myneta.info/Karnataka2023/candidate.php?candidate_id=7087"
    assert row["name"] == "M.Y.Patil" and row["constituency"] == "Afzalpur" and row["assets"] == 46932109


def test_question_mentions_are_conservative():
    from app.import_questions import distinctive_name, find_mentions
    assert distinctive_name("VEDANTA LIMITED") is None  # single word core: too ambiguous
    assert distinctive_name("MEGHA ENGINEERING AND INFRASTRUCTURES LIMITED") == "MEGHA ENGINEERING AND INFRASTRUCTURES"
    assert distinctive_name("FUTURE GAMING AND HOTEL SERVICES PR") is None  # no legal form, could be truncated
    assert distinctive_name("LAKSHMI NIWAS MITTAL") is None  # individuals are never matched
    assert distinctive_name("INDIA POWER LIMITED") is None  # generic words only
    assert distinctive_name("INFRASTRUCTURE LOGISTICS PVT LTD") is None  # an ordinary phrase in titles
    assert distinctive_name("MARUTI SUZUKI INDIA LTD") == "MARUTI SUZUKI"
    titles = {1: "Contracts awarded to Megha Engineering and Infrastructures",
              2: "Megha rainfall in Engineering colleges"}
    assert find_mentions(titles, ["MEGHA ENGINEERING AND INFRASTRUCTURES LIMITED"]) == [
        (1, "MEGHA ENGINEERING AND INFRASTRUCTURES LIMITED", "MEGHA ENGINEERING AND INFRASTRUCTURES")]


def test_api_endpoints_respond_on_an_empty_database(tmp_path):
    """Smoke test: on a brand-new database every list/stats endpoint returns 200, not a 500."""
    import os
    import subprocess
    import sys
    script = """
from fastapi.testclient import TestClient
from app.main import app
paths = ["/api/v1/health", "/api/v1/coverage", "/api/v1/parties", "/api/v1/parties/scoreboard", "/api/v1/donations", "/api/v1/donations?sort=newest",
         "/api/v1/donations?sort=oldest", "/api/v1/donations/stats", "/api/v1/candidates", "/api/v1/mp-activity",
         "/api/v1/candidates/state-summary", "/api/v1/candidates/elections", "/api/v1/ngos",
         "/api/v1/ngos/stats", "/api/v1/ngos/state-totals", "/api/v1/mp-activity/stats", "/api/v1/questions",
         "/api/v1/questions/stats", "/api/v1/questions/ministries", "/api/v1/bonds/flows", "/api/v1/seats/lok-sabha-2024", "/api/v1/asset-growth",
         "/api/v1/search?q=ab", "/api/v1/insights", "/api/v1/data-quality", "/api/v1/brief/latest", "/api/v1/sources",
         "/api/v1/live", "/api/v1/live/sources", "/api/v1/live/trending", "/api/v1/live/states",
         "/api/v1/live/rss", "/api/v1/live/rss?kind=party&ref=BJP", "/api/v1/rajya-sabha",
         "/api/v1/live/entity?kind=mla&ref=1", "/api/v1/live?kind=mla&ref=1",
         "/api/v1/live?topic=parliament", "/api/v1/live/stories?topic=parliament", "/api/v1/live/rss?topic=parliament",
         "/api/v1/parliament/latest", "/api/v1/parliament/bills", "/api/v1/rajya-sabha/questions",
         "/api/v1/rajya-sabha/questions/stats", "/api/v1/rajya-sabha/questions/ministries",
         "/api/v1/rajya-sabha/questions?lok_sabha=18"]
with TestClient(app) as client:
    bad = [(p, client.get(p).status_code) for p in paths]
    bad = [b for b in bad if b[1] != 200]
    assert not bad, bad
    assert client.get("/api/v1/donations?sort=bogus").status_code == 422
    assert client.get("/api/v1/mp-activity/stats").json()["parties"] == []
print("ok")
"""
    env = {**os.environ, "DATABASE_URL": f"sqlite:///{tmp_path / 'empty.db'}", "GROQ_API_KEY": "", "LIVE_ENABLED": "0"}
    backend = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    result = subprocess.run([sys.executable, "-c", script], cwd=backend, env=env, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr[-2000:]


def test_rate_limit_returns_429_when_enabled(tmp_path):
    import os
    import subprocess
    import sys
    script = """
from fastapi.testclient import TestClient
from app.main import app
with TestClient(app) as client:
    codes = [client.get("/api/v1/parties").status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429], codes
    assert client.get("/").status_code == 200  # non-API paths are not limited
print("ok")
"""
    env = {**os.environ, "DATABASE_URL": f"sqlite:///{tmp_path / 'rl.db'}", "RATE_LIMIT_PER_MINUTE": "3", "GROQ_API_KEY": "", "LIVE_ENABLED": "0"}
    backend = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    result = subprocess.run([sys.executable, "-c", script], cwd=backend, env=env, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr[-2000:]


def test_lok_sabha_by_elections_are_separate_elections():
    from app.import_myneta import split_region
    assert split_region("UTTAR PRADESH") == ("Uttar Pradesh", "Lok Sabha 2024", 2024)
    assert split_region("Bye Election On 13-11-2024 : Kerala") == ("Kerala", "Lok Sabha by-election 2024-11-13", 2024)


def test_cross_dataset_endpoints_on_fixture_data(tmp_path):
    """Profiles, key facts, flows and map summaries return the right values on a small fixture database."""
    import os
    import subprocess
    import sys
    script = r"""
import datetime
from fastapi.testclient import TestClient
from app.database import SessionLocal, ensure_schema
from app import models as m

ensure_schema()
db = SessionLocal()
now = datetime.datetime.utcnow()
db.add_all([
    m.Party(id="AAA", name="Alpha Party"), m.Party(id="Alpha Party", name="Alpha Party"),  # same name, two IDs
    m.Party(id="BBB", name="Beta Party"),
    m.Donor(id=1, name="ACME INDUSTRIES LIMITED", industry="Unknown"),
    m.Donor(id=2, name="UNKNOWN DONOR", industry="Unknown"),
])
for i, (donor, party, amt) in enumerate([(1, "AAA", 3e7), (1, "BBB", 1e7), (2, "AAA", 1e7)]):
    db.add(m.Donation(donor_id=donor, party_id=party, amount=amt, date="2022-04-0%d" % (i + 1), year=2022,
                      funding_type="Electoral Bond", source_name="t", source_url="t"))
base = dict(assets=5e7, liabilities=0, education="Graduate", source_name="t", source_url="t", year=2024, house="Lok Sabha")
db.add_all([
    m.Candidate(name="Asha Rao", party_id="AAA", state="Kerala", constituency="Kurnool", election="Lok Sabha 2024",
                is_winner=True, criminal_cases=2, **base),
    m.Candidate(name="Ravi Rao", party_id="BBB", state="Kerala", constituency="Kurnool", election="Lok Sabha 2024",
                is_winner=False, criminal_cases=0, **base),
    m.Candidate(name="New Member", party_id="AAA", state="Kerala", constituency="Kurnool",
                election="Lok Sabha by-election 2024-11-13", is_winner=True, criminal_cases=0, **base),
])
db.add(m.MPActivity(mp_name="New Member", constituency="Kurnoolu", party_name="Alpha Party",
                    state_represented="Kerala", attendance_pct=90.0, debates_count=1, questions_count=2,
                    bills_introduced=0, official_url="t"))
db.add(m.ParliamentQuestion(lok_sabha=18, date="2024-12-01", title="Acme Industries contracts", question_type="Unstarred",
                            ministry="Mines", representative="New Member", official_url="t", source_url="t"))
db.add(m.RajyaSabhaMember(id=77, name="Rita Rao", name_on_record="Rao, Smt. Rita", party_id="AAA", party_name="Alpha Party",
                          state="Kerala", is_minister=True, source_url="t"))
db.add(m.LiveSource(key="feed", name="A Feed", category="politics", url="t", homepage="t"))
# Collected out of order: id 3 was published first, so it lists last and is not "new" to the stream
for i, (title, mins) in enumerate([("Alpha Party wins", 5), ("Asha Rao speaks", 1), ("Old story", 120)], start=1):
    db.add(m.LiveItem(id=i, source_key="feed", url=f"https://x.in/{i}", title=title, category="politics",
                      language="en", published_at=now - datetime.timedelta(minutes=mins), fetched_at=now))
db.add_all([m.LiveMention(item_id=1, kind="party", ref="AAA", label="Alpha Party"),
            m.LiveMention(item_id=2, kind="party", ref="AAA", label="Alpha Party")])
db.commit()
mp_id = db.query(m.MPActivity.id).scalar()

with TestClient(app_module.app) as c:
    mp = c.get(f"/api/v1/mps/{mp_id}/profile").json()
    assert mp["party_id"] == "AAA", mp["party_id"]                       # duplicate party name resolved
    assert mp["affidavit"]["name_on_affidavit"] == "New Member", mp      # by-election winner, fuzzy seat name
    assert mp["questions_total"] == 1

    party = c.get("/api/v1/parties/AAA/profile").json()
    assert party["bonds"]["total"] == 4e7 and party["bonds"]["undisclosed_purchaser_amount"] == 1e7
    assert party["lok_sabha_2024"]["winners"] == 1                       # by-election not counted as 2024 win

    facts = {f["id"]: f["text"] for f in c.get("/api/v1/insights").json()}
    assert "80%" in facts["top_party"], facts["top_party"]               # 4 of 5 crore
    assert "100% of Lok Sabha MPs" in facts["mp_cases"], facts["mp_cases"]
    assert "ACME INDUSTRIES LIMITED" in facts["spread"] and "funded" not in facts["spread"], facts["spread"]

    flows = c.get("/api/v1/bonds/flows").json()
    assert {l["party_name"] for l in flows["links"]} == {"Alpha Party", "Beta Party"}
    assert all(n["name"] != "UNKNOWN DONOR" for n in flows["nodes"])

    summary = c.get("/api/v1/candidates/state-summary").json()
    assert summary["Kerala"]["candidate_count"] == 2                     # general election only

    asha = db.query(m.Candidate.id).filter(m.Candidate.name == "Asha Rao").scalar()
    prof = c.get(f"/api/v1/candidates/{asha}/profile").json()
    assert prof["party"] == "Alpha Party" and prof["is_winner"]
    assert [x["name"] for x in prof["seat_field"]] == ["Asha Rao", "Ravi Rao"]   # same election only, winner first
    assert c.get("/api/v1/candidates/999999/profile").status_code == 404

    live = c.get("/api/v1/live").json()
    assert [i["id"] for i in live["data"]] == [2, 1, 3] and live["latest_id"] == 3   # time order; stream resumes after 3
    assert [i["id"] for i in c.get("/api/v1/live?before_id=1").json()["data"]] == [3]  # paging follows the same order
    assert [i["id"] for i in c.get("/api/v1/live?kind=party&ref=AAA").json()["data"]] == [2, 1]
    rs = c.get("/api/v1/rajya-sabha?state=Kerala").json()
    assert rs["total"] == 1 and rs["data"][0]["name"] == "Rita Rao" and c.get("/api/v1/rajya-sabha/77").json()["is_minister"]
    assert party["rajya_sabha"]["members"] == 1
    board = {r["party_id"]: r for r in c.get("/api/v1/parties/scoreboard").json()}
    assert board["AAA"]["rajya_sabha"] == 1
    assert (board["AAA"]["ls_candidates_with_cases"], board["AAA"]["ls_candidates"]) == (1, 1)   # a share comes with its counts
    assert board["AAA"]["mlas_with_cases"] == 0
    assert c.get("/api/v1/search?q=rita").json()["rajya_sabha"]["total"] == 1
    rss = c.get("/api/v1/live/rss?kind=party&ref=AAA").text
    assert rss.count("<item>") == 2 and "naming Alpha Party" in rss and "https://x.in/2" in rss
    trend = c.get("/api/v1/live/trending").json()
    assert trend["trending"]["party"] == [{"ref": "AAA", "label": "Alpha Party", "headlines": 2}], trend
print("ok")
"""
    script = script.replace("from fastapi.testclient import TestClient", "from fastapi.testclient import TestClient\nimport app.main as app_module")
    env = {**os.environ, "DATABASE_URL": f"sqlite:///{tmp_path / 'fixture.db'}", "GROQ_API_KEY": "", "LIVE_ENABLED": "0"}
    backend = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    result = subprocess.run([sys.executable, "-c", script], cwd=backend, env=env, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr[-3000:]


def test_release_diff_reports_changed_new_and_removed_tables():
    from app.export_release import diff_manifests
    previous = {"files": [{"table": "donations", "rows": 10, "sha256": "a"},
                          {"table": "ngos", "rows": 5, "sha256": "b"},
                          {"table": "old", "rows": 1, "sha256": "c"}]}
    current = [{"table": "donations", "rows": 12, "sha256": "z"},
               {"table": "ngos", "rows": 5, "sha256": "b"},
               {"table": "parliament_questions", "rows": 7, "sha256": "q"}]
    changes = {c["table"]: c for c in diff_manifests(previous, current)}
    assert changes["donations"]["row_change"] == 2
    assert "ngos" not in changes                       # unchanged
    assert changes["parliament_questions"]["status"] == "new"
    assert changes["old"]["status"] == "removed"


def test_asset_comparison_parsing():
    from app.import_asset_growth import parse_amount, parse_page
    assert parse_amount("4,35,49,09,793 435\xa0Crore+") == 4354909793
    html = """<table><tr><th>Sno</th><th>Name (Party)</th><th>Total Assets in Lok Sabha 2024</th>
      <th>Total Assets in Lok Sabha 2019</th><th>Asset Increase</th><th>% Increase in Asset</th><th>Remarks</th></tr>
      <tr><td>1</td><td><a href="index.php?action=affidavitComparison&myneta_folder2=LokSabha2019&id1=5225&id2=4846">
      Dr Gaddam Ranjith Reddy (INC)</a></td><td>4,35,49,09,793 435 Crore+</td><td>1,63,46,95,131 163 Crore+</td>
      <td>2,72,02,14,662</td><td>166%</td><td>Party in last election was TRS</td></tr></table>"""
    [r] = parse_page(html)
    assert (r["myneta_id"], r["previous_myneta_id"], r["party"]) == (5225, 4846, "INC")
    assert r["name"] == "Dr Gaddam Ranjith Reddy" and r["previous_assets"] == 1634695131
    assert r["remarks"] == "Party in last election was TRS"
    from app.import_asset_growth import election_label
    assert election_label("LokSabha2019") == "Lok Sabha 2019"
    assert election_label("karnataka2018", "Karnataka") == "Karnataka 2018"


def test_member_term_name_matching_is_conservative():
    from app.import_member_terms import same_person
    assert same_person("L. S. Tejasvi Surya", "Tejasvi Surya")
    assert same_person("Dr. Shashi Tharoor", "Shashi Tharoor")
    assert same_person("Chavda Vinod Lakhamashi", "Chavda Vinod Lakhamshi")   # spelling variant
    assert not same_person("S.P.Y. Reddy", "Byreddy Shabari")   # father and daughter, same seat
    assert same_person("C. R. Patil", "Chandrakant Raghunath Patil")
    assert not same_person("K.C. Patel", "Dhaval Laxmanbhai Patel")   # predecessor, same seat
    assert not same_person("P.L. Punia", "Tanuj Punia")               # father and son
    assert not same_person("M. Selvaraj", "Selvaraj V")
    assert same_person("Andimuthu Raja", "Raja A") and same_person("P. Balram", "Balram Naik Porika")
    assert not same_person("Ananth Kumar", "Tejasvi Surya")
    # the shorter name's words must all appear in the longer one (seat and state must also match when linking)
    assert same_person("Vijay Kumar", "Vijay Kumar Hansdak")
    assert not same_person("Rahul Kumar", "Pankaj Kumar")      # a shared surname alone is not enough
    assert not same_person("A. K.", "A. K.")                  # initials only: nothing significant to compare


def test_live_parsing_and_url_cleaning():
    from app.live.poller import clean_url, parse_gdelt, parse_rss
    assert clean_url("https://Example.com/a?utm_source=x&id=5#top") == "https://example.com/a?id=5"
    assert clean_url("https://www.bbc.co.uk/hindi/articles/x?at_medium=RSS&at_campaign=rss") == "https://www.bbc.co.uk/hindi/articles/x"
    rss = b"""<rss><channel><item><title>Rahul Gandhi &amp; BJP</title><link>https://x.in/a?utm_medium=rss</link>
      <pubDate>Sat, 04 Oct 2026 10:00:00 +0530</pubDate></item><item><title></title><link>https://x.in/b</link></item></channel></rss>"""
    [item] = parse_rss(rss)
    assert item["title"] == "Rahul Gandhi & BJP" and item["url"] == "https://x.in/a"
    assert item["published_at"].hour == 4 and item["published_at"].minute == 30          # stored in UTC
    [g] = parse_gdelt({"articles": [{"title": "Lok Sabha passes bill", "url": "https://y.in/c", "seendate": "20261004T101500Z"}]})
    assert g["published_at"].minute == 15


def test_live_dates_without_timezone_are_read_as_ist():
    from app.live.poller import parse_rss
    rss = b"""<rss><channel><item><title>RBI circular</title><link>https://rbi.org.in/x</link>
      <pubDate>Fri, 02 Oct 2026 11:15:00</pubDate></item></channel></rss>"""
    [item] = parse_rss(rss)
    assert (item["published_at"].hour, item["published_at"].minute) == (5, 45)     # 11:15 IST = 05:45 UTC


def test_live_tagger_reads_indian_languages_conservatively():
    from app.live.tagger import Tagger
    t = Tagger(parties=["BJP", "INC", "AITC", "KC", "KC(M)", "CPI(M)", "CPI", "DMK", "AIADMK"],
               mps=[(1, "Narendra Modi"), (2, "Rahul Gandhi"), (3, "Rahul Kaswan")], donors=[(9, "ACME INDUSTRIES LIMITED")],
               states=["Gujarat", "Maharashtra", "Assam", "Tamil Nadu", "Kerala", "West Bengal", "Chhattisgarh"])
    tags = lambda s: {(k, r) for k, r, _ in t.tag(s)}  # noqa: E731
    # English is unchanged
    assert tags("Rahul Gandhi meets Acme Industries; BJP responds") == {("mp", "2"), ("purchaser", "9"), ("party", "BJP")}
    assert tags("Nationalist Congress Party leader quits") == set()           # not the INC
    assert tags("Kerala Congress (M) leader") == {("party", "KC(M)")}
    assert tags("Kerala Congress leader") == set()                  # which of the rival Kerala Congress parties?
    # Hindi: chandrabindu and nukta spellings compare equal
    assert tags("राहुल गाँधी ने भाजपा पर हमला बोला") == {("mp", "2"), ("party", "BJP")}
    assert tags("छत्तीसगढ़ में") == tags("छत्तीसगढ़ में") \
        == {("state", "Chhattisgarh")}
    # Marathi attaches case endings to the name
    assert tags("महाराष्ट्रात भाजपने काँग्रेसच्या नेत्यांना घेरले") == {("state", "Maharashtra"), ("party", "BJP"), ("party", "INC")}
    assert tags("गुजराती चित्रपट") == tags("ગુજરાતીઓની હોટેલ") == set()        # "Gujarati(s)" is not the state
    assert tags("असमान वितरण") == set() and tags("असम में बाढ़") == {("state", "Assam")}   # असमान = unequal
    assert tags("तृणमूल कांग्रेसने आरोप केला") == {("party", "AITC")}          # not also INC
    # Tamil: stems without the final pulli; dotted abbreviations
    assert tags("பாஜகவின் தமிழ்நாடு தலைவர்; காங்கிரஸின் பதில்") == {("party", "BJP"), ("state", "Tamil Nadu"), ("party", "INC")}
    assert tags("அ.தி.மு.க. கூட்டணி") == {("party", "AIADMK")}                 # not also DMK
    # Malayalam: atomic chillu and the older consonant + virama + ZWJ spelling
    assert tags("കോൺഗ്രസിന്റെ നിലപാട്") == tags("കോണ്‍ഗ്രസിന്റെ നിലപാട്") == {("party", "INC")}
    assert tags("സിപിഐ എം സമ്മേളനം") == {("party", "CPI(M)")} and tags("സിപിഐ നേതാവ്") == {("party", "CPI")}
    # Bengali
    assert tags("পশ্চিমবঙ্গের বিজেপির নেতা") == {("state", "West Bengal"), ("party", "BJP")}


def test_live_date_only_items_show_their_date():
    import datetime as dt
    from app.live.poller import _published, parse_rss
    rss = b"""<rss><channel><item><title>SEBI order</title><link>https://www.sebi.gov.in/x.html</link>
      <pubDate>01 Oct, 2026 +0530</pubDate></item></channel></rss>"""
    [item] = parse_rss(rss)
    assert item["date_only"] and item["published_at"] == dt.datetime(2026, 9, 30, 18, 30)   # midnight IST
    same_day = dt.datetime(2026, 10, 1, 9, 0)
    assert _published(item, same_day) == (same_day, False)                   # sorted at the time first seen
    later = dt.datetime(2026, 10, 4, 9, 0)
    assert _published(item, later) == (dt.datetime(2026, 10, 1, 18, 29, 59), False)   # end of its date


def test_live_titles_never_keep_pan_numbers_or_private_recovery_orders():
    import re
    from app.live.poller import clean_title
    from app.live.sources import BY_KEY
    assert clean_title("Release Order against A B Shah (PAN: CACPS1824G) in the matter of X") == \
        "Release Order against A B Shah in the matter of X"
    skip = re.compile(BY_KEY["sebi"].skip_titles, re.I)
    assert skip.search("Appeal No. 7073 of 2026 filed by Ramesh B")
    assert skip.search("Remittance Order dated October 01, 2026 issued under RC No. 9267 of 2026")
    assert not skip.search("Adjudication Order in the matter of SMC Global Securities Ltd")
    assert not skip.search("Corrigendum to the final order in the matter of Adani Group Companies")


def test_live_stories_group_one_story_across_outlets_but_not_shared_words():
    import datetime as dt
    from app.live.stories import group
    titles = [
        ("en", "Neha Bora detained at Jantar Mantar protest against CEC"),
        ("en", "AISA's Neha Bora picked up by police at Jantar Mantar, later released"),
        ("en", "Police detain Neha Bora during Jantar Mantar march against CEC"),
        ("en", "Gang held in connection with murder of VCK functionary"),
        ("en", "Berhampur murder: Man slits friend's throat after money dispute"),
        ("en", "Rajya Sabha polls: BJP fields Dinesh Arya from Uttarakhand"),
        ("en", "BJP picks Nainital's Dinesh Arya for Rajya Sabha"),
        ("hi", "राहुल गांधी ने चुनाव आयोग पर सवाल उठाए"),
        ("hi", "चुनाव आयोग पर राहुल गांधी के तीखे सवाल"),
        ("en", "Rahul Gandhi questions election commission"),
        # unrelated headlines, so common words weigh little (as in a real day's feed)
        ("en", "Monsoon withdraws from Gujarat, says weather office"), ("en", "Sensex closes higher on bank stocks"),
        ("en", "Asian Games: India wins hockey gold"), ("en", "Kerala orders vigilance probe into road project"),
        ("en", "Drought team inspects villages in Raichur"), ("en", "Police arrest two in Udupi fraud case"),
    ]
    t0 = dt.datetime(2026, 10, 4, 8)
    items = [{"id": n, "title": t, "language": lang, "published_at": t0 + dt.timedelta(minutes=n)}
             for n, (lang, t) in enumerate(titles)]
    groups = {frozenset(i["id"] for i in g) for g in group(items)}
    assert frozenset({0, 1, 2}) in groups              # one story from three outlets
    assert frozenset({5, 6}) in groups
    assert frozenset({7, 8}) in groups                 # Hindi headlines group among themselves...
    assert frozenset({9}) in groups                    # ...and not with English ones
    assert frozenset({3}) in groups and frozenset({4}) in groups   # sharing only "murder" is not a story


def test_rajya_sabha_records_keep_public_office_facts_only():
    from app.import_rajya_sabha import display_name, display_name_hi, parse
    assert display_name("Sitharaman, Smt. Nirmala") == "Nirmala Sitharaman"
    assert display_name("Abdul Wahab, Shri ") == "Abdul Wahab" and display_name("Shri Harivansh") == "Harivansh"
    assert display_name("Agrawal, Dr. Radha Mohan Das") == "Radha Mohan Das Agrawal"
    assert display_name_hi("अग्रवाल, डा. राधा मोहन दास") == "राधा मोहन दास अग्रवाल"
    base = {"party": "", "state": "Bihar ", "notificationDate": "05/07/2022", "expirationDate": "04/07/2028",
            "termCount": 1, "currentMinister": False, "hname": None, "localAdd": "12 Some Road", "localTele": "98xxxx"}
    rows = parse([
        {**base, "mpsno": 1, "name": "Kumar, Shri Ram", "partyCode": "JD(U)", "status": "Sitting"},
        {**base, "mpsno": 2, "name": "Usha, Smt. P. T.", "partyCode": "NOM.", "state": "Nominated", "status": "Sitting"},
        {**base, "mpsno": 3, "name": "Old, Shri Member", "partyCode": "BJP", "status": "Retirement"},
        {**base, "mpsno": 4, "name": "Rao, Shri A", "partyCode": "BJP", "state": "Keralam", "status": "Sitting"},
    ], party_ids={"JDU", "BJP"})
    assert [r["id"] for r in rows] == [1, 2, 4]                                   # sitting members only
    assert rows[0]["party_id"] == "JDU" and rows[0]["term_start"] == "2022-07-05"  # sansad.in code mapped
    assert rows[1]["party_id"] is None and rows[1]["state"] == "Nominated"
    assert rows[2]["state"] == "Kerala"                                          # Keralam is Kerala
    assert not any(k in r for r in rows for k in ("localAdd", "localTele", "emailID"))   # no contact details


def test_live_tagger_names_rajya_sabha_members():
    from app.live.tagger import Tagger
    t = Tagger(parties=["BJP"], mps=[(1, "Narendra Modi")],
               rs=[(10, "Nirmala Sitharaman", "निर्मला सीतारमण"), (11, "S. Jaishankar", "एस. जयशंकर"),
                   (12, "Mallikarjun Kharge", "मल्लिकार्जुन खरगे")], states=["Kerala"])
    tags = lambda s: {(k, r) for k, r, _ in t.tag(s)}  # noqa: E731
    assert tags("Nirmala Sitharaman presents GST changes") == {("rs", "10")}
    assert tags("EAM Jaishankar meets Rubio; PM Modi to visit") == {("rs", "11"), ("mp", "1")}
    assert tags("निर्मला सीतारमण ने कहा") == {("rs", "10")}
    assert tags("मल्लिकार्जुन खड़गे का बयान") == tags("मल्लिकार्जुन खरगे का बयान") == {("rs", "12")}
    assert tags("Keralam orders probe") == {("state", "Kerala")}
    assert tags("Jaishankar Road traffic") == set()         # a single surname is not enough


def test_member_news_searches_by_tagger_names_and_keeps_only_headlines_naming_the_member(tmp_path):
    import datetime as dt
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from app import models
    from app.database import Base
    from app.live.people import SOURCE, names_by_member, query
    from app.live.poller import store
    from app.live.tagger import Tagger
    t = Tagger(mps=[(1, "Narendra Modi"), (2, "Rahul Gandhi"), (3, "Rahul Gandhi")], rs=[(7, "Kapil Sibal", "कपिल सिब्बल")])
    names = names_by_member(t)
    assert names[("rs", "7")] == ["kapil sibal"]               # Latin-script names only
    assert ("mp", "2") not in names and ("mp", "3") not in names   # a shared name links no one, so is never searched
    assert query(["kapil sibal"]) == '"kapil sibal" sourcecountry:IN sourcelang:english'
    assert query(["b c", "a b"]) == '("a b" OR "b c") sourcecountry:IN sourcelang:english'

    engine = create_engine(f"sqlite:///{tmp_path / 'live.db'}")
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine)()
    db.add(models.LiveSource(key=SOURCE.key, name=SOURCE.name, category=SOURCE.category, url=SOURCE.url,
                             consecutive_failures=0, items_total=0))
    seen = dt.datetime(2026, 10, 11, 6, 0)
    items = [{"title": "Kapil Sibal argues in Supreme Court", "url": "https://a.in/1", "published_at": seen},
             {"title": "Senior advocate argues in Supreme Court", "url": "https://a.in/2", "published_at": seen}]
    names_sibal = lambda title, tags: ("rs", "7", "Kapil Sibal") in tags  # noqa: E731
    assert store(db, SOURCE, items, seen, t, keep=names_sibal) == 1    # the article text matched; the headline didn't
    assert store(db, SOURCE, items, seen, t, keep=names_sibal) == 0    # already stored
    db.commit()
    assert [(m.kind, m.ref) for m in db.query(models.LiveMention)] == [("rs", "7")]


def test_member_news_search_leaves_a_rate_limited_member_due(tmp_path, monkeypatch):
    import datetime as dt
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from app import models
    from app.database import Base
    from app.live import people
    from app.live.tagger import Tagger
    t = Tagger(rs=[(7, "Kapil Sibal", None)])
    monkeypatch.setattr(people, "_members", lambda: (t, people.names_by_member(t)))
    engine = create_engine(f"sqlite:///{tmp_path / 'live.db'}")
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine)()
    replies = iter([("http-429", []),
                    ("ok", [{"title": "Kapil Sibal on the bill", "url": "https://a.in/1", "published_at": dt.datetime(2026, 10, 1)}])])
    monkeypatch.setattr(people, "fetch_gdelt", lambda params, **kw: next(replies))
    assert people.search(db, "rs", "7") == {"status": "http-429", "new_items": 0}
    assert db.get(models.LivePersonFetch, ("rs", "7")).last_fetch_at is None      # still due
    assert people.search(db, "rs", "7") == {"status": "ok", "new_items": 1}
    person = db.get(models.LivePersonFetch, ("rs", "7"))
    assert person.last_fetch_at and person.items_total == 1
    assert db.get(models.LiveSource, "gdelt-people").items_total == 1


def test_member_news_search_counts_a_member_searched_only_when_gdelt_answered(tmp_path, monkeypatch):
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from app import models
    from app.database import Base
    from app.live import people
    from app.live.tagger import Tagger
    t = Tagger(rs=[(7, "Kapil Sibal", None)])
    monkeypatch.setattr(people, "_members", lambda: (t, people.names_by_member(t)))
    engine = create_engine(f"sqlite:///{tmp_path / 'live.db'}")
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine)()
    for status in ("robots-disallowed", "robots-unreachable", "http-503", "paused: GDELT rate limit"):
        monkeypatch.setattr(people, "fetch_gdelt", lambda params, s=status, **kw: (s, []))
        assert people.search(db, "rs", "7")["status"] == status
        row = db.get(models.LivePersonFetch, ("rs", "7"))
        assert row is None or row.last_fetch_at is None, status            # still due
    monkeypatch.setattr(people, "fetch_gdelt", lambda params, **kw: ("error: non-JSON reply (phrase too short)", []))
    people.search(db, "rs", "7")
    assert db.get(models.LivePersonFetch, ("rs", "7")).last_fetch_at      # GDELT rejected the query itself: don't repeat it
    assert people._retry("http-429")["retry_in"] >= 60 and people._retry("ok") == {}


def test_gdelt_refusals_double_the_pause_and_an_answer_resets_it(monkeypatch):
    from app.live import poller
    monkeypatch.setattr(poller, "robots_status", lambda url, agent: "allowed")
    monkeypatch.setattr(poller, "_gdelt_paused_until", 0.0)
    monkeypatch.setattr(poller, "_gdelt_refusals", 0)
    monkeypatch.setattr(poller, "GDELT_GAP_SECONDS", 0)
    clock = [1_000_000.0]
    monkeypatch.setattr(poller.time, "time", lambda: clock[0])

    class Reply:
        def __init__(self, code, text=""):
            self.status_code, self.text = code, text

        def json(self):
            return {"articles": []}
    replies = iter([Reply(429), Reply(200, "Please limit requests to one every 5 seconds"), Reply(200, "{}"), Reply(429)])
    monkeypatch.setattr(poller.requests, "get", lambda url, **kw: next(replies))
    assert poller.fetch_gdelt({}) == ("http-429", [])
    assert poller.gdelt_paused_for() == 15 * 60
    assert poller.fetch_gdelt({}) == ("paused: GDELT rate limit", [])       # not asked while paused
    clock[0] += 15 * 60
    assert poller.fetch_gdelt({}) == ("http-429", [])                       # a refusal sent as plain text
    assert poller.gdelt_paused_for() == 30 * 60                             # doubled
    clock[0] += 30 * 60
    assert poller.fetch_gdelt({}) == ("ok", [])
    assert poller.fetch_gdelt({}) == ("http-429", []) and poller.gdelt_paused_for() == 15 * 60   # reset by the answer


def test_gdelt_robots_txt_fetch_takes_a_turn_and_background_searches_dont_wait(monkeypatch):
    from app.live import poller
    monkeypatch.setattr(poller, "_gdelt_paused_until", 0.0)
    monkeypatch.setattr(poller, "_gdelt_last", 0.0)
    monkeypatch.setattr(poller, "GDELT_GAP_SECONDS", 60)
    poller._robots.pop("https://api.gdeltproject.org", None)

    class Robots:
        status_code, text = 404, ""
    monkeypatch.setattr(poller.requests, "get", lambda url, **kw: Robots())
    # robots.txt was just fetched, so the query itself must wait its turn: a background search doesn't wait
    assert poller.fetch_gdelt({}, wait=0) == ("paused: GDELT rate limit", [])
    poller._robots.pop("https://api.gdeltproject.org", None)


def test_people_in_the_news_are_searched_before_mlas(tmp_path, monkeypatch):
    import datetime as dt
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from app import models
    from app.database import Base
    from app.live import people
    from app.live.tagger import Tagger
    engine = create_engine(f"sqlite:///{tmp_path / 'live.db'}")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    db = Session()
    db.add(models.LiveSource(key="x", name="X", category="national", url="https://x.in/feed", consecutive_failures=0, items_total=0))
    recent = people.now() - dt.timedelta(hours=2)
    for n, site in enumerate(["a.in", "b.in", "a.in"]):
        db.add(models.LiveItem(id=n + 1, source_key="x", url=f"https://{site}/{n}", title=f"Diljit Dosanjh story {n}",
                               published_at=recent, fetched_at=recent, category="national", language="en"))
        db.add(models.LiveMention(item_id=n + 1, kind="person", ref="diljit dosanjh", label="Diljit Dosanjh"))
    db.add(models.LiveItem(id=9, source_key="x", url="https://a.in/9", title="Once-named person", published_at=recent,
                           fetched_at=recent, category="national", language="en"))
    db.add(models.LiveMention(item_id=9, kind="person", ref="once named", label="Once Named"))
    db.commit()
    assert people.people_in_the_news(db) == ["diljit dosanjh"]             # one publisher is not enough

    t = Tagger(mlas=[(5, "Some Mla Name")])
    monkeypatch.setattr(people, "_members", lambda: (t, {("mla", "5"): ["some mla name"]}))
    monkeypatch.setattr(people, "SessionLocal", Session)
    monkeypatch.setattr(people, "ensure_schema", lambda: None)
    asked = []
    monkeypatch.setattr(people, "fetch_gdelt", lambda params, **kw: asked.append((params["query"], kw)) or ("ok", []))
    assert people.run_next()["member"] == "person:diljit dosanjh"
    assert asked == [('"Diljit Dosanjh" sourcecountry:IN sourcelang:english', {"wait": 0})]
    assert people.run_next()["member"] == "mla:5"                           # the person is now searched


def test_unrest_headlines_are_found_by_their_words_and_foreign_or_sporting_senses_left_out():
    from app.live.unrest import is_unrest, level
    yes = ["Bengaluru: 50 detained during anti-SIR protest at Town Hall", "Private bus operators to strike in Keralam from November 3",
           "NHM employees’ strike in Telangana continues", "One killed, 4 injured in suspected Kuki-Naga clash in Manipur",
           "मणिपुर में फिर भड़की हिंसा: कुकी समुदाय के 15 घर फूंके", "Bus headed for Kashmir pelted with stones in Haryana",
           "US lawmakers raise police excesses on protesters during India visit", "Protesters clash with police in Leh"]
    no = ["Over 1,800 arrested as France counts cost of violent protests", "Emirates flight suffers 'bird strike', delayed",
          "India vs Pakistan clash in Dubai final", "Kohli's strike rate under scrutiny", "Fusion and star power strike a chord at Dasara",
          "Shah Rukh film to clash with Salman at box office", "Supreme Court: internet access a fundamental right for children",
          "फ्रांस में हिंसा बेकाबू: सड़कों पर उतरे लाखों लोग", "ఫ్రాన్స్‌లో నిరసనలు: భవనాలు దహనం", "Women's safety: domestic violence cases rise"]
    assert [t for t in yes if not is_unrest(t)] == []
    assert [t for t in no if is_unrest(t)] == []
    assert is_unrest("Paris-style protest planned", names_indian_state=True)   # a foreign word with an Indian state named
    assert level(big_stories=0, top_outlets=2, share=0.02, baseline=0.03, headlines=20) == "normal"
    assert level(big_stories=3, top_outlets=3, share=0.02, baseline=None, headlines=20) == "elevated"
    assert level(big_stories=1, top_outlets=2, share=0.09, baseline=0.05, headlines=30) == "elevated"   # 1.8x usual
    assert level(big_stories=3, top_outlets=4, share=0.12, baseline=0.05, headlines=60) == "high"
    assert level(big_stories=1, top_outlets=11, share=0.02, baseline=None, headlines=12) == "high"


def test_names_compare_equal_in_any_common_spelling_but_different_names_stay_apart():
    from app.live.names import key, name_matches, sound
    same = [("Abhijeet", "Abhijit"), ("Deepak", "Dipak"), ("Sharma", "Sarma"), ("Vijay", "Bijay"), ("Saurav", "Sourav"),
            ("Mukherjee", "Mukkherjee"), ("Sanjay", "Sanjai"), ("Zubeen", "Zubin")]
    assert [(a, b) for a, b in same if sound(a) != sound(b)] == []
    assert sound("Rahul") != sound("Rohit") and sound("Sita") != sound("Gita") and sound("Amit") != sound("Amitabh")
    assert key("Abhijeet Dipke") == key("Abhijit Dipke") and key("M.K. Stalin") == key("MK Stalin") == "mk stalin"
    assert name_matches("abhijit dipke", "Abhijeet Dipke") and name_matches("dipke", "Abhijeet Dipke")
    assert name_matches("abhi dip", "Abhijeet Dipke") and not name_matches("dipak", "Abhijeet Dipke")


def test_news_search_finds_headlines_naming_someone_spelled_differently(tmp_path):
    import datetime as dt
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from app import models
    from app.database import Base
    from app.live.lookup import matching
    from app.main import _live_query
    engine = create_engine(f"sqlite:///{tmp_path / 'live.db'}")
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine)()
    db.add(models.LiveSource(key="x", name="X", category="national", url="https://x.in/feed", consecutive_failures=0, items_total=0))
    when = dt.datetime(2026, 10, 18, 9)
    titles = ["Abhijeet Dipke detained ahead of protest", "Abhijeet Dipke gets bail", "Abhijit Dipke speaks", "Unrelated news"]
    for n, title in enumerate(titles, 1):
        db.add(models.LiveItem(id=n, source_key="x", url=f"https://x.in/{n}", title=title, published_at=when,
                               fetched_at=when, category="national", language="en"))
        if "Dipke" in title:
            db.add(models.LiveMention(item_id=n, kind="person", ref="abijit dipke", label=title.split(" ")[0] + " Dipke"))
    db.commit()
    found = {i.title for i in _live_query(db, q="abhijit dipke")}
    assert found == set(titles[:3])                                   # not just the one spelled as typed
    assert [m["ref"] for m in matching(db, "abhijit dipke", min_headlines=2)] == ["abijit dipke"]
    assert matching(db, "abc") == []                                  # too short to look up


def test_unreadable_robots_txt_is_not_reported_as_disallowed_and_is_retried_soon(monkeypatch):
    import requests
    from app.live import poller
    poller._robots.clear()
    calls = []

    def offline(url, **kw):
        calls.append(url)
        raise requests.ConnectionError("network down")
    monkeypatch.setattr(poller.requests, "get", offline)
    assert poller.robots_status("https://example.org/feed", "Raven") == "robots-unreachable"
    assert poller.robots_status("https://example.org/other", "Raven") == "robots-unreachable" and len(calls) == 1   # cached
    clock = poller.time.time() + poller.ROBOTS_RETRY + 1
    monkeypatch.setattr(poller.time, "time", lambda: clock)

    class Reply:
        status_code, text = 200, "User-agent: *\nDisallow: /private/\n"
    monkeypatch.setattr(poller.requests, "get", lambda url, **kw: Reply())
    assert poller.robots_status("https://example.org/feed", "Raven") == "allowed"              # retried after 10 min
    assert poller.robots_status("https://example.org/private/x", "Raven") == "robots-disallowed"
    poller._robots.clear()


def test_rss_fetch_sends_conditional_headers_and_parses(monkeypatch):
    from app.live import poller
    from app.live.sources import BY_KEY
    monkeypatch.setattr(poller, "robots_status", lambda url, agent: "allowed")
    sent = {}

    class Reply:
        status_code, headers = 200, {"ETag": "e2"}
        content = b"<rss><channel><item><title>A</title><link>https://x.in/a</link></item></channel></rss>"

    def get(url, params=None, headers=None, timeout=None):
        sent.update(headers)
        return Reply()
    monkeypatch.setattr(poller.requests, "get", get)
    status, items, etag, _ = poller.fetch(BY_KEY["thehindu-national"], etag="e1")
    assert status == "ok" and [i["url"] for i in items] == ["https://x.in/a"] and etag == "e2"
    assert sent["If-None-Match"] == "e1" and sent["User-Agent"].startswith("Raven")


def test_opinion_is_labelled_only_from_the_publishers_own_section_or_label():
    from app.live.poller import genre
    from app.live.sources import BY_KEY
    news = BY_KEY["thehindu-national"]
    assert genre(news, "https://www.thehindu.com/opinion/lead/the-bill-x/article1.ece", "The bill") == "opinion"
    assert genre(news, "https://indianexpress.com/article/opinion/columns/a-b/", "A B") == "opinion"
    assert genre(news, "https://blogs.timesofindia.indiatimes.com/x/y/", "Y") == "opinion"
    assert genre(news, "https://www.ndtv.com/x/y-123", "Why the bill fails | Opinion") == "opinion"
    assert genre(news, "https://x.in/india/y", "Opinion: The bill fails") == "opinion"
    # What a headline says is never used: a strongly worded news headline stays reporting
    assert genre(news, "https://www.thehindu.com/news/national/x/article2.ece", "Opposition slams government over bill") is None
    assert genre(news, "https://x.in/news/reviews-of-the-bill", "Reviews of the bill") is None
    assert genre(BY_KEY["hindu-opinion"], "https://www.thehindu.com/news/x", "X") == "opinion"
    assert genre(BY_KEY["organiser"], "https://organiser.org/2026/10/x", "X") == "party"


def test_sitting_mlas_are_tagged_and_share_the_unique_name_rule():
    from app.live.tagger import Tagger
    t = Tagger(mps=[(1, "Rahul Gandhi")], mlas=[(50, "Revanth Reddy Anumula"), (51, "Rahul Gandhi"), (52, "Sunil Kumar"), (53, "Sunil Kumar")])
    tags = lambda s: {(k, r) for k, r, _ in t.tag(s)}  # noqa: E731
    assert tags("Revanth Reddy Anumula reviews flood relief") == {("mla", "50")}
    assert tags("Rahul Gandhi in Wayanad") == {("mp", "1")}   # shared with an MLA (often the same person): the MP keeps it
    assert tags("Sunil Kumar resigns") == set()


def test_people_in_headlines_keep_full_names_and_drop_places_and_organisations():
    from app.live.names import clean, key, person_mentions
    from app.live.tagger import Tagger
    assert clean("Abhijeet Dipke's") == "Abhijeet Dipke"
    assert clean("Shri C. P. Radhakrishnan") == "C P Radhakrishnan"
    assert clean("ELON MUSK") == "Elon Musk"
    assert clean("CEC Gyanesh Kumar") == "Gyanesh Kumar"
    for not_a_person in ("Jantar Mantar", "Delhi Police", "Tamil Nadu", "MLA", "Dipke", "Trojan Horse", "Dilli Haat",
                         "Madras HC", "Ramlila Maidan", "Mysuru Dasara", "Lakh Relief", "Manipur CM", "Mint Quick Edit",
                         "Shivaji Park", "Gandhi Jayanti", "Odisha Vigilance"):
        assert clean(not_a_person) is None, not_a_person
    assert clean("YouTuber Dhruv Rathee") == "Dhruv Rathee"
    assert clean("M.K. Stalin") == "M.K. Stalin"
    assert key("C. P. Radhakrishnan") == key("c p radhakrishnan") == key("CP Radhakrishnan")
    assert key("M.K. Stalin") == key("MK Stalin")
    t = Tagger(mlas=[(50, "Ys Jagan Mohan Reddy")], mps=[(1, "Rahul Gandhi")])
    tags = t.tag("Rahul Gandhi meets Ys Jagan Mohan Reddy")
    found = ["Rahul Gandhi", "Jagan Mohan Reddy", "Dhruv Rathee"]
    # members keep their exact-match tags; only the others become "person" mentions
    assert person_mentions(found, tags, t) == [("person", key("Dhruv Rathee"), "Dhruv Rathee")]


def test_people_found_twice_are_matched_exactly_where_the_model_missed_them():
    from app.live.names import KnownPeople, merge
    known = KnownPeople(["Elon Musk", "Abhijeet Dipke"])
    assert known.find("ELON MUSK ACCUSES AMBANI'S SUPPORTERS") == ["Elon Musk"]
    assert known.find("Musk and Dipke") == []                          # full names only
    assert merge(["Elon Musk"], known.find("Elon Musk meets Abhijeet Dipke")) == ["Elon Musk", "Abhijeet Dipke"]


def test_parliament_topic_keeps_india_and_drops_other_parliaments():
    from app.live.topics import matches
    for title in ("Kharge flags delay in proroguing Parliament", "L Murugan resigns Rajya Sabha seat",
                  "सरकार इस महीने संसद का स्पेशल सेशन बुला सकती है", "Opposition walks out of Lok Sabha during Zero Hour"):
        assert matches(title, "parliament"), title
    for title in ("Dhruv Rathee urges Indians to join Parliament Square protest", "Nepal parliament dissolved",
                  "Pakistan's parliament passes amendment", "ತಾಲ್ಲೂಕುಮಟ್ಟದ ಯುವ ಸಂಸತ್ತು", "Cricket: India beat Australia"):
        assert not matches(title, "parliament"), title


def test_sansad_names_dates_and_ministries_are_normalised():
    from app.import_sansad import bill_title, clean_name, iso_date, ministry_name, same_person
    assert clean_name("Shri Captain Brijesh Chowta") == "Brijesh Chowta"
    assert clean_name("Lumbaram Choudhary Shri") == "Lumbaram Choudhary"           # bills put the title last
    assert clean_name("Col. (Retd.) Rajyavardhan Rathore") == "Rajyavardhan Rathore"
    assert clean_name("Shri  Chhotelal") == "Chhotelal" and clean_name("Shri") == "Shri"
    assert clean_name("Md Abu Taher Khan") == "Md Abu Taher Khan"                  # part of the name, kept
    assert same_person("Hemamalini Dharmendra Deol", "Smt. Hema Malini") and not same_person("Ravi Kumar", "Asha Rao")
    assert [iso_date(x) for x in ("12.08.2026", "13/08/2026", "2026-08-10 00:00:00.0", "31.02.2026", None)] == \
        ["2026-08-12", "2026-08-13", "2026-08-10", None, None]
    assert ministry_name("ROAD TRANSPORT & HIGH WAYS") == "Road Transport and Highways"
    assert ministry_name("PERSONNEL,PUBLIC GRIEVANCES AND PENSIONS") == "Personnel, Public Grievances and Pensions"
    assert ministry_name("Ayush") == ministry_name("AYUSH") == "AYUSH" and ministry_name("  ") is None
    assert bill_title("THE MINES AND MINERALS (DEVELOPMENT AND REGULATION) AMENDMENT BILL, 2026") == \
        "The Mines and Minerals (Development and Regulation) Amendment Bill, 2026"
    assert bill_title("The Sikh Marriage Bill, 2024.") == "The Sikh Marriage Bill, 2024."  # mixed case kept as written


def test_sansad_questions_bills_and_sessions_parse():
    from app.import_sansad import parse_bills, parse_ls_questions, parse_ls_sessions, parse_rs_questions, parse_rs_sittings
    q = {"quesNo": 360, "subjects": " Nuclear  Power", "lokNo": "18", "member": ["Dr. Prabha Mallikarjun", "Shri A B"],
         "ministry": "ATOMIC ENERGY", "type": "STARRED", "date": "12.08.2026", "sessionNo": "8",
         "questionsFilePath": "https://sansad.in/getFile/x/AS360.pdf"}
    rows = parse_ls_questions([q, dict(q), {**q, "quesNo": 361, "questionsFilePath": None, "member": []}], resolve=lambda n: n.upper())
    assert len(rows) == 2                                       # one row per member; repeats and memberless dropped
    assert rows[0]["title"] == "Nuclear Power" and rows[0]["question_type"] == "Starred" and rows[0]["date"] == "2026-08-12"
    assert rows[0]["ministry"] == "Atomic Energy" and rows[0]["session_no"] == 8 and rows[1]["representative"] == "SHRI A B"
    no_pdf = parse_ls_questions([{**q, "questionsFilePath": None}], resolve=str)[0]
    assert no_pdf["official_url"].startswith("https://sansad.in/ls/questions/view-question?ls=18&session=8&qno=360")

    rs = parse_rs_questions([{"ses_no": 268, "qno": 3290.0, "qtype": "UNSTARRED ", "adate": "2025-08-21T00:00:00",
                              "qtitle": "Diplomatic  measures", "min_name": "EXTERNAL AFFAIRS", "name": "Kapil Sibal",
                              "mp_code": 74, "files": "https://sansad.in/getFile/annex/268/AU3290.pdf", "qn_text": "<p>(a)..."}])
    assert rs == [{"session_no": 268, "question_number": 3290, "question_type": "Unstarred", "date": "2025-08-21",
                   "title": "Diplomatic measures", "ministry": "External Affairs", "member_name": "Kapil Sibal",
                   "member_id": 74, "official_url": "https://sansad.in/getFile/annex/268/AU3290.pdf",
                   "source_url": "https://rsdoc.nic.in/Question/Search_Questions?whereclause=ses_no=268"}]

    bill = {"billNumber": "154", "billName": "THE MINES BILL, 2026", "billType": "Government", "billYear": 2026,
            "billIntroducedInHouse": "Lok Sabha", "billIntroducedDate": "2026-08-10 00:00:00.0", "status": "Passed",
            "billPassedInLSDate": "2026-08-12 00:00:00.0", "billAssentedDate": None, "actNo": "", "ministryName": "MINES"}
    bills = parse_bills([bill, {**bill, "status": "Assented", "billAssentedDate": "17/08/2026", "actNo": "20 ", "actYear": 2026},
                         {**bill, "billNumber": "1", "billName": "The Fodder Bill, 2025.", "billType": "Private Member",
                          "billIntroducedBy": "Lumbaram Choudhary Shri", "status": "Pending"}], "src")
    assert len(bills) == 2                                      # the same bill listed once per status is one bill
    assert bills[0]["status"] == "Assented" and bills[0]["assented_on"] == "2026-08-17" and bills[0]["act_number"] == "20 of 2026"
    assert bills[0]["title"] == "The Mines Bill, 2026" and bills[0]["title_on_record"] == "THE MINES BILL, 2026"
    assert bills[1]["introduced_by"] == "Lumbaram Choudhary"

    ls = parse_ls_sessions([{"loksabha": 18, "sessions": [
        {"sessionNo": 7, "sessionPeriod": ["28/01/2026 to 02/04/2026", "16/04/2026 to 18/04/2026"], "dates": ["29/01/2026", "02/02/2026"]},
        {"sessionNo": 8, "sessionPeriod": ["20/07/2026 to 13/08/2026"], "dates": []}]}])
    assert [(s["session_no"], s["start_date"], s["end_date"], s["sitting_days"]) for s in ls] == \
        [(7, "2026-01-28", "2026-04-18", 2), (8, "2026-07-20", "2026-08-13", None)]   # dates not yet in the calendar
    assert parse_rs_sittings([{"session": 271, "sittingDates": ["20/07/2026", "13/08/2026"]}])[0]["sitting_days"] == 2


def test_lok_sabha_names_link_by_seat_and_only_when_the_names_agree():
    from app.import_sansad import LokSabhaNames
    members = [{"mpsno": 1, "firstName": "Hema", "lastName": "Malini", "mpFirstLastName": "Hema Malini", "stateName": "Uttar Pradesh", "constName": "Mathura"},
               {"mpsno": 2, "firstName": "New", "lastName": "Person", "mpFirstLastName": "New Person", "stateName": "Kerala", "constName": "Wayanad"},
               {"mpsno": 3, "firstName": "Ravi", "lastName": "Kumar", "mpFirstLastName": "Ravi Kumar", "stateName": "Bihar", "constName": "Patna Sahib"}]
    printed = [{"mpNo": 1, "mpName": "Smt. Hema Malini"}, {"mpNo": 2, "mpName": "Shri New Person"}]
    mps = [("Hemamalini Dharmendra Deol", "Mathura", "Uttar Pradesh"), ("Old Member", "Wayanad", "Kerala"),
           ("Kumar Ravi", "Patna Sahib", "Bihar")]
    names = LokSabhaNames(members, printed, mps)
    assert names.resolve("Smt. Hema Malini") == "Hemamalini Dharmendra Deol"   # same seat, names agree
    assert names.resolve("Shri New Person") == "New Person"                    # same seat, a different person: not linked
    assert names.resolve("Shri Ravi Kumar") == "Kumar Ravi"
    assert names.unlinked == {"New Person": 1}


def test_parliament_endpoints_on_fixture_data(tmp_path):
    import os
    import subprocess
    import sys
    script = r"""
import datetime
from fastapi.testclient import TestClient
import app.main as app_module
from app.database import SessionLocal, ensure_schema
from app import models as m

ensure_schema()
db = SessionLocal()
today = datetime.date.today()
iso = lambda d: (today + datetime.timedelta(days=d)).isoformat()
db.add_all([
    m.ParliamentSession(house="Lok Sabha", lok_sabha=18, session_no=7, start_date=iso(-200), end_date=iso(-150), source_url="t"),
    m.ParliamentSession(house="Lok Sabha", lok_sabha=18, session_no=8, start_date=iso(-60), end_date=iso(-40), source_url="t"),
    m.ParliamentSession(house="Lok Sabha", lok_sabha=19, session_no=1, start_date=iso(300), end_date=iso(310), source_url="t"),
    m.ParliamentSession(house="Rajya Sabha", session_no=271, start_date=iso(-60), end_date=iso(-40), source_url="t"),
    m.MPActivity(mp_name="Asha Rao", constituency="Kurnool", party_name="A", state_represented="Kerala", official_url="t"),
    m.RajyaSabhaMember(id=74, name="Rita Rao", name_on_record="Rao, Smt. Rita", state="Kerala", source_url="t"),
])
for n, (who, url) in enumerate([("Asha Rao", "u1"), ("Other MP", "u1"), ("Asha Rao", "u2")]):   # u1 is a joint question
    db.add(m.ParliamentQuestion(lok_sabha=18, session_no=8, question_number=n, date=iso(-45), title=f"Q{url}", question_type="Unstarred",
                                ministry="Mines", representative=who, official_url=url, source_url="https://sansad.in/api_ls/x"))
db.add(m.ParliamentQuestion(lok_sabha=18, session_no=7, date=iso(-160), title="old", representative="Asha Rao", official_url="u0", source_url="t"))
db.add_all([m.RajyaSabhaQuestion(session_no=271, date=iso(-45), title="RS q", ministry="Coal", member_name="Rita Rao", member_id=74,
                                 official_url="r1", source_url="t"),
            m.RajyaSabhaQuestion(session_no=271, date=iso(-44), title="RS q2", ministry="Coal", member_name="Former Member", member_id=9,
                                 official_url="r2", source_url="t")])
db.add_all([
    m.ParliamentBill(house="Lok Sabha", title="The Mines Bill", title_on_record="X", bill_type="Government", introduced_on=iso(-50),
                     passed_lok_sabha_on=iso(-45), passed_rajya_sabha_on=iso(-44), assented_on=iso(-30), status="Passed", source_url="t"),
    m.ParliamentBill(house="Lok Sabha", title="A Private Bill", title_on_record="X", bill_type="Private Member", introduced_by="Asha Rao",
                     introduced_on=iso(-50), status="Pending", source_url="t"),
    m.ParliamentBill(house="Rajya Sabha", title="Withdrawn Bill", title_on_record="X", bill_type="Government", introduced_on=iso(-170),
                     status="Withdrawn", source_url="t"),
])
db.commit()
mp_id = db.query(m.MPActivity.id).scalar()
with TestClient(app_module.app) as c:
    latest = c.get("/api/v1/parliament/latest").json()
    ls = latest["lok_sabha"]
    assert ls["session"]["number"] == 8 and not ls["session"]["sitting_now"]            # the future session is not "latest"
    assert ls["questions"] == 2 and ls["members_asking"] == 2                            # joint question counted once
    assert ls["top_askers"][0] == {"name": "Asha Rao", "mp_id": mp_id, "count": 2}
    assert {a["name"] for q in ls["recent"] for a in q["askers"]} == {"Asha Rao", "Other MP"}
    rs = latest["rajya_sabha"]
    assert rs["questions"] == 2 and {a["name"]: a["member_id"] for a in rs["top_askers"]} == {"Rita Rao": 74, "Former Member": None}
    b = latest["bills"]
    assert [x["title"] for x in b["introduced_government"]] == ["The Mines Bill"] and b["introduced_private"] == 1
    assert [x["title"] for x in b["became_law"]] == ["The Mines Bill"]

    bills = c.get("/api/v1/parliament/bills").json()
    assert bills["counts"] == {"all": 3, "law": 1, "passed": 0, "pending": 1, "ended": 1}
    assert [x["title"] for x in c.get("/api/v1/parliament/bills?stage=pending").json()["data"]] == ["A Private Bill"]
    assert c.get("/api/v1/parliament/bills?stage=pending").json()["data"][0]["mp_id"] == mp_id
    assert c.get("/api/v1/parliament/bills?stage=bogus").status_code == 422
    assert c.get("/api/v1/parliament/bills?export_csv=true").text.count("\n") == 4

    assert c.get("/api/v1/rajya-sabha/questions").json()["total"] == 2
    assert c.get("/api/v1/rajya-sabha/questions?lok_sabha=18").json()["total"] == 2   # answered during the 18th's term
    assert c.get("/api/v1/rajya-sabha/questions?lok_sabha=17").json()["total"] == 0   # no calendar for the 17th: nothing
    assert c.get("/api/v1/rajya-sabha/questions/stats").json()["top_askers"][0]["count"] == 1
    member = c.get("/api/v1/rajya-sabha/74").json()
    assert member["questions_total"] == 1 and member["recent_questions"][0]["title"] == "RS q"
    assert c.get("/api/v1/rajya-sabha/questions/ministries").json() == ["Coal"]
    profile = c.get(f"/api/v1/mps/{mp_id}/profile").json()
    assert [x["title"] for x in profile["bills"]] == ["A Private Bill"] and profile["questions_total"] == 3
print("ok")
"""
    env = {**os.environ, "DATABASE_URL": f"sqlite:///{tmp_path / 'parl.db'}", "GROQ_API_KEY": "", "LIVE_ENABLED": "0"}
    backend = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    result = subprocess.run([sys.executable, "-c", script], cwd=backend, env=env, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr[-3000:]


def test_live_tagger_knows_common_state_short_forms_but_not_lookalikes():
    from app.live.tagger import Tagger
    t = Tagger(parties=["INC", "Tamilaga Vettri Kazhagam"],
               states=["West Bengal", "Uttar Pradesh", "Jammu and Kashmir", "Tamil Nadu"])
    tags = lambda s: {(k, r) for k, r, _ in t.tag(s)}  # noqa: E731
    assert tags("Bengal SIR row deepens") == {("state", "West Bengal")}
    assert tags("Cyclone forms over Bay of Bengal") == set()
    assert tags("Bengal tiger spotted") == set()
    assert tags("UP cabinet clears new policy") == tags("Police in U.P. arrest two") == {("state", "Uttar Pradesh")}
    assert tags("Prices go up again") == tags("PRICES GO UP AGAIN") == set()      # the word, not the state
    assert tags("J&K Assembly adjourned") == tags("Snowfall in Kashmir") == {("state", "Jammu and Kashmir")}
    assert tags("Protests in Pakistan-occupied Kashmir") == tags("PoK unrest") == set()
    assert tags("Tamilnadu rains") == {("state", "Tamil Nadu")}
    assert tags("Vikram Misri meets US Congress delegation") == tags("U.S. Congress votes") == set()
    assert tags("Congress slams Centre") == {("party", "INC")}
    assert tags("TVK chief Vijay speaks") == {("party", "Tamilaga Vettri Kazhagam")}


def test_question_link_placeholders_are_not_stored_as_links():
    from app.import_questions import answer_url
    assert answer_url("https://sansad.in/getFile/x.pdf") == "https://sansad.in/getFile/x.pdf"
    assert answer_url("/mptrack/notfound") == answer_url("#N/A") == answer_url("") == ""


def test_party_tied_publications_are_never_counted_as_reporting():
    from app.live.sources import SOURCES
    tied = {s.key for s in SOURCES if s.genre == "party"}
    assert {"organiser", "national-herald", "sakshi"} <= tied


def test_bonds_without_a_disclosed_purchaser_are_not_counted_as_a_purchaser():
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from app import models
    from app.crud import get_dashboard_stats
    from app.database import Base
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine)()
    db.add(models.Party(id="P", name="P"))
    db.add_all([models.Donor(id=1, name="ACME LIMITED", industry="Unknown"), models.Donor(id=2, name="UNKNOWN DONOR", industry="Unknown")])
    for donor, amount in ((1, 100.0), (2, 40.0)):
        db.add(models.Donation(party_id="P", donor_id=donor, amount=amount, date="2023-01-01", year=2023,
                               funding_type="Electoral Bond", source_name="s", source_url="u"))
    db.commit()
    stats = get_dashboard_stats(db)
    assert (stats["total_funding"], stats["total_donors_count"], stats["undisclosed_purchaser_amount"]) == (140.0, 1, 40.0)


def test_live_tagger_matches_members_known_by_two_initials_and_a_surname():
    from app.live.tagger import Tagger
    t = Tagger(mps=[(1, "T R Baalu"), (2, "Narendra Modi")],
               mlas=[(7, "D K Shivakumar"), (8, "R. K. Singh"), (9, "R K Singh"), (10, "M Senthil")], states=[])
    tags = lambda s: {(k, r) for k, r, _ in t.tag(s)}  # noqa: E731
    assert tags("DK Shivakumar meets legislators") == tags("D.K. Shivakumar speaks") == {("mla", "7")}
    assert tags("TR Baalu raises NEET in House") == {("mp", "1")}
    assert tags("RK Singh joins") == set()                    # two members share it
    assert tags("M Senthil wins") == tags("Shivakumar speaks") == set()     # one initial or a surname alone is not enough


def test_ngo_returns_far_above_the_other_years_are_marked_unusual():
    from app.crud import unusual_years
    assert unusual_years({2016: 8.9e7, 2017: 943.3e7, 2018: 10.8e7, 2019: 9.3e7}) == {2017}
    assert unusual_years({2016: 8.9e7, 2017: 60e7, 2018: 10.8e7}) == set()      # a real rise, not 30 times
    assert unusual_years({2016: 1e5, 2017: 90e7}) == set()                      # one other year is not enough to compare
    assert unusual_years({2016: 1e4, 2017: 5e6, 2018: 1e4}) == set()            # under Rs 1 crore
    assert unusual_years({2016: 0, 2017: 90e7, 2018: None, 2019: 1e6}) == set() # nil years do not count


def test_joint_questions_count_once_and_by_elections_do_not_add_a_seat():
    from sqlalchemy import create_engine, func
    from sqlalchemy.orm import Session
    from app import crud, models
    engine = create_engine("sqlite://")
    models.Base.metadata.create_all(engine)
    Q, C = models.ParliamentQuestion, models.Candidate
    with Session(engine) as db:
        def ask(ls, who, title, number=None, kind="Unstarred"):
            db.add(Q(lok_sabha=ls, date="2026-12-21", title=title, question_type=kind, ministry="Health",
                     representative=who, official_url="u", source_url="s", question_number=number))
        for who in ("A", "B", "C"):
            ask(18, who, "Joint", 5)
        ask(18, "A", "Joint", 6)
        ask(18, "A", "Joint", 5, "Starred")
        ask(16, "A", "Old joint")
        ask(16, "B", "Old joint")
        for seat in ("Koridang (St)", "Koridang (St) : Bye Election On 9-04-2026", "Pipra", "Pipra"):
            db.add(C(name=seat, party_id="BJP", state="X", constituency=seat, year=2023, house="Vidhan Sabha",
                     election="X 2023", is_winner=True, assets=0, liabilities=0, education="Graduate", source_name="s", source_url=f"u{seat}"))
        db.flush()
        from app.questions import mark_counted
        assert mark_counted(db) == 2 and mark_counted(db) == 0
        assert db.query(crud.QUESTIONS).filter(Q.lok_sabha == 18).scalar() == 3
        assert db.query(crud.QUESTIONS).filter(Q.lok_sabha == 16).scalar() == 1
        assert db.query(func.count(C.id)).filter(crud.ASSEMBLY_WINNERS).scalar() == 3


def test_cache_returns_the_last_value_while_refreshing_in_the_background(monkeypatch):
    import threading
    import time
    from app import cache
    calls, done = [], threading.Event()

    @cache.cached(100)
    def figure(db=None):
        calls.append(1)
        if len(calls) > 1:
            done.set()
        return len(calls)
    monkeypatch.setattr(cache, "DEFAULT_SECONDS", 600)
    cache.clear()
    assert figure() == figure() == 1
    key = next(iter(cache._store))
    cache._store[key] = (time.monotonic() - 200, 1)     # expired: still served, and refreshed behind the visitor
    assert figure() == 1 and done.wait(5)
    for _ in range(100):
        if key not in cache._refreshing:
            break
        time.sleep(0.02)
    assert figure() == 2
    cache._store[key] = (time.monotonic() - 100 - cache.STALE_SECONDS - 1, 2)    # too old to show: worked out now
    assert figure() == 3
    cache.warm([(figure, {})])                          # recomputed even though the value is still fresh
    assert figure() == 4
    cache.clear()


def test_release_leaves_out_everything_from_myneta(tmp_path, monkeypatch):
    import gzip
    import json
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session
    from app import export_release, models
    from app.database import Base

    assert not {"candidates", "asset_comparisons"} & set(export_release.PUBLISHED)
    assert not [t for t, source in export_release.PUBLISHED.items() if "myneta" in source.lower() or "adr" in source.lower()]

    engine = create_engine(f"sqlite:///{tmp_path / 'release.db'}")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        db.add_all([models.Party(id="BJP", name="Bharatiya Janata Party"),
                    models.Party(id="BONDS ONLY", name="Named in the bond disclosure"),
                    models.Party(id="MYNETA ONLY", name="Label seen only on MyNeta"),
                    models.Donor(id=1, name="A PURCHASER", industry="Unknown")])
        db.flush()
        db.add(models.Donation(donor_id=1, party_id="BONDS ONLY", amount=1.0, year=2019, funding_type="Electoral Bond",
                               source_name="SBI", source_url="https://example.org"))
        db.commit()
    monkeypatch.setattr(export_release, "engine", engine)
    monkeypatch.setattr(export_release, "ensure_schema", lambda: None)
    out = tmp_path / "out"
    export_release.run_export(str(out))

    assert not (out / "candidates.csv.gz").exists() and not (out / "asset_comparisons.csv.gz").exists()
    with gzip.open(out / "parties.csv.gz", "rt", encoding="utf-8", newline="") as f:
        assert {r["id"] for r in csv.DictReader(f)} == {"BJP", "BONDS ONLY"}
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    assert {f["table"]: f["rows"] for f in manifest["files"]}["parties"] == 2


def test_release_workflow_is_manual_and_never_collects_from_myneta():
    import os
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    with open(os.path.join(root, ".github", "workflows", "data-release.yml"), encoding="utf-8") as f:
        workflow = f.read()
    assert "workflow_dispatch" in workflow
    for banned in ("schedule:", "cron:", "ingest-all", "ingest-candidates", "ingest-assemblies", "ingest-asset-growth"):
        assert banned not in workflow


def test_no_endpoint_offers_myneta_data_as_a_file():
    from app.main import app
    exports = {path for path, ops in app.openapi()["paths"].items()
               for p in ops.get("get", {}).get("parameters", []) if p["name"] == "export_csv"}
    # bonds, NGOs and Parliament only: a new export must be checked against its source's terms first
    assert exports == {"/api/v1/donations", "/api/v1/ngo-donations", "/api/v1/mp-activity", "/api/v1/questions",
                       "/api/v1/rajya-sabha/questions", "/api/v1/parliament/bills"}


def test_locking_memory_is_optional_and_never_stops_the_api(monkeypatch):
    from app import memory
    monkeypatch.delenv("RAVEN_LOCK_MEMORY", raising=False)
    assert memory.keep_in_ram() is False

    class Refuses:
        def mlockall(self, flags):
            return -1
    monkeypatch.setenv("RAVEN_LOCK_MEMORY", "1")
    monkeypatch.setattr(memory.ctypes, "CDLL", lambda *a, **k: Refuses())
    assert memory.keep_in_ram() is False


def test_scheduled_imports_run_outside_the_api_process(monkeypatch):
    """An import's peak memory must go back to the server when it ends, so it can't run inside the API."""
    from app import main
    calls = []

    class Done:
        returncode, stderr = 0, ""
    monkeypatch.setattr(main.subprocess, "run", lambda args, **k: calls.append(args[1:]) or Done())
    main._refresh_parliament()
    main._refresh_legislative()
    assert calls == [["-m", "app.cli", "ingest-parliament"], ["-m", "app.cli", "ingest-legislative"]]

    def broken(*a, **k):
        raise OSError("no memory")
    monkeypatch.setattr(main.subprocess, "run", broken)
    main._refresh_parliament()          # logged, never raised into the scheduler


def test_live_figures_can_be_refreshed_ahead_of_visitors(tmp_path, monkeypatch, caplog):
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from app import main
    from app.database import Base
    engine = create_engine(f"sqlite:///{tmp_path / 'live.db'}")
    Base.metadata.create_all(engine)
    monkeypatch.setattr(main, "SessionLocal", sessionmaker(bind=engine))
    main._warm_live()
    assert "Could not refresh" not in caplog.text


def test_prepared_figures_are_the_ones_visitors_are_served(monkeypatch):
    """Each prepared call must be stored under the key a request without extra filters looks up."""
    import inspect
    from app import cache, main
    calls = []
    monkeypatch.setattr(cache, "warm", calls.extend)
    main._warm_cache()
    for endpoint, kwargs in calls:
        assert set(kwargs) == set(inspect.signature(endpoint).parameters) - {"db"}, endpoint.__name__
        assert hasattr(endpoint, "refresh"), endpoint.__name__   # is @cached

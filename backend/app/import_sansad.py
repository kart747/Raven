"""
Parliament records read straight from sansad.in, both houses, up to the latest session.

Raven's Lok Sabha questions used to come only from the Vonter dataset, whose 18th Lok Sabha file stops at the
December 2024 session. This importer reads the official sources the sansad.in pages themselves use:

- Lok Sabha questions of the current (18th) Lok Sabha, every session so far (api_ls/question/qetFilteredQuestionsAns,
  as on sansad.in/ls/questions). They replace the Vonter rows for the 18th Lok Sabha; earlier Lok Sabhas still come
  from Vonter (app/import_questions.py), which is complete for them.
- Rajya Sabha questions since 2009 (session 215), one request per session, from rsdoc.nic.in, the Rajya Sabha's
  document server that sansad.in/rs/questions reads. Only the fixed per-session query the site sends is used.
- Bills introduced in either house since the 18th Lok Sabha first sat: government and private members' bills, their
  status, dates and texts (api_rs/legislation/getBills, as on sansad.in/ls/legislation/bills).
- Sitting dates of every Lok Sabha session and of the Rajya Sabha sessions held since then.

Neither host publishes a robots.txt (both answer 404, so nothing is disallowed). Requests go one at a time with a
pause and identify Raven. Sessions that ended more than a month ago are cached under backend/data_cache/sansad/, so a
re-run only fetches recent sessions.

Questions and private members' bills are linked to MP profiles through sansad.in's member list: member number ->
seat -> the MP Raven has for that seat, with a check that the names agree. That list also carries addresses, phone
numbers, e-mail addresses and family details; only the member number, name and seat are read, and none of it is
stored or cached. Rajya Sabha questions carry the member number, which is the id of Raven's Rajya Sabha members.

    python -m app.cli ingest-parliament      # first run about 30 minutes (sansad.in answers slowly), then about 5
"""
import datetime
import difflib
import gzip
import json
import os
import re
import time
import unicodedata
from collections import Counter, defaultdict

import requests

from .database import SessionLocal, ensure_schema
from .seats import alias as seat_alias, seat_key
from .states import canonical_state
from . import models

USER_AGENT = "Raven/1.2 (+https://github.com/kart747/Raven; open-data research; respects robots.txt)"
LOK_SABHA = 18                    # the current Lok Sabha; earlier ones come from Vonter
LOK_SABHA_FIRST_SITTING = "2024-06-24"
RS_FIRST_SESSION = 215            # February 2009, so both houses' questions start in 2009

LS_SESSIONS_API = "https://sansad.in/api_ls/business/getAllLoksabhaAndSession"
LS_QUESTIONS_API = "https://sansad.in/api_ls/question/qetFilteredQuestionsAns"
LS_QUESTION_NAMES_API = "https://sansad.in/api_ls/question/getMembers"
LS_MEMBERS_API = "https://sansad.in/api_ls/member"
LS_QUESTION_PAGE = "https://sansad.in/ls/questions/view-question?ls={ls}&session={session}&qno={qno}&type={type}"
RS_SESSION_LIST_API = "https://rsdoc.nic.in/question/Get_sessionforQuestionSearch"
RS_QUESTIONS_API = "https://rsdoc.nic.in/Question/Search_Questions"
RS_SITTINGS_API = "https://sansad.in/api_rs/business/sessionDates"
RS_QUESTIONS_PAGE = "https://sansad.in/rs/questions/questions-and-answers"
BILLS_API = "https://sansad.in/api_rs/legislation/getBills"

CACHE_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data_cache", "sansad")
REQUEST_DELAY = float(os.environ.get("SANSAD_DELAY_SECONDS", "2"))
SETTLED_AFTER_DAYS = 30           # answers for a session are all uploaded well within a month of its last sitting
LS_PAGE_SIZE = 1000
BATCH = 10_000

_http = requests.Session()
_http.headers["User-Agent"] = USER_AGENT
_last_request = 0.0


# --- names, dates and labels ---

_HONORIFICS = {"shri", "smt", "sh", "dr", "ms", "mrs", "mr", "kumari", "km", "sushri", "prof", "capt", "captain",
               "col", "lt", "gen", "maj", "major", "adv", "advocate", "er", "com", "retd", "thiru", "selvi"}
# Not titles, but sometimes written before a name and sometimes not ("Md Abu Taher Khan" / "Abu Taher Khan").
# Only tried when looking a name up, never removed from a name that is shown.
_OPTIONAL_PREFIXES = {"md", "sri", "sardar", "pt", "pandit"}


def _bare(word: str) -> str:
    return word.lower().strip(".,()")


def clean_name(raw: str | None) -> str:
    """A member's name without honorifics: 'Shri Captain Brijesh Chowta' -> 'Brijesh Chowta',
    'Lumbaram Choudhary Shri' -> 'Lumbaram Choudhary'. Everything else is kept as written."""
    words = (raw or "").split()
    while len(words) > 1 and _bare(words[0]) in _HONORIFICS:
        words = words[1:]
    while len(words) > 1 and _bare(words[-1]) in _HONORIFICS:
        words = words[:-1]
    return " ".join(words)


def _tokens(name: str) -> list[str]:
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return [t for t in re.split(r"[^a-z]+", ascii_name) if t]


def name_key(name: str | None) -> str:
    """Lower-case letters only, honorifics dropped: 'Dr. M. K. Vishnu Prasad' -> 'm k vishnu prasad'."""
    return " ".join(_tokens(clean_name(name)))


def _loose_key(key: str) -> str:
    """Word order and initials ignored: 'Patil Nagesh Bapurao' matches 'Nagesh Bapurao Patil'."""
    return " ".join(sorted(t for t in key.split() if len(t) > 1))


def _key_variants(raw: str) -> list[str]:
    """Keys to try for a name, most literal first."""
    literal = " ".join(_tokens(raw))
    keys = [literal, name_key(raw)]
    words = keys[-1].split()
    while len(words) > 1 and words[0] in _OPTIONAL_PREFIXES:
        words = words[1:]
        keys.append(" ".join(words))
    return list(dict.fromkeys(k for k in keys if k))


def same_person(a: str, b: str) -> bool:
    """Do two spellings plausibly name the same person? Used only to confirm a match already made by seat."""
    ta, tb = set(_tokens(clean_name(a))), set(_tokens(clean_name(b)))
    if {t for t in ta & tb if len(t) >= 3}:
        return True
    ja, jb = "".join(_tokens(clean_name(a))), "".join(_tokens(clean_name(b)))
    return bool(ja and jb) and (ja in jb or jb in ja)       # 'Hema Malini' / 'Hemamalini Dharmendra Deol'


def iso_date(value) -> str | None:
    """'12.08.2026', '13/08/2026', '2026-08-10 00:00:00.0' or '2025-08-21T00:00:00' -> 'YYYY-MM-DD'."""
    text = str(value or "").strip()
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", text)
    if m:
        y, mo, d = int(m[1]), int(m[2]), int(m[3])
    else:
        m = re.fullmatch(r"(\d{1,2})[./-](\d{1,2})[./-](\d{4})", text)
        if not m:
            return None
        d, mo, y = int(m[1]), int(m[2]), int(m[3])
    try:
        return datetime.date(y, mo, d).isoformat()
    except ValueError:
        return None


_SMALL_WORDS = {"and", "of", "for", "the", "in", "on", "to", "a", "an", "or", "by", "with", "from", "at"}
_KEEP_CAPS = {"AYUSH", "MSME", "NCT", "GST", "IGST", "CGST", "UTGST", "IIT", "IITS", "IIM", "IIMS", "IIIT", "NIT",
              "AIIMS", "NIPER", "UAPA", "SC", "ST", "OBC", "OBCS", "EWS", "NDPS", "RBI", "SEBI", "LIC", "IBC", "NCR",
              "NIA", "CBI", "PMLA", "FCRA", "RTI", "DNA", "HIV", "AIDS", "NRI", "OCI", "UT", "UTS", "J", "K", "II",
              "III", "IV", "VI", "VII", "VIII", "IX", "XI", "XII", "XIII", "XIV", "XV"}


def _title_case(text: str) -> str:
    def word(m):
        w = m.group(0)
        if w.upper() in _KEEP_CAPS:
            return w.upper()
        before = text[:m.start()].rstrip()
        if w.lower() in _SMALL_WORDS and before and not before.endswith(("(", ":", "-", "—")):
            return w.lower()
        return w[:1].upper() + w[1:].lower()
    return re.sub(r"[A-Za-z][A-Za-z']*", word, text)


def ministry_name(raw: str | None) -> str | None:
    """One spelling per ministry across sources: 'ROAD TRANSPORT & HIGH WAYS' -> 'Road Transport and Highways',
    'PERSONNEL,PUBLIC GRIEVANCES AND PENSIONS' -> 'Personnel, Public Grievances and Pensions'."""
    text = " ".join((raw or "").replace("&", " and ").split())
    text = re.sub(r"\s*,\s*", ", ", text).strip(" ,")
    if not text:
        return None
    text = re.sub(r"(?i)\bhigh ways\b", "Highways", text)
    return _title_case(text)


def bill_title(raw: str) -> str:
    """Titles the record gives in capitals are shown in title case; others as written."""
    text = " ".join(raw.split())
    return _title_case(text) if text == text.upper() else text


def _question_type(raw) -> str | None:
    return " ".join(str(raw or "").split()).capitalize() or None


def _int(value) -> int | None:
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return None


# --- members: names as sansad.in prints them -> Raven's MPs ---

class LokSabhaNames:
    """
    Maps a member's name as printed on a question or bill to the MP Raven has (MPActivity.mp_name, the name its
    profile matches on). sansad.in's member number gives the seat, and the MP Raven has for that seat is used if the
    two names plausibly agree; otherwise the name itself is looked up, and used only if exactly one MP has it.
    Names that can't be linked are kept, without honorifics, and counted in `unlinked`.
    """

    def __init__(self, members: list[dict], printed_names: list[dict], mps: list[tuple[str, str, str]]):
        # mps: (mp_name, constituency, state) from MPActivity
        self._seats = defaultdict(list)
        self._names = defaultdict(set)
        self._loose = defaultdict(set)
        for name, constituency, state in mps:
            self._seats[(canonical_state(state), seat_key(constituency))].append(name)
            self._names[name_key(name)].add(name)
            self._loose[_loose_key(name_key(name))].add(name)
        self._seat_of, self._number_of = {}, defaultdict(set)
        for m in members:
            self._seat_of[m["mpsno"]] = (canonical_state(m.get("stateName")), m.get("constName"))
            for raw in (m.get("mpFirstLastName"), f"{m.get('firstName') or ''} {m.get('lastName') or ''}"):
                if name_key(raw):
                    self._number_of[name_key(raw)].add(m["mpsno"])
        for p in printed_names:                     # the exact strings used on question records
            if name_key(p.get("mpName")):
                self._number_of[name_key(p["mpName"])].add(p["mpNo"])
        self._memo: dict[str, str] = {}
        self.linked = 0
        self.unlinked = Counter()

    def _by_seat(self, raw: str) -> str | None:
        numbers = self._number_of.get(name_key(raw), set())
        if len(numbers) != 1:
            return None
        state, constituency = self._seat_of.get(next(iter(numbers)), (None, None))
        if not state:
            return None
        seats = [seat_key(constituency), seat_key(seat_alias(state, constituency))]
        names = next((self._seats[(state, s)] for s in seats if s and (state, s) in self._seats), None)
        if not names:
            in_state = [s for (st, s) in self._seats if st == state]
            close = difflib.get_close_matches(seats[0], in_state, n=2, cutoff=0.85)
            if len(close) == 1:
                names = self._seats[(state, close[0])]
        hits = [n for n in names or [] if same_person(n, raw)]
        return hits[0] if len(hits) == 1 else None

    def _by_name(self, raw: str) -> str | None:
        keys = _key_variants(raw)
        for index, make in ((self._names, lambda k: k), (self._loose, _loose_key)):
            for k in keys:
                hit = index.get(make(k))
                if hit and len(hit) == 1:
                    return next(iter(hit))
        return None

    def resolve(self, raw: str) -> str:
        if raw not in self._memo:
            self._memo[raw] = self._by_seat(raw) or self._by_name(raw)
        hit = self._memo[raw]
        if hit:
            self.linked += 1
            return hit
        cleaned = clean_name(raw)
        self.unlinked[cleaned] += 1
        return cleaned


def rajya_sabha_member_ids(members: list[tuple[int, str, str]]):
    """name -> member number for Rajya Sabha members, from (id, name, name_on_record); unique names only."""
    index = defaultdict(set)
    for mid, name, on_record in members:
        for raw in (name, on_record):
            for k in (name_key(raw), _loose_key(name_key(raw))):
                if k:
                    index[k].add(mid)

    def lookup(raw: str) -> int | None:
        for k in (name_key(raw), _loose_key(name_key(raw))):
            ids = index.get(k)
            if ids and len(ids) == 1:
                return next(iter(ids))
        return None
    return lookup


# --- parsing (pure functions; see tests) ---

def parse_ls_sessions(payload: list[dict]) -> list[dict]:
    """Each session's span from its official periods ('28/01/2026 to 02/04/2026'); sitting days from its dates,
    which the calendar fills in some time after a session."""
    rows = []
    for term in payload or []:
        for s in term.get("sessions") or []:
            dates = sorted({d for d in (iso_date(x) for x in s.get("dates") or []) if d})
            bounds = sorted(d for p in s.get("sessionPeriod") or [] for d in map(iso_date, re.split(r"\s+to\s+", p.strip())) if d)
            span = bounds or dates
            if not span:
                continue
            rows.append({"house": "Lok Sabha", "lok_sabha": int(term["loksabha"]), "session_no": int(s["sessionNo"]),
                         "start_date": span[0], "end_date": span[-1], "sitting_days": len(dates) or None,
                         "periods": "; ".join(s.get("sessionPeriod") or []) or None, "source_url": LS_SESSIONS_API})
    return rows


def parse_rs_sittings(payload: list[dict]) -> list[dict]:
    rows = []
    for s in payload or []:
        dates = sorted({d for d in (iso_date(x) for x in s.get("sittingDates") or []) if d})
        if dates:
            rows.append({"house": "Rajya Sabha", "lok_sabha": None, "session_no": int(s["session"]),
                         "start_date": dates[0], "end_date": dates[-1], "sitting_days": len(dates), "periods": None,
                         "source_url": f"{RS_SITTINGS_API}?session={int(s['session'])}"})
    return rows


def parse_ls_questions(records: list[dict], resolve) -> list[dict]:
    """One row per asking member, as Raven stores Lok Sabha questions."""
    rows, seen = [], set()
    for q in records:
        title = " ".join((q.get("subjects") or "").split())
        date = iso_date(q.get("date"))
        members = list(dict.fromkeys(" ".join(m.split()) for m in q.get("member") or [] if m and m.strip()))
        term, session, number = _int(q.get("lokNo")), _int(q.get("sessionNo")), _int(q.get("quesNo"))
        if not (title and date and members and term and session):
            continue
        qtype = _question_type(q.get("type"))
        key = (term, session, qtype, number)
        if key in seen:                          # pages of a session still being answered can overlap
            continue
        seen.add(key)
        url = (q.get("questionsFilePath") or "").strip() or LS_QUESTION_PAGE.format(
            ls=term, session=session, qno=number, type=(qtype or "").upper())
        for member in members:
            rows.append({
                "lok_sabha": term, "session_no": session, "question_number": number, "date": date, "title": title,
                "question_type": qtype, "ministry": ministry_name(q.get("ministry")), "representative": resolve(member),
                "official_url": url,
                "source_url": f"{LS_QUESTIONS_API}?loksabhaNo={term}&sessionNumber={session}",
            })
    return rows


def parse_rs_questions(records: list[dict]) -> list[dict]:
    rows, seen = [], set()
    for q in records:
        title = " ".join((q.get("qtitle") or "").split())
        date = iso_date(q.get("adate")) or iso_date(q.get("ans_date"))
        member = " ".join((q.get("name") or "").split())
        session = _int(q.get("ses_no"))
        if not (title and date and member and session):
            continue
        key = (session, _question_type(q.get("qtype")), _int(q.get("qno")), _int(q.get("mp_code")))
        if key in seen:
            continue
        seen.add(key)
        rows.append({
            "session_no": session, "question_number": _int(q.get("qno")), "question_type": key[1], "date": date,
            "title": title, "ministry": ministry_name(q.get("min_name")), "member_name": member,
            "member_id": _int(q.get("mp_code")), "official_url": (q.get("files") or "").strip() or RS_QUESTIONS_PAGE,
            "source_url": f"{RS_QUESTIONS_API}?whereclause=ses_no={session}",
        })
    return rows


# Furthest a bill has got, for records sansad.in lists more than once (e.g. once 'Passed' and once 'Assented')
_STATUS_RANK = {"assented": 5, "passed": 4, "negatived": 3, "withdrawn": 3, "removed": 3, "lapsed": 3}


def parse_bills(records: list[dict], source_url: str) -> list[dict]:
    merged: dict[tuple, dict] = {}
    for b in records:
        on_record = " ".join((b.get("billName") or "").split())
        if not on_record:
            continue
        house = (b.get("billIntroducedInHouse") or "").strip() or None
        act_no, act_year = (b.get("actNo") or "").strip(), b.get("actYear")
        row = {
            "house": house, "bill_number": (str(b.get("billNumber") or "").strip() or None), "bill_year": _int(b.get("billYear")),
            "title": bill_title(on_record), "title_on_record": on_record,
            "bill_type": (b.get("billType") or "").strip() or None,
            "category": (b.get("billCategory") or "").strip() or None,
            "ministry": ministry_name(b.get("ministryName")),
            "introduced_by": clean_name(b.get("billIntroducedBy")) or None,
            "introduced_on": iso_date(b.get("billIntroducedDate")),
            "passed_lok_sabha_on": iso_date(b.get("billPassedInLSDate")),
            "passed_rajya_sabha_on": iso_date(b.get("billPassedInRSDate")),
            "assented_on": iso_date(b.get("billAssentedDate")),
            "act_number": f"{act_no} of {act_year}" if act_no and act_year else (act_no or None),
            "status": (b.get("status") or "").strip() or "Unknown",
            "text_url": (b.get("billIntroducedFile") or "").strip() or None,
            "passed_url": next((u.strip() for u in (b.get("billPassedInBothHousesFile"), b.get("billPassedInRSFile"),
                                                    b.get("billPassedInLSFile")) if u and u.strip()), None),
            "source_url": source_url,
        }
        key = (house, row["bill_number"], row["bill_year"], on_record.upper())
        if key not in merged:
            merged[key] = row
            continue
        old = merged[key]
        if _STATUS_RANK.get(row["status"].lower(), 0) > _STATUS_RANK.get(old["status"].lower(), 0):
            old["status"] = row["status"]
        for field, value in row.items():
            if old.get(field) is None and value is not None:
                old[field] = value
    return list(merged.values())


# --- fetching ---

def _get_json(url: str, params: dict | None = None, timeout: int = 300):
    """GET with Raven's user agent, one request at a time, a pause between requests and a few retries."""
    global _last_request
    for attempt in range(3):
        wait = REQUEST_DELAY - (time.monotonic() - _last_request)
        if wait > 0:
            time.sleep(wait)
        try:
            resp = _http.get(url, params=params, timeout=timeout)
            resp.raise_for_status()
            return resp.json()
        except (requests.RequestException, ValueError):
            if attempt == 2:
                raise
            time.sleep(15 * (attempt + 1))
        finally:
            _last_request = time.monotonic()


def _cached(name: str, fetch, keep: bool):
    """fetch(), from backend/data_cache/sansad/<name>.json.gz when `keep` (a settled session) and already saved."""
    path = os.path.join(CACHE_DIR, f"{name}.json.gz")
    if keep and os.path.exists(path):
        with gzip.open(path, "rt", encoding="utf-8") as f:
            return json.load(f)
    data = fetch()
    if keep:
        os.makedirs(CACHE_DIR, exist_ok=True)
        with gzip.open(path + ".tmp", "wt", encoding="utf-8") as f:
            json.dump(data, f)
        os.replace(path + ".tmp", path)
    return data


def _settled(last_sitting: str | None, today: datetime.date) -> bool:
    return bool(last_sitting) and datetime.date.fromisoformat(last_sitting) + datetime.timedelta(days=SETTLED_AFTER_DAYS) < today


_LS_FIELDS = ("quesNo", "subjects", "lokNo", "member", "ministry", "type", "date", "questionsFilePath", "sessionNo")
_RS_FIELDS = ("ses_no", "qno", "qtype", "adate", "ans_date", "qtitle", "min_name", "name", "mp_code", "files")


def fetch_ls_session(term: int, session: int) -> list[dict]:
    records, page = [], 1
    while True:
        payload = _get_json(LS_QUESTIONS_API, {"loksabhaNo": term, "sessionNumber": session, "pageNo": page,
                                               "locale": "en", "pageSize": LS_PAGE_SIZE})
        block = payload[0] if payload else {}
        batch = block.get("listOfQuestions") or []
        records += [{k: q.get(k) for k in _LS_FIELDS} for q in batch]
        if not batch or page * LS_PAGE_SIZE >= (block.get("totalRecordSize") or 0):
            return records
        page += 1


def fetch_rs_session(session: int) -> list[dict]:
    # The same fixed query sansad.in/rs/questions sends when a session is picked
    payload = _get_json(RS_QUESTIONS_API, {"whereclause": f"ses_no={int(session)}"})
    return [{k: q.get(k) for k in _RS_FIELDS} for q in payload or []]


def fetch_ls_members(term: int) -> list[dict]:
    """Member number, name and seat only; the rest of each record (contact and family details) is dropped here."""
    keep = ("mpsno", "firstName", "lastName", "mpFirstLastName", "stateName", "constName")
    members, page = [], 1
    while True:
        payload = _get_json(LS_MEMBERS_API, {"loksabha": term, "page": page, "size": 600, "locale": "en"})
        members += [{k: m.get(k) for k in keep} for m in payload.get("membersDtoList") or []]
        if page >= ((payload.get("metaDatasDto") or {}).get("totalPages") or 1):
            return members
        page += 1


def fetch_bills(house: str, since: str) -> tuple[list[dict], str]:
    """Bills introduced in `house` on or after `since` (newest first, so paging stops at the first older one)."""
    params = {"loksabha": LOK_SABHA if house == "Lok Sabha" else "", "sessionNo": "", "billName": "", "house": house,
              "ministryName": "", "billType": "", "billCategory": "", "billStatus": "", "introductionDateFrom": "",
              "introductionDateTo": "", "passedInLsDateFrom": "", "passedInLsDateTo": "", "passedInRsDateFrom": "",
              "passedInRsDateTo": "", "size": 500, "locale": "en", "sortOn": "billIntroducedDate", "sortBy": "desc"}
    records, page = [], 1
    while True:
        payload = _get_json(BILLS_API, {**params, "page": page})
        batch = payload.get("records") or []
        records += [b for b in batch if (iso_date(b.get("billIntroducedDate")) or "") >= since]
        older = any((iso_date(b.get("billIntroducedDate")) or "9999") < since for b in batch)
        if not batch or older or page >= (payload.get("_metadata") or {}).get("totalPages", 1):
            break
        page += 1
    source = f"https://sansad.in/{'ls' if house == 'Lok Sabha' else 'rs'}/legislation/bills"
    return records, source


# --- import ---

def _replace(db, model, rows, *criteria):
    q = db.query(model)
    if criteria:
        q = q.filter(*criteria)
    q.delete(synchronize_session=False)
    now = datetime.datetime.utcnow()
    for i in range(0, len(rows), BATCH):
        db.bulk_insert_mappings(model, [{**r, "created_at": now} for r in rows[i:i + BATCH]])


def import_lok_sabha(db, ls_sessions: list[dict], today: datetime.date) -> dict:
    from .import_questions import link_mentions
    names = LokSabhaNames(fetch_ls_members(LOK_SABHA), _get_json(LS_QUESTION_NAMES_API, {"lkNo": LOK_SABHA}),
                          db.query(models.MPActivity.mp_name, models.MPActivity.constituency,
                                   models.MPActivity.state_represented).all())
    rows, per_session = [], {}
    for s in sorted((s for s in ls_sessions if s["lok_sabha"] == LOK_SABHA), key=lambda s: s["session_no"]):
        if s["start_date"] > today.isoformat():
            continue
        records = _cached(f"ls-{LOK_SABHA}-{s['session_no']}", lambda: fetch_ls_session(LOK_SABHA, s["session_no"]),
                          keep=_settled(s["end_date"], today))
        parsed = parse_ls_questions(records, names.resolve)
        per_session[s["session_no"]] = len({(r["question_type"], r["question_number"]) for r in parsed})
        rows += parsed
    if not rows:
        raise RuntimeError("sansad.in returned no Lok Sabha questions; keeping the existing ones")
    Q = models.ParliamentQuestion
    db.query(models.QuestionMention).delete(synchronize_session=False)
    _replace(db, Q, rows, Q.lok_sabha == LOK_SABHA)
    db.commit()
    mentions = link_mentions(db)
    return {"questions_by_session": per_session, "questions": sum(per_session.values()), "rows": len(rows),
            "linked_to_mps_pct": round(100 * names.linked / max(1, names.linked + sum(names.unlinked.values())), 1),
            "names_not_linked": [n for n, _ in names.unlinked.most_common(15)], "purchaser_mentions": mentions,
            "names": names}


def import_rajya_sabha(db, today: datetime.date) -> tuple[dict, list[dict]]:
    sessions = sorted({int(s["ssn_no"]) for s in _get_json(RS_SESSION_LIST_API) or [] if s.get("ssn_no")})
    sessions = [s for s in sessions if s >= RS_FIRST_SESSION]
    if not sessions:
        raise RuntimeError("rsdoc.nic.in listed no Rajya Sabha sessions")
    latest = sessions[-1]
    rows, sittings = [], []
    for s in reversed(sessions):
        # A session is settled once a later one exists, or a month after its last sitting
        dates = parse_rs_sittings(_get_json(RS_SITTINGS_API, {"session": s})) if s == latest else []
        settled = s != latest or _settled(dates[0]["end_date"] if dates else None, today)
        parsed = parse_rs_questions(_cached(f"rs-{s}", lambda: fetch_rs_session(s), keep=settled))
        if s != latest and parsed and max(r["date"] for r in parsed) >= LOK_SABHA_FIRST_SITTING:
            # Sitting dates only for sessions held during the current Lok Sabha (one more slow request each)
            dates = parse_rs_sittings(_cached(f"rs-sittings-{s}", lambda: _get_json(RS_SITTINGS_API, {"session": s}),
                                              keep=True))
        sittings += dates
        rows += parsed
    _replace(db, models.RajyaSabhaQuestion, rows)
    db.commit()
    sitting_ids = {i for (i,) in db.query(models.RajyaSabhaMember.id)}
    return ({"sessions": len(sessions), "from_session": sessions[0], "latest_session": latest, "questions": len(rows),
             "asked_by_sitting_members": sum(1 for r in rows if r["member_id"] in sitting_ids)}, sittings)


def import_bills(db, names: LokSabhaNames | None) -> dict:
    rs_lookup = rajya_sabha_member_ids(db.query(models.RajyaSabhaMember.id, models.RajyaSabhaMember.name,
                                                models.RajyaSabhaMember.name_on_record).all())
    rows = []
    for house in ("Lok Sabha", "Rajya Sabha"):
        records, source = fetch_bills(house, LOK_SABHA_FIRST_SITTING)
        for row in parse_bills(records, source):
            row["house"] = row["house"] or house
            if row["introduced_by"] and row["house"] == "Lok Sabha" and names:
                row["introduced_by"] = names.resolve(row["introduced_by"])
            elif row["introduced_by"] and row["house"] == "Rajya Sabha":
                row["member_id"] = rs_lookup(row["introduced_by"])
            rows.append(row)
    if not rows:
        raise RuntimeError("sansad.in returned no bills; keeping the existing ones")
    _replace(db, models.ParliamentBill, rows)
    db.commit()
    by = Counter((r["house"], r["bill_type"]) for r in rows)
    return {"bills": len(rows), "by_house_and_type": {f"{h} / {t}": n for (h, t), n in sorted(by.items())},
            "became_law": sum(1 for r in rows if r["assented_on"])}


def run_import() -> dict:
    ensure_schema()
    today = datetime.date.today()
    db = SessionLocal()
    summary, errors = {}, {}
    try:
        ls_sessions = parse_ls_sessions(_get_json(LS_SESSIONS_API, {"locale": "en"}))
        names = None
        try:
            ls = import_lok_sabha(db, ls_sessions, today)
            names = ls.pop("names")
            summary["lok_sabha_questions"] = ls
        except Exception as exc:              # keep going: the other datasets don't depend on it
            db.rollback()
            errors["lok_sabha_questions"] = repr(exc)
        rs_sittings = []
        try:
            summary["rajya_sabha_questions"], rs_sittings = import_rajya_sabha(db, today)
        except Exception as exc:
            db.rollback()
            errors["rajya_sabha_questions"] = repr(exc)
        try:
            summary["bills"] = import_bills(db, names)
        except Exception as exc:
            db.rollback()
            errors["bills"] = repr(exc)
        S = models.ParliamentSession
        _replace(db, S, ls_sessions, S.house == "Lok Sabha")
        if "rajya_sabha_questions" in summary:
            _replace(db, S, rs_sittings, S.house == "Rajya Sabha")
        db.commit()
        summary["sessions"] = {"lok_sabha": len(ls_sessions), "rajya_sabha": len(rs_sittings)}
    finally:
        db.close()
    if errors:
        summary["errors"] = errors
    return summary

import asyncio
import csv
import datetime
import difflib
import json
from collections import Counter
import logging
import os
import re
import secrets
import subprocess
import sys
import threading
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from io import StringIO
from urllib.parse import urlsplit
from typing import Iterable, List, Optional, Sequence, Tuple

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response, StreamingResponse
from sqlalchemy import and_, case, desc, func, or_, text
from sqlalchemy.orm import Session

from . import crud, models, schemas
from .brief_worker import generate_and_save_weekly_brief
from .cache import cached
from .memory import keep_in_ram
from . import cache
from .database import ensure_schema, get_db, SessionLocal
from .pib_ingest import PIB_FEEDS, get_cached_pib_releases
from .import_member_terms import career as member_career
from .live.lookup import matching
from .live.sources import BY_KEY as LIVE_SOURCE_KEYS
from .seats import alias as seat_alias
from .person_match import same_person
from .seed import seed_db

logger = logging.getLogger("raven")

MAX_PAGE = 1000
MAX_EXPORT_ROWS = 100_000
ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
    if o.strip()
]

ensure_schema()
scheduler = BackgroundScheduler()


def _warn_if_empty():
    db = SessionLocal()
    try:
        empty = [
            name for name, model in (
                ("electoral bonds", models.ElectoralBond),
                ("NGOs", models.NGO),
                ("MP activity", models.MPActivity),
            )
            if db.query(model).count() == 0
        ]
        if empty:
            logger.warning("No data loaded for: %s. Run `python -m app.cli ingest-all`.", ", ".join(empty))
        has_brief = db.query(models.WeeklyBrief).count() > 0
    finally:
        db.close()
    return has_brief


def _poll_live():
    from .live.poller import poll
    try:
        report = poll()
        if report:
            logger.info("Live poll: %s", {k: v["new_items"] for k, v in report.items()})
    except Exception:
        logger.exception("Live poll failed")


def _search_next_member():
    from .live.people import run_next
    try:
        result = run_next()
        if result:
            logger.info("Member news: %s", result)
    except Exception:
        logger.exception("Member news search failed")


def _import_in_own_process(command: str) -> None:
    """Run a data import as `python -m app.cli <command>`, so the memory it needs is freed when it ends."""
    try:
        done = subprocess.run([sys.executable, "-m", "app.cli", command], stdout=subprocess.DEVNULL,
                              stderr=subprocess.PIPE, text=True, timeout=6 * 3600)
        if done.returncode == 0:
            logger.info("%s finished", command)
        else:
            logger.error("%s failed: %s", command, (done.stderr or "")[-2000:])
    except Exception:
        logger.exception("%s failed", command)


def _refresh_parliament():
    """Daily: the latest sessions of both houses from sansad.in (settled sessions are read from the local cache)."""
    _import_in_own_process("ingest-parliament")


def _refresh_legislative():
    """Weekly re-pull of Lok Sabha activity (the source CSVs update after each session)."""
    _import_in_own_process("ingest-legislative")


def _warm_cache():
    """Every whole-table figure the pages open with: at start-up, then hourly, so no visitor waits for the scans.
    The front page's come first. Arguments must match what the UI asks for (frontend/src/lib/queries.js)."""
    cache.warm([
        (read_donations_stats, {"year": None}), (read_ngo_state_totals, {}), (read_lok_sabha_seats, {}),
        (read_candidate_state_summary, {"house": "Lok Sabha"}), (read_candidate_state_summary, {"house": "Vidhan Sabha"}),
        (read_ngos_stats, {}), (read_insights, {"lang": "en"}), (read_coverage, {}),
        (read_question_stats, {"lok_sabha": None}), (read_question_stats, {"lok_sabha": 18}),
        (read_party_scoreboard, {"min_seats": 1}), (read_bond_flows, {"top": 15}),
        (read_candidate_elections, {}), (read_asset_growth_elections, {}),
        (read_asset_growth, {"sort": "increase", "election": "Lok Sabha 2024", "result": None, "limit": 25}),
        (read_parliament_latest, {}), (read_mp_activity_stats, {}), (read_question_ministries, {}),
        (read_rs_question_stats, {"lok_sabha": None}), (read_rs_question_ministries, {}), (read_data_quality, {}),
    ])


def _warm_live():
    """Every minute: regroup the news after new headlines, and read what the front page and Live tab show. Otherwise
    a visitor pays for that, and on a small server also waits for the database's memory to come back from swap."""
    try:
        with SessionLocal() as db:
            for hours in (12, 24):
                read_live_stories(hours=hours, limit=30, min_outlets=2, language=None, topic=None, db=db)
            read_live_stories(hours=168, limit=5, min_outlets=2, language=None, topic="parliament", db=db)
            read_live_unrest(hours=24, limit=8, db=db)
            read_live_trending(hours=24, per_kind=8, people_limit=15, db=db)
            read_live_states(hours=24, db=db)
            read_live_sources(db=db)
            _live_dicts(db, _live_query(db).order_by(desc(models.LiveItem.published_at)).limit(100).all())
    except Exception:
        logger.exception("Could not refresh the live figures")


@asynccontextmanager
async def lifespan(app: FastAPI):
    keep_in_ram()
    seed_db()
    if not _warn_if_empty():
        # Generate in the background so a slow or missing LLM never blocks startup
        threading.Thread(target=generate_and_save_weekly_brief, daemon=True).start()
    scheduler.add_job(generate_and_save_weekly_brief, "interval", days=7, id="weekly_brief_job")
    if os.getenv("LIVE_ENABLED", "1") == "1":
        # Live feeds: checked every 2 minutes; each source is only fetched when its own interval has passed
        scheduler.add_job(_poll_live, "interval", minutes=2, id="live_poll_job", max_instances=1, coalesce=True)
        if os.getenv("LIVE_PEOPLE_ENABLED", "1") == "1":
            # One member searched on GDELT per run: MPs and Rajya Sabha members daily, then MLAs weekly
            scheduler.add_job(_search_next_member, "interval",
                              minutes=float(os.getenv("LIVE_PEOPLE_INTERVAL_MINUTES", "1")),
                              id="live_people_job", max_instances=1, coalesce=True)
    if os.getenv("ENABLE_SCHEDULED_INGEST") == "1":
        scheduler.add_job(_refresh_legislative, "interval", days=7, id="legislative_refresh_job")
        scheduler.add_job(_refresh_parliament, "interval", days=1, id="parliament_refresh_job",
                          max_instances=1, coalesce=True)
    if cache.DEFAULT_SECONDS > 0:
        scheduler.add_job(_warm_cache, "interval", hours=1, id="warm_cache_job", max_instances=1, coalesce=True)
        scheduler.add_job(_warm_live, "interval", minutes=1, id="warm_live_job", max_instances=1, coalesce=True)
        threading.Thread(target=lambda: (_warm_live(), _warm_cache()), daemon=True).start()
    scheduler.start()
    yield
    scheduler.shutdown()


app = FastAPI(
    title="Raven API",
    description="Factual OSINT tracker for Indian political and foreign influence data",
    version="1.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


RATE_LIMIT_PER_MINUTE = int(os.getenv("RATE_LIMIT_PER_MINUTE", "0") or 0)
_hits: dict[str, deque] = defaultdict(deque)
_hits_lock = threading.Lock()


@app.middleware("http")
async def rate_limit(request, call_next):
    """Simple per-IP limit on /api requests (off unless RATE_LIMIT_PER_MINUTE is set)."""
    if RATE_LIMIT_PER_MINUTE and request.url.path.startswith("/api/"):
        ip = request.client.host if request.client else "unknown"
        now = time.monotonic()
        with _hits_lock:
            window = _hits[ip]
            while window and now - window[0] > 60:
                window.popleft()
            if len(window) >= RATE_LIMIT_PER_MINUTE:
                return JSONResponse({"detail": "Too many requests; please slow down."}, status_code=429,
                                    headers={"Retry-After": "60"})
            window.append(now)
    return await call_next(request)


@app.middleware("http")
async def cache_headers(request, call_next):
    """Let browsers reuse GET responses for two minutes (a reload doesn't refetch every figure); live news and the
    health check are always fetched fresh."""
    response = await call_next(request)
    path = request.url.path
    if (request.method == "GET" and response.status_code == 200 and path.startswith("/api/v1/")
            and not path.startswith(("/api/v1/live", "/api/v1/health")) and "cache-control" not in response.headers):
        response.headers["Cache-Control"] = "public, max-age=120"
    return response


def require_admin(x_admin_key: Optional[str] = Header(None)):
    expected = os.getenv("ADMIN_API_KEY")
    if not expected:
        raise HTTPException(status_code=403, detail="Admin endpoints are disabled (ADMIN_API_KEY not set)")
    if not x_admin_key or not secrets.compare_digest(x_admin_key, expected):
        raise HTTPException(status_code=401, detail="Invalid admin key")


def csv_response(rows: Iterable[dict], columns: Sequence[Tuple[str, str]], filename: str) -> StreamingResponse:
    """Stream rows as CSV. `columns` is a list of (header, dict key)."""
    def generate():
        buf = StringIO()
        writer = csv.writer(buf)
        writer.writerow([header for header, _ in columns])
        yield buf.getvalue()
        for row in rows:
            buf.seek(0)
            buf.truncate(0)
            writer.writerow(["" if row.get(key) is None else row.get(key) for _, key in columns])
            yield buf.getvalue()

    return StreamingResponse(
        generate(),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


def paged(results, total, limit, offset):
    return {"data": results, "total": total, "limit": limit, "offset": offset}


@app.get("/")
def read_root():
    return {"message": "Welcome to Raven API. Go to /docs for API documentation."}


@app.get("/api/v1/health")
def read_health(db: Session = Depends(get_db)):
    """Answers when the API and its database respond (uptime checks, and the UI's "can't reach the API" banner)."""
    db.execute(text("SELECT 1"))
    return {"ok": True}


# --- Parties ---
@app.get("/api/v1/parties", response_model=List[schemas.PartyStatsResponse])
def read_parties(db: Session = Depends(get_db)):
    """Retrieve list of political parties along with total funding and donation counts."""
    return crud.get_parties(db)


# --- Donors ---
@app.get("/api/v1/donors", response_model=List[schemas.DonorResponse])
def read_donors(
    search: Optional[str] = Query(None, description="Search donor names"),
    limit: int = Query(100, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db)
):
    """List and search corporate/individual donors."""
    return crud.get_donors(db, search=search, limit=limit, offset=offset)


# --- Donations ---
DONATION_CSV_COLUMNS = [
    ("Donation ID", "id"), ("Party ID", "party_id"), ("Party Name", "party_name"),
    ("Donor Name", "donor_name"), ("Donor Sector/Industry", "donor_industry"),
    ("Amount (INR)", "amount"), ("Date", "date"), ("Fiscal Year", "year"),
    ("Funding Type", "funding_type"), ("Source Name", "source_name"), ("Source URL", "source_url"),
]


@app.get("/api/v1/donations")
def read_donations(
    party_id: Optional[str] = Query(None, description="Filter by party ID"),
    donor_id: Optional[int] = Query(None, description="Filter by donor ID"),
    year: Optional[int] = Query(None, description="Filter by fiscal year (April-March, start year)"),
    funding_type: Optional[str] = Query(None, description="Filter by funding type"),
    search: Optional[str] = Query(None, description="Search donors or parties"),
    sort: str = Query("amount", pattern="^(amount|newest|oldest)$", description="amount (largest first), newest or oldest"),
    limit: int = Query(100, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
    export_csv: bool = Query(False, description="Export as CSV"),
    db: Session = Depends(get_db)
):
    """Retrieve donations with filtering, searching, and CSV export."""
    filters = dict(party_id=party_id, donor_id=donor_id, year=year, funding_type=funding_type, search=search, sort=sort)
    if export_csv:
        results, _ = crud.get_donations(db, **filters, limit=MAX_EXPORT_ROWS, offset=0)
        return csv_response(results, DONATION_CSV_COLUMNS, "raven_donations.csv")
    results, total = crud.get_donations(db, **filters, limit=limit, offset=offset)
    return paged(results, total, limit, offset)


@app.get("/api/v1/donations/stats", response_model=schemas.DashboardStats)
@cached()
def read_donations_stats(
    year: Optional[int] = Query(None, description="Filter stats by fiscal year"),
    db: Session = Depends(get_db)
):
    """Aggregate statistics for dashboard charts."""
    return crud.get_dashboard_stats(db, year=year)


# --- Candidates ---
@app.get("/api/v1/candidates")
def read_candidates(
    state: Optional[str] = Query(None, description="Filter by candidate state"),
    party_id: Optional[str] = Query(None, description="Filter by party ID"),
    search: Optional[str] = Query(None, description="Search candidate name or constituency"),
    sort_by: Optional[str] = Query(None, description="Sort candidates by 'assets' or 'criminal_cases'"),
    house: Optional[str] = Query(None, description="'Lok Sabha' or 'Vidhan Sabha'"),
    election: Optional[str] = Query(None, description="e.g. 'Lok Sabha 2024', 'Karnataka 2023'"),
    winners_only: bool = Query(False, description="Only election winners (sitting MPs/MLAs)"),
    election_prefix: Optional[str] = Query(None, description="e.g. 'Lok Sabha by-election'"),
    limit: int = Query(100, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db)
):
    """Candidate affidavit dossiers with filtering and sorting. No file export: the data is MyNeta/ADR's (see app/export_release.py)."""
    filters = dict(state=state, party_id=party_id, search=search, sort_by=sort_by,
                   house=house, election=election, winners_only=winners_only, election_prefix=election_prefix)
    results, total = crud.get_candidates(db, **filters, limit=limit, offset=offset)
    return paged(results, total, limit, offset)


@app.get("/api/v1/candidates/elections")
@cached()
def read_candidate_elections(db: Session = Depends(get_db)):
    """Elections with imported affidavits, newest first."""
    rows = db.query(
        models.Candidate.election, models.Candidate.house, models.Candidate.state, models.Candidate.year,
        func.count(models.Candidate.id),
    ).filter(models.Candidate.election.isnot(None))\
     .group_by(models.Candidate.election, models.Candidate.house, models.Candidate.state, models.Candidate.year).all()
    elections = {}
    for election, house, state, year, count in rows:
        e = elections.setdefault(election, {"election": election, "house": house, "year": year, "count": 0,
                                            "state": state if house == "Vidhan Sabha" else None})
        e["count"] += count
    return sorted(elections.values(), key=lambda e: (-e["year"], e["election"]))


@app.get("/api/v1/candidates/parties")
def read_candidate_parties(
    house: Optional[str] = Query(None),
    election: Optional[str] = Query(None),
    winners_only: bool = Query(False),
    election_prefix: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Parties that have candidates in the given view, largest first (for filters)."""
    C = models.Candidate
    n = func.count(C.id)
    q = db.query(models.Party.id, models.Party.name, n).join(C, C.party_id == models.Party.id)
    if house:
        q = q.filter(C.house == house)
    if election:
        q = q.filter(C.election == election)
    if winners_only:
        q = q.filter(C.is_winner.is_(True))
    if election_prefix:
        q = q.filter(C.election.startswith(election_prefix))
    return [{"id": i, "name": name, "count": c}
            for i, name, c in q.group_by(models.Party.id, models.Party.name).order_by(desc(n), models.Party.name)]


@app.get("/api/v1/candidates/state-summary")
@cached()
def read_candidate_state_summary(
    house: str = Query("Lok Sabha", description="'Lok Sabha' (all candidates) or 'Vidhan Sabha' (winners of each state's latest assembly election)"),
    db: Session = Depends(get_db),
):
    """Per-state candidate totals for the map (computed in SQL)."""
    rows = db.query(
        models.Candidate.state,
        func.count(models.Candidate.id),
        func.coalesce(func.sum(models.Candidate.assets), 0.0),
        func.coalesce(func.sum(models.Candidate.criminal_cases), 0),
        func.sum(case((models.Candidate.criminal_cases > 0, 1), else_=0)),
    ).filter(models.Candidate.house == house, *([crud.ASSEMBLY_WINNERS] if house == "Vidhan Sabha" else []),
             *([models.Candidate.election == "Lok Sabha 2024"] if house == "Lok Sabha" else [])).group_by(models.Candidate.state).all()
    return {
        state: {
            "candidate_count": count,
            "total_assets": float(assets),
            "total_cases": int(cases),
            "candidates_with_cases": int(with_cases or 0),
        }
        for state, count, assets, cases, with_cases in rows
    }


@app.get("/api/v1/ngos/state-totals")
@cached()
def read_ngo_state_totals(db: Session = Depends(get_db)):
    """Total declared foreign contributions per state (for the map)."""
    rows = db.query(models.NGO.state, func.sum(models.NGODonation.amount))\
        .join(models.NGODonation, models.NGODonation.ngo_id == models.NGO.id).group_by(models.NGO.state).all()
    return {state: float(total) for state, total in rows}


@app.get("/api/v1/ngos/state-summary/{state}")
def read_ngo_state_summary(state: str, top: int = Query(50, ge=1, le=500), db: Session = Depends(get_db)):
    """NGO totals for one state, computed in SQL, plus the top recipients."""
    in_state = models.NGO.state.ilike(state)
    ngo_count = db.query(func.count(models.NGO.id)).filter(in_state).scalar()
    total, contributions = db.query(
        func.coalesce(func.sum(models.NGODonation.amount), 0.0), func.count(models.NGODonation.id)
    ).join(models.NGO, models.NGO.id == models.NGODonation.ngo_id).filter(in_state).one()
    statuses = dict(
        db.query(models.NGO.registration_status, func.count(models.NGO.id))
        .filter(in_state).group_by(models.NGO.registration_status).all()
    )
    top_ngos, _ = crud.get_ngos(db, state=state, limit=top, offset=0)
    return {
        "state": state,
        "ngos_count": ngo_count,
        "total_funding": float(total),
        "total_donations": contributions,
        "status_counts": statuses,
        "top_ngos": top_ngos,
    }


# --- Sources / Provenance ---
@app.get("/api/v1/sources")
def read_sources():
    """Data providers, links, and licence notes."""
    return [
        {
            "id": "eci_electoral_bonds",
            "provider": "SBI disclosure to the Election Commission of India (21 Mar 2024)",
            "data_scope": "Electoral bond purchases and encashments, matched on unique bond number (encashed 12 Apr 2019 – 24 Jan 2024).",
            "source_url": "https://www.eci.gov.in/disclosure-of-electoral-bonds",
            "license": "Official public disclosure (Supreme Court order)",
            "refresh_frequency": "Static historical archive (scheme struck down Feb 2024)",
            "status": "Imported",
        },
        {
            "id": "myneta_candidates",
            "provider": "MyNeta (ADR)",
            "data_scope": "Candidate self-declared affidavits: education, assets, liabilities, criminal cases.",
            "source_url": "https://myneta.info",
            "license": "Public election affidavits",
            "refresh_frequency": "Election cycles",
            "status": "Not yet imported",
        },
        {
            "id": "fcra_returns",
            "provider": "FCRA annual returns (Ministry of Home Affairs), via the fcra_repo scrape",
            "data_scope": "Foreign contribution received per NGO, FY2016-17 to FY2020-21. Registration status is only shown where verified.",
            "source_url": "https://fcraonline.nic.in",
            "license": "Official government public records",
            "refresh_frequency": "Static snapshot",
            "status": "Imported",
        },
        {
            "id": "lok_sabha_activity",
            "provider": "Vonter / india-representatives-activity (from Lok Sabha records)",
            "data_scope": "18th Lok Sabha MP attendance, debates, questions, and private member bills.",
            "source_url": "https://github.com/Vonter/india-representatives-activity",
            "license": "Public parliamentary records",
            "refresh_frequency": "Sessional",
            "status": "Imported",
        },
        {
            "id": "pib_rss",
            "provider": "Press Information Bureau (PIB) RSS",
            "data_scope": "Official government press releases.",
            "source_url": "https://pib.gov.in",
            "license": "Government press releases",
            "refresh_frequency": "Live, cached 15 minutes",
            "status": "Live",
        },
    ]


# --- PIB RSS Releases ---
@app.get("/api/v1/pib/releases", response_model=schemas.PIBReleaseListResponse)
def read_pib_releases(
    mod_id: Optional[int] = Query(6, ge=1, description="Filter by PIB ModId"),
    regid: Optional[int] = Query(3, ge=1, description="Filter by PIB Regid"),
    search: Optional[str] = Query(None, description="Search PIB title or ministry tag"),
    limit: int = Query(100, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
):
    try:
        releases = get_cached_pib_releases(mod_id, regid)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to fetch PIB releases: {e}")

    if search:
        s = search.lower()
        releases = [
            r for r in releases
            if s in (r.get("title") or "").lower() or s in (r.get("ministry_tag") or "").lower()
        ]
    return paged(releases[offset:offset + limit], len(releases), limit, offset)


@app.post("/api/v1/pib/sync", response_model=schemas.PIBSyncResponse)
def sync_pib_releases():
    total_refreshed = 0
    for feed in PIB_FEEDS:
        try:
            total_refreshed += len(get_cached_pib_releases(feed["mod_id"], feed["regid"], force_refresh=True))
        except Exception:
            logger.exception("PIB sync failed for %s", feed)
    return {"feeds_polled": len(PIB_FEEDS), "releases_added_or_updated": total_refreshed}


# --- NGOs ---
@app.get("/api/v1/ngos")
def read_ngos(
    status: Optional[str] = Query(None, description="Filter by NGO registration status"),
    state: Optional[str] = Query(None, description="Filter by state"),
    sector: Optional[str] = Query(None, description="Filter by sector"),
    search: Optional[str] = Query(None, description="Search NGO name or FCRA registration number"),
    limit: int = Query(100, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db)
):
    """Search NGOs with status, state, and sector filters."""
    results, total = crud.get_ngos(
        db, status=status, state=state, sector=sector, search=search, limit=limit, offset=offset
    )
    return paged(results, total, limit, offset)


@app.get("/api/v1/ngos/stats", response_model=schemas.NGOStats)
@cached()
def read_ngos_stats(db: Session = Depends(get_db)):
    """Aggregate NGO foreign funding statistics, including year-over-year spikes."""
    return crud.get_ngo_stats(db)


@app.get("/api/v1/ngos/{ngo_id}", response_model=schemas.NGODetailResponse)
def read_ngo(ngo_id: int, db: Session = Depends(get_db)):
    """A single NGO with its contribution records."""
    ngo = crud.get_ngo_by_id(db, ngo_id=ngo_id)
    if not ngo:
        raise HTTPException(status_code=404, detail="NGO not found")
    ngo.unusual_years = sorted(crud.unusual_years({d.year: d.amount for d in ngo.donations}))
    return ngo


NGO_DONATION_CSV_COLUMNS = [
    ("Donation ID", "id"), ("NGO ID", "ngo_id"), ("NGO Name", "ngo_name"),
    ("FCRA Number", "fcra_registration_number"), ("NGO State", "ngo_state"),
    ("NGO Sector (inferred from name)", "ngo_sector"), ("Registration Status", "ngo_registration_status"),
    ("Amount (INR)", "amount"), ("Fiscal Year", "year"), ("Source Name", "source_name"), ("Source URL", "source_url"),
]


@app.get("/api/v1/ngo-donations")
def read_ngo_donations(
    ngo_id: Optional[int] = Query(None, description="Filter by NGO ID"),
    year: Optional[int] = Query(None, description="Filter by fiscal year (start year)"),
    search: Optional[str] = Query(None, description="Search NGO name or registration"),
    limit: int = Query(100, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
    export_csv: bool = Query(False, description="Export as CSV"),
    db: Session = Depends(get_db)
):
    """Foreign contribution records with filters and CSV export."""
    filters = dict(ngo_id=ngo_id, year=year, search=search)
    if export_csv:
        results, _ = crud.get_ngo_donations(db, **filters, limit=MAX_EXPORT_ROWS, offset=0)
        return csv_response(results, NGO_DONATION_CSV_COLUMNS, "raven_ngo_foreign_funding.csv")
    results, total = crud.get_ngo_donations(db, **filters, limit=limit, offset=offset)
    return paged(results, total, limit, offset)


# --- Legislative Activity & Attendance Monitor ---
MP_ACTIVITY_CSV_COLUMNS = [
    ("MP Activity ID", "id"), ("MP Name", "mp_name"), ("Party Name", "party_name"),
    ("State", "state_represented"), ("Constituency", "constituency"), ("Attendance Pct", "attendance_pct"),
    ("Debates Count", "debates_count"), ("Questions Count", "questions_count"),
    ("Bills Introduced", "bills_introduced"), ("Source URL", "official_url"),
]


@app.get("/api/v1/mp-activity")
def read_mp_activity(
    state: Optional[str] = Query(None),
    party_name: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    outlier: Optional[str] = Query(None),
    sort_by: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
    export_csv: bool = Query(False),
    db: Session = Depends(get_db)
):
    filters = dict(state=state, party_name=party_name, search=search, outlier=outlier, sort_by=sort_by)
    if export_csv:
        results, _ = crud.get_mp_activity(db, **filters, limit=MAX_EXPORT_ROWS, offset=0)
        return csv_response(results, MP_ACTIVITY_CSV_COLUMNS, "raven_mp_activity.csv")
    results, total = crud.get_mp_activity(db, **filters, limit=limit, offset=offset)
    return paged(results, total, limit, offset)


@app.get("/api/v1/mp-activity/stats", response_model=schemas.MPActivityStats)
@cached()
def read_mp_activity_stats(db: Session = Depends(get_db)):
    return crud.get_mp_activity_stats(db)


@app.get("/api/v1/legislators", deprecated=True)
def read_legislators(
    state: Optional[str] = Query(None),
    party_id: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    outlier: Optional[str] = Query(None),
    sort_by: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db)
):
    """Deprecated alias for /api/v1/mp-activity with legacy field names."""
    results, total = crud.get_legislators(
        db, state=state, party_id=party_id, search=search,
        outlier=outlier, sort_by=sort_by, limit=limit, offset=offset
    )
    return paged(results, total, limit, offset)


@app.get("/api/v1/legislators/stats", response_model=schemas.LegislatorStats, deprecated=True)
def read_legislator_stats(db: Session = Depends(get_db)):
    return crud.get_legislator_stats(db)


@app.get("/api/v1/legislative/bills", response_model=schemas.LegislativeBillListResponse)
def read_legislative_bills(
    status: Optional[str] = Query(None, description="Filter by bill status"),
    limit: int = Query(100, ge=1, le=MAX_PAGE),
    db: Session = Depends(get_db)
):
    results, total = crud.get_legislative_bills(db, status=status, limit=limit)
    return {"data": results, "total": total, "limit": limit}


@app.get("/api/v1/legislative/state/{state_name}", response_model=schemas.LegislativeStateDossierResponse)
def read_legislative_state_dossier(state_name: str, db: Session = Depends(get_db)):
    return crud.get_legislative_state_dossier(db, state_name)


# --- AI Brief ---
@app.get("/api/v1/brief/latest")
def read_latest_brief(db: Session = Depends(get_db)):
    """Latest AI-generated brief. Generation happens in the background, never on request."""
    brief = db.query(models.WeeklyBrief).order_by(models.WeeklyBrief.created_at.desc()).first()
    if not brief:
        return {"brief_unavailable": True}

    try:
        citation = json.loads(brief.source_citation) if brief.source_citation else {}
    except ValueError:
        citation = {"sources": []}

    return {
        "id": brief.id,
        "brief_text": brief.brief_text,
        "source_citation": citation,
        "created_at": brief.created_at,
    }


# --- State Dossier: map click -> party funding + candidate affidavit averages ---
@app.get("/api/v1/political/state-dossier/{state}")
def read_state_dossier(
    state: str,
    year: Optional[int] = Query(None, description="Filter affidavit year"),
    db: Session = Depends(get_db)
):
    """
    Party-wise electoral bond totals (national: the disclosure has no state field)
    plus candidate affidavit averages for the requested state.
    """
    total_bonds = func.sum(models.Donation.amount)
    party_rows = db.query(
        models.Donation.party_id,
        models.Party.name,
        total_bonds,
        func.count(models.Donation.id),
    ).join(models.Party, models.Donation.party_id == models.Party.id)\
     .filter(models.Donation.funding_type == "Electoral Bond")\
     .group_by(models.Donation.party_id, models.Party.name)\
     .order_by(desc(total_bonds))\
     .all()

    party_funding = [
        {
            "party_id": pid,
            "party_name": pname,
            "total_bonds_inr": float(total),
            "total_bonds_crore": round(float(total) / 1e7, 2),
            "bond_transactions": cnt,
        }
        for pid, pname, total, cnt in party_rows
    ]

    cand_filter = [models.Candidate.state.ilike(state)]
    if year:
        cand_filter.append(models.Candidate.year == year)

    count, avg_assets, avg_liabilities, avg_criminal = db.query(
        func.count(models.Candidate.id),
        func.coalesce(func.avg(models.Candidate.assets), 0.0),
        func.coalesce(func.avg(models.Candidate.liabilities), 0.0),
        func.coalesce(func.avg(models.Candidate.criminal_cases), 0.0),
    ).filter(*cand_filter).one()

    party_candidate_rows = db.query(
        models.Candidate.party_id,
        models.Party.name,
        func.count(models.Candidate.id).label("candidate_count"),
        func.avg(models.Candidate.assets),
        func.avg(models.Candidate.criminal_cases),
    ).join(models.Party, models.Candidate.party_id == models.Party.id)\
     .filter(*cand_filter)\
     .group_by(models.Candidate.party_id, models.Party.name)\
     .order_by(desc("candidate_count"))\
     .all()

    party_candidates = [
        {
            "party_id": pid,
            "party_name": pname,
            "candidate_count": cnt,
            "avg_assets_crore": round(float(avg or 0) / 1e7, 2),
            "avg_criminal_cases": round(float(crim or 0), 2),
        }
        for pid, pname, cnt, avg, crim in party_candidate_rows
    ]

    return {
        "state": state,
        "year_filter": year,
        "total_candidates": count,
        "avg_net_worth_crore": round((avg_assets - avg_liabilities) / 1e7, 2),
        "avg_assets_crore": round(avg_assets / 1e7, 2),
        "avg_liabilities_crore": round(avg_liabilities / 1e7, 2),
        "avg_criminal_cases": round(avg_criminal, 2),
        "party_funding_national": party_funding,
        "party_candidates_state": party_candidates,
        "data_sources": [
            {
                "label": "Electoral Bond Encashment",
                "note": "National-level totals; the disclosure has no state field",
                "url": "https://www.eci.gov.in/disclosure-of-electoral-bonds",
            },
            {
                "label": "Candidate Affidavits",
                "note": "Self-declared in election nomination forms (ADR/MyNeta)",
                "url": "https://myneta.info",
            },
        ],
    }


# --- Electoral Bonds Raw Archive ---
@app.get("/api/v1/electoral-bonds")
def read_electoral_bonds(
    party_name: Optional[str] = Query(None, description="Filter by party name (partial match)"),
    donor_name: Optional[str] = Query(None, description="Filter by donor name (partial match)"),
    year: Optional[int] = Query(None, description="Filter by fiscal year"),
    limit: int = Query(100, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db)
):
    """Raw electoral bond archive: donor_name, party_name, amount, date, bank_branch."""
    q = db.query(models.ElectoralBond)
    if party_name:
        q = q.filter(models.ElectoralBond.party_name.ilike(f"%{party_name}%"))
    if donor_name:
        q = q.filter(models.ElectoralBond.donor_name.ilike(f"%{donor_name}%"))
    if year:
        q = q.filter(models.ElectoralBond.fiscal_year == year)
    total = q.order_by(None).with_entities(func.count(models.ElectoralBond.id)).scalar()
    rows = q.order_by(models.ElectoralBond.amount.desc()).offset(offset).limit(limit).all()
    data = [
        {
            "id": r.id,
            "donor_name": r.donor_name,
            "party_name": r.party_name,
            "amount": r.amount,
            "date": r.date,
            "bank_branch": r.bank_branch,
            "fiscal_year": r.fiscal_year,
            "source_name": r.source_name,
        }
        for r in rows
    ]
    return paged(data, total, limit, offset)


# --- Admin ---
@app.post("/api/v1/admin/ingest-electoral-bonds", dependencies=[Depends(require_admin)])
def trigger_electoral_bond_ingest():
    """Re-import electoral bonds (requires X-Admin-Key header) and regenerate the brief."""
    from .import_electoral_bonds import run_import
    try:
        summary = run_import()
    except FileNotFoundError as e:
        raise HTTPException(status_code=500, detail=str(e))

    threading.Thread(target=generate_and_save_weekly_brief, daemon=True).start()
    return {"status": "ok", "message": "Electoral bond import complete. Brief regeneration triggered.", "summary": summary}


# --- Donor profile: merged spellings, party split, timeline, sourced events ---
@app.get("/api/v1/donors/{donor_id}")
def read_donor_profile(donor_id: int, db: Session = Depends(get_db)):
    donor = db.get(models.Donor, donor_id)
    if not donor:
        raise HTTPException(status_code=404, detail="Donor not found")

    eb = models.Donation.funding_type == "Electoral Bond"
    by_party = db.query(
        models.Party.id, models.Party.name, func.sum(models.Donation.amount), func.count(models.Donation.id)
    ).join(models.Donation, models.Donation.party_id == models.Party.id)\
     .filter(models.Donation.donor_id == donor_id, eb)\
     .group_by(models.Party.id, models.Party.name)\
     .order_by(desc(func.sum(models.Donation.amount))).all()

    month = func.substr(models.Donation.date, 1, 7)
    timeline = db.query(month, models.Donation.party_id, func.sum(models.Donation.amount))\
        .filter(models.Donation.donor_id == donor_id, eb, models.Donation.date.isnot(None))\
        .group_by(month, models.Donation.party_id).order_by(month).all()

    aliases = db.query(models.DonorAlias.raw_name, models.DonorAlias.bond_count)\
        .filter(models.DonorAlias.donor_id == donor_id).order_by(desc(models.DonorAlias.bond_count)).all()
    events = db.query(models.EntityEvent).filter(models.EntityEvent.donor_id == donor_id)\
        .order_by(models.EntityEvent.event_date).all()
    named_in = db.query(models.ParliamentQuestion, models.QuestionMention.matched_text)\
        .join(models.QuestionMention, models.QuestionMention.question_id == models.ParliamentQuestion.id)\
        .filter(models.QuestionMention.donor_name == donor.name)\
        .order_by(desc(models.ParliamentQuestion.date)).limit(100).all()

    return {
        "id": donor.id,
        "name": donor.name,
        "industry": donor.industry,
        "total_amount": sum(float(t) for _, _, t, _ in by_party),
        "bond_count": sum(c for *_, c in by_party),
        "spellings_in_source": [{"raw_name": n, "bond_count": c} for n, c in aliases],
        "by_party": [
            {"party_id": pid, "party_name": name, "amount": float(t), "bond_count": c}
            for pid, name, t, c in by_party
        ],
        "monthly_encashments": [
            {"month": m, "party_id": pid, "amount": float(t)} for m, pid, t in timeline
        ],
        "events": [
            {
                "id": e.id, "event_date": e.event_date, "event_type": e.event_type,
                "description": e.description, "source_name": e.source_name, "source_url": e.source_url,
            }
            for e in events
        ],
        "questions_naming": [{**_question_dict(q), "matched_text": t} for q, t in named_in],
        "note": "Dates are encashment dates. Events are loaded from a sourced CSV and shown for "
                "reference only; a date overlap is not evidence of a connection.",
    }


# --- Lok Sabha seats (for the constituency map) ---
@app.get("/api/v1/seats/lok-sabha-2024")
@cached()
def read_lok_sabha_seats(db: Session = Depends(get_db)):
    """Per seat: winner (with affidavit figures), number of candidates, how many declared cases, and the MP's id."""
    C = models.Candidate
    rows = db.query(C.state, C.constituency, func.count(C.id), func.sum(case((C.criminal_cases > 0, 1), else_=0)))\
        .filter(C.election == "Lok Sabha 2024").group_by(C.state, C.constituency).all()
    winners = {(w.state, w.constituency): w for w in
               db.query(C).filter(C.election == "Lok Sabha 2024", C.is_winner.is_(True))}
    party_names = dict(db.query(models.Party.id, models.Party.name))
    mps_by_seat = {}   # a seat refilled at a by-election has two MP records: pick the one that is the winner
    for mp in db.query(models.MPActivity):
        for name in (mp.constituency, seat_alias(mp.state_represented, mp.constituency)):
            if name:
                mps_by_seat.setdefault((mp.state_represented, _seat_key(name)), []).append(mp)

    seats = {}
    for state, seat, n, with_cases in rows:
        w = winners.get((state, seat))
        seats[f"{state}|{seat}"] = {
            "state": state, "constituency": seat, "candidates": n, "candidates_with_cases": int(with_cases or 0),
            "mp_id": next((mp.id for mp in mps_by_seat.get((state, _seat_key(seat)), [])
                           if w and same_person(w.name, mp.mp_name)), None),
            "winner": None if not w else {
                "name": w.name, "party_id": w.party_id, "party": party_names.get(w.party_id, w.party_id),
                "criminal_cases": w.criminal_cases, "assets": w.assets, "source_url": w.source_url,
            },
        }
    return seats


# --- Key facts: deterministic, sourced statements for the front page ---
@app.get("/api/v1/insights")
@cached()
def read_insights(lang: str = Query("en", pattern="^(en|hi)$"), db: Session = Depends(get_db)):
    """Plain factual statements computed from the data. Each carries what it links to; no generated wording."""
    D, C, P = models.Donation, models.Candidate, models.Party
    facts = []

    def pct(a, b):
        return round(100 * a / b) if b else 0

    eb = D.funding_type == "Electoral Bond"
    total = db.query(func.coalesce(func.sum(D.amount), 0.0)).filter(eb).scalar()
    top_party = db.query(P.id, P.name, func.sum(D.amount)).join(D, D.party_id == P.id).filter(eb)\
        .group_by(P.id, P.name).order_by(desc(func.sum(D.amount))).first()
    if total and top_party:
        facts.append({"id": "top_party", "kind": "bonds",
                      "text_hi": f"{top_party[1]} को चुनावी बॉन्ड की कुल राशि का {pct(top_party[2], total)}% मिला "
                                 f"(₹{total / 1e7:,.0f} करोड़ में से ₹{top_party[2] / 1e7:,.0f} करोड़)।",
                      "text": f"{top_party[1]} encashed {pct(top_party[2], total)}% of all electoral bond money "
                              f"(₹{top_party[2] / 1e7:,.0f} Cr of ₹{total / 1e7:,.0f} Cr).",
                      "link": {"party": top_party[0]}})

    parties_per_donor = func.count(func.distinct(D.party_id))
    spread = db.query(models.Donor.id, models.Donor.name, parties_per_donor)\
        .join(D, D.donor_id == models.Donor.id).filter(eb, models.Donor.name != "UNKNOWN DONOR")\
        .group_by(models.Donor.id, models.Donor.name).order_by(desc(parties_per_donor)).first()
    if spread and spread[2] > 1:
        many = db.query(func.count()).select_from(
            db.query(D.donor_id).filter(eb).group_by(D.donor_id).having(func.count(func.distinct(D.party_id)) >= 5).subquery()
        ).scalar()
        facts.append({"id": "spread", "kind": "bonds",
                      "text_hi": f"{many} खरीदारों के बॉन्ड 5 या अधिक दलों ने भुनाए; सबसे अधिक दलों ({spread[2]}) को "
                                 f"{spread[1]} के बॉन्ड मिले।",
                      "text": f"{many} purchasers' bonds were encashed by 5 or more parties; bonds bought by "
                              f"{spread[1]} were encashed by the most ({spread[2]} parties).",
                      "link": {"donor": spread[0]}})

    mps = db.query(C).filter(C.election == "Lok Sabha 2024", C.is_winner.is_(True))
    n_mps = mps.order_by(None).count()
    if n_mps:
        with_cases = mps.filter(C.criminal_cases > 0).order_by(None).count()
        crorepati = mps.filter(C.assets >= 1e7).order_by(None).count()
        facts.append({"id": "mp_cases", "kind": "candidates",
                      "text_hi": f"2024 में चुने गए {pct(with_cases, n_mps)}% लोकसभा सांसदों ने अपने शपथपत्र में लंबित "
                                 f"आपराधिक मामले घोषित किए ({n_mps} में से {with_cases})।",
                      "text": f"{pct(with_cases, n_mps)}% of Lok Sabha MPs elected in 2024 declared pending criminal "
                              f"cases in their affidavits ({with_cases} of {n_mps}).",
                      "link": {"tab": "candidates"}})
        facts.append({"id": "mp_crorepati", "kind": "candidates",
                      "text_hi": f"2024 के {pct(crorepati, n_mps)}% सांसदों ने ₹1 करोड़ या उससे अधिक की संपत्ति घोषित की।",
                      "text": f"{pct(crorepati, n_mps)}% of 2024 MPs declared assets of ₹1 crore or more.",
                      "link": {"tab": "candidates"}})
        richest = mps.order_by(desc(C.assets)).first()
        facts.append({"id": "mp_richest", "kind": "candidates",
                      "text_hi": f"2024 के सांसदों में सबसे अधिक घोषित संपत्ति: {richest.name} ({richest.constituency}, "
                                 f"{richest.state}), ₹{richest.assets / 1e7:,.0f} करोड़।",
                      "text": f"Highest declared assets among 2024 MPs: {richest.name} ({richest.constituency}, "
                              f"{richest.state}), ₹{richest.assets / 1e7:,.0f} Cr.",
                      "link": {"url": richest.source_url}})

    mla = db.query(C.state, func.count(C.id), func.sum(case((C.criminal_cases > 0, 1), else_=0)))\
        .filter(crud.ASSEMBLY_WINNERS).group_by(C.state).all()
    if mla:
        n, k = sum(r[1] for r in mla), sum(int(r[2] or 0) for r in mla)
        state, sn, sk = max((r for r in mla if r[1] >= 20), key=lambda r: (r[2] or 0) / r[1], default=mla[0])
        facts.append({"id": "mla_cases", "kind": "candidates",
                      "text_hi": f"{pct(k, n)}% वर्तमान विधायकों ने लंबित आपराधिक मामले घोषित किए; सबसे अधिक अनुपात "
                                 f"{state} में है ({pct(int(sk or 0), sn)}%)।",
                      "text": f"{pct(k, n)}% of MLAs elected in each state's latest assembly election declared pending criminal cases; the highest share is in "
                              f"{state} ({pct(int(sk or 0), sn)}%).",
                      "link": {"state": state}})

    ngo_total = db.query(func.coalesce(func.sum(models.NGODonation.amount), 0.0)).scalar()
    top_ngo = db.query(models.NGO.id, models.NGO.name, func.sum(models.NGODonation.amount))\
        .join(models.NGODonation, models.NGODonation.ngo_id == models.NGO.id)\
        .group_by(models.NGO.id, models.NGO.name).order_by(desc(func.sum(models.NGODonation.amount))).first()
    if ngo_total and top_ngo:
        facts.append({"id": "ngo_top", "kind": "ngos",
                      "text_hi": f"एनजीओ ने वित्त वर्ष 2016-17 से 2020-21 के बीच ₹{ngo_total / 1e7:,.0f} करोड़ का विदेशी अंशदान "
                                 f"घोषित किया; सबसे बड़ा प्राप्तकर्ता {top_ngo[1]} (₹{top_ngo[2] / 1e7:,.0f} करोड़) रहा।",
                      "text": f"NGOs declared ₹{ngo_total / 1e7:,.0f} Cr of foreign contributions in FY2016-17 to "
                              f"FY2020-21; the largest recipient was {top_ngo[1]} (₹{top_ngo[2] / 1e7:,.0f} Cr).",
                      "link": {"ngo": top_ngo[0]}})

    growth = [(a.assets, a.previous_assets) for a in db.query(models.AssetComparison)
              .filter(models.AssetComparison.election == "Lok Sabha 2024")]
    if growth:
        up = sum(n > p for n, p in growth)
        pcts = sorted(100 * (n - p) / p for n, p in growth if p)
        med = round(pcts[len(pcts) // 2]) if pcts else 0
        facts.append({"id": "asset_growth", "kind": "candidates",
                      "text": f"Of {len(growth)} MPs elected in 2019 who stood again in 2024, {up} declared more assets "
                              f"in 2024; the median increase was {med}%.",
                      "text_hi": f"2019 में चुने गए जिन {len(growth)} सांसदों ने 2024 में फिर चुनाव लड़ा, उनमें से {up} ने "
                                 f"2024 में अधिक संपत्ति घोषित की; औसत (माध्यिका) वृद्धि {med}% रही।",
                      "link": {"tab": "candidates"}})

    Q = models.ParliamentQuestion
    top_min = db.query(Q.ministry, crud.QUESTIONS).filter(Q.lok_sabha == 18, Q.ministry.isnot(None))\
        .group_by(Q.ministry).order_by(desc(crud.QUESTIONS)).first()
    if top_min:
        facts.append({"id": "questions_ministry", "kind": "parliament",
                      "text_hi": f"18वीं लोकसभा में अब तक सबसे अधिक प्रश्न {top_min[0]} से जुड़े रहे ({top_min[1]:,})।",
                      "text": f"The most-questioned ministry in the 18th Lok Sabha so far is {top_min[0]} "
                              f"({top_min[1]:,} questions).",
                      "link": {"tab": "legislative"}})
    for f in facts:
        hi = f.pop("text_hi", None)
        if lang == "hi" and hi:
            f["text"] = hi
    return facts


# --- Bond flows: largest purchasers -> parties ---
@app.get("/api/v1/bonds/flows")
@cached()
def read_bond_flows(top: int = Query(15, ge=5, le=40), db: Session = Depends(get_db)):
    """Sankey-ready flows from the largest identified purchasers to the parties that encashed their bonds."""
    D = models.Donation
    amount = func.sum(D.amount)
    eb = [D.funding_type == "Electoral Bond"]
    top_donors = db.query(models.Donor.id, models.Donor.name, amount)\
        .join(D, D.donor_id == models.Donor.id)\
        .filter(*eb, models.Donor.name != "UNKNOWN DONOR")\
        .group_by(models.Donor.id, models.Donor.name).order_by(desc(amount)).limit(top).all()
    ids = [d for d, _, _ in top_donors]
    flows = db.query(D.donor_id, D.party_id, amount).filter(*eb, D.donor_id.in_(ids))\
        .group_by(D.donor_id, D.party_id).all()
    party_names = dict(db.query(models.Party.id, models.Party.name))

    nodes, index = [], {}

    def node(key, label, kind, ref):
        if key not in index:
            index[key] = len(nodes)
            nodes.append({"name": label, "kind": kind, "ref": ref})
        return index[key]

    for d, name, _ in top_donors:
        node(f"d{d}", name, "purchaser", d)
    links = [
        {"source": node(f"d{d}", "", "purchaser", d),
         "target": node(f"p{p}", p, "party", p),
         "value": float(a), "party_name": party_names.get(p, p)}
        for d, p, a in sorted(flows, key=lambda f: -f[2])
    ]
    total = sum(float(a) for _, _, a in top_donors)
    all_total = db.query(func.coalesce(amount, 0.0)).filter(*eb).scalar()
    return {"nodes": nodes, "links": links, "covered_amount": total,
            "share_of_all_bonds": round(100 * total / all_total, 1) if all_total else 0}


# --- Declared assets, 2019 -> 2024, for 2019 MPs who stood again ---
def _myneta_id(url: str | None) -> int | None:
    m = re.search(r"candidate_id=(\d+)", url or "")
    return int(m.group(1)) if m else None


@app.get("/api/v1/asset-growth/elections")
@cached()
def read_asset_growth_elections(db: Session = Depends(get_db)):
    A = models.AssetComparison
    return [{"election": e, "previous_election": p, "count": n} for e, p, n in
            db.query(A.election, A.previous_election, func.count(A.id)).group_by(A.election, A.previous_election)
            .order_by(desc(A.election == "Lok Sabha 2024"), A.election)]


@app.get("/api/v1/asset-growth")
@cached()
def read_asset_growth(
    sort: str = Query("increase", pattern="^(increase|pct|assets|decrease)$"),
    election: str = Query("Lok Sabha 2024"),
    result: Optional[str] = Query(None, pattern="^(won|lost)$", description="2024 result"),
    limit: int = Query(50, ge=1, le=MAX_PAGE),
    db: Session = Depends(get_db),
):
    """MyNeta's comparison of declared assets in 2019 and 2024 affidavits, joined to 2024 candidate records."""
    C = models.Candidate
    # Only the columns used below, as plain rows: whole Candidate objects for 8,000 people are slow to build
    cands = {_myneta_id(c.source_url): c for c in
             db.query(C.source_url, C.party_id, C.state, C.constituency, C.is_winner).filter(C.election == election)}
    party_names = dict(db.query(models.Party.id, models.Party.name))
    rows = []
    comparisons = db.query(models.AssetComparison).filter(models.AssetComparison.election == election).all()
    previous = comparisons[0].previous_election if comparisons else None
    for a in comparisons:
        c = cands.get(a.myneta_id)
        # Assembly records hold winners only, so a match there means re-elected
        won = bool(c and c.is_winner)
        if (result == "won" and not won) or (result == "lost" and won):
            continue
        rows.append({
            "name": a.name, "party": party_names.get(c.party_id, a.party) if c else a.party,
            "party_id": c.party_id if c else None,
            "state": c.state if c else None, "constituency": c.constituency if c else None,
            "won": won, "assets_now": a.assets, "assets_before": a.previous_assets,
            "increase": a.assets - a.previous_assets,
            "pct": round(100 * (a.assets - a.previous_assets) / a.previous_assets, 1) if a.previous_assets else None,
            "remarks": a.remarks, "comparison_url": a.source_url,
        })
    pcts = sorted(r["pct"] for r in rows if r["pct"] is not None)
    summary = {
        "count": len(rows),
        "increased": sum(r["increase"] > 0 for r in rows),
        "doubled_or_more": sum(r["pct"] is not None and r["pct"] >= 100 for r in rows),
        "median_pct": pcts[len(pcts) // 2] if pcts else None,
        "won": sum(r["won"] for r in rows),
    }
    key = {"increase": lambda r: r["increase"], "pct": lambda r: r["pct"] or 0,
           "assets": lambda r: r["assets_now"], "decrease": lambda r: -r["increase"]}[sort]
    rows.sort(key=key, reverse=True)
    return {"election": election, "previous_election": previous, "summary": summary, "rows": rows[:limit],
            "note": f"Self-declared assets in {previous} and {election} affidavits of members elected in {previous} who "
                    "stood again (MyNeta). A change in declared assets is not by itself evidence of wrongdoing."}


# --- Party scoreboard: one row per party across datasets ---
@app.get("/api/v1/parties/scoreboard")
@cached()
def read_party_scoreboard(min_seats: int = Query(1, ge=0), db: Session = Depends(get_db)):
    """Bonds received, 2024 MPs, sitting MLAs and declared-case shares per party."""
    D, C = models.Donation, models.Candidate
    cases = func.sum(case((C.criminal_cases > 0, 1), else_=0))
    bonds = {pid: (float(a), n) for pid, a, n in db.query(D.party_id, func.sum(D.amount), func.count(D.id))
             .filter(D.funding_type == "Electoral Bond").group_by(D.party_id)}
    ls = {pid: (n, int(k or 0), int(w or 0), float(av or 0)) for pid, n, k, w, av in db.query(
        C.party_id, func.count(C.id), cases, func.sum(case((C.is_winner.is_(True), 1), else_=0)),
        func.avg(case((C.is_winner.is_(True), C.assets), else_=None)),
    ).filter(C.election == "Lok Sabha 2024").group_by(C.party_id)}
    mla = {pid: (n, int(k or 0)) for pid, n, k in db.query(C.party_id, func.count(C.id), cases)
           .filter(crud.ASSEMBLY_WINNERS).group_by(C.party_id)}
    rs = dict(db.query(models.RajyaSabhaMember.party_id, func.count(models.RajyaSabhaMember.id))
              .filter(models.RajyaSabhaMember.party_id.isnot(None)).group_by(models.RajyaSabhaMember.party_id))
    names = dict(db.query(models.Party.id, models.Party.name))

    def pct(a, b):
        return round(100 * a / b, 1) if b else None

    rows = []
    for pid in set(bonds) | set(ls) | set(mla) | set(rs):
        b_amt, b_n = bonds.get(pid, (0.0, 0))
        ls_n, ls_k, mps, mp_assets = ls.get(pid, (0, 0, 0, 0.0))
        mla_n, mla_k = mla.get(pid, (0, 0))
        if mps + mla_n + rs.get(pid, 0) < min_seats and not b_amt:
            continue
        rows.append({
            "party_id": pid, "party": names.get(pid, pid),
            "bonds_amount": b_amt, "bonds_count": b_n,
            "ls_candidates": ls_n, "ls_candidates_with_cases": ls_k, "ls_candidates_with_cases_pct": pct(ls_k, ls_n),
            "mps_2024": mps, "avg_mp_assets": mp_assets or None, "rajya_sabha": rs.get(pid, 0),
            "mlas": mla_n, "mlas_with_cases": mla_k, "mlas_with_cases_pct": pct(mla_k, mla_n),
        })
    rows.sort(key=lambda r: (r["mps_2024"] + r["mlas"], r["bonds_amount"]), reverse=True)
    return rows


# --- Rajya Sabha ---
def _rs_dict(m) -> dict:
    return {"id": m.id, "name": m.name, "name_hi": m.name_hi, "party": m.party_name, "party_id": m.party_id,
            "state": m.state, "term_start": m.term_start, "term_end": m.term_end, "terms_served": m.terms_served,
            "is_minister": bool(m.is_minister), "source_url": m.source_url}


@app.get("/api/v1/rajya-sabha")
def read_rajya_sabha(state: Optional[str] = Query(None), party_id: Optional[str] = Query(None),
                     q: Optional[str] = Query(None, max_length=100), minister: Optional[bool] = Query(None),
                     db: Session = Depends(get_db)):
    """Sitting members of the Rajya Sabha (sansad.in)."""
    R = models.RajyaSabhaMember
    query = db.query(R)
    if state:
        query = query.filter(R.state == state)
    if party_id:
        query = query.filter(R.party_id == party_id)
    if q:
        query = query.filter(or_(R.name.ilike(f"%{q}%"), R.name_hi.ilike(f"%{q}%")))
    if minister is not None:
        query = query.filter(R.is_minister.is_(minister))
    members = query.order_by(R.state, R.name).all()
    by_party = Counter(m.party_name or "Unknown" for m in db.query(R))
    return {"total": len(members), "data": [_rs_dict(m) for m in members],
            "seats_by_party": [{"party": p, "members": n} for p, n in by_party.most_common()],
            "source": "https://sansad.in/rs/members"}


# Rajya Sabha questions (sansad.in, served from rsdoc.nic.in). Declared before /rajya-sabha/{member_id}.
RS_QUESTION_CSV_COLUMNS = [
    ("Session", "session_no"), ("Date", "date"), ("Title", "title"), ("Type", "question_type"),
    ("Ministry", "ministry"), ("Asked by", "representative"), ("Official answer (PDF)", "official_url"),
]


def _rs_question_dict(q):
    return {"id": q.id, "house": "Rajya Sabha", "session_no": q.session_no, "date": q.date, "title": q.title,
            "question_type": q.question_type, "ministry": q.ministry, "representative": q.member_name,
            "member_id": q.member_id, "official_url": q.official_url}


def _during_lok_sabha(db, column, lok_sabha: Optional[int]):
    """Filters for dates within a Lok Sabha's term (its first sitting to the next one's), from the session calendar."""
    if not lok_sabha:
        return []
    S = models.ParliamentSession
    start = db.query(func.min(S.start_date)).filter(S.house == "Lok Sabha", S.lok_sabha == lok_sabha).scalar()
    end = db.query(func.min(S.start_date)).filter(S.house == "Lok Sabha", S.lok_sabha == lok_sabha + 1).scalar()
    if not start:
        return [column.is_(None)]          # calendar not loaded: match nothing rather than everything
    return [column >= start] + ([column < end] if end else [])


@app.get("/api/v1/rajya-sabha/questions")
def read_rs_questions(
    search: Optional[str] = Query(None, description="Words in the question title"),
    ministry: Optional[str] = Query(None),
    representative: Optional[str] = Query(None, description="Member name (partial match)"),
    member_id: Optional[int] = Query(None, description="sansad.in member number"),
    session_no: Optional[int] = Query(None),
    lok_sabha: Optional[int] = Query(None, ge=15, le=18, description="Answered during this Lok Sabha's term"),
    limit: int = Query(50, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
    export_csv: bool = Query(False),
    db: Session = Depends(get_db),
):
    """Rajya Sabha questions since 2009, newest first, each linked to its official answer."""
    R = models.RajyaSabhaQuestion
    q = db.query(R).filter(*_during_lok_sabha(db, R.date, lok_sabha))
    if search:
        for word in search.split()[:6]:
            q = q.filter(R.title.ilike(f"%{word}%"))
    if ministry:
        q = q.filter(R.ministry == ministry)
    if representative:
        q = q.filter(R.member_name.ilike(f"%{representative}%"))
    if member_id is not None:
        q = q.filter(R.member_id == member_id)
    if session_no is not None:
        q = q.filter(R.session_no == session_no)
    total = q.order_by(None).with_entities(func.count(R.id)).scalar()
    ordered = q.order_by(desc(R.date), desc(R.question_number), R.id)
    if export_csv:
        rows = (_rs_question_dict(x) for x in ordered.limit(MAX_EXPORT_ROWS).yield_per(5000))
        return csv_response(rows, RS_QUESTION_CSV_COLUMNS, "raven_rajya_sabha_questions.csv")
    return paged([_rs_question_dict(x) for x in ordered.offset(offset).limit(limit)], total, limit, offset)


@app.get("/api/v1/rajya-sabha/questions/stats")
@cached()
def read_rs_question_stats(lok_sabha: Optional[int] = Query(None, ge=15, le=18), db: Session = Depends(get_db)):
    R = models.RajyaSabhaQuestion
    flt = _during_lok_sabha(db, R.date, lok_sabha)
    n = func.count(R.id)
    year = func.substr(R.date, 1, 4)
    sitting = {i for (i,) in db.query(models.RajyaSabhaMember.id)}
    askers = db.query(R.member_id, func.max(R.member_name), n).filter(*flt, R.member_id.isnot(None))\
        .group_by(R.member_id).order_by(desc(n)).limit(10)
    return {
        "total": db.query(n).filter(*flt).scalar(),
        "date_range": list(db.query(func.min(R.date), func.max(R.date)).filter(*flt).one()),
        "by_ministry": [{"ministry": m, "count": c} for m, c in
                        db.query(R.ministry, n).filter(*flt).group_by(R.ministry).order_by(desc(n)).limit(15)],
        "by_year": [{"year": y, "count": c} for y, c in db.query(year, n).filter(*flt).group_by(year).order_by(year)],
        "top_askers": [{"representative": name, "member_id": mid if mid in sitting else None, "count": c}
                       for mid, name, c in askers],
    }


@app.get("/api/v1/rajya-sabha/questions/ministries")
@cached()
def read_rs_question_ministries(db: Session = Depends(get_db)):
    R = models.RajyaSabhaQuestion
    return [m for (m,) in db.query(R.ministry).filter(R.ministry.isnot(None)).distinct().order_by(R.ministry)]


@app.get("/api/v1/rajya-sabha/{member_id}")
def read_rajya_sabha_member(member_id: int, db: Session = Depends(get_db)):
    m = db.get(models.RajyaSabhaMember, member_id)
    if not m:
        raise HTTPException(status_code=404, detail="Member not found")
    R, B = models.RajyaSabhaQuestion, models.ParliamentBill
    asked = db.query(R).filter(R.member_id == member_id)
    n = func.count(R.id)
    return {
        **_rs_dict(m),
        "questions_total": asked.order_by(None).count(),
        "questions_since": db.query(func.min(R.date)).filter(R.member_id == member_id).scalar(),
        "questions_by_ministry": [{"ministry": mi, "count": c} for mi, c in db.query(R.ministry, n)
                                  .filter(R.member_id == member_id).group_by(R.ministry).order_by(desc(n)).limit(8)],
        "recent_questions": [_rs_question_dict(x) for x in asked.order_by(desc(R.date), desc(R.question_number)).limit(30)],
        "bills": [_bill_dict(b) for b in db.query(B).filter(B.member_id == member_id).order_by(desc(B.introduced_on))],
    }


# --- Party profile: money in, representatives, affidavits, parliament ---
@app.get("/api/v1/parties/{party_id}/profile")
def read_party_profile(party_id: str, db: Session = Depends(get_db)):
    party = db.get(models.Party, party_id)
    if not party:
        raise HTTPException(status_code=404, detail="Party not found")
    D, C = models.Donation, models.Candidate
    eb = [D.party_id == party_id, D.funding_type == "Electoral Bond"]
    amount = func.sum(D.amount)

    bond_total, bond_count = db.query(func.coalesce(amount, 0.0), func.count(D.id)).filter(*eb).one()
    by_year = db.query(D.year, amount, func.count(D.id)).filter(*eb).group_by(D.year).order_by(D.year).all()
    top = db.query(models.Donor.id, models.Donor.name, amount, func.count(D.id))\
        .join(D, D.donor_id == models.Donor.id).filter(*eb)\
        .group_by(models.Donor.id, models.Donor.name).order_by(desc(amount)).limit(16).all()
    undisclosed = next((float(t) for _, n, t, _ in top if n == "UNKNOWN DONOR"), 0.0)

    def reps(*flt):
        return db.query(C).filter(C.party_id == party_id, *flt)

    mps = reps(C.election == "Lok Sabha 2024", C.is_winner.is_(True)).order_by(C.state, C.constituency).all()
    mla_by_state = db.query(C.state, C.election, func.count(C.id))\
        .filter(C.party_id == party_id, crud.ASSEMBLY_WINNERS)\
        .group_by(C.state, C.election).order_by(desc(func.count(C.id))).all()
    ls_count, ls_with_cases, ls_avg_assets = db.query(
        func.count(C.id), func.sum(case((C.criminal_cases > 0, 1), else_=0)), func.avg(C.assets),
    ).filter(C.party_id == party_id, C.election == "Lok Sabha 2024").one()
    mla_count, mla_with_cases = db.query(
        func.count(C.id), func.sum(case((C.criminal_cases > 0, 1), else_=0)),
    ).filter(C.party_id == party_id, crud.ASSEMBLY_WINNERS).one()

    attendance, mp_rows, attendance_rows = db.query(
        func.avg(models.MPActivity.attendance_pct), func.count(models.MPActivity.id),
        func.count(models.MPActivity.attendance_pct))\
        .filter(models.MPActivity.party_name == party.name).one()
    R = models.RajyaSabhaMember
    rs_members = db.query(R).filter(R.party_id == party_id).order_by(R.state, R.name).all()

    return {
        "id": party.id,
        "name": party.name,
        "bonds": {
            "total": float(bond_total), "count": bond_count, "undisclosed_purchaser_amount": undisclosed,
            "by_fiscal_year": [{"year": y, "amount": float(a), "count": n} for y, a, n in by_year],
            "top_purchasers": [{"id": i, "name": n, "amount": float(a), "count": c}
                               for i, n, a, c in top if n != "UNKNOWN DONOR"][:15],
        },
        "lok_sabha_2024": {
            "candidates": ls_count, "winners": len(mps),
            "candidates_declaring_cases": int(ls_with_cases or 0),
            "avg_declared_assets": float(ls_avg_assets or 0),
            "mps": [{"id": m.id, "name": m.name, "constituency": m.constituency, "state": m.state,
                     "assets": m.assets, "criminal_cases": m.criminal_cases, "source_url": m.source_url} for m in mps],
        },
        "assemblies": {
            "mlas": mla_count, "mlas_declaring_cases": int(mla_with_cases or 0),
            "by_state": [{"state": st, "election": e, "mlas": n} for st, e, n in mla_by_state],
        },
        "rajya_sabha": {"members": len(rs_members), "list": [_rs_dict(m) for m in rs_members]},
        "parliament": {"mps_with_activity_data": mp_rows, "mps_with_attendance": attendance_rows,
                       "avg_attendance_pct": round(float(attendance), 1) if attendance is not None else None},
        "notes": [
            "Bond totals are encashments into this party's accounts, 12 Apr 2019 – 24 Jan 2024 (SBI disclosure, 21 Mar 2024).",
            "Representatives are matched by MyNeta's party label; post-split factions are separate parties.",
            "'Declaring cases' means pending criminal cases declared in the affidavit, not convictions.",
        ],
    }


# --- Candidate / MLA profile ---
@app.get("/api/v1/candidates/{candidate_id}/profile")
def read_candidate_profile(candidate_id: int, db: Session = Depends(get_db)):
    C = models.Candidate
    c = db.get(C, candidate_id)
    if not c:
        raise HTTPException(status_code=404, detail="Candidate not found")
    party = db.get(models.Party, c.party_id)
    comparison = db.query(models.AssetComparison).filter(
        models.AssetComparison.election == c.election,
        models.AssetComparison.myneta_id == _myneta_id(c.source_url)).first()
    seat = db.query(C).filter(C.election == c.election, C.state == c.state, C.constituency == c.constituency)\
        .order_by(desc(C.is_winner), desc(C.assets)).all()

    mp_id = None
    if c.house == "Lok Sabha" and c.is_winner:
        for mp in db.query(models.MPActivity).filter(models.MPActivity.state_represented == c.state):
            if _seat_key(c.constituency) in (_seat_key(mp.constituency), _seat_key(seat_alias(mp.state_represented, mp.constituency))) \
                    and same_person(c.name, mp.mp_name):   # a by-election winner is not the MP they replaced
                mp_id = mp.id
                break

    return {
        "id": c.id, "name": c.name, "party_id": c.party_id, "party": party.name if party else c.party_id,
        "state": c.state, "constituency": c.constituency, "election": c.election, "house": c.house,
        "is_winner": c.is_winner, "assets": c.assets, "liabilities": c.liabilities,
        "criminal_cases": c.criminal_cases, "education": c.education, "source_url": c.source_url,
        "mp_id": mp_id,
        "asset_change": None if not comparison else {
            "previous_election": comparison.previous_election, "previous_assets": comparison.previous_assets,
            "assets": comparison.assets, "remarks": comparison.remarks, "comparison_url": comparison.source_url,
        },
        "seat_field": [
            {"id": o.id, "name": o.name, "party_id": o.party_id, "is_winner": o.is_winner,
             "assets": o.assets, "criminal_cases": o.criminal_cases}
            for o in seat
        ],
        "notes": [
            "Figures are self-declared in the election affidavit (MyNeta / ADR).",
            "'Criminal cases' are pending cases declared, not convictions.",
        ] + (["Assembly records hold winners only, so other candidates in this seat are not listed."]
             if c.house == "Vidhan Sabha" else []),
    }


# --- MP profile: affidavit + parliamentary record ---
def _seat_key(constituency: str | None) -> str:
    """Constituency name normalised for matching across sources ('Bastar (ST)' == 'BASTAR')."""
    return re.sub(r"[^a-z]", "", re.sub(r"\((sc|st)\)", "", (constituency or "").lower()))


@app.get("/api/v1/mps/{mp_id}/profile")
def read_mp_profile(mp_id: int, db: Session = Depends(get_db)):
    mp = db.get(models.MPActivity, mp_id)
    if not mp:
        raise HTTPException(status_code=404, detail="MP not found")
    C, Q = models.Candidate, models.ParliamentQuestion

    # One MP per seat, so the 2024 winner in the same state and constituency is this MP's affidavit
    # If the seat was refilled at a by-election, the by-election winner's affidavit is the sitting MP's
    state_winners = db.query(C).filter(C.house == "Lok Sabha", C.is_winner.is_(True), C.state == mp.state_represented).all()
    aliased = seat_alias(mp.state_represented, mp.constituency)
    seat_winners = [c for c in state_winners
                    if _seat_key(c.constituency) in (_seat_key(mp.constituency), _seat_key(aliased))]
    if not seat_winners:
        # Sources spell some seats differently ("Baharaich"/"Bahraich"); accept one clear close match in the state
        close = difflib.get_close_matches(_seat_key(mp.constituency),
                                          {_seat_key(c.constituency) for c in state_winners}, n=2, cutoff=0.75)
        if len(close) == 1 or (len(close) == 2 and difflib.SequenceMatcher(None, _seat_key(mp.constituency), close[0]).ratio()
                               - difflib.SequenceMatcher(None, _seat_key(mp.constituency), close[1]).ratio() > 0.1):
            seat_winners = [c for c in state_winners if _seat_key(c.constituency) == close[0]]
    seat_winners.sort(key=lambda c: (c.election != "Lok Sabha 2024", c.election or ""), reverse=True)
    # Only the same person's affidavit: a seat can change hands at a by-election, so a seat match alone is not enough.
    # With no clear name match nothing is shown, rather than another person's assets and declared cases.
    affidavit = next((c for c in seat_winners if _seat_key(c.name) == _seat_key(mp.mp_name)), None) \
        or next((c for c in seat_winners if same_person(c.name, mp.mp_name)), None)
    # Earlier terms (same seat, compatible name) let questions follow the member's own spelling in each term
    terms = member_career(db, mp)
    asked_by = or_(Q.representative == mp.mp_name,
                   *[and_(Q.lok_sabha == t.lok_sabha, Q.representative == t.name) for t in terms])
    q = db.query(Q).filter(asked_by)
    by_ministry = db.query(Q.ministry, func.count(Q.id)).filter(asked_by)\
        .group_by(Q.ministry).order_by(desc(func.count(Q.id))).limit(8).all()
    PB = models.ParliamentBill
    if db.query(PB.id).filter(PB.house == "Lok Sabha").first():      # read from sansad.in: current and complete
        bills = [{"title": b.title, "status": b.status, "introduced_on": b.introduced_on,
                  "official_url": b.text_url or b.source_url}
                 for b in db.query(PB).filter(PB.house == "Lok Sabha", PB.introduced_by == mp.mp_name)
                 .order_by(desc(PB.introduced_on))]
    else:
        bills = [{"title": b.bill_title, "status": b.current_status, "introduced_on": b.introduced_on,
                  "official_url": b.official_url}
                 for b in db.query(models.LegislativeBill).filter(models.LegislativeBill.introduced_by == mp.mp_name)
                 .order_by(desc(models.LegislativeBill.introduced_on))]
    # A party can exist under its bond-data code and MyNeta's label; prefer the short code
    party = db.query(models.Party.id).filter(models.Party.name == mp.party_name)\
        .order_by(func.length(models.Party.id), models.Party.id).limit(1).scalar()

    return {
        "id": mp.id, "name": mp.mp_name, "party": mp.party_name, "party_id": party,
        "constituency": mp.constituency, "state": mp.state_represented,
        "activity": {
            "attendance_pct": mp.attendance_pct, "debates": mp.debates_count,
            "questions": mp.questions_count, "private_member_bills": mp.bills_introduced,
            "source_url": mp.official_url,
        },
        "asset_change_since_2019": None if not affidavit else next((
            {"assets_2019": x.previous_assets, "assets_2024": x.assets, "comparison_url": x.source_url}
            # MyNeta ids are only unique within one election, so scope the lookup
            for x in db.query(models.AssetComparison).filter(
                models.AssetComparison.election == affidavit.election,
                models.AssetComparison.myneta_id == _myneta_id(affidavit.source_url))), None),
        "affidavit": None if not affidavit else {
            "name_on_affidavit": affidavit.name, "election": affidavit.election, "assets": affidavit.assets,
            "liabilities": affidavit.liabilities, "criminal_cases": affidavit.criminal_cases,
            "education": affidavit.education, "source_url": affidavit.source_url,
        },
        "career": [
            {"lok_sabha": t.lok_sabha, "name": t.name, "constituency": t.constituency, "party": t.party,
             "attendance_pct": t.attendance_pct, "debates": t.debates, "questions": t.questions,
             "private_member_bills": t.private_member_bills, "term_start": t.term_start, "term_end": t.term_end}
            for t in terms
        ],
        "questions_total": q.order_by(None).count(),
        "questions_by_ministry": [{"ministry": m, "count": n} for m, n in by_ministry],
        "recent_questions": [_question_dict(x) for x in q.order_by(desc(Q.date)).limit(30)],
        "bills": bills,
        "notes": [
            "Affidavit matched by constituency, state and name. If the name on the affidavit is not clearly the same person, no affidavit is shown.",
            "Earlier terms are linked only when the seat, state and name all match; terms in a different seat are not shown.",
            "Questions cover the 15th-18th Lok Sabha for the linked terms.",
            "'Criminal cases' are pending cases declared in the affidavit, not convictions.",
        ],
    }


# --- Live: headlines from public feeds, linked to Raven entities ---
def _live_dicts(db, items):
    ids = [i.id for i in items]
    mentions = {}
    if ids:
        for m in db.query(models.LiveMention).filter(models.LiveMention.item_id.in_(ids)):
            mentions.setdefault(m.item_id, []).append({"kind": m.kind, "ref": m.ref, "label": m.label})
    names = dict(db.query(models.LiveSource.key, models.LiveSource.name))
    def source(i):   # GDELT finds articles on many sites: name the site, not GDELT
        if i.source_key.startswith("gdelt"):
            return urlsplit(i.url).netloc.removeprefix("www.") + " (via GDELT)"
        return names.get(i.source_key, i.source_key)
    return [{
        "id": i.id, "title": i.title, "url": i.url, "source_key": i.source_key, "source": source(i),
        "category": i.category, "language": i.language,
        "published_at": i.published_at.isoformat() + "Z", "time_estimated": bool(i.time_estimated),
        "date_only": bool(i.date_only), "genre": i.genre, "mentions": mentions.get(i.id, []),
    } for i in items]


def _live_query(db, category=None, source=None, kind=None, ref=None, q=None, language=None, topic=None):
    from .live.topics import topic_condition
    L = models.LiveItem
    query = db.query(L)
    if topic:
        query = query.filter(topic_condition(L.title, topic))
    if category:
        query = query.filter(L.category == category)
    if language:
        query = query.filter(L.language == language)
    if source:
        query = query.filter(L.source_key == source)
    if q:
        # Every typed word in the title, or a headline naming someone whose name matches in any spelling
        words = and_(*[L.title.ilike(f"%{word}%") for word in q.split()[:6]])
        named = matching(db, q)
        if named:
            M = models.LiveMention
            ids = db.query(M.item_id).filter(or_(*[and_(M.kind == m["kind"], M.ref == m["ref"]) for m in named]))
            words = or_(words, L.id.in_(ids))
        query = query.filter(words)
    if kind and ref:
        query = query.join(models.LiveMention, models.LiveMention.item_id == L.id)\
            .filter(models.LiveMention.kind == kind, models.LiveMention.ref == ref)
    return query


@app.get("/api/v1/live")
def read_live(
    category: Optional[str] = Query(None), source: Optional[str] = Query(None),
    kind: Optional[str] = Query(None, pattern="^(mp|rs|mla|person|party|purchaser|state)$"), ref: Optional[str] = Query(None),
    q: Optional[str] = Query(None, max_length=100), language: Optional[str] = Query(None, max_length=5),
    topic: Optional[str] = Query(None, pattern="^(parliament)$", description="Headlines about a topic, by title words"),
    before_id: Optional[int] = Query(None), limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
):
    """Latest headlines from live sources (title, link, time only), with the Raven entities they name."""
    L = models.LiveItem
    query = _live_query(db, category, source, kind, ref, q, language, topic)
    if before_id:   # page on from that item, in the same (time, id) order as the list
        cursor = db.get(L, before_id)
        if cursor is not None:
            query = query.filter(or_(L.published_at < cursor.published_at,
                                     and_(L.published_at == cursor.published_at, L.id < cursor.id)))
    items = query.order_by(desc(L.published_at), desc(L.id)).limit(limit).all()
    # The stream continues from the newest item collected, which need not be the newest by publication time
    out = {"data": _live_dicts(db, items), "latest_id": db.query(func.max(L.id)).scalar() or 0}
    if q:   # the names the search also matched, so the UI can say "also matching Abhijeet Dipke"
        out["matched"] = [{k: m[k] for k in ("kind", "ref", "label")} for m in matching(db, q, min_headlines=2)]
    return out


@app.get("/api/v1/live/rss")
def read_live_rss(
    request: Request,
    category: Optional[str] = Query(None), source: Optional[str] = Query(None),
    kind: Optional[str] = Query(None, pattern="^(mp|rs|mla|person|party|purchaser|state)$"), ref: Optional[str] = Query(None),
    q: Optional[str] = Query(None, max_length=100), language: Optional[str] = Query(None, max_length=5),
    topic: Optional[str] = Query(None, pattern="^(parliament)$", description="Headlines about a topic, by title words"),
    db: Session = Depends(get_db),
):
    """The same headlines as /live, as an RSS feed: follow an MP, party, purchaser, state or topic in any feed reader."""
    from email.utils import format_datetime
    from xml.sax.saxutils import escape, quoteattr
    L = models.LiveItem
    items = _live_query(db, category, source, kind, ref, q, language, topic).order_by(desc(L.published_at), desc(L.id)).limit(50).all()
    names = dict(db.query(models.LiveSource.key, models.LiveSource.name))
    homepages = dict(db.query(models.LiveSource.key, models.LiveSource.homepage))
    about = []
    if kind and ref:
        label = db.query(models.LiveMention.label).filter(models.LiveMention.kind == kind, models.LiveMention.ref == ref).limit(1).scalar()
        about.append(f"naming {label or ref}")
    if category:
        about.append(f"in {category}")
    if language:
        about.append(f"in {language}")
    if q:
        about.append(f'matching "{q}"')
    if topic:
        about.append(f"about {topic.capitalize()}")
    title = "Raven live headlines" + (" " + ", ".join(about) if about else "")
    rfc822 = lambda d: format_datetime(d.replace(tzinfo=datetime.timezone.utc))  # noqa: E731
    entries = "".join(
        "<item>"
        f"<title>{escape(i.title)}</title><link>{escape(i.url)}</link><guid isPermaLink=\"true\">{escape(i.url)}</guid>"
        f"<pubDate>{rfc822(i.published_at)}</pubDate><category>{escape(i.category)}</category>"
        f"<source url={quoteattr(homepages.get(i.source_key) or '')}>{escape(names.get(i.source_key, i.source_key))}</source>"
        "</item>" for i in items)
    xml = ('<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>'
           f"<title>{escape(title)}</title><link>https://github.com/kart747/Raven</link>"
           f"<description>{escape(title)}. Headlines link to the publishers; tags are exact name matches.</description>"
           f"<lastBuildDate>{rfc822(datetime.datetime.utcnow())}</lastBuildDate><ttl>10</ttl>"
           f"{entries}</channel></rss>")
    return Response(xml, media_type="application/rss+xml; charset=utf-8")


_stories_cache: dict = {}


@app.get("/api/v1/live/stories")
def read_live_stories(hours: int = Query(12, ge=1, le=168), limit: int = Query(20, ge=1, le=100),
                      min_outlets: int = Query(2, ge=1, le=20), language: Optional[str] = Query(None, max_length=5),
                      topic: Optional[str] = Query(None, pattern="^(parliament)$"),
                      db: Session = Depends(get_db)):
    """Recent headlines grouped into stories, ranked by how many different publishers carry each one."""
    from urllib.parse import urlsplit
    from .live.stories import group, representative
    from .live.topics import matches
    if hours > 72 and not topic:   # a week of every headline is too many to group on request
        raise HTTPException(status_code=422, detail="hours above 72 need a topic")
    L = models.LiveItem
    key = (hours, language, topic, db.query(func.max(L.id)).scalar() or 0)   # recomputed only when new headlines arrive
    if key not in _stories_cache:
        query = db.query(L.id, L.title, L.language, L.published_at, L.source_key)\
            .filter(L.published_at >= datetime.datetime.utcnow() - datetime.timedelta(hours=hours),
                    L.genre.is_(None))   # reporting only: opinion and party publications don't make a story bigger
        if language:
            query = query.filter(L.language == language)
        rows = [r._asdict() for r in query if not topic or matches(r.title, topic)]   # in Python: far quicker than ILIKEs
        publisher = {k: urlsplit(h or "").netloc.removeprefix("www.") or k
                     for k, h in db.query(models.LiveSource.key, models.LiveSource.homepage)}
        ranked = []
        for g in group(rows):
            outlets = {publisher.get(r["source_key"], r["source_key"]) for r in g}
            ranked.append({"outlets": len(outlets), "latest": max(r["published_at"] for r in g),
                           "ids": [r["id"] for r in g], "lead": representative(g)["id"]})
        ranked.sort(key=lambda s: (s["outlets"], s["latest"]), reverse=True)
        if len(_stories_cache) > 32:
            _stories_cache.clear()
        _stories_cache[key] = ranked
    chosen = [s for s in _stories_cache[key] if s["outlets"] >= min_outlets][:limit]
    by_id = {d["id"]: d for d in _live_dicts(db, db.query(L).filter(L.id.in_([i for s in chosen for i in s["ids"]])).all())}
    stories = []
    for s in chosen:
        items = sorted((by_id[i] for i in s["ids"] if i in by_id), key=lambda d: d["published_at"], reverse=True)
        if not items:
            continue
        lead = by_id.get(s["lead"], items[0])
        seen, mentions = set(), []
        for d in items:
            for m in d["mentions"]:
                if (m["kind"], m["ref"]) not in seen:
                    seen.add((m["kind"], m["ref"]))
                    mentions.append(m)
        stories.append({"lead": lead, "outlets": s["outlets"], "headlines": len(items), "items": items,
                        "first_seen": min(d["published_at"] for d in items), "latest": items[0]["published_at"],
                        "mentions": mentions})
    return {"hours": hours, "stories": stories,
            "note": "Grouped automatically by the words headlines share; a story can be split in two or joined with a "
                    "related one. Outlets are distinct publishers."}


@app.get("/api/v1/live/states")
def read_live_states(hours: int = Query(24, ge=1, le=24 * 14), db: Session = Depends(get_db)):
    """Headlines naming each state over the last N hours (for the map)."""
    since = datetime.datetime.utcnow() - datetime.timedelta(hours=hours)
    M, L = models.LiveMention, models.LiveItem
    rows = db.query(M.ref, func.count(func.distinct(M.item_id))).join(L, L.id == M.item_id)\
        .filter(M.kind == "state", L.published_at >= since).group_by(M.ref).all()
    return {"hours": hours, "states": {ref: n for ref, n in rows},
            "note": "Headlines that name the state exactly, in English or an Indian language. Coverage varies by state."}


_unrest_cache: dict = {}


@app.get("/api/v1/live/unrest")
def read_live_unrest(hours: int = Query(24, ge=6, le=72), limit: int = Query(8, ge=1, le=30),
                     db: Session = Depends(get_db)):
    """Protests and unrest in India's news over the last N hours: how much more than usual (`level`), the stories
    carried by the most publishers, and the states they name. Found by words in headlines; see live/unrest.py."""
    from .live.unrest import summarise
    L = models.LiveItem
    key = (hours, db.query(func.max(L.id)).scalar() or 0)   # recomputed only when new headlines arrive
    if key not in _unrest_cache:
        _unrest_cache.clear()
        _unrest_cache[key] = summarise(db, hours)
    summary = _unrest_cache[key]
    chosen = [s for s in summary["stories"] if s["outlets"] >= 2][:limit]
    by_id = {d["id"]: d for d in _live_dicts(db, db.query(L).filter(L.id.in_([i for s in chosen for i in s["ids"]])).all())}
    stories = []
    for s in chosen:
        items = sorted((by_id[i] for i in s["ids"] if i in by_id), key=lambda d: d["published_at"], reverse=True)
        if items:
            stories.append({"lead": by_id.get(s["lead"], items[0]), "outlets": s["outlets"], "headlines": len(items),
                            "items": items[:4], "states": s["states"], "latest": items[0]["published_at"]})
    return {**{k: v for k, v in summary.items() if k != "stories"}, "stories": stories,
            "note": "Found automatically from words in headlines (protest, strike, bandh, clash, curfew and their "
                    "equivalents in Indian languages); it can miss a story or include an unrelated one. Headlines "
                    "about other countries are left out. Opinion pieces and party publications are not counted."}


@app.post("/api/v1/live/member-news")
async def refresh_member_news(kind: str = Query(..., pattern="^(mp|rs|mla)$"), ref: int = Query(...),
                              db: Session = Depends(get_db)):
    """Search GDELT now for headlines naming this MP, Rajya Sabha member or MLA (at most once an hour per member)."""
    model = {"mp": models.MPActivity, "rs": models.RajyaSabhaMember, "mla": models.Candidate}[kind]
    member = db.get(model, ref)
    if member is None or (kind == "mla" and not (member.house == "Vidhan Sabha" and member.is_winner)):
        raise HTTPException(status_code=404, detail="Member not found")
    from .live.people import refresh_one
    return await asyncio.to_thread(refresh_one, kind, str(ref))


@app.get("/api/v1/live/sources")
def read_live_sources(db: Session = Depends(get_db)):
    """Each live source with its health: last fetch, last success, status and items collected."""
    S = models.LiveSource
    since = datetime.datetime.utcnow() - datetime.timedelta(hours=24)
    recent = dict(db.query(models.LiveItem.source_key, func.count(models.LiveItem.id))
                  .filter(models.LiveItem.fetched_at >= since).group_by(models.LiveItem.source_key))
    fmt = lambda d: d.isoformat() + "Z" if d else None  # noqa: E731
    return [{
        "key": s.key, "name": s.name, "category": s.category, "homepage": s.homepage, "language": s.language,
        "last_fetch_at": fmt(s.last_fetch_at), "last_ok_at": fmt(s.last_ok_at), "last_status": s.last_status,
        "failures": s.consecutive_failures, "items_total": s.items_total, "items_24h": recent.get(s.key, 0),
    } for s in db.query(S).order_by(S.category, S.name) if s.key in LIVE_SOURCE_KEYS]


@app.get("/api/v1/live/trending")
def read_live_trending(hours: int = Query(24, ge=1, le=24 * 14), per_kind: int = Query(8, ge=1, le=30),
                       people_limit: int = Query(15, ge=1, le=50), db: Session = Depends(get_db)):
    """Raven entities, and anyone else, named most often in news headlines over the last N hours. `people` ranks
    members of Parliament and MLAs (exact name links) together with other people (detected automatically and
    listed only when two or more publishers named them)."""
    from urllib.parse import urlsplit
    since = datetime.datetime.utcnow() - datetime.timedelta(hours=hours)
    M, L = models.LiveMention, models.LiveItem
    n = func.count(func.distinct(M.item_id))
    news = (L.published_at >= since, L.genre.is_(None))
    rows = db.query(M.kind, M.ref, func.max(M.label), n).join(L, L.id == M.item_id).filter(*news)\
        .group_by(M.kind, M.ref).order_by(desc(n)).all()
    publishers = defaultdict(set)   # GDELT items come from many publishers: count the sites the links point to
    for ref, url in db.query(M.ref, L.url).join(L, L.id == M.item_id).filter(M.kind == "person", *news):
        publishers[ref].add(urlsplit(url).netloc.removeprefix("www."))
    out = {"mp": [], "rs": [], "mla": [], "person": [], "party": [], "purchaser": [], "state": []}
    people = []
    for kind, ref, label, count in rows:
        if kind == "person" and len(publishers[ref]) < 2:
            continue
        row = {"ref": ref, "label": label, "headlines": count}
        if kind == "person":
            row["publishers"] = len(publishers[ref])
        if len(out[kind]) < per_kind:
            out[kind].append(row)
        if kind in ("mp", "rs", "mla", "person") and len(people) < people_limit:
            people.append({"kind": kind, **row})
    total = db.query(func.count(L.id)).filter(*news).scalar()
    return {"hours": hours, "headlines": total, "trending": out, "people": people,
            "note": "Counts of news headlines that name the entity exactly; opinion pieces and party publications are not "
                    "counted. Being named is not an indication of anything else.",
            "people_note": "MPs, Rajya Sabha members and MLAs are exact name matches. Other people are detected "
                           "automatically in English headlines and can include errors; each is shown only when two or "
                           "more publishers named them."}


@app.post("/api/v1/live/search-news")
async def search_live_news(q: str = Query(..., min_length=3, max_length=60, pattern=r'^[^"()\[\]{}<>:;=*]+$')):
    """Search GDELT now for headlines containing this name or phrase (at most once an hour per phrase). Read the
    results with /api/v1/live?q=..."""
    from .live.people import search_news
    return await asyncio.to_thread(search_news, q)


@app.get("/api/v1/live/entity")
def read_live_entity(kind: str = Query(..., pattern="^(mp|rs|mla|person|party|purchaser|state)$"), ref: str = Query(...),
                     db: Session = Depends(get_db)):
    """How often news headlines named one entity lately, its rank among entities of that kind, and which
    publishers named it. Opinion pieces and party publications are counted separately."""
    M, L = models.LiveMention, models.LiveItem
    now_ = datetime.datetime.utcnow()
    mine = db.query(L).join(M, M.item_id == L.id).filter(M.kind == kind, M.ref == ref)
    def count(hours, genre_filter):
        return mine.filter(L.published_at >= now_ - datetime.timedelta(hours=hours), genre_filter).count()
    news_24h = count(24, L.genre.is_(None))
    rank = None
    if news_24h:
        n = func.count(func.distinct(M.item_id))
        ahead = db.query(M.ref).join(L, L.id == M.item_id)\
            .filter(M.kind == kind, L.published_at >= now_ - datetime.timedelta(hours=24), L.genre.is_(None))\
            .group_by(M.ref).having(n > news_24h).count()
        rank = ahead + 1
    names = dict(db.query(models.LiveSource.key, models.LiveSource.name))
    week = now_ - datetime.timedelta(days=7)
    publishers = db.query(L.source_key, func.count(L.id)).join(M, M.item_id == L.id)\
        .filter(M.kind == kind, M.ref == ref, L.published_at >= week, L.genre.is_(None))\
        .group_by(L.source_key).order_by(desc(func.count(L.id))).all()
    return {
        "news_24h": news_24h, "news_7d": count(24 * 7, L.genre.is_(None)),
        "opinion_7d": count(24 * 7, L.genre.isnot(None)), "rank_24h": rank,
        "publishers_7d": [{"source": names.get(k, k), "headlines": c} for k, c in publishers],
        "note": "News headlines that name this exactly. Rank is among all entities of this kind named in the last 24 hours. "
                "Opinion pieces and party publications are counted apart.",
    }


@app.get("/api/v1/live/stream")
async def stream_live(request: Request, after: int = Query(0, ge=0)):
    """Server-sent events: pushes each new headline as it is collected, after headline `after` (0: from now)."""
    async def events():
        last = after
        if not last:
            db = SessionLocal()
            try:
                last = db.query(func.max(models.LiveItem.id)).scalar() or 0
            finally:
                db.close()
        idle = 0
        def newer_than(item_id):
            db = SessionLocal()
            try:
                rows = db.query(models.LiveItem).filter(models.LiveItem.id > item_id)\
                    .order_by(models.LiveItem.id).limit(100).all()
                return _live_dicts(db, rows)
            finally:
                db.close()

        while not await request.is_disconnected():
            payload = await asyncio.to_thread(newer_than, last)   # keep blocking DB work off the event loop
            for item in payload:
                last = max(last, item["id"])
                yield f"event: item\ndata: {json.dumps(item)}\n\n"
            idle = 0 if payload else idle + 1
            if idle % 3 == 0:
                yield ": keep-alive\n\n"
            await asyncio.sleep(10)

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# --- Search across every dataset ---
@app.get("/api/v1/search")
def search_everything(
    q: str = Query(..., min_length=2, max_length=100),
    per_group: int = Query(5, ge=1, le=20),
    db: Session = Depends(get_db),
):
    """One query across purchasers (incl. raw SBI spellings), candidates, NGOs, MPs and questions."""
    like = f"%{q.strip()}%"
    out = {}

    party_hits = db.query(models.Party).filter(or_(models.Party.name.ilike(like), models.Party.id.ilike(like)))
    out["parties"] = {
        "total": party_hits.order_by(None).count(),
        "items": [{"id": p.id, "name": p.name} for p in party_hits.order_by(models.Party.name).limit(per_group)],
    }

    alias_hits = db.query(models.DonorAlias.donor_id).filter(models.DonorAlias.raw_name.ilike(like))
    donors = db.query(models.Donor).filter(
        models.Donor.name != "UNKNOWN DONOR",
        or_(models.Donor.name.ilike(like), models.Donor.id.in_(alias_hits)),
    )
    out["purchasers"] = {
        "total": donors.order_by(None).count(),
        "items": [{"id": d.id, "name": d.name} for d in donors.outerjoin(models.Donation).group_by(models.Donor.id, models.Donor.name)
                  .order_by(desc(func.coalesce(func.sum(models.Donation.amount), 0.0)), models.Donor.name).limit(per_group)],
    }

    cands = db.query(models.Candidate).filter(
        or_(models.Candidate.name.ilike(like), models.Candidate.constituency.ilike(like)))
    out["candidates"] = {
        "total": cands.order_by(None).count(),
        "items": [
            {"id": c.id, "name": c.name, "constituency": c.constituency, "state": c.state,
             "election": c.election, "is_winner": c.is_winner, "source_url": c.source_url}
            for c in cands.order_by(desc(models.Candidate.is_winner), desc(models.Candidate.assets)).limit(per_group)
        ],
    }

    ngos = db.query(models.NGO).filter(
        or_(models.NGO.name.ilike(like), models.NGO.fcra_registration_number.ilike(like)))
    out["ngos"] = {
        "total": ngos.order_by(None).count(),
        "items": [{"id": n.id, "name": n.name, "state": n.state, "fcra_registration_number": n.fcra_registration_number}
                  for n in ngos.order_by(models.NGO.name).limit(per_group)],
    }

    mps = db.query(models.MPActivity).filter(
        or_(models.MPActivity.mp_name.ilike(like), models.MPActivity.constituency.ilike(like)))
    out["mps"] = {
        "total": mps.order_by(None).count(),
        "items": [{"id": m.id, "name": m.mp_name, "constituency": m.constituency, "state": m.state_represented,
                   "party": m.party_name} for m in mps.order_by(models.MPActivity.mp_name).limit(per_group)],
    }

    R = models.RajyaSabhaMember
    rs = db.query(R).filter(or_(R.name.ilike(like), R.name_hi.ilike(like)))
    out["rajya_sabha"] = {
        "total": rs.order_by(None).count(),
        "items": [_rs_dict(m) for m in rs.order_by(R.name).limit(per_group)],
    }

    # People the news names who have no Raven record (actors, judges, officials...), in any spelling of their name
    in_news = matching(db, q.strip(), kinds=("person",), limit=50, min_headlines=2)
    out["in_the_news"] = {"total": len(in_news),
                          "items": [{"id": m["ref"], "name": m["label"], "headlines": m["headlines"]} for m in in_news[:per_group]]}

    questions = db.query(models.ParliamentQuestion).filter(models.ParliamentQuestion.title.ilike(like))
    out["questions"] = {
        "total": questions.order_by(None).count(),
        "items": [_question_dict(x) for x in
                  questions.order_by(desc(models.ParliamentQuestion.date)).limit(per_group)],
    }
    return out


# --- Lok Sabha questions ---
QUESTION_CSV_COLUMNS = [
    ("Lok Sabha", "lok_sabha"), ("Date", "date"), ("Title", "title"), ("Type", "question_type"),
    ("Ministry", "ministry"), ("Asked by", "representative"), ("Official answer (PDF)", "official_url"),
]


def _question_dict(q):
    return {
        "id": q.id, "lok_sabha": q.lok_sabha, "date": q.date, "title": q.title,
        "question_type": q.question_type, "ministry": q.ministry,
        "representative": q.representative, "official_url": q.official_url,
    }


@app.get("/api/v1/questions")
def read_questions(
    search: Optional[str] = Query(None, description="Words in the question title"),
    ministry: Optional[str] = Query(None),
    representative: Optional[str] = Query(None, description="Member name (partial match)"),
    lok_sabha: Optional[int] = Query(None, ge=15, le=18),
    donor_name: Optional[str] = Query(None, description="Questions whose title names this bond purchaser"),
    limit: int = Query(50, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
    export_csv: bool = Query(False),
    db: Session = Depends(get_db),
):
    """Lok Sabha questions (15th-18th), newest first, each linked to its official answer."""
    Q = models.ParliamentQuestion
    q = db.query(Q)
    if search:
        for word in search.split()[:6]:
            q = q.filter(Q.title.ilike(f"%{word}%"))
    if ministry:
        q = q.filter(Q.ministry == ministry)
    if representative:
        q = q.filter(Q.representative.ilike(f"%{representative}%"))
    if lok_sabha:
        q = q.filter(Q.lok_sabha == lok_sabha)
    if donor_name:
        q = q.join(models.QuestionMention, models.QuestionMention.question_id == Q.id)\
             .filter(models.QuestionMention.donor_name == donor_name)
    total = q.order_by(None).with_entities(func.count(Q.id)).scalar()
    ordered = q.order_by(desc(Q.date), Q.id)
    if export_csv:
        rows = (_question_dict(x) for x in ordered.limit(MAX_EXPORT_ROWS).yield_per(5000))
        return csv_response(rows, QUESTION_CSV_COLUMNS, "raven_lok_sabha_questions.csv")
    return paged([_question_dict(x) for x in ordered.offset(offset).limit(limit)], total, limit, offset)


@app.get("/api/v1/questions/stats")
@cached()
def read_question_stats(lok_sabha: Optional[int] = Query(None, ge=15, le=18), db: Session = Depends(get_db)):
    Q = models.ParliamentQuestion
    flt = [Q.lok_sabha == lok_sabha] if lok_sabha else []
    n = crud.QUESTIONS
    asked = func.count(Q.id)   # one row per member who asked
    year = func.substr(Q.date, 1, 4)
    return {
        "total": db.query(n).filter(*flt).scalar(),
        "date_range": list(db.query(func.min(Q.date), func.max(Q.date)).filter(*flt).one()),
        "by_ministry": [{"ministry": m, "count": c} for m, c in
                        db.query(Q.ministry, n).filter(*flt).group_by(Q.ministry).order_by(desc(n)).limit(15)],
        "by_year": [{"year": y, "count": c} for y, c in
                    db.query(year, n).filter(*flt).group_by(year).order_by(year)],
        "top_askers": [{"representative": r, "count": c} for r, c in
                       db.query(Q.representative, asked).filter(*flt).group_by(Q.representative).order_by(desc(asked)).limit(10)],
        "purchasers_named": db.query(func.count(func.distinct(models.QuestionMention.donor_name))).scalar(),
    }


@app.get("/api/v1/questions/ministries")
@cached()
def read_question_ministries(db: Session = Depends(get_db)):
    Q = models.ParliamentQuestion
    return [m for (m,) in db.query(Q.ministry).filter(Q.ministry.isnot(None)).distinct().order_by(Q.ministry)]


# --- Parliament: the latest session of each house, and bills (sansad.in) ---
BILL_CSV_COLUMNS = [
    ("Introduced in", "house"), ("Bill number", "number"), ("Year", "year"), ("Title", "title"), ("Type", "type"),
    ("Category", "category"), ("Ministry", "ministry"), ("Introduced by", "introduced_by"),
    ("Introduced on", "introduced_on"), ("Passed Lok Sabha", "passed_lok_sabha_on"),
    ("Passed Rajya Sabha", "passed_rajya_sabha_on"), ("Assented", "assented_on"), ("Act", "act_number"),
    ("Status on sansad.in", "status"), ("Text as introduced (PDF)", "text_url"), ("Text as passed (PDF)", "passed_url"),
]
_ENDED = ("withdrawn", "negatived", "removed", "lapsed")


def _bill_dict(b):
    return {"id": b.id, "house": b.house, "number": b.bill_number, "year": b.bill_year, "title": b.title,
            "type": b.bill_type, "category": b.category, "ministry": b.ministry, "introduced_by": b.introduced_by,
            "member_id": b.member_id, "introduced_on": b.introduced_on, "passed_lok_sabha_on": b.passed_lok_sabha_on,
            "passed_rajya_sabha_on": b.passed_rajya_sabha_on, "assented_on": b.assented_on,
            "act_number": b.act_number, "status": b.status, "text_url": b.text_url, "passed_url": b.passed_url,
            "source_url": b.source_url}


def _bill_stage(B, stage: str):
    """law: assented; passed: passed a house, not yet law; pending: neither; ended: withdrawn, negatived, ..."""
    law = or_(B.assented_on.isnot(None), func.lower(B.status) == "assented")
    passed_a_house = or_(B.passed_lok_sabha_on.isnot(None), B.passed_rajya_sabha_on.isnot(None))
    ended = func.lower(B.status).in_(_ENDED)
    return {
        "law": law,
        "passed": and_(~law, passed_a_house),
        "pending": and_(~law, ~passed_a_house, ~ended),
        "ended": and_(~law, ~passed_a_house, ended),
    }[stage]


def _session_dict(s, today: str):
    return {"house": s.house, "lok_sabha": s.lok_sabha, "number": s.session_no, "start": s.start_date,
            "end": s.end_date, "sitting_days": s.sitting_days, "periods": s.periods,
            "sitting_now": s.start_date <= today <= s.end_date, "source_url": s.source_url}


def _mp_ids(db, names) -> dict:
    """Raven MP id for each name exactly one MP has (questions and bills store the MP's name)."""
    rows = db.query(models.MPActivity.mp_name, models.MPActivity.id)\
        .filter(models.MPActivity.mp_name.in_(list(names) or [""])).all()
    count = Counter(n for n, _ in rows)
    return {n: i for n, i in rows if count[n] == 1}


@app.get("/api/v1/parliament/latest")
@cached()
def read_parliament_latest(db: Session = Depends(get_db)):
    """The latest session of each house (sansad.in): its dates, the questions asked, and the bills introduced,
    passed and made law since it began."""
    today = datetime.date.today().isoformat()
    S, Q, R, B = models.ParliamentSession, models.ParliamentQuestion, models.RajyaSabhaQuestion, models.ParliamentBill

    def latest(house):
        return db.query(S).filter(S.house == house, S.start_date <= today).order_by(desc(S.start_date)).first()

    out = {"today": today, "loaded": (lambda ts: ts.isoformat() if ts else None)(db.query(func.max(S.created_at)).scalar()),
           "lok_sabha": None, "rajya_sabha": None, "bills": None}
    ls, rs = latest("Lok Sabha"), latest("Rajya Sabha")
    if ls:
        flt = [Q.lok_sabha == ls.lok_sabha, Q.session_no == ls.session_no]
        questions = func.count(func.distinct(Q.official_url))     # one answer per question; a row per asking member
        recent, by_url = [], {}
        for x in db.query(Q).filter(*flt).order_by(desc(Q.date), desc(Q.question_number), Q.id).limit(80):
            if x.official_url in by_url:
                by_url[x.official_url]["askers"].append(x.representative)
            elif len(recent) < 8:
                by_url[x.official_url] = {**_question_dict(x), "askers": [x.representative]}
                recent.append(by_url[x.official_url])
        rows = func.count(Q.id)
        askers = db.query(Q.representative, rows).filter(*flt).group_by(Q.representative).order_by(desc(rows)).limit(6).all()
        ids = _mp_ids(db, {a for a, _ in askers} | {a for d in recent for a in d["askers"]})
        out["lok_sabha"] = {
            "session": _session_dict(ls, today),
            "questions": db.query(questions).filter(*flt).scalar(),
            "members_asking": db.query(func.count(func.distinct(Q.representative))).filter(*flt).scalar(),
            "by_ministry": [{"ministry": m, "count": c} for m, c in db.query(Q.ministry, questions).filter(*flt)
                            .group_by(Q.ministry).order_by(desc(questions)).limit(8)],
            "top_askers": [{"name": a, "mp_id": ids.get(a), "count": c} for a, c in askers],
            "recent": [{**d, "askers": [{"name": a, "mp_id": ids.get(a)} for a in d["askers"]]} for d in recent],
        }
    if rs:
        flt = [R.session_no == rs.session_no]
        n = func.count(R.id)
        sitting = {i for (i,) in db.query(models.RajyaSabhaMember.id)}
        askers = db.query(R.member_id, func.max(R.member_name), n).filter(*flt, R.member_id.isnot(None))\
            .group_by(R.member_id).order_by(desc(n)).limit(6).all()
        out["rajya_sabha"] = {
            "session": _session_dict(rs, today),
            "questions": db.query(n).filter(*flt).scalar(),
            "members_asking": db.query(func.count(func.distinct(R.member_id))).filter(*flt).scalar(),
            "by_ministry": [{"ministry": m, "count": c} for m, c in db.query(R.ministry, n).filter(*flt)
                            .group_by(R.ministry).order_by(desc(n)).limit(8)],
            "top_askers": [{"name": name, "member_id": mid if mid in sitting else None, "count": c} for mid, name, c in askers],
            "recent": [{**_rs_question_dict(x), "askers": [{"name": x.member_name,
                                                            "member_id": x.member_id if x.member_id in sitting else None}]}
                       for x in db.query(R).filter(*flt).order_by(desc(R.date), desc(R.question_number), R.id).limit(8)],
        }
    if ls or rs:
        start = min(s.start_date for s in (ls, rs) if s)
        end = max(s.end_date for s in (ls, rs) if s)
        within = lambda col: and_(col >= start, col <= end)  # noqa: E731
        introduced = db.query(B).filter(within(B.introduced_on)).order_by(desc(B.introduced_on), B.id).all()
        passed = db.query(B).filter(or_(within(B.passed_lok_sabha_on), within(B.passed_rajya_sabha_on)))\
            .order_by(desc(func.coalesce(B.passed_rajya_sabha_on, B.passed_lok_sabha_on)), B.id).all()
        out["bills"] = {
            "from": start, "to": end,
            "introduced_government": [_bill_dict(b) for b in introduced if b.bill_type == "Government"],
            "introduced_private": sum(1 for b in introduced if b.bill_type != "Government"),
            "passed": [_bill_dict(b) for b in passed],
            "became_law": [_bill_dict(b) for b in db.query(B).filter(B.assented_on >= start)
                           .order_by(desc(B.assented_on), B.id)],
        }
    return out


@app.get("/api/v1/parliament/bills")
def read_parliament_bills(
    house: Optional[str] = Query(None, description="House the bill was introduced in: Lok Sabha | Rajya Sabha"),
    bill_type: Optional[str] = Query(None, description="Government | Private Member"),
    stage: Optional[str] = Query(None, pattern="^(law|passed|pending|ended)$",
                                 description="law: assented; passed: passed a house; pending; ended: withdrawn etc."),
    search: Optional[str] = Query(None, description="Words in the title"),
    ministry: Optional[str] = Query(None),
    introduced_by: Optional[str] = Query(None, description="Member (partial match)"),
    limit: int = Query(25, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
    export_csv: bool = Query(False),
    db: Session = Depends(get_db),
):
    """Bills introduced in either house since the 18th Lok Sabha first sat (sansad.in), newest first."""
    B = models.ParliamentBill
    q = db.query(B)
    if house:
        q = q.filter(B.house == house)
    if bill_type:
        q = q.filter(B.bill_type == bill_type)
    if search:
        for word in search.split()[:6]:
            q = q.filter(B.title.ilike(f"%{word}%"))
    if ministry:
        q = q.filter(B.ministry == ministry)
    if introduced_by:
        q = q.filter(B.introduced_by.ilike(f"%{introduced_by}%"))
    counts = {"all": q.order_by(None).count(),
              **{k: q.filter(_bill_stage(B, k)).order_by(None).count() for k in ("law", "passed", "pending", "ended")}}
    if stage:
        q = q.filter(_bill_stage(B, stage))
    ordered = q.order_by(desc(B.introduced_on), B.id)
    if export_csv:
        return csv_response((_bill_dict(b) for b in ordered.limit(MAX_EXPORT_ROWS)), BILL_CSV_COLUMNS, "raven_bills.csv")
    rows = [_bill_dict(b) for b in ordered.offset(offset).limit(limit)]
    ids = _mp_ids(db, {r["introduced_by"] for r in rows if r["house"] == "Lok Sabha" and r["introduced_by"]})
    for r in rows:
        r["mp_id"] = ids.get(r["introduced_by"]) if r["house"] == "Lok Sabha" else None
    return {**paged(rows, q.order_by(None).count(), limit, offset), "counts": counts}


# --- Data quality: coverage and freshness of every dataset ---
def _day(value) -> str | None:
    """'2024-01-24', a date or a datetime -> '24 Jan 2024'."""
    if not value:
        return None
    if isinstance(value, str):
        try:
            value = datetime.date.fromisoformat(value[:10])
        except ValueError:
            return value
    return f"{value.day} {value.strftime('%b %Y')}"


# Last question in the Vonter dataset's 18th Lok Sabha file when Raven stopped importing it (checked 18 Oct 2026)
VONTER_LAST_QUESTION = "2024-12-20"


@app.get("/api/v1/coverage")
@cached(60)
def read_coverage(db: Session = Depends(get_db)):
    """For each dataset: who published it, the period it covers (computed from the data) and when Raven last loaded it.
    The website prints this next to every figure, table and chart."""
    def loaded(model, *flt):
        ts = db.query(func.max(model.created_at)).filter(*flt).scalar()
        return ts.isoformat() if ts else None

    D, C, Q, L = models.Donation, models.Candidate, models.ParliamentQuestion, models.LiveItem
    eb = D.funding_type == "Electoral Bond"
    b_from, b_to = db.query(func.min(D.date), func.max(D.date)).filter(eb).one()
    years = [y for (y,) in db.query(models.NGODonation.year).distinct().order_by(models.NGODonation.year)]
    by_elections = [e for (e,) in db.query(C.election).filter(C.election.like("Lok Sabha by-election%")).distinct()]
    assemblies = [e for (e,) in db.query(C.election).filter(C.house == "Vidhan Sabha").distinct()]
    assembly_years = sorted({int(e[-4:]) for e in assemblies if e[-4:].isdigit()})
    q_from, q_to = db.query(func.min(Q.date), func.max(Q.date)).one()
    from_sansad = Q.source_url.like("https://sansad.in/%")
    # The Vonter dataset has no date of its own; its question records are the best measure of its last update
    v_to = db.query(func.max(Q.date)).filter(~from_sansad).scalar()
    vonter_to = v_to if db.query(Q.id).filter(Q.lok_sabha == 18, ~from_sansad).first() else VONTER_LAST_QUESTION
    sansad_loaded = db.query(Q.id).filter(from_sansad).first() is not None
    R, B, S = models.RajyaSabhaQuestion, models.ParliamentBill, models.ParliamentSession
    rq_from, rq_to = db.query(func.min(R.date), func.max(R.date)).one()
    b_first, b_last = db.query(func.min(B.introduced_on), func.max(B.introduced_on)).one()
    s_last = db.query(func.max(S.end_date)).filter(S.start_date <= datetime.date.today().isoformat()).scalar()
    l_from, l_to = db.query(func.min(L.published_at), func.max(L.published_at)).one()
    rs_loaded = loaded(models.RajyaSabhaMember)
    retention = os.getenv("LIVE_RETENTION_DAYS", "60")

    def row(id_, source, url, covers, last_loaded, covers_from=None, covers_to=None, note=None):
        return {"id": id_, "source": source, "source_url": url, "covers": covers, "covers_from": covers_from,
                "covers_to": covers_to, "last_loaded": last_loaded, "note": note}

    return [
        row("electoral_bonds", "SBI disclosure to the Election Commission, 21 March 2024",
            "https://www.eci.gov.in/disclosure-of-electoral-bonds",
            f"Bonds encashed {_day(b_from)} – {_day(b_to)}" if b_from else "Not loaded", loaded(D, eb), b_from, b_to,
            "The last encashment in the disclosure is the end date; the scheme was struck down on 15 Feb 2024, so no "
            "newer data exists."),
        row("fcra", "FCRA annual returns, Ministry of Home Affairs (via the mkonchady/fcra dataset)", "https://fcraonline.nic.in",
            f"Fiscal years {years[0]}-{str(years[0] + 1)[2:]} to {years[-1]}-{str(years[-1] + 1)[2:]}" if years else "Not loaded",
            loaded(models.NGODonation), note="Later years' returns are not in the dataset Raven uses."),
        row("candidates", "Candidate affidavits on MyNeta (Association for Democratic Reforms)", "https://myneta.info/LokSabha2024/",
            "Lok Sabha 2024 general election" + (f", and by-elections to {_day(max(b[-10:] for b in by_elections))}" if by_elections else ""),
            loaded(C, C.house == "Lok Sabha")),
        row("mlas", "Candidate affidavits on MyNeta (Association for Democratic Reforms)", "https://myneta.info/",
            f"Each state's latest assembly election ({assembly_years[0]}–{assembly_years[-1]}, {len(assemblies)} assemblies)"
            if assembly_years else "Not loaded", loaded(C, C.house == "Vidhan Sabha")),
        row("asset_comparisons", "MyNeta comparisons of re-contesting members", "https://myneta.info/",
            f"{db.query(func.count(func.distinct(models.AssetComparison.election))).scalar()} elections compared with the previous one",
            loaded(models.AssetComparison)),
        row("mp_activity", "sansad.in, via the Vonter/india-representatives-activity dataset",
            "https://github.com/Vonter/india-representatives-activity",
            f"18th Lok Sabha from June 2024, as of the dataset's latest update (its records end {_day(vonter_to)})",
            loaded(models.MPActivity), None, vonter_to,
            "Sittings after the dataset's latest update are not included yet."),
        row("questions", "sansad.in (the current Lok Sabha, read directly) and the Vonter dataset (2009–2024)" if sansad_loaded
            else "sansad.in, via the Vonter/india-representatives-activity dataset",
            "https://sansad.in/ls/questions/questions-and-answers" if sansad_loaded
            else "https://github.com/Vonter/india-representatives-activity",
            f"Lok Sabha questions asked {_day(q_from)} – {_day(q_to)}" if q_from else "Not loaded", loaded(Q), q_from, q_to,
            None if sansad_loaded else "Questions asked after the dataset's latest update are not included yet."),
        row("rajya_sabha_questions", "Rajya Sabha questions on sansad.in (served by rsdoc.nic.in)",
            "https://sansad.in/rs/questions/questions-and-answers",
            f"Rajya Sabha questions answered {_day(rq_from)} – {_day(rq_to)}" if rq_from else "Not loaded", loaded(R), rq_from, rq_to),
        row("parliament_bills", "Bills on sansad.in", "https://sansad.in/ls/legislation/bills",
            f"Bills introduced in either house {_day(b_first)} – {_day(b_last)}" if b_first else "Not loaded", loaded(B), b_first, b_last),
        row("parliament_sessions", "Session calendars on sansad.in", "https://sansad.in/ls",
            f"Sessions of both houses to {_day(s_last)}" if s_last else "Not loaded", loaded(S), None, s_last),
        row("rajya_sabha", "Rajya Sabha member list on sansad.in", "https://sansad.in/rs/members",
            f"Sitting members as listed on {_day(rs_loaded)}" if rs_loaded else "Not loaded", rs_loaded),
        row("live", "Publishers' own RSS feeds and the GDELT news API", "https://github.com/kart747/Raven/blob/main/backend/app/live/sources.py",
            f"Headlines from {_day(l_from)} to now (kept {retention} days)" if l_from else "Not loaded",
            l_to.isoformat() if l_to else None, l_from.isoformat() if l_from else None, l_to.isoformat() if l_to else None),
    ]


@app.get("/api/v1/data-quality")
@cached(60)
def read_data_quality(db: Session = Depends(get_db)):
    def last_loaded(model):
        ts = db.query(func.max(model.created_at)).scalar()
        return ts.isoformat() if ts else None

    eb = models.Donation.funding_type == "Electoral Bond"
    bonds, bond_total = db.query(func.count(models.Donation.id), func.coalesce(func.sum(models.Donation.amount), 0.0))\
        .filter(eb).one()
    unknown_q = db.query(func.count(models.Donation.id), func.coalesce(func.sum(models.Donation.amount), 0.0))\
        .join(models.Donor, models.Donor.id == models.Donation.donor_id)\
        .filter(eb, models.Donor.name == "UNKNOWN DONOR")
    unknown_count, unknown_amount = unknown_q.one()
    donors = db.query(func.count(models.Donor.id)).filter(models.Donor.name != "UNKNOWN DONOR").scalar()
    donors_with_industry = db.query(func.count(models.Donor.id)).filter(models.Donor.industry != "Unknown").scalar()
    spellings = db.query(func.count(models.DonorAlias.id)).scalar()

    ngos = db.query(func.count(models.NGO.id)).scalar()
    ngo_verified = db.query(func.count(models.NGO.id)).filter(models.NGO.registration_status != "Unknown").scalar()
    ngo_years = [y for (y,) in db.query(models.NGODonation.year).distinct().order_by(models.NGODonation.year)]

    ls = models.Candidate.election == "Lok Sabha 2024"
    candidates = db.query(func.count(models.Candidate.id)).filter(ls).scalar()
    cand_no_state = db.query(func.count(models.Candidate.id)).filter(ls, models.Candidate.state == "Unknown").scalar()
    cand_states = db.query(func.count(func.distinct(models.Candidate.state))).filter(ls).scalar()
    ls_winners = db.query(func.count(models.Candidate.id)).filter(ls, models.Candidate.is_winner.is_(True)).scalar()
    vs = crud.ASSEMBLY_WINNERS
    mlas = db.query(func.count(models.Candidate.id)).filter(vs).scalar()
    assemblies = db.query(func.count(func.distinct(models.Candidate.election))).filter(vs).scalar()
    mlas_with_cases = db.query(func.count(models.Candidate.id)).filter(vs, models.Candidate.criminal_cases > 0).scalar()
    mla_loaded = db.query(func.max(models.Candidate.created_at)).filter(vs).scalar()

    mps = db.query(func.count(models.MPActivity.id)).scalar()
    mps_no_attendance = db.query(func.count(models.MPActivity.id)).filter(models.MPActivity.attendance_pct.is_(None)).scalar()
    bills = db.query(func.count(models.LegislativeBill.id)).scalar()
    bills_no_state = db.query(func.count(models.LegislativeBill.id))\
        .filter(models.LegislativeBill.state_represented == "Unknown").scalar()

    events = db.query(func.count(models.EntityEvent.id)).scalar()
    events_unmatched = db.query(func.count(models.EntityEvent.id)).filter(models.EntityEvent.donor_id.is_(None)).scalar()

    brief = db.query(models.WeeklyBrief).order_by(models.WeeklyBrief.created_at.desc()).first()
    brief_model = None
    if brief and brief.source_citation:
        try:
            brief_model = json.loads(brief.source_citation).get("model")
        except ValueError:
            pass

    def pct(part, whole):
        return round(100 * part / whole, 1) if whole else None

    return [
        {
            "id": "electoral_bonds", "label": "Electoral bonds",
            "rows": bonds, "last_loaded": last_loaded(models.Donation),
            "metrics": [
                {"label": "Bonds matched to a purchaser", "value": pct(bonds - unknown_count, bonds), "unit": "%"},
                {"label": "Amount with no disclosed purchaser", "value": round(unknown_amount / 1e7, 2), "unit": "₹ Cr"},
                {"label": "Purchaser spellings → companies", "value": f"{spellings} → {donors}"},
                {"label": "Purchasers with sourced industry", "value": pct(donors_with_industry, donors), "unit": "%"},
            ],
            "total_crore": round(bond_total / 1e7, 2),
        },
        {
            "id": "fcra", "label": "FCRA foreign contributions",
            "rows": ngos, "last_loaded": last_loaded(models.NGO),
            "metrics": [
                {"label": "NGOs with verified registration status", "value": pct(ngo_verified, ngos), "unit": "%"},
                {"label": "Fiscal years covered", "value": f"FY{ngo_years[0]}–FY{ngo_years[-1]}" if ngo_years else "—"},
            ],
        },
        {
            "id": "candidates", "label": "Candidate affidavits (Lok Sabha 2024)",
            "rows": candidates, "last_loaded": last_loaded(models.Candidate),
            "metrics": [
                {"label": "States / UTs covered", "value": cand_states},
                {"label": "Winners (sitting MPs)", "value": ls_winners},
                {"label": "Candidates without a state", "value": cand_no_state},
            ],
        },
        {
            "id": "mlas", "label": "MLAs elected in each state's latest assembly election",
            "rows": mlas, "last_loaded": mla_loaded.isoformat() if mla_loaded else None,
            "metrics": [
                {"label": "Assemblies covered", "value": f"{assemblies} of 31"},
                {"label": "MLAs declaring pending cases", "value": pct(mlas_with_cases, mlas), "unit": "%"},
            ],
        },
        {
            "id": "mp_activity", "label": "Lok Sabha MP activity",
            "rows": mps, "last_loaded": last_loaded(models.MPActivity),
            "metrics": [
                {"label": "MPs without attendance data", "value": mps_no_attendance},
                {"label": "Private member bills", "value": bills},
                {"label": "Bills with no state", "value": bills_no_state},
            ],
        },
        {
            "id": "questions", "label": "Lok Sabha questions (15th-18th)",
            "rows": db.query(crud.QUESTIONS).scalar(),
            "last_loaded": last_loaded(models.ParliamentQuestion),
            "metrics": [
                {"label": "Records, one per member who asked", "value": db.query(func.count(models.ParliamentQuestion.id)).scalar()},
                {"label": "Date range", "value": " – ".join(d for d in db.query(
                    func.min(models.ParliamentQuestion.date), func.max(models.ParliamentQuestion.date)).one() if d) or "—"},
                {"label": "Bond purchasers named in titles", "value": db.query(
                    func.count(func.distinct(models.QuestionMention.donor_name))).scalar()},
                {"label": "18th Lok Sabha read directly from sansad.in", "value": "Yes" if db.query(models.ParliamentQuestion.id)
                    .filter(models.ParliamentQuestion.source_url.like("https://sansad.in/api_ls/%")).first() else "No (Vonter copy)"},
                {"label": "18th Lok Sabha askers not linked to an MP profile", "value": db.query(
                    func.count(func.distinct(models.ParliamentQuestion.representative))).filter(
                    models.ParliamentQuestion.lok_sabha == 18,
                    models.ParliamentQuestion.representative.notin_(db.query(models.MPActivity.mp_name))).scalar()},
            ],
        },
        {
            "id": "rajya_sabha_questions", "label": "Rajya Sabha questions (since 2009)",
            "rows": db.query(func.count(models.RajyaSabhaQuestion.id)).scalar(),
            "last_loaded": last_loaded(models.RajyaSabhaQuestion),
            "metrics": [
                {"label": "Date range", "value": " – ".join(d for d in db.query(
                    func.min(models.RajyaSabhaQuestion.date), func.max(models.RajyaSabhaQuestion.date)).one() if d) or "—"},
                {"label": "Sessions", "value": db.query(func.count(func.distinct(models.RajyaSabhaQuestion.session_no))).scalar()},
                {"label": "Asked by sitting members", "value": db.query(func.count(models.RajyaSabhaQuestion.id)).filter(
                    models.RajyaSabhaQuestion.member_id.in_(db.query(models.RajyaSabhaMember.id))).scalar()},
            ],
        },
        {
            "id": "parliament_bills", "label": "Bills since the 18th Lok Sabha first sat",
            "rows": db.query(func.count(models.ParliamentBill.id)).scalar(),
            "last_loaded": last_loaded(models.ParliamentBill),
            "metrics": [
                {"label": "Government bills", "value": db.query(func.count(models.ParliamentBill.id))
                    .filter(models.ParliamentBill.bill_type == "Government").scalar()},
                {"label": "Became law", "value": db.query(func.count(models.ParliamentBill.id))
                    .filter(models.ParliamentBill.assented_on.isnot(None)).scalar()},
                {"label": "Private members' bills whose member isn't linked", "value": db.query(func.count(models.ParliamentBill.id))
                    .filter(models.ParliamentBill.bill_type == "Private Member", or_(
                        and_(models.ParliamentBill.house == "Lok Sabha",
                             models.ParliamentBill.introduced_by.notin_(db.query(models.MPActivity.mp_name))),
                        and_(models.ParliamentBill.house == "Rajya Sabha", models.ParliamentBill.member_id.is_(None)))).scalar()},
            ],
        },
        {
            "id": "asset_comparisons", "label": "Declared-asset comparisons (re-contesting members)",
            "rows": db.query(func.count(models.AssetComparison.id)).scalar(),
            "last_loaded": last_loaded(models.AssetComparison),
            "metrics": [
                {"label": "Elections covered", "value": db.query(func.count(func.distinct(models.AssetComparison.election))).scalar()},
                {"label": "Lok Sabha 2019 → 2024 MPs", "value": db.query(func.count(models.AssetComparison.id))
                    .filter(models.AssetComparison.election == "Lok Sabha 2024").scalar()},
            ],
        },
        {
            "id": "entity_events", "label": "Sourced purchaser events",
            "rows": events, "last_loaded": last_loaded(models.EntityEvent),
            "metrics": [{"label": "Events not matched to a purchaser", "value": events_unmatched}],
        },
        {
            "id": "brief", "label": "AI brief",
            "rows": db.query(func.count(models.WeeklyBrief.id)).scalar(),
            "last_loaded": brief.created_at.isoformat() if brief else None,
            "metrics": [{"label": "Model", "value": brief_model or "—"}],
        },
        {
            "id": "rajya_sabha", "label": "Rajya Sabha members",
            "rows": db.query(func.count(models.RajyaSabhaMember.id)).scalar(),
            "last_loaded": last_loaded(models.RajyaSabhaMember),
            "metrics": [
                {"label": "Not linked to a Raven party (nominated, independent, small parties)",
                 "value": db.query(func.count(models.RajyaSabhaMember.id)).filter(models.RajyaSabhaMember.party_id.is_(None)).scalar()},
                {"label": "Ministers", "value": db.query(func.count(models.RajyaSabhaMember.id))
                    .filter(models.RajyaSabhaMember.is_minister.is_(True)).scalar()},
            ],
        },
        {
            "id": "live", "label": "Live headlines",
            "rows": db.query(func.count(models.LiveItem.id)).scalar(),
            "last_loaded": (lambda ts: ts.isoformat() if ts else None)(db.query(func.max(models.LiveItem.fetched_at)).scalar()),
            "metrics": [
                {"label": "Sources responding",
                 "value": f"{db.query(func.count(models.LiveSource.key)).filter(models.LiveSource.last_status.in_(['ok', 'not-modified'])).scalar()}"
                          f" of {db.query(func.count(models.LiveSource.key)).scalar()}"},
                {"label": "Sources with a headline in the last 24 hours", "value": db.query(func.count(func.distinct(models.LiveItem.source_key)))
                    .filter(models.LiveItem.published_at >= datetime.datetime.utcnow() - datetime.timedelta(hours=24)).scalar()},
                {"label": "Headlines without a feed time", "value": db.query(func.count(models.LiveItem.id))
                    .filter(models.LiveItem.time_estimated.is_(True)).scalar()},
                {"label": "Headlines naming a Raven entity", "value": db.query(func.count(func.distinct(models.LiveMention.item_id))).scalar()},
                {"label": "Kept for", "value": f"{os.getenv('LIVE_RETENTION_DAYS', '60')} days"},
            ],
        },
    ]

"""
Data management commands. Run from backend/:

    python -m app.cli seed                 # party reference list
    python -m app.cli ingest-bonds         # electoral bonds (bond-number matched)
    python -m app.cli ingest-fcra          # NGO foreign contribution returns
    python -m app.cli ingest-fcra-status FILE --status Cancelled --source-url URL   # official MHA list
    python -m app.cli ingest-candidates    # Lok Sabha 2024 candidate affidavits (MyNeta)
    python -m app.cli ingest-assemblies    # sitting MLAs: winners of each state's latest assembly election (MyNeta)
    python -m app.cli ingest-asset-growth  # assets 2019 -> 2024 of re-contesting 2019 MPs (MyNeta)
    python -m app.cli ingest-legislative   # Lok Sabha MP activity + private member bills
    python -m app.cli ingest-rajya-sabha     # sitting Rajya Sabha members (sansad.in)
    python -m app.cli ingest-member-terms  # Lok Sabha members, 15th-18th, for MP careers
    python -m app.cli ingest-questions     # Lok Sabha questions 2009-now, linked to bond purchasers
    python -m app.cli ingest-parliament    # latest from sansad.in: both houses' questions, bills, session dates
    python -m app.cli ingest-events        # sourced events about purchasers (data/entity_events.csv)
    python -m app.cli brief                # regenerate the AI brief
    python -m app.cli live-poll            # fetch every live source once now
    python -m app.cli live-worker          # keep polling live sources (each at its own interval)
    python -m app.cli live-people [--only mp:ID rs:ID mla:ID]   # GDELT search for headlines naming members
    python -m app.cli build-seat-map       # constituency map joined to candidate data (frontend/public)
    python -m app.cli export-release       # open data release: CSVs + manifest in data/releases/
    python -m app.cli ingest-all           # all of the above, in order
"""
import argparse
import json
import re

from dotenv import load_dotenv

load_dotenv()

from .database import SessionLocal  # noqa: E402


def seed():
    from .seed import seed_db
    seed_db()


def ingest_bonds():
    from .import_electoral_bonds import run_import
    print(json.dumps(run_import(), indent=2))


def ingest_fcra():
    from .import_fcra_bulk import import_bulk
    import_bulk()


def ingest_candidates():
    from .import_myneta import run_import
    print(json.dumps(run_import(), indent=2))


def ingest_assemblies():
    from .import_myneta import run_assembly_import
    print(json.dumps(run_assembly_import(), indent=2))


def ingest_questions():
    from .import_questions import run_import
    print(json.dumps(run_import(), indent=2))


def ingest_parliament():
    from .import_sansad import run_import
    print(json.dumps(run_import(), indent=2))


def ingest_asset_growth():
    from .import_asset_growth import run_import
    print(json.dumps(run_import(), indent=2))


def ingest_rajya_sabha():
    from .import_rajya_sabha import run_import
    print(json.dumps(run_import(), indent=2))


def ingest_member_terms():
    from .import_member_terms import run_import
    print(json.dumps(run_import(), indent=2))


def ingest_events():
    from .import_events import run_import
    print(json.dumps(run_import(), indent=2))


def ingest_legislative():
    from .legislative_ingest import ingest_legislative_data
    db = SessionLocal()
    try:
        print(json.dumps(ingest_legislative_data(db, refresh=True), indent=2))
    finally:
        db.close()


def brief():
    from .brief_worker import generate_and_save_weekly_brief
    generate_and_save_weekly_brief()


def build_seat_map():
    from .build_seat_map import run_build
    print(json.dumps(run_build(), indent=2))


def live_poll(only=None):
    from .live.poller import poll
    print(json.dumps(poll(force=True, only=only), indent=2))


def live_retag():
    from .live.poller import retag
    print(json.dumps(retag(), indent=2))


def live_people(only=None):
    """Search GDELT for headlines naming members: the given kind:ref members, else the next one due."""
    from .live.people import refresh_one, run_next
    if only:
        report = {m: refresh_one(*m.split(":", 1)) for m in only}
    else:
        report = run_next() or {"status": "no member due"}
    print(json.dumps(report, indent=2))


def live_worker():
    """Poll live sources forever (each source keeps its own interval). For a separate worker process."""
    import os
    import time
    from .live.people import run_next
    from .live.poller import poll
    people = os.getenv("LIVE_PEOPLE_ENABLED", "1") == "1"
    people_every = float(os.getenv("LIVE_PEOPLE_INTERVAL_MINUTES", "1")) * 60
    last_person = 0.0
    while True:
        try:
            report = poll()
        except Exception as exc:   # e.g. the database restarting; try again next round
            print(f"poll failed: {exc}", flush=True)
            report = {}
        for key, r in report.items():
            print(f"{key}: {r['status']} (+{r['new_items']})", flush=True)
        if people and time.time() - last_person >= people_every:
            last_person = time.time()
            try:
                result = run_next()
                if result:
                    print(f"member news {result['member']}: {result['status']} (+{result['new_items']})", flush=True)
            except Exception as exc:
                print(f"member news failed: {exc}", flush=True)
        time.sleep(60)


def export_release(previous=None):
    from .export_release import run_export
    print(json.dumps(run_export(previous_manifest=previous), indent=2))


def ingest_fcra_status(args):
    from .import_fcra_status import run_import
    print(json.dumps(run_import(args.file, args.status, args.source_url), indent=2))


COMMANDS = {
    "seed": seed,
    "ingest-bonds": ingest_bonds,
    "ingest-fcra": ingest_fcra,
    "ingest-candidates": ingest_candidates,
    "ingest-assemblies": ingest_assemblies,
    "ingest-asset-growth": ingest_asset_growth,
    "ingest-legislative": ingest_legislative,
    "ingest-member-terms": ingest_member_terms,
    "ingest-rajya-sabha": ingest_rajya_sabha,
    "ingest-events": ingest_events,
    "ingest-questions": ingest_questions,
    "ingest-parliament": ingest_parliament,
    "brief": brief,
    "export-release": export_release,
    "build-seat-map": build_seat_map,
    "live-poll": live_poll,
    "live-worker": live_worker,
    "live-retag": live_retag,
    "live-people": live_people,
}


def main():
    parser = argparse.ArgumentParser(description="Raven data management")
    parser.add_argument("command", choices=[*COMMANDS, "ingest-fcra-status", "ingest-all"])
    parser.add_argument("file", nargs="?", help="ingest-fcra-status: MHA list as CSV or XLSX")
    parser.add_argument("--status", help="ingest-fcra-status: Active | Suspended | Cancelled")
    parser.add_argument("--source-url", help="ingest-fcra-status: page the list was downloaded from")
    parser.add_argument("--previous", help="export-release: previous release's manifest.json, to report changes")
    parser.add_argument("--only", nargs="+", metavar="KEY", help="live-poll: poll only these sources (keys in app/live/sources.py); "
                             "live-people: search only these members (mp:ID, rs:ID or mla:ID)")
    args = parser.parse_args()
    if args.command == "ingest-fcra-status":
        if not (args.file and args.status and args.source_url):
            parser.error("ingest-fcra-status needs FILE --status STATUS --source-url URL")
        ingest_fcra_status(args)
    elif args.command == "export-release":
        export_release(args.previous)
    elif args.command == "live-poll":
        from .live.sources import BY_KEY
        unknown = [k for k in args.only or [] if k not in BY_KEY]
        if unknown:
            parser.error(f"unknown live source {', '.join(unknown)}; known: {', '.join(BY_KEY)}")
        live_poll(args.only)
    elif args.command == "live-people":
        bad = [m for m in args.only or [] if not re.fullmatch(r"(mp|rs|mla):\d+", m)]
        if bad:
            parser.error(f"live-people --only takes members as mp:ID, rs:ID or mla:ID, not {', '.join(bad)}")
        live_people(args.only)
    elif args.command == "ingest-all":
        for name in ("seed", "ingest-bonds", "ingest-fcra", "ingest-candidates", "ingest-assemblies", "ingest-asset-growth", "ingest-legislative", "ingest-member-terms", "ingest-rajya-sabha", "ingest-questions", "ingest-parliament", "ingest-events", "brief"):
            print(f"\n=== {name} ===")
            COMMANDS[name]()
    else:
        COMMANDS[args.command]()


if __name__ == "__main__":
    main()

"""
Recompute ngos.sector in an existing database with the current rules in app/import_fcra_bulk.py, without re-importing.

The sector is a guess from the NGO's name (the FCRA returns carry none). The rules changed: there is no longer a
"Faith-based" category, and keywords match whole words only (MISSION, PRESS and NEWS no longer match inside
COMMISSION, DEPRESSED or GOODNEWS). Only the `sector` column is touched; nothing else is read or written.

DRY RUN BY DEFAULT: prints the target database, the count per sector before and after, and every change by
(from -> to). Nothing is written unless you pass --apply.

  From the repo root, against the database in DATABASE_URL (SQLite backend/raven.db when it is empty):
      DATABASE_URL=postgresql+psycopg://raven:...@host/raven python scripts/reclassify_ngo_sectors.py
      DATABASE_URL=... python scripts/reclassify_ngo_sectors.py --apply

  On the server, inside the running backend container (the image holds /srv/backend/app, not scripts/). The container
  must run code that has the new rules (rebuild first); the script stops if it does not:
      cd ~/Raven
      docker compose exec -T backend python - < scripts/reclassify_ngo_sectors.py             # dry run
      docker compose exec -T backend python - --apply < scripts/reclassify_ngo_sectors.py     # write

Options:  --apply   write the changes (default: dry run)
          --sqlite  confirm that --apply may write to the local SQLite file used when DATABASE_URL is not set
          --examples N   also list up to N example NGO names per change (default 0)
The API caches aggregate figures for up to 10 minutes, so sector shares update on their own shortly after --apply.
"""
import argparse
import os
import sys
from collections import Counter

try:
    import app  # noqa: F401  (running inside the container, or from backend/)
except ImportError:
    here = globals().get("__file__")
    backend = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(here))), "backend") if here else None
    if not backend or not os.path.isdir(backend):
        sys.exit("Cannot find the app package: run from the repo root, or inside the backend container.")
    sys.path.insert(0, backend)

from sqlalchemy import inspect  # noqa: E402

from app import models  # noqa: E402
from app.database import SessionLocal, engine  # noqa: E402
from app.import_fcra_bulk import DEFAULT_SECTOR, SECTOR_KEYWORDS, determine_sector  # noqa: E402

BATCH = 2000


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--apply", action="store_true", help="write the changes (default is a dry run)")
    parser.add_argument("--sqlite", action="store_true",
                        help="allow --apply on the default local SQLite file (used when DATABASE_URL is not set)")
    parser.add_argument("--examples", type=int, default=0, metavar="N", help="list up to N example names per change")
    args = parser.parse_args()

    if any(sector == "Faith-based" for sector, _ in SECTOR_KEYWORDS):
        print("This code still has the old rules (a 'Faith-based' category). Deploy the new code first.")
        return 2
    if not inspect(engine).has_table("ngos"):
        print("No `ngos` table in this database.")
        return 2

    if args.apply and not os.getenv("DATABASE_URL") and not args.sqlite:
        print("DATABASE_URL is not set, so --apply would write to the local SQLite file "
              f"({engine.url.render_as_string(hide_password=True)}).\n"
              "Set DATABASE_URL to the database you mean, or pass --sqlite if you really want the SQLite file.")
        return 2
    print(f"Database: {engine.url.render_as_string(hide_password=True)}")
    print(f"Mode: {'APPLY (will write)' if args.apply else 'dry run (nothing is written)'}\n")

    db = SessionLocal()
    try:
        rows = db.query(models.NGO.id, models.NGO.name, models.NGO.sector).all()
        before, after, moves = Counter(), Counter(), Counter()
        examples: dict = {}
        updates = []
        for ngo_id, name, current in rows:
            new = determine_sector(name)
            before[current] += 1
            after[new] += 1
            if new != current:
                moves[(current, new)] += 1
                updates.append({"id": ngo_id, "sector": new})
                if args.examples:
                    examples.setdefault((current, new), []).append(name)

        print(f"{len(rows):,} NGOs, {len(updates):,} would change sector.\n")
        print(f"{'sector':28} {'before':>8} {'after':>8} {'change':>8}")
        for sector in sorted(set(before) | set(after), key=lambda s: (-after[s], s)):
            print(f"{sector:28} {before[sector]:>8,} {after[sector]:>8,} {after[sector] - before[sector]:>+8,}")
        print(f"{'total':28} {sum(before.values()):>8,} {sum(after.values()):>8,}")

        if moves:
            print("\nChanges (from -> to):")
            for (old, new), n in moves.most_common():
                print(f"  {n:>6,}  {old or '(none)'} -> {new}")
                for name in examples.get((old, new), [])[: args.examples]:
                    print(f"            {name}")
        unexpected = [s for s in after if s not in {sec for sec, _ in SECTOR_KEYWORDS} | {DEFAULT_SECTOR}]
        assert not unexpected, f"rules produced unknown sectors: {unexpected}"

        if not args.apply:
            print("\nDry run only. Re-run with --apply to write these changes.")
            return 0
        if not updates:
            print("\nNothing to change.")
            return 0

        for i in range(0, len(updates), BATCH):
            db.bulk_update_mappings(models.NGO, updates[i:i + BATCH])
        db.commit()
        check = Counter(s for (s,) in db.query(models.NGO.sector))
        assert check == after, "stored sector counts differ from the computed ones"
        print(f"\nUpdated {len(updates):,} rows. Stored counts now match the 'after' column.")
        return 0
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    sys.exit(main())

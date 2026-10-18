"""
Seeds reference data only (the party master list).

All factual records — donations, NGOs, MP activity, bills — come from the
importers in this package so that every row traces back to a real source:
    python -m app.cli ingest-all
"""
from .database import engine, Base, SessionLocal
from .models import Candidate, Donation, Legislator, LiveMention, Party, RajyaSabhaMember
from .parties import PARTIES_MASTER, SAME_PARTY

PARTY_SYMBOLS = {
    "BJP": "https://upload.wikimedia.org/wikipedia/commons/1/1e/Bharatiya_Janata_Party_logo.svg",
    "INC": "https://upload.wikimedia.org/wikipedia/commons/6/6c/Indian_National_Congress_hand_logo.svg",
    "AITC": "https://upload.wikimedia.org/wikipedia/commons/d/d2/All_India_Trinamool_Congress_symbol.svg",
    "AAP": "https://upload.wikimedia.org/wikipedia/commons/5/53/Aam_Aadmi_Party_Symbol.svg",
}


def seed_db():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        for pid, name in PARTIES_MASTER.items():
            party = db.get(Party, pid)
            if party:
                party.name = name
            else:
                db.add(Party(id=pid, name=name, symbol_url=PARTY_SYMBOLS.get(pid, "")))
        db.commit()
        print("Parties seeded.")
        merged = unify_party_ids(db)
        if merged:
            print(f"Merged {merged} records filed under another label of the same party.")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def unify_party_ids(db) -> int:
    """Move records filed under a variant label (parties.SAME_PARTY) to the party's id and drop the empty labels."""
    moved = 0
    for label, pid in SAME_PARTY.items():
        if label == pid or not db.get(Party, pid):
            continue
        for model in (Candidate, Donation, Legislator, RajyaSabhaMember):
            moved += db.query(model).filter(model.party_id == label).update({model.party_id: pid}, synchronize_session=False)
        moved += db.query(LiveMention).filter(LiveMention.kind == "party", LiveMention.ref == label)\
            .update({LiveMention.ref: pid}, synchronize_session=False)
        db.query(Party).filter(Party.id == label).delete(synchronize_session=False)
    # sansad.in's Kerala Congress (M) member was once filed under Kerala Congress, a different party
    moved += db.query(RajyaSabhaMember).filter(RajyaSabhaMember.party_id == "KC",
                                               RajyaSabhaMember.party_name.ilike("Kerala Congress (M)%"))\
        .update({RajyaSabhaMember.party_id: "KC(M)"}, synchronize_session=False)
    db.commit()
    return moved


if __name__ == "__main__":
    seed_db()

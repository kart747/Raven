import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import crud, models
from app.database import Base


@pytest.fixture()
def db():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine)()
    yield session
    session.close()


def _mp(name, party, attendance):
    return models.MPActivity(mp_name=name, constituency=name + " seat", party_name=party, state_represented="Testland",
                             attendance_pct=attendance, debates_count=0, questions_count=0, bills_introduced=0,
                             official_url="https://example.org/mp")


def test_national_average_counts_only_mps_with_a_figure(db):
    db.add_all([_mp("A", "Party One", 80.0), _mp("B", "Party One", 60.0), _mp("C", "Party One", None)])   # C: a minister
    db.commit()
    stats = crud.get_mp_activity_stats(db)
    assert stats["national_average_attendance"] == 70.0      # not 46.7: the missing MP is not counted as 0
    assert stats["attendance_recorded"] == 2
    assert stats["total_mps"] == 3


def test_no_attendance_figures_gives_none_not_zero(db):
    db.add_all([_mp("A", "Party One", None), _mp("B", "Party One", None)])
    db.commit()
    stats = crud.get_mp_activity_stats(db)
    assert stats["national_average_attendance"] is None
    assert stats["attendance_recorded"] == 0
    assert stats["total_mps"] == 2


def test_empty_database_has_no_average(db):
    stats = crud.get_mp_activity_stats(db)
    assert stats["national_average_attendance"] is None
    assert stats["attendance_recorded"] == 0


def test_party_profile_reports_how_many_mps_the_average_is_over(db):
    from app import main
    db.add(models.Party(id="TP", name="Party One"))
    db.add_all([_mp("A", "Party One", 90.0), _mp("B", "Party One", None), _mp("C", "Party One", None),
                _mp("D", "Other Party", 10.0)])
    db.commit()
    parliament = main.read_party_profile("TP", db)["parliament"]
    assert parliament["avg_attendance_pct"] == 90.0
    assert parliament["mps_with_attendance"] == 1
    assert parliament["mps_with_activity_data"] == 3          # n = 1 of 3 MPs

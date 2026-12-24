"""Which rows of parliament_questions stand for a question of their own."""
from sqlalchemy import String, case, cast, func, select

from . import models


def mark_counted(db) -> int:
    """Set `counted` to 1 on one row of each question and 0 on the rows of the other members who asked it, for every
    Lok Sabha with unmarked rows. Same question: same number on the same day where the source gives one (18th Lok
    Sabha), else same date, type, ministry and title. Worked out once here because counting it per request is slow."""
    Q = models.ParliamentQuestion
    terms = [n for (n,) in db.query(Q.lok_sabha).filter(Q.counted.is_(None)).distinct()]
    for n in terms:
        what = func.coalesce(cast(Q.question_number, String), func.coalesce(Q.ministry, "") + "|" + Q.title)
        first = select(func.min(Q.id)).where(Q.lok_sabha == n).group_by(Q.date, Q.question_type, what)
        db.query(Q).filter(Q.lok_sabha == n)\
            .update({Q.counted: case((Q.id.in_(first), 1), else_=0)}, synchronize_session=False)
    db.commit()
    return len(terms)

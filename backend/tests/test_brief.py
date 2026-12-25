"""The AI brief may only contain numbers that are in its input."""

CONTEXT = "- Bonds: 20384, total ₹12,768.45 Cr\n- FY2016-17: 18553 NGOs\n- A bill (2026-12-04)\n18th LOK SABHA"


def test_brief_numbers_must_come_from_its_input():
    from app.brief_worker import numbers_not_in_context
    faithful = "1. **20,384** bonds, ₹12,768.45 Cr\n2. FY2016‑17: 18,553 NGOs\n3. Bill of 4 December 2026, 18th Lok Sabha"
    assert numbers_not_in_context(faithful, CONTEXT) == []
    assert numbers_not_in_context("20,385 bonds worth ₹12,768 Cr", CONTEXT) == ["20,385", "12,768"]


def test_brief_with_an_invented_number_is_not_saved(monkeypatch):
    from app import brief_worker
    saved, replies = [], []

    class Session:
        add = staticmethod(saved.append)
        commit = close = staticmethod(lambda: None)

    class Reply:
        raise_for_status = staticmethod(lambda: None)

        def json(self):
            return {"choices": [{"message": {"content": replies.pop(0)}}]}

    monkeypatch.setenv("GROQ_API_KEY", "test")
    monkeypatch.setattr(brief_worker, "SessionLocal", Session)
    monkeypatch.setattr(brief_worker, "build_context", lambda db: CONTEXT)
    monkeypatch.setattr(brief_worker.requests, "post", lambda *a, **k: Reply())

    replies[:] = ["99 bonds", "98 bonds"]
    brief_worker.generate_and_save_weekly_brief()
    assert saved == [] and replies == []                 # tried twice, kept the previous brief

    replies[:] = ["99 bonds", "20,384 bonds"]
    brief_worker.generate_and_save_weekly_brief()
    assert [b.brief_text for b in saved] == ["20,384 bonds"]

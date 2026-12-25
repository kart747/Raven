"""Figures shown under a name: a source value that cannot be read stops the import instead of becoming zero."""
import pytest


def test_unreadable_rupee_and_case_values_are_not_read_as_zero():
    from app.import_myneta import parse_cases, parse_rupees
    assert parse_rupees("Nil") == 0 and parse_rupees("Rs\xa00 ~") == 0 and parse_cases(" 0 ") == 0
    assert parse_cases("12") == 12
    for blank in ("", "~", "N/A", "Rs"):
        with pytest.raises(ValueError):
            parse_rupees(blank)
    with pytest.raises(ValueError):
        parse_cases("")


def test_winner_without_readable_figures_stops_the_import(monkeypatch):
    from app import import_myneta
    monkeypatch.setattr(import_myneta, "candidate_page_figures", lambda slug, cid: None)
    row = {"candidate_id": 7, "assets": None, "liabilities": None}
    with pytest.raises(ValueError, match="candidate_id=7"):
        import_myneta._fill_figures("LokSabha2024", [row], {})
    import_myneta._fill_figures("LokSabha2024", [row], {7: {"assets": 5.0, "liabilities": 0.0}})
    assert (row["assets"], row["liabilities"]) == (5.0, 0.0)

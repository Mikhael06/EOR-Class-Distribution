"""Unit and integration tests for Post-Season Awards and Batch Season JSON Import."""

from __future__ import annotations

import json
from pathlib import Path

from app.api import DesktopAPI
from app.awards import (
    evaluate_post_season_awards,
    export_awards_csv,
    export_awards_discord,
)
from app.database import Database
from app.models import DriverProfile, RaceEntry, RaceSession


def _make_multiclass_iracing_json(
    subsession_id: int,
    event_date: str,
    track_name: str,
    gtp_rows: list[dict],
    gt3_rows: list[dict] | None = None,
) -> str:
    """Build a realistic 0-indexed iRacing Data API JSON payload."""
    race_results = []
    for r in gtp_rows:
        race_results.append(
            {
                "cust_id": r["cust_id"],
                "display_name": r["name"],
                "car_name": r.get("car", "Porsche 963"),
                "car_class_name": "GTP Class",
                "starting_position": r["start0"],
                "finish_position": r["fin0"],
                "average_lap": 1050000,
                "best_lap_time": 1040000,
                "laps_complete": r.get("laps", 30),
                "incidents": r.get("inc", 0),
                "newi_rating": 3200,
                "reason_out": "Running",
            }
        )
    offset = len(gtp_rows)
    for r in gt3_rows or []:
        race_results.append(
            {
                "cust_id": r["cust_id"],
                "display_name": r["name"],
                "car_name": r.get("car", "Ferrari 296 GT3"),
                "car_class_name": "GT3 Class",
                "starting_position": offset + r["start0"],
                "finish_position": offset + r["fin0"],
                "average_lap": 1180000,
                "best_lap_time": 1170000,
                "laps_complete": r.get("laps", 27),
                "incidents": r.get("inc", 0),
                "newi_rating": 2600,
                "reason_out": "Running",
            }
        )
    payload = {
        "subsession_id": subsession_id,
        "session_name": f"EOR {track_name}",
        "start_time": f"{event_date}T20:00:00Z",
        "track": {"track_name": track_name, "config_name": "Full"},
        "session_results": [
            {
                "simsession_number": 0,
                "simsession_type_name": "Race",
                "results": race_results,
            }
        ],
    }
    return json.dumps(payload)


def test_all_five_post_season_awards_and_min_races_slider():
    """Verify P1, Clincher, Surgeon, Infiltrator, and Mr. Consistent with min_races scaling 1..X."""
    # 3-round GTP season:
    # - Alice: 2 Poles, 2 Wins, high inc (6, 4, 8 -> avg 6.0), finishes [1, 1, 5] (worst P5)
    # - Bob:   1 Pole,  1 Win,  low inc  (1, 0, 2 -> avg 1.0), finishes [2, 2, 1] (worst P2 -> Mr. Consistent!)
    # - Carol: 0 Poles, 0 Wins, avg inc  (2, 2, 2 -> avg 2.0), starts [4, 4, 4] finishes [3, 3, 2] (+1.33 avg gain -> Infiltrator!)
    # - Dave:  Only ran 1 race, 0x inc, started P5 finished P1 (+4 gain, worst P1) -> must be excluded when min_races >= 2!
    r1 = RaceSession(
        id=1,
        season_name="S1",
        round_number=1,
        event_name="Daytona",
        track_name="Daytona",
        event_date="2026-01-10",
        series_class="GTP",
        entries=[
            RaceEntry("id:1", "Alice", "1", "Porsche 963", "GTP", start_pos=1, finish_pos=1, laps_completed=30, incidents=6),
            RaceEntry("id:2", "Bob", "2", "Cadillac V-Series.R", "GTP", start_pos=2, finish_pos=2, laps_completed=30, incidents=1),
            RaceEntry("id:3", "Carol", "3", "BMW M Hybrid V8", "GTP", start_pos=4, finish_pos=3, laps_completed=30, incidents=2),
            RaceEntry("id:4", "Eli", "4", "Acura ARX-06", "GTP", start_pos=3, finish_pos=4, laps_completed=30, incidents=5),
        ],
    )
    r2 = RaceSession(
        id=2,
        season_name="S1",
        round_number=2,
        event_name="Sebring",
        track_name="Sebring",
        event_date="2026-01-24",
        series_class="GTP",
        entries=[
            RaceEntry("id:1", "Alice", "1", "Porsche 963", "GTP", start_pos=1, finish_pos=1, laps_completed=30, incidents=4),
            RaceEntry("id:2", "Bob", "2", "Cadillac V-Series.R", "GTP", start_pos=2, finish_pos=2, laps_completed=30, incidents=0),
            RaceEntry("id:3", "Carol", "3", "BMW M Hybrid V8", "GTP", start_pos=4, finish_pos=3, laps_completed=30, incidents=2),
            RaceEntry("id:4", "Eli", "4", "Acura ARX-06", "GTP", start_pos=3, finish_pos=4, laps_completed=30, incidents=3),
        ],
    )
    r3 = RaceSession(
        id=3,
        season_name="S1",
        round_number=3,
        event_name="Watkins Glen",
        track_name="Watkins Glen",
        event_date="2026-02-07",
        series_class="GTP",
        entries=[
            RaceEntry("id:5", "Dave OneOff", "5", "Ferrari 499P", "GTP", start_pos=5, finish_pos=1, laps_completed=30, incidents=0),
            RaceEntry("id:2", "Bob", "2", "Cadillac V-Series.R", "GTP", start_pos=1, finish_pos=2, laps_completed=30, incidents=2),
            RaceEntry("id:3", "Carol", "3", "BMW M Hybrid V8", "GTP", start_pos=4, finish_pos=3, laps_completed=30, incidents=2),
            RaceEntry("id:4", "Eli", "4", "Acura ARX-06", "GTP", start_pos=3, finish_pos=4, laps_completed=30, incidents=4),
            RaceEntry("id:1", "Alice", "1", "Porsche 963", "GTP", start_pos=2, finish_pos=5, laps_completed=30, incidents=8),
        ],
    )

    # With min_races=1, Dave OneOff qualifies and leads Surgeon (0.00x), Infiltrator (+4.0), Mr. Consistent (P1)
    ev1 = evaluate_post_season_awards([r1, r2, r3], {}, award_class="GTP", min_races=1, season_name="S1")
    by_id_1 = {a["id"]: a for a in ev1["awards"]}
    assert ev1["total_races"] == 3
    assert ev1["max_races"] == 3
    assert ev1["min_races"] == 1
    assert by_id_1["p1"]["winner"]["driver_name"] == "Alice"
    assert by_id_1["p1"]["winner"]["primary_value"] == 2
    assert by_id_1["clincher"]["winner"]["driver_name"] == "Alice"
    assert by_id_1["clincher"]["winner"]["primary_value"] == 2
    assert by_id_1["surgeon"]["winner"]["driver_name"] == "Dave OneOff"
    assert by_id_1["infiltrator"]["winner"]["driver_name"] == "Dave OneOff"
    assert by_id_1["mr_consistent"]["winner"]["driver_name"] == "Dave OneOff"

    # Slide min_races up to 2 (or 3): Dave OneOff is excluded from Surgeon, Infiltrator, Mr. Consistent!
    ev3 = evaluate_post_season_awards([r1, r2, r3], {}, award_class="GTP", min_races=3, season_name="S1")
    by_id_3 = {a["id"]: a for a in ev3["awards"]}
    assert ev3["min_races"] == 3
    assert ev3["summary"]["eligible_drivers"] == 4
    assert ev3["summary"]["ineligible_drivers"] == 1

    assert by_id_3["p1"]["winner"]["driver_name"] == "Alice"
    assert by_id_3["clincher"]["winner"]["driver_name"] == "Alice"
    assert by_id_3["surgeon"]["winner"]["driver_name"] == "Bob"
    assert by_id_3["surgeon"]["winner"]["primary_value"] == 1.0
    assert by_id_3["infiltrator"]["winner"]["driver_name"] == "Carol"
    assert by_id_3["infiltrator"]["winner"]["primary_value"] == 1.0
    assert by_id_3["mr_consistent"]["winner"]["driver_name"] == "Bob"
    assert by_id_3["mr_consistent"]["winner"]["primary_value"] == 2
    assert by_id_3["mr_consistent"]["subtitle"] == "Best Worst GTP Finish in Season"

    # Clamping above total_races still stays at total_races (3)
    ev_clamped = evaluate_post_season_awards([r1, r2, r3], {}, award_class="GTP", min_races=99)
    assert ev_clamped["min_races"] == 3

    # Verify Discord and CSV exporters include all 5 awards
    discord = export_awards_discord(ev3)
    assert "EOR GTP Post-Season Awards — S1" in discord
    assert "P1 Award" in discord
    assert "Clincher Award" in discord
    assert "Surgeon Award" in discord
    assert "Infiltrator Award" in discord
    assert "Mr./Mrs. Consistent Award" in discord
    assert "Bob" in discord

    csv_text = export_awards_csv(ev3)
    assert "Mr./Mrs. Consistent Award" in csv_text
    assert "Carol" in csv_text
    assert "P2 / P2 / P2" in csv_text


def test_gtd_pro_and_gtd_subclass_awards_rerank_within_subclass():
    """GTD Pro and GTD award scopes filter by roster class and re-rank Start/Finish within each sub-class."""
    sess = RaceSession(
        id=1,
        season_name="S1",
        round_number=1,
        event_name="Spa",
        track_name="Spa",
        event_date="2026-03-01",
        series_class="GT3",
        entries=[
            RaceEntry("id:1", "ProFast", "1", "Porsche 911 GT3 R", "GT3", start_pos=1, finish_pos=1, laps_completed=25, incidents=2),
            RaceEntry("id:2", "ProTwo", "2", "Ferrari 296 GT3", "GT3", start_pos=2, finish_pos=2, laps_completed=25, incidents=1),
            RaceEntry("id:3", "GtdAce", "3", "BMW M4 GT3", "GT3", start_pos=4, finish_pos=3, laps_completed=25, incidents=0),
            RaceEntry("id:4", "GtdPole", "4", "Ford Mustang GT3", "GT3", start_pos=3, finish_pos=4, laps_completed=25, incidents=3),
        ],
    )
    profiles = {
        "id:1": DriverProfile("id:1", "ProFast", "1", current_league_class="GTD Pro"),
        "id:2": DriverProfile("id:2", "ProTwo", "2", current_league_class="GTD Pro"),
        "id:3": DriverProfile("id:3", "GtdAce", "3", current_league_class="GTD"),
        "id:4": DriverProfile("id:4", "GtdPole", "4", current_league_class="GTD"),
    }

    gtd_eval = evaluate_post_season_awards([sess], profiles, award_class="GTD", min_races=1)
    by_id = {a["id"]: a for a in gtd_eval["awards"]}
    # Inside GTD only: GtdPole started P1 (overall P3 -> GTD P1), GtdAce finished P1 (overall P3 -> GTD P1)
    assert by_id["p1"]["winner"]["driver_name"] == "GtdPole"
    assert by_id["clincher"]["winner"]["driver_name"] == "GtdAce"
    assert by_id["infiltrator"]["winner"]["driver_name"] == "GtdAce"
    assert by_id["infiltrator"]["winner"]["primary_value"] == 1.0  # Started GTD P2 -> Finished GTD P1
    assert by_id["mr_consistent"]["winner"]["driver_name"] == "GtdAce"
    assert by_id["mr_consistent"]["winner"]["primary_value"] == 1


def test_batch_json_drop_import_deduplication_and_api_awards(tmp_path: Path):
    """Batch-uploading multiple multi-class iRacing JSONs routes classes, orders chronologically, skips duplicates, and feeds Awards."""
    db = Database(tmp_path / "awards_test.db")
    api = DesktopAPI(db)

    r2_json = _make_multiclass_iracing_json(
        subsession_id=90002,
        event_date="2026-04-14",
        track_name="Sebring",
        gtp_rows=[
            {"cust_id": 101, "name": "Max Pace", "start0": 0, "fin0": 0, "inc": 1},
            {"cust_id": 102, "name": "Clean Carl", "start0": 1, "fin0": 1, "inc": 0},
        ],
        gt3_rows=[
            {"cust_id": 201, "name": "GT3 Lead", "start0": 0, "fin0": 0, "inc": 2},
            {"cust_id": 202, "name": "GT3 Mover", "start0": 1, "fin0": 1, "inc": 1},
        ],
    )
    r1_json = _make_multiclass_iracing_json(
        subsession_id=90001,
        event_date="2026-04-01",
        track_name="Daytona",
        gtp_rows=[
            {"cust_id": 102, "name": "Clean Carl", "start0": 1, "fin0": 0, "inc": 0},
            {"cust_id": 101, "name": "Max Pace", "start0": 0, "fin0": 1, "inc": 3},
        ],
        gt3_rows=[
            {"cust_id": 202, "name": "GT3 Mover", "start0": 1, "fin0": 0, "inc": 0},
            {"cust_id": 201, "name": "GT3 Lead", "start0": 0, "fin0": 1, "inc": 4},
        ],
    )

    # Deliberately pass R2 before R1 to verify chronological sorting
    res = api.import_batch_dropped_files(
        "Season 1",
        [
            {"filename": "round2_sebring.json", "content": r2_json},
            {"filename": "round1_daytona.json", "content": r1_json},
        ],
    )
    assert res["batch_summary"]["files_imported"] == 2
    assert res["batch_summary"]["class_rounds_added"]["GTP"] == 2
    assert res["batch_summary"]["class_rounds_added"]["GT3"] == 2

    # Re-dropping the exact same files skips duplicates cleanly
    dup_res = api.import_batch_dropped_files(
        "Season 1",
        [
            {"filename": "round1_daytona.json", "content": r1_json},
            {"filename": "round2_sebring.json", "content": r2_json},
        ],
    )
    assert dup_res["batch_summary"]["files_imported"] == 0
    assert dup_res["batch_summary"]["files_skipped_duplicate"] == 2

    # Query GTP awards via DesktopAPI
    gtp_awards = api.get_awards("Season 1", award_class="GTP", min_races=2)
    assert gtp_awards["total_races"] == 2
    assert gtp_awards["rounds"][0]["track_name"].startswith("Daytona")
    assert gtp_awards["rounds"][1]["track_name"].startswith("Sebring")

    by_id = {a["id"]: a for a in gtp_awards["awards"]}
    assert by_id["p1"]["winner"]["driver_name"] == "Max Pace"
    assert by_id["p1"]["winner"]["primary_value"] == 2
    # Both Max Pace and Clean Carl have 1 Win -> tie flagged!
    assert by_id["clincher"]["has_tie"] is True
    assert set(by_id["clincher"]["tied_winners"]) == {"Max Pace", "Clean Carl"}
    # Clean Carl has 0.00 avg incidents and +0.5 avg start-to-finish gain
    assert by_id["surgeon"]["winner"]["driver_name"] == "Clean Carl"
    assert by_id["infiltrator"]["winner"]["driver_name"] == "Clean Carl"
    assert by_id["infiltrator"]["winner"]["primary_value"] == 0.5
    # Both have P2 worst finish -> tie flagged on Mr. Consistent
    assert by_id["mr_consistent"]["has_tie"] is True

    # Headless exports work for both Discord and CSV
    disc = api.export_awards("Season 1", fmt="discord", award_class="GTP", min_races=2)
    assert disc["ok"] is True
    assert "(TIE)" in disc["text"]
    assert "Max Pace" in disc["text"] and "Clean Carl" in disc["text"]

    csv_out = api.export_awards("Season 1", fmt="csv", award_class="GTP", min_races=2)
    assert csv_out["ok"] is True
    assert "Clean Carl" in csv_out["content"]
    assert "2-Way Tie" in csv_out["content"]


def test_negative_starting_position_in_iracing_json_handled_cleanly():
    """A -1 starting_position in iRacing JSON should not break 0-indexed position conversion."""
    from app.parser import parse_iracing_json

    payload = {
        "subsession_id": 77777,
        "session_name": "Negative Grid Test",
        "session_results": [
            {
                "simsession_number": 0,
                "simsession_type_name": "Race",
                "results": [
                    {"cust_id": 1, "display_name": "Pole Man", "car_class_name": "GTP", "starting_position": 0, "finish_position": 0, "laps_complete": 20, "incidents": 0},
                    {"cust_id": 2, "display_name": "Second", "car_class_name": "GTP", "starting_position": 1, "finish_position": 1, "laps_complete": 20, "incidents": 1},
                    {"cust_id": 3, "display_name": "Late Join", "car_class_name": "GTP", "starting_position": -1, "finish_position": 2, "laps_complete": 15, "incidents": 2},
                ],
            }
        ],
    }
    parsed = parse_iracing_json(json.dumps(payload), filename="neg.json")
    by_name = {e.driver_name: e for e in parsed.entries}
    assert by_name["Pole Man"].start_pos == 1
    assert by_name["Pole Man"].finish_pos == 1
    assert by_name["Second"].start_pos == 2
    assert by_name["Late Join"].start_pos is None
    assert by_name["Late Join"].finish_pos == 3


def test_manual_championship_and_special_awards_persistence_and_exports(tmp_path: Path):
    """Manual 1st/2nd/3rd, Team Champion, Rookie of the Year, and Best-of-the-Rest persist per season/class and survive season rename."""
    db = Database(tmp_path / "manual_awards.db")
    api = DesktopAPI(db)

    r1_json = _make_multiclass_iracing_json(
        subsession_id=91001,
        event_date="2026-05-01",
        track_name="Road Atlanta",
        gtp_rows=[
            {"cust_id": 501, "name": "Alex Champ", "car": "Porsche 963", "start0": 0, "fin0": 0, "inc": 1},
            {"cust_id": 502, "name": "Brianna Silver", "car": "Cadillac V-Series.R", "start0": 1, "fin0": 1, "inc": 0},
            {"cust_id": 503, "name": "Carlos Bronze", "car": "BMW M Hybrid V8", "start0": 2, "fin0": 2, "inc": 2},
            {"cust_id": 504, "name": "Dana Rookie", "car": "Acura ARX-06", "start0": 3, "fin0": 3, "inc": 1},
        ],
    )
    api.import_batch_dropped_files(
        "Season 1",
        [{"filename": "r1.json", "content": r1_json}],
    )

    saved = api.save_manual_awards(
        "Season 1",
        "GTP",
        {
            "first_place_key": "id:501",
            "second_place_key": "id:502",
            "third_place_key": "id:503",
            "team_champion": "Elbows Out Prototype Racing",
            "rookie_of_year_key": "id:504",
            "best_of_rest_key": "id:504",
        },
        min_races=1,
    )

    ma = saved["manual_awards"]
    assert ma["first_place"]["driver_name"] == "Alex Champ"
    assert ma["first_place"]["car_name"] == "Porsche 963"
    assert ma["second_place"]["driver_name"] == "Brianna Silver"
    assert ma["third_place"]["driver_name"] == "Carlos Bronze"
    assert ma["team_champion"] == "Elbows Out Prototype Racing"
    assert ma["rookie_of_year"]["driver_name"] == "Dana Rookie"
    assert ma["best_of_rest"]["driver_name"] == "Dana Rookie"

    # Attempting to pick a Top-3 driver for Best-of-the-Rest is rejected/cleared automatically
    bad_botr = api.save_manual_awards(
        "Season 1",
        "GTP",
        {
            "first_place_key": "id:501",
            "second_place_key": "id:502",
            "third_place_key": "id:503",
            "team_champion": "Elbows Out Prototype Racing",
            "rookie_of_year_key": "id:504",
            "best_of_rest_key": "id:502",
        },
        min_races=1,
    )
    assert bad_botr["manual_awards"]["best_of_rest"] is None
    assert bad_botr["manual_awards"]["best_of_rest_key"] == ""

    # Restore valid Best-of-the-Rest for export checks
    api.save_manual_awards(
        "Season 1",
        "GTP",
        {
            "first_place_key": "id:501",
            "second_place_key": "id:502",
            "third_place_key": "id:503",
            "team_champion": "Elbows Out Prototype Racing",
            "rookie_of_year_key": "id:504",
            "best_of_rest_key": "id:504",
        },
        min_races=1,
    )

    # Participating drivers list includes all 4 drivers alphabetically
    part_names = [d["driver_name"] for d in saved["participating_drivers"]]
    assert part_names == ["Alex Champ", "Brianna Silver", "Carlos Bronze", "Dana Rookie"]

    # Discord & CSV exports include the manual championship & special awards
    disc = api.export_awards("Season 1", fmt="discord", award_class="GTP", min_races=1)
    assert "1st Place Champion:** Alex Champ" in disc["text"]
    assert "Team Champion:** Elbows Out Prototype Racing" in disc["text"]
    assert "Rookie of the Year:** Dana Rookie" in disc["text"]
    assert "Best-of-the-Rest Award:** Dana Rookie" in disc["text"]

    csv_out = api.export_awards("Season 1", fmt="csv", award_class="GTP", min_races=1)
    assert "Elbows Out Prototype Racing" in csv_out["content"]
    assert "Rookie of the Year,Dana Rookie" in csv_out["content"]

    # Renaming season preserves manual awards
    api.rename_season("Season 1", "Season 2026")
    after_rename = api.get_awards("Season 2026", award_class="GTP", min_races=1)
    assert after_rename["manual_awards"]["team_champion"] == "Elbows Out Prototype Racing"
    assert after_rename["manual_awards"]["first_place"]["driver_name"] == "Alex Champ"


def test_top3_podium_exclusion_dissolves_tie_and_retains_p1_clincher(tmp_path: Path):
    """Top-3 drivers cannot win Surgeon, Infiltrator, Mr./Mrs. Consistent, or Best-of-the-Rest, and ties involving them dissolve."""
    db = Database(tmp_path / "top3_excl.db")
    api = DesktopAPI(db)

    # 2 rounds:
    # - P1 Driver (id:1): 2 Poles, 2 Wins, 1x avg inc (tied with id:4!), +0 avg delta, worst P1
    # - P2 Driver (id:2): 0 Poles, 0 Wins, 2x avg inc, +1 avg delta (tied with id:5!), worst P2
    # - P3 Driver (id:3): 0 Poles, 0 Wins, 3x avg inc, +0 avg delta, worst P3
    # - Non-Podium Clean (id:4): 1x avg inc (tied with id:1!), +0 avg delta, worst P4
    # - Non-Podium Mover (id:5): 4x avg inc, +1 avg delta (tied with id:2!), worst P5
    r1 = _make_multiclass_iracing_json(
        subsession_id=92001,
        event_date="2026-06-01",
        track_name="Daytona",
        gtp_rows=[
            {"cust_id": 1, "name": "Top One", "start0": 0, "fin0": 0, "inc": 1},
            {"cust_id": 2, "name": "Top Two", "start0": 2, "fin0": 1, "inc": 2},
            {"cust_id": 3, "name": "Top Three", "start0": 1, "fin0": 2, "inc": 3},
            {"cust_id": 4, "name": "Clean Four", "start0": 3, "fin0": 3, "inc": 1},
            {"cust_id": 5, "name": "Mover Five", "start0": 5, "fin0": 4, "inc": 4},
            {"cust_id": 6, "name": "Steady Six", "start0": 4, "fin0": 5, "inc": 5},
        ],
    )
    r2 = _make_multiclass_iracing_json(
        subsession_id=92002,
        event_date="2026-06-15",
        track_name="Sebring",
        gtp_rows=[
            {"cust_id": 1, "name": "Top One", "start0": 0, "fin0": 0, "inc": 1},
            {"cust_id": 2, "name": "Top Two", "start0": 2, "fin0": 1, "inc": 2},
            {"cust_id": 3, "name": "Top Three", "start0": 1, "fin0": 2, "inc": 3},
            {"cust_id": 4, "name": "Clean Four", "start0": 3, "fin0": 3, "inc": 1},
            {"cust_id": 5, "name": "Mover Five", "start0": 5, "fin0": 4, "inc": 4},
            {"cust_id": 6, "name": "Steady Six", "start0": 4, "fin0": 5, "inc": 5},
        ],
    )
    api.import_batch_dropped_files(
        "Season 1",
        [{"filename": "r1.json", "content": r1}, {"filename": "r2.json", "content": r2}],
    )

    # BEFORE selecting Top-3: Surgeon is a TIE (Top One & Clean Four at 1.00x),
    # Infiltrator is a TIE (Top Two & Mover Five at +1.00), Mr./Mrs. Consistent is Top One (P1).
    before = api.get_awards("Season 1", award_class="GTP", min_races=2)
    b_map = {a["id"]: a for a in before["awards"]}
    assert b_map["surgeon"]["has_tie"] is True
    assert set(b_map["surgeon"]["tied_winners"]) == {"Top One", "Clean Four"}
    assert len(b_map["surgeon"]["winners"]) == 2
    assert b_map["infiltrator"]["has_tie"] is True
    assert set(b_map["infiltrator"]["tied_winners"]) == {"Top Two", "Mover Five"}
    assert b_map["mr_consistent"]["winner"]["driver_name"] == "Top One"

    # NOW select Top 1, 2, 3!
    after = api.save_manual_awards(
        "Season 1",
        "GTP",
        {
            "first_place_key": "id:1",
            "second_place_key": "id:2",
            "third_place_key": "id:3",
        },
        min_races=2,
    )
    a_map = {a["id"]: a for a in after["awards"]}

    # P1 & Clincher STILL go to Top One (podium drivers remain eligible for Poles & Wins)
    assert a_map["p1"]["winner"]["driver_name"] == "Top One"
    assert a_map["clincher"]["winner"]["driver_name"] == "Top One"

    # Surgeon tie DISSOLVES -> Clean Four wins outright!
    assert a_map["surgeon"]["has_tie"] is False
    assert a_map["surgeon"]["winner"]["driver_name"] == "Clean Four"
    assert len(a_map["surgeon"]["winners"]) == 1

    # Infiltrator tie DISSOLVES -> Mover Five wins outright!
    assert a_map["infiltrator"]["has_tie"] is False
    assert a_map["infiltrator"]["winner"]["driver_name"] == "Mover Five"
    assert len(a_map["infiltrator"]["winners"]) == 1

    # Mr./Mrs. Consistent skips Top 1-3 -> Clean Four (P4 worst) wins!
    assert a_map["mr_consistent"]["name"] == "Mr./Mrs. Consistent Award"
    assert a_map["mr_consistent"]["has_tie"] is False
    assert a_map["mr_consistent"]["winner"]["driver_name"] == "Clean Four"
    assert a_map["mr_consistent"]["winner"]["primary_value"] == 4


def test_awards_only_race_result_override_does_not_affect_distribution(tmp_path: Path):
    """Dragging a penalized winner down in Awards Override updates Wins, Infiltrator, and Mr./Mrs. Consistent without altering Distribution."""
    db = Database(tmp_path / "override_test.db")
    api = DesktopAPI(db)

    r1 = _make_multiclass_iracing_json(
        subsession_id=93001,
        event_date="2026-07-01",
        track_name="Watkins Glen",
        gtp_rows=[
            {"cust_id": 10, "name": "Penalized Winner", "start0": 0, "fin0": 0, "inc": 2},
            {"cust_id": 20, "name": "Inherited Winner", "start0": 2, "fin0": 1, "inc": 1},
            {"cust_id": 30, "name": "Third Driver", "start0": 1, "fin0": 2, "inc": 1},
        ],
    )
    api.import_batch_dropped_files(
        "Season 1",
        [{"filename": "r1.json", "content": r1}],
    )

    # Snapshot Distribution evaluation BEFORE override
    dist_before = api.get_state("Season 1", series_class="GTP")["evaluation"]
    dist_scores_before = {
        d["driver_key"]: (d["final_score"], d["avg_finish_pos"])
        for d in dist_before["drivers"]
    }

    # Check initial awards: Penalized Winner has 1 Win and P1 worst finish
    aw_before = api.get_awards("Season 1", award_class="GTP", min_races=1)
    sess_id = aw_before["base_sessions"][0]["id"]
    before_map = {a["id"]: a for a in aw_before["awards"]}
    assert before_map["clincher"]["winner"]["driver_name"] == "Penalized Winner"
    assert before_map["mr_consistent"]["winner"]["driver_name"] == "Penalized Winner"

    # Load override editor view
    ov_view = api.get_awards_session_override("Season 1", sess_id)
    assert ov_view["has_override"] is False
    assert [e["driver_key"] for e in ov_view["entries"]] == ["id:10", "id:20", "id:30"]

    # Apply post-race penalty: drop id:10 from P1 to P3 -> new order [id:20, id:30, id:10]
    aw_after = api.save_awards_session_override(
        "Season 1",
        sess_id,
        ["id:20", "id:30", "id:10"],
        note="Post-race +10s penalty",
        award_class="GTP",
        min_races=1,
    )
    after_map = {a["id"]: a for a in aw_after["awards"]}
    assert aw_after["override_count"] == 1
    assert aw_after["base_sessions"][0]["has_override"] is True

    # Clincher now goes to Inherited Winner!
    assert after_map["clincher"]["winner"]["driver_name"] == "Inherited Winner"
    # P1 Award (Pole) is still Penalized Winner (qualifying/start order unchanged)
    assert after_map["p1"]["winner"]["driver_name"] == "Penalized Winner"
    # Infiltrator: Inherited Winner started P3 -> now finished P1 (+2.00 gain!)
    assert after_map["infiltrator"]["winner"]["driver_name"] == "Inherited Winner"
    assert after_map["infiltrator"]["winner"]["primary_value"] == 2.0
    # Mr./Mrs. Consistent: Inherited Winner now has P1 worst finish (Penalized Winner dropped to P3)
    assert after_map["mr_consistent"]["winner"]["driver_name"] == "Inherited Winner"
    assert after_map["mr_consistent"]["winner"]["primary_value"] == 1

    # CRITICAL: Distribution evaluation MUST be 100% identical!
    dist_after = api.get_state("Season 1", series_class="GTP")["evaluation"]
    dist_scores_after = {
        d["driver_key"]: (d["final_score"], d["avg_finish_pos"])
        for d in dist_after["drivers"]
    }
    assert dist_scores_after == dist_scores_before

    # Saving back to official order with empty note clears override cleanly
    aw_reset = api.save_awards_session_override(
        "Season 1",
        sess_id,
        ["id:10", "id:20", "id:30"],
        note="",
        award_class="GTP",
        min_races=1,
    )
    assert aw_reset["override_count"] == 0
    assert aw_reset["base_sessions"][0]["has_override"] is False
    reset_map = {a["id"]: a for a in aw_reset["awards"]}
    assert reset_map["clincher"]["winner"]["driver_name"] == "Penalized Winner"


def test_min_races_disqualifies_driver_from_poles_wins_and_all_awards():
    """A part-time driver with the most poles and wins is disqualified from ALL awards when below min_races."""
    # PartTimer runs only 2 of 3 races, gets 2 Poles and 2 Wins!
    # FullTimer runs all 3 races, gets 1 Pole and 1 Win.
    r1 = RaceSession(
        id=1, season_name="S1", round_number=1, event_name="R1", track_name="Daytona",
        event_date="2026-01-01", series_class="GTP",
        entries=[
            RaceEntry("id:1", "PartTimer", "1", "Porsche 963", "GTP", start_pos=1, finish_pos=1, laps_completed=30, incidents=0),
            RaceEntry("id:2", "FullTimer", "2", "Cadillac V-Series.R", "GTP", start_pos=2, finish_pos=2, laps_completed=30, incidents=2),
        ],
    )
    r2 = RaceSession(
        id=2, season_name="S1", round_number=2, event_name="R2", track_name="Sebring",
        event_date="2026-01-15", series_class="GTP",
        entries=[
            RaceEntry("id:1", "PartTimer", "1", "Porsche 963", "GTP", start_pos=1, finish_pos=1, laps_completed=30, incidents=0),
            RaceEntry("id:2", "FullTimer", "2", "Cadillac V-Series.R", "GTP", start_pos=2, finish_pos=2, laps_completed=30, incidents=2),
        ],
    )
    r3 = RaceSession(
        id=3, season_name="S1", round_number=3, event_name="R3", track_name="Watkins Glen",
        event_date="2026-01-29", series_class="GTP",
        entries=[
            RaceEntry("id:2", "FullTimer", "2", "Cadillac V-Series.R", "GTP", start_pos=1, finish_pos=1, laps_completed=30, incidents=1),
            RaceEntry("id:3", "OtherFull", "3", "BMW M Hybrid V8", "GTP", start_pos=2, finish_pos=2, laps_completed=30, incidents=3),
        ],
    )

    # With min_races=2, PartTimer wins P1 (2 poles) and Clincher (2 wins)
    ev2 = evaluate_post_season_awards([r1, r2, r3], {}, award_class="GTP", min_races=2)
    m2 = {a["id"]: a for a in ev2["awards"]}
    assert m2["p1"]["winner"]["driver_name"] == "PartTimer"
    assert m2["clincher"]["winner"]["driver_name"] == "PartTimer"

    # With min_races=3, PartTimer (2 races) is DISQUALIFIED from ALL awards including Poles & Wins!
    ev3 = evaluate_post_season_awards([r1, r2, r3], {}, award_class="GTP", min_races=3)
    m3 = {a["id"]: a for a in ev3["awards"]}
    for aw_id in ("p1", "clincher", "surgeon", "infiltrator", "mr_consistent"):
        assert m3[aw_id]["uses_min_races"] is True
        assert m3[aw_id]["winner"]["driver_name"] == "FullTimer"
        assert all(row["driver_name"] != "PartTimer" for row in m3[aw_id]["leaderboard"])





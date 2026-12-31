"""Post-Season Awards calculation and export engine for EOR IMSA Distribution."""

from __future__ import annotations

import csv
import io
import statistics
from dataclasses import replace as dc_replace
from typing import Any, Optional

from app.models import DriverProfile, RaceEntry, RaceSession

AWARD_CLASSES: tuple[str, ...] = ("GTP", "LMP2", "GT3", "GTD Pro", "GTD")


def normalize_award_class(value: Optional[str]) -> str:
    raw = (value or "GTP").strip()
    upper = raw.upper()
    if upper == "GTP":
        return "GTP"
    if upper == "LMP2":
        return "LMP2"
    if upper == "GT3":
        return "GT3"
    if upper in ("GTD PRO", "GTDPRO", "PRO"):
        return "GTD Pro"
    if upper == "GTD":
        return "GTD"
    return "GTP"


def base_series_class_for_award(award_class: str) -> str:
    ac = normalize_award_class(award_class)
    if ac in ("GTD Pro", "GTD"):
        return "GT3"
    return ac


def _filter_and_rerank_session_entries(
    entries: list[RaceEntry],
    *,
    excluded_keys: set[str],
    allowed_keys: Optional[set[str]] = None,
) -> list[RaceEntry]:
    """Filter session entries (inactive / sub-class) and densely re-rank start & finish positions."""
    filtered: list[RaceEntry] = []
    for e in entries:
        if e.driver_key in excluded_keys:
            continue
        if allowed_keys is not None and e.driver_key not in allowed_keys:
            continue
        filtered.append(dc_replace(e))

    if not filtered:
        return []

    # Always densely re-rank within the active award pool so sub-class (GTD Pro / GTD)
    # and active-driver positions are 1..N without gaps.
    with_fin = sorted(
        [e for e in filtered if e.finish_pos is not None and e.finish_pos > 0],
        key=lambda e: e.finish_pos or 9999,
    )
    for new_pos, e in enumerate(with_fin, start=1):
        e.finish_pos = new_pos

    with_start = sorted(
        [e for e in filtered if e.start_pos is not None and e.start_pos > 0],
        key=lambda e: e.start_pos or 9999,
    )
    for new_pos, e in enumerate(with_start, start=1):
        e.start_pos = new_pos

    return filtered


def _identify_pole_keys(entries: list[RaceEntry]) -> set[str]:
    """Identify the pole sitter(s) for one round (P1 start position, falling back to fastest quali time)."""
    starters = [e for e in entries if e.start_pos is not None and e.start_pos > 0]
    if starters:
        min_start = min(e.start_pos for e in starters if e.start_pos is not None)
        if min_start == 1:
            return {e.driver_key for e in starters if e.start_pos == 1}

    qualifiers = [
        e for e in entries if e.qualify_time is not None and e.qualify_time > 0
    ]
    if qualifiers:
        best_q = min(e.qualify_time for e in qualifiers if e.qualify_time is not None)
        return {
            e.driver_key
            for e in qualifiers
            if e.qualify_time is not None and abs(e.qualify_time - best_q) < 1e-4
        }

    return set()


def _identify_winner_keys(entries: list[RaceEntry]) -> set[str]:
    finishers = [e for e in entries if e.finish_pos is not None and e.finish_pos > 0]
    if not finishers:
        return set()
    min_fin = min(e.finish_pos for e in finishers if e.finish_pos is not None)
    if min_fin == 1:
        return {e.driver_key for e in finishers if e.finish_pos == 1}
    return set()


def _apply_awards_finish_override(
    entries: list[RaceEntry], finish_order: Optional[list[str]]
) -> list[RaceEntry]:
    """Return cloned entries with finish_pos rewritten from an awards-only finish_order list."""
    if not finish_order:
        return [dc_replace(e) for e in entries]

    rank_by_key = {dk: idx for idx, dk in enumerate(finish_order, start=1)}
    next_rank = len(rank_by_key) + 1

    # Preserve original relative order for any driver not present in finish_order
    unlisted = sorted(
        [e for e in entries if e.driver_key not in rank_by_key],
        key=lambda e: (e.finish_pos if e.finish_pos is not None else 9999, e.driver_name.lower()),
    )
    for e in unlisted:
        rank_by_key[e.driver_key] = next_rank
        next_rank += 1

    cloned: list[RaceEntry] = []
    for e in entries:
        c = dc_replace(e)
        c.finish_pos = rank_by_key[e.driver_key]
        cloned.append(c)
    cloned.sort(key=lambda e: (e.finish_pos or 9999, e.driver_name.lower()))
    return cloned


def evaluate_post_season_awards(
    sessions: list[RaceSession],
    profiles: dict[str, DriverProfile],
    *,
    award_class: str = "GTP",
    min_races: Optional[int] = None,
    respect_inactive: bool = True,
    gt3_class_map: Optional[dict[str, str]] = None,
    podium_keys: Optional[set[str]] = None,
    podium_positions: Optional[dict[str, int]] = None,
    finish_overrides: Optional[dict[int, dict[str, Any]]] = None,
    season_name: str = "",
) -> dict[str, Any]:
    """Compute the 5 EOR Post-Season Awards for one season and class scope.

    Awards:
      1. P1 Award                - Most Poles in Season
      2. Clincher Award          - Most Wins in Season
      3. Surgeon Award           - Fewest Average Incidents in Season (min races, excludes Top-3 podium)
      4. Infiltrator Award       - Highest Average Start-to-Finish Gain (min races, excludes Top-3 podium)
      5. Mr./Mrs. Consistent     - Best Worst Class Finish in Season (min races, excludes Top-3 podium)
    """
    aclass = normalize_award_class(award_class)
    base_cls = base_series_class_for_award(aclass)
    podium_set = {str(k).strip() for k in (podium_keys or set()) if str(k or "").strip()}
    podium_pos_map = podium_positions or {}

    included_sessions = [
        s for s in sessions if s.included and s.entries and s.session_type == "race"
    ]
    included_sessions.sort(key=lambda s: (s.round_number, s.event_date, s.id or 0))

    excluded_keys: set[str] = (
        {k for k, p in profiles.items() if not p.active}
        if respect_inactive
        else set()
    )

    # For GTD Pro / GTD sub-classes, resolve driver membership from League Roster
    # (falling back to projected class map if provided).
    allowed_keys: Optional[set[str]] = None
    if aclass in ("GTD Pro", "GTD"):
        allowed_keys = set()
        all_keys = {e.driver_key for s in included_sessions for e in s.entries}
        for dkey in all_keys:
            prof = profiles.get(dkey)
            cls_name = (
                prof.current_league_class
                if prof and prof.current_league_class
                else (gt3_class_map.get(dkey) if gt3_class_map else None)
            )
            if cls_name == aclass:
                allowed_keys.add(dkey)

    overrides_map = finish_overrides or {}

    # Process each included race round
    active_rounds: list[dict[str, Any]] = []
    driver_records: dict[str, dict[str, Any]] = {}

    for sess in included_sessions:
        sess_ov = overrides_map.get(sess.id) if sess.id is not None else None
        has_override = bool(sess_ov and sess_ov.get("finish_order"))
        source_entries = (
            _apply_awards_finish_override(sess.entries, sess_ov["finish_order"])
            if has_override
            else sess.entries
        )
        round_entries = _filter_and_rerank_session_entries(
            source_entries,
            excluded_keys=excluded_keys,
            allowed_keys=allowed_keys,
        )
        if not round_entries:
            continue

        pole_keys = _identify_pole_keys(round_entries)
        win_keys = _identify_winner_keys(round_entries)

        active_rounds.append(
            {
                "id": sess.id,
                "round_number": sess.round_number,
                "event_name": sess.event_name,
                "track_name": sess.track_name,
                "event_date": sess.event_date,
                "field_size": len(round_entries),
                "has_override": has_override,
                "override_note": (sess_ov.get("note", "") if has_override else ""),
                "pole_drivers": [
                    e.driver_name for e in round_entries if e.driver_key in pole_keys
                ],
                "win_drivers": [
                    e.driver_name for e in round_entries if e.driver_key in win_keys
                ],
            }
        )

        for e in round_entries:
            dkey = e.driver_key
            prof = profiles.get(dkey)
            rec = driver_records.get(dkey)
            if rec is None:
                rec = {
                    "driver_key": dkey,
                    "driver_name": prof.driver_name if prof else e.driver_name,
                    "cust_id": (
                        prof.cust_id if prof and prof.cust_id else e.cust_id
                    ),
                    "car_name": e.car_name,
                    "car_class": e.car_class,
                    "league_class": prof.current_league_class if prof else None,
                    "races": [],
                }
                driver_records[dkey] = rec
            else:
                if e.car_name:
                    rec["car_name"] = e.car_name

            pos_delta = (
                (e.start_pos - e.finish_pos)
                if (e.start_pos is not None and e.finish_pos is not None)
                else None
            )
            rec["races"].append(
                {
                    "session_id": sess.id,
                    "round_number": sess.round_number,
                    "event_name": sess.event_name,
                    "track_name": sess.track_name,
                    "event_date": sess.event_date,
                    "start_pos": e.start_pos,
                    "finish_pos": e.finish_pos,
                    "pos_delta": pos_delta,
                    "incidents": int(e.incidents or 0),
                    "laps_completed": int(e.laps_completed or 0),
                    "qualify_time": e.qualify_time,
                    "is_pole": dkey in pole_keys,
                    "is_win": dkey in win_keys,
                    "field_size": len(round_entries),
                }
            )

    total_races = len(active_rounds)
    if min_races is None:
        eff_min_races = 1
    else:
        eff_min_races = max(1, min(int(min_races), max(1, total_races)))

    # Aggregate per-driver season metrics
    drivers_matrix: list[dict[str, Any]] = []
    for dkey, rec in driver_records.items():
        races = rec["races"]
        races_count = len(races)
        poles = sum(1 for r in races if r["is_pole"])
        wins = sum(1 for r in races if r["is_win"])
        second_places = sum(1 for r in races if r["finish_pos"] == 2)
        third_places = sum(1 for r in races if r["finish_pos"] == 3)
        podiums = sum(
            1 for r in races if r["finish_pos"] is not None and r["finish_pos"] <= 3
        )
        top5 = sum(
            1 for r in races if r["finish_pos"] is not None and r["finish_pos"] <= 5
        )

        total_incidents = sum(r["incidents"] for r in races)
        total_laps = sum(r["laps_completed"] for r in races)
        avg_incidents = round(total_incidents / races_count, 3) if races_count else 0.0
        inc_per_lap = round(total_incidents / max(total_laps, 1), 4)

        starts = [r["start_pos"] for r in races if r["start_pos"] is not None]
        finishes = [r["finish_pos"] for r in races if r["finish_pos"] is not None]
        deltas = [r["pos_delta"] for r in races if r["pos_delta"] is not None]

        avg_start = round(statistics.fmean(starts), 2) if starts else None
        avg_finish = round(statistics.fmean(finishes), 2) if finishes else None
        best_finish = min(finishes) if finishes else None
        worst_finish = max(finishes) if finishes else None
        finish_stdev = (
            round(statistics.pstdev(finishes), 3)
            if len(finishes) > 1
            else (0.0 if len(finishes) == 1 else None)
        )
        avg_pos_delta = round(statistics.fmean(deltas), 3) if deltas else None
        total_pos_delta = sum(deltas) if deltas else 0

        eligible = races_count >= eff_min_races
        pole_rounds = [
            f"R{r['round_number']} {r['track_name'] or r['event_name']}"
            for r in races
            if r["is_pole"]
        ]
        win_rounds = [
            f"R{r['round_number']} {r['track_name'] or r['event_name']}"
            for r in races
            if r["is_win"]
        ]

        drivers_matrix.append(
            {
                "driver_key": dkey,
                "driver_name": rec["driver_name"],
                "cust_id": rec["cust_id"],
                "car_name": rec["car_name"],
                "car_class": rec["car_class"],
                "league_class": rec["league_class"],
                "races_count": races_count,
                "eligible": eligible,
                "in_top3_podium": dkey in podium_set,
                "podium_rank": podium_pos_map.get(dkey),
                "poles": poles,
                "pole_rounds": pole_rounds,
                "wins": wins,
                "win_rounds": win_rounds,
                "second_places": second_places,
                "third_places": third_places,
                "podiums": podiums,
                "top5": top5,
                "total_incidents": total_incidents,
                "total_laps": total_laps,
                "avg_incidents": avg_incidents,
                "inc_per_lap": inc_per_lap,
                "avg_start_pos": avg_start,
                "avg_finish_pos": avg_finish,
                "best_finish": best_finish,
                "worst_finish": worst_finish,
                "finish_stdev": finish_stdev,
                "pos_delta_races": len(deltas),
                "avg_pos_delta": avg_pos_delta,
                "total_pos_delta": total_pos_delta,
                "finishes": finishes,
                "history": races,
            }
        )

    drivers_matrix.sort(
        key=lambda d: (
            -d["wins"],
            -d["poles"],
            d["avg_finish_pos"] if d["avg_finish_pos"] is not None else 999.0,
            d["driver_name"].lower(),
        )
    )

    # ── Build each of the 5 Awards ────────────────────────────────────────────

    def _build_award(
        *,
        award_id: str,
        name: str,
        subtitle: str,
        accent: str,
        icon: str,
        uses_min_races: bool,
        excludes_top3: bool,
        tiebreaker_note: str,
        candidates: list[dict[str, Any]],
        ineligible_count: int,
        podium_excluded_names: list[str],
        sort_key,
        primary_getter,
        primary_formatter,
        secondary_formatter,
        require_positive_primary: bool = False,
    ) -> dict[str, Any]:
        ranked = sorted(candidates, key=sort_key)
        if require_positive_primary:
            ranked = [d for d in ranked if (primary_getter(d) or 0) > 0]

        top_val = primary_getter(ranked[0]) if ranked else None
        tied_names: list[str] = []
        leaderboard: list[dict[str, Any]] = []

        for idx, d in enumerate(ranked, start=1):
            pval = primary_getter(d)
            is_tied_top = (
                top_val is not None
                and pval is not None
                and (
                    abs(float(pval) - float(top_val)) < 1e-6
                    if isinstance(pval, float)
                    else pval == top_val
                )
            )
            if is_tied_top:
                tied_names.append(d["driver_name"])

            leaderboard.append(
                {
                    "rank": 1 if is_tied_top else idx,
                    "driver_key": d["driver_key"],
                    "driver_name": d["driver_name"],
                    "cust_id": d["cust_id"],
                    "car_name": d["car_name"],
                    "races_count": d["races_count"],
                    "primary_value": pval,
                    "primary_display": primary_formatter(d),
                    "secondary_display": secondary_formatter(d),
                    "tie_on_primary": is_tied_top,
                    "is_winner": is_tied_top,
                    "poles": d["poles"],
                    "wins": d["wins"],
                    "podiums": d["podiums"],
                    "avg_incidents": d["avg_incidents"],
                    "total_incidents": d["total_incidents"],
                    "inc_per_lap": d["inc_per_lap"],
                    "avg_pos_delta": d["avg_pos_delta"],
                    "total_pos_delta": d["total_pos_delta"],
                    "avg_start_pos": d["avg_start_pos"],
                    "avg_finish_pos": d["avg_finish_pos"],
                    "best_finish": d["best_finish"],
                    "worst_finish": d["worst_finish"],
                    "finish_stdev": d["finish_stdev"],
                    "finishes": d["finishes"],
                    "pole_rounds": d["pole_rounds"],
                    "win_rounds": d["win_rounds"],
                    "history": d["history"],
                }
            )

        has_tie = len(tied_names) > 1
        if not has_tie:
            for row in leaderboard:
                row["tie_on_primary"] = False

        winners = [row for row in leaderboard if row["is_winner"]]

        return {
            "id": award_id,
            "name": name,
            "subtitle": subtitle,
            "accent": accent,
            "icon": icon,
            "uses_min_races": uses_min_races,
            "excludes_top3": excludes_top3,
            "podium_excluded_count": len(podium_excluded_names),
            "podium_excluded_names": podium_excluded_names,
            "min_races_applied": eff_min_races if uses_min_races else 1,
            "tiebreaker_note": tiebreaker_note,
            "has_tie": has_tie,
            "tied_winners": tied_names if has_tie else [],
            "winners": winners,
            "winner_names_display": " & ".join(tied_names) if has_tie else (winners[0]["driver_name"] if winners else ""),
            "winner": winners[0] if winners else None,
            "contender_count": len(leaderboard),
            "ineligible_count": ineligible_count,
            "leaderboard": leaderboard,
        }

    # 1. P1 Award — Most Poles in Season (Requires min_races; Top-3 podium IS eligible)
    p1_candidates = [d for d in drivers_matrix if d["races_count"] >= eff_min_races]
    p1_ineligible = len(drivers_matrix) - len(p1_candidates)
    p1_award = _build_award(
        award_id="p1",
        name="P1 Award",
        subtitle="Most Poles in Season",
        accent="quali",
        icon="P1",
        uses_min_races=True,
        excludes_top3=False,
        tiebreaker_note="Shared co-winners on tie · Ordered by Avg Start → Wins → Races",
        candidates=p1_candidates,
        ineligible_count=p1_ineligible,
        podium_excluded_names=[],
        sort_key=lambda d: (
            -d["poles"],
            d["avg_start_pos"] if d["avg_start_pos"] is not None else 999.0,
            -d["wins"],
            -d["races_count"],
            d["driver_name"].lower(),
        ),
        primary_getter=lambda d: d["poles"],
        primary_formatter=lambda d: f"{d['poles']} Pole" if d["poles"] == 1 else f"{d['poles']} Poles",
        secondary_formatter=lambda d: (
            f"Avg Start P{d['avg_start_pos']:.1f} · {d['races_count']} races"
            if d["avg_start_pos"] is not None
            else f"{d['races_count']} races"
        ),
        require_positive_primary=True,
    )

    # 2. Clincher Award — Most Wins in Season (Requires min_races; Top-3 podium IS eligible)
    clincher_candidates = [d for d in drivers_matrix if d["races_count"] >= eff_min_races]
    clincher_ineligible = len(drivers_matrix) - len(clincher_candidates)
    clincher_award = _build_award(
        award_id="clincher",
        name="Clincher Award",
        subtitle="Most Wins in Season",
        accent="amber",
        icon="W",
        uses_min_races=True,
        excludes_top3=False,
        tiebreaker_note="Shared co-winners on tie · Ordered by P2s → P3s → Avg Finish",
        candidates=clincher_candidates,
        ineligible_count=clincher_ineligible,
        podium_excluded_names=[],
        sort_key=lambda d: (
            -d["wins"],
            -d["second_places"],
            -d["third_places"],
            d["avg_finish_pos"] if d["avg_finish_pos"] is not None else 999.0,
            -d["races_count"],
            d["driver_name"].lower(),
        ),
        primary_getter=lambda d: d["wins"],
        primary_formatter=lambda d: f"{d['wins']} Win" if d["wins"] == 1 else f"{d['wins']} Wins",
        secondary_formatter=lambda d: (
            f"{d['podiums']} Podiums · Avg Fin P{d['avg_finish_pos']:.1f}"
            if d["avg_finish_pos"] is not None
            else f"{d['podiums']} Podiums"
        ),
        require_positive_primary=True,
    )

    # 3. Surgeon Award — Fewest Average Incidents in Season (Excludes Top-3 Podium)
    surgeon_podium_excl = [
        d["driver_name"]
        for d in drivers_matrix
        if d["races_count"] >= eff_min_races and d["in_top3_podium"]
    ]
    surgeon_candidates = [
        d
        for d in drivers_matrix
        if d["races_count"] >= eff_min_races and not d["in_top3_podium"]
    ]
    surgeon_ineligible = len(drivers_matrix) - len(surgeon_candidates)
    surgeon_award = _build_award(
        award_id="surgeon",
        name="Surgeon Award",
        subtitle="Fewest Average Incidents in Season",
        accent="gtd",
        icon="0x",
        uses_min_races=True,
        excludes_top3=True,
        tiebreaker_note="Top-3 Podium ineligible · Shared co-winners on tie",
        candidates=surgeon_candidates,
        ineligible_count=surgeon_ineligible,
        podium_excluded_names=surgeon_podium_excl,
        sort_key=lambda d: (
            round(d["avg_incidents"], 6),
            round(d["inc_per_lap"], 6),
            -d["races_count"],
            -d["total_laps"],
            d["driver_name"].lower(),
        ),
        primary_getter=lambda d: d["avg_incidents"],
        primary_formatter=lambda d: f"{d['avg_incidents']:.2f}x / race",
        secondary_formatter=lambda d: (
            f"{d['total_incidents']}x total in {d['races_count']} races ({d['inc_per_lap']:.3f}/lap)"
        ),
    )

    # 4. Infiltrator Award — Highest Average Start to Finish Difference (Excludes Top-3 Podium)
    infiltrator_podium_excl = [
        d["driver_name"]
        for d in drivers_matrix
        if d["pos_delta_races"] >= eff_min_races
        and d["avg_pos_delta"] is not None
        and d["in_top3_podium"]
    ]
    infiltrator_candidates = [
        d
        for d in drivers_matrix
        if d["pos_delta_races"] >= eff_min_races
        and d["avg_pos_delta"] is not None
        and not d["in_top3_podium"]
    ]
    infiltrator_ineligible = len(drivers_matrix) - len(infiltrator_candidates)
    infiltrator_award = _build_award(
        award_id="infiltrator",
        name="Infiltrator Award",
        subtitle="Highest Average Start-to-Finish Difference",
        accent="racecraft",
        icon="▲",
        uses_min_races=True,
        excludes_top3=True,
        tiebreaker_note="Top-3 Podium ineligible · Shared co-winners on tie",
        candidates=infiltrator_candidates,
        ineligible_count=infiltrator_ineligible,
        podium_excluded_names=infiltrator_podium_excl,
        sort_key=lambda d: (
            -round(d["avg_pos_delta"], 6),
            -d["total_pos_delta"],
            d["avg_finish_pos"] if d["avg_finish_pos"] is not None else 999.0,
            -d["races_count"],
            d["driver_name"].lower(),
        ),
        primary_getter=lambda d: d["avg_pos_delta"],
        primary_formatter=lambda d: f"{d['avg_pos_delta']:+.2f} pos / race",
        secondary_formatter=lambda d: (
            f"{d['total_pos_delta']:+d} total · Avg P{d['avg_start_pos']:.1f} → P{d['avg_finish_pos']:.1f}"
            if (d["avg_start_pos"] is not None and d["avg_finish_pos"] is not None)
            else f"{d['total_pos_delta']:+d} total"
        ),
    )

    # 5. Mr./Mrs. Consistent Award — Best Worst {Class} Finish in Season (Excludes Top-3 Podium)
    consistent_podium_excl = [
        d["driver_name"]
        for d in drivers_matrix
        if len(d["finishes"]) >= eff_min_races
        and d["worst_finish"] is not None
        and d["in_top3_podium"]
    ]
    consistent_candidates = [
        d
        for d in drivers_matrix
        if len(d["finishes"]) >= eff_min_races
        and d["worst_finish"] is not None
        and not d["in_top3_podium"]
    ]
    consistent_ineligible = len(drivers_matrix) - len(consistent_candidates)
    consistent_award = _build_award(
        award_id="mr_consistent",
        name="Mr./Mrs. Consistent Award",
        subtitle=f"Best Worst {aclass} Finish in Season",
        accent="gtp",
        icon="★",
        uses_min_races=True,
        excludes_top3=True,
        tiebreaker_note="Top-3 Podium ineligible · Shared co-winners on tie",
        candidates=consistent_candidates,
        ineligible_count=consistent_ineligible,
        podium_excluded_names=consistent_podium_excl,
        sort_key=lambda d: (
            d["worst_finish"],
            round(d["avg_finish_pos"], 6) if d["avg_finish_pos"] is not None else 999.0,
            round(d["finish_stdev"], 6) if d["finish_stdev"] is not None else 999.0,
            -d["races_count"],
            d["driver_name"].lower(),
        ),
        primary_getter=lambda d: d["worst_finish"],
        primary_formatter=lambda d: f"P{d['worst_finish']} Worst",
        secondary_formatter=lambda d: (
            f"Avg P{d['avg_finish_pos']:.2f} · Best P{d['best_finish']} ({d['races_count']} races)"
            if d["avg_finish_pos"] is not None
            else f"{d['races_count']} races"
        ),
    )

    eligible_drivers_count = sum(1 for d in drivers_matrix if d["eligible"])

    return {
        "season_name": season_name,
        "award_class": aclass,
        "base_series_class": base_cls,
        "min_races": eff_min_races,
        "max_races": max(1, total_races),
        "total_races": total_races,
        "respect_inactive": respect_inactive,
        "summary": {
            "total_races": total_races,
            "total_drivers": len(drivers_matrix),
            "eligible_drivers": eligible_drivers_count,
            "ineligible_drivers": len(drivers_matrix) - eligible_drivers_count,
            "inactive_excluded": len(excluded_keys),
        },
        "rounds": active_rounds,
        "awards": [
            p1_award,
            clincher_award,
            surgeon_award,
            infiltrator_award,
            consistent_award,
        ],
        "drivers": drivers_matrix,
    }


def resolve_manual_awards(
    manual_awards: Optional[dict[str, str]],
    drivers_matrix: list[dict[str, Any]],
    *,
    min_races: int = 1,
) -> dict[str, Any]:
    """Resolve manual award selections (1st/2nd/3rd, Team Champion, Rookie, Best-of-the-Rest) against participating drivers.

    Drivers selected for 1st–3rd Place are ineligible for Best-of-the-Rest Award.
    Drivers below min_races are ineligible for Rookie of the Year and Best-of-the-Rest.
    """
    raw = manual_awards or {}
    by_key = {d["driver_key"]: d for d in drivers_matrix}
    eff_min = max(1, int(min_races or 1))

    first_key = str(raw.get("first_place_key") or "").strip()
    second_key = str(raw.get("second_place_key") or "").strip()
    third_key = str(raw.get("third_place_key") or "").strip()
    podium_keys = {k for k in (first_key, second_key, third_key) if k}

    rookie_key = str(raw.get("rookie_of_year_key") or "").strip()
    if rookie_key and (by_key.get(rookie_key, {}).get("races_count", 0) < eff_min):
        rookie_key = ""

    botr_key = str(raw.get("best_of_rest_key") or "").strip()
    if botr_key in podium_keys or (
        botr_key and by_key.get(botr_key, {}).get("races_count", 0) < eff_min
    ):
        botr_key = ""

    def _pick_key(dkey: str) -> Optional[dict[str, Any]]:
        if not dkey:
            return None
        d = by_key.get(dkey)
        if not d:
            return None
        return {
            "driver_key": d["driver_key"],
            "driver_name": d["driver_name"],
            "cust_id": d.get("cust_id"),
            "car_name": d.get("car_name") or "",
            "races_count": d.get("races_count", 0),
            "wins": d.get("wins", 0),
            "poles": d.get("poles", 0),
            "podiums": d.get("podiums", 0),
            "avg_finish_pos": d.get("avg_finish_pos"),
        }

    return {
        "first_place_key": first_key,
        "second_place_key": second_key,
        "third_place_key": third_key,
        "team_champion": str(raw.get("team_champion") or "").strip(),
        "rookie_of_year_key": rookie_key,
        "best_of_rest_key": botr_key,
        "first_place": _pick_key(first_key),
        "second_place": _pick_key(second_key),
        "third_place": _pick_key(third_key),
        "rookie_of_year": _pick_key(rookie_key),
        "best_of_rest": _pick_key(botr_key),
    }


def export_awards_discord(awards_data: dict[str, Any]) -> str:
    """Format a clean Discord-ready Post-Season Awards announcement."""
    season = awards_data.get("season_name") or "Season"
    aclass = awards_data.get("award_class") or "GTP"
    total_races = awards_data.get("total_races", 0)
    min_races = awards_data.get("min_races", 1)

    lines: list[str] = [
        f"🏆 **EOR {aclass} Post-Season Awards — {season}**",
        f"Races Analyzed: **{total_races}** | Min Attendance Filter (All Awards): **{min_races} race(s)**",
        "",
    ]

    ma = awards_data.get("manual_awards") or {}
    podium_lines: list[str] = []
    if ma.get("first_place"):
        podium_lines.append(f"🥇 **1st Place Champion:** {ma['first_place']['driver_name']}")
    if ma.get("second_place"):
        podium_lines.append(f"🥈 **2nd Place:** {ma['second_place']['driver_name']}")
    if ma.get("third_place"):
        podium_lines.append(f"🥉 **3rd Place:** {ma['third_place']['driver_name']}")
    if ma.get("team_champion"):
        podium_lines.append(f"🏁 **Team Champion:** {ma['team_champion']}")
    if ma.get("rookie_of_year"):
        podium_lines.append(f"🌟 **Rookie of the Year:** {ma['rookie_of_year']['driver_name']}")
    if ma.get("best_of_rest"):
        podium_lines.append(f"🔥 **Best-of-the-Rest Award:** {ma['best_of_rest']['driver_name']}")
    if podium_lines:
        lines.append("__**Championship Podium & Special Awards**__")
        lines.extend(podium_lines)
        lines.append("")

    for aw in awards_data.get("awards", []):
        winners = aw.get("winners") or ([aw["winner"]] if aw.get("winner") else [])
        req_note = f" *(Min {aw['min_races_applied']} races)*" if aw.get("uses_min_races") else ""
        lines.append(f"__**{aw['name']}**__ — {aw['subtitle']}{req_note}")
        if not winners:
            lines.append("• *No eligible winner*")
            lines.append("")
            continue

        if aw.get("has_tie") and len(winners) > 1:
            names_joined = " & ".join(f"**{w['driver_name']}**" for w in winners)
            lines.append(
                f"🥇 {names_joined} *(TIE)* — **{winners[0]['primary_display']}**"
            )
            for w in winners:
                lines.append(f"   • {w['driver_name']}: {w['secondary_display']}")
            next_start = len(winners)
        else:
            winner = winners[0]
            lines.append(
                f"🥇 **{winner['driver_name']}** — **{winner['primary_display']}** ({winner['secondary_display']})"
            )
            next_start = 1

        runners_up = aw.get("leaderboard", [])[next_start : next_start + 2]
        medals = ["🥈", "🥉"] if next_start == 1 else ["🥉", "•"]
        for m, ru in zip(medals, runners_up):
            lines.append(
                f"{m} {ru['driver_name']} — {ru['primary_display']} ({ru['secondary_display']})"
            )
        lines.append("")

    return "\n".join(lines).strip()


def export_awards_csv(awards_data: dict[str, Any]) -> str:
    """Serialize Post-Season Awards winners summary and full driver metrics matrix to CSV."""
    output = io.StringIO()
    writer = csv.writer(output)
    season = awards_data.get("season_name") or ""
    aclass = awards_data.get("award_class") or "GTP"
    min_races = awards_data.get("min_races", 1)
    total_races = awards_data.get("total_races", 0)

    writer.writerow([f"EOR {aclass} Post-Season Awards", season, f"Races: {total_races}", f"Min Races: {min_races}"])
    writer.writerow([])

    ma = awards_data.get("manual_awards") or {}
    manual_rows = [
        ("1st Place Champion", ma["first_place"]["driver_name"], ma["first_place"].get("car_name", "")) if ma.get("first_place") else None,
        ("2nd Place", ma["second_place"]["driver_name"], ma["second_place"].get("car_name", "")) if ma.get("second_place") else None,
        ("3rd Place", ma["third_place"]["driver_name"], ma["third_place"].get("car_name", "")) if ma.get("third_place") else None,
        ("Team Champion", ma["team_champion"], "") if ma.get("team_champion") else None,
        ("Rookie of the Year", ma["rookie_of_year"]["driver_name"], ma["rookie_of_year"].get("car_name", "")) if ma.get("rookie_of_year") else None,
        ("Best-of-the-Rest Award", ma["best_of_rest"]["driver_name"], ma["best_of_rest"].get("car_name", "")) if ma.get("best_of_rest") else None,
    ]
    manual_rows = [r for r in manual_rows if r is not None]
    if manual_rows:
        writer.writerow(["Championship / Manual Award", "Recipient", "Car"])
        for row in manual_rows:
            writer.writerow(list(row))
        writer.writerow([])

    writer.writerow(["Award", "Criteria", "Winner", "Primary Stat", "Details", "Tie Note", "Runner-Up", "3rd Place"])
    for aw in awards_data.get("awards", []):
        lb = aw.get("leaderboard", [])
        winners = aw.get("winners") or ([lb[0]] if lb else [])
        next_idx = len(winners)
        w = winners[0] if winners else None
        r2 = lb[next_idx] if len(lb) > next_idx else None
        r3 = lb[next_idx + 1] if len(lb) > next_idx + 1 else None
        winner_col = " / ".join(x["driver_name"] for x in winners) if winners else "None"
        tie_note = f"{len(winners)}-Way Tie" if aw.get("has_tie") else ""
        writer.writerow(
            [
                aw["name"],
                aw["subtitle"],
                winner_col,
                w["primary_display"] if w else "--",
                " | ".join(f"{x['driver_name']}: {x['secondary_display']}" for x in winners) if len(winners) > 1 else (w["secondary_display"] if w else ""),
                tie_note,
                f"{r2['driver_name']} ({r2['primary_display']})" if r2 else "",
                f"{r3['driver_name']} ({r3['primary_display']})" if r3 else "",
            ]
        )

    writer.writerow([])
    writer.writerow(
        [
            "Driver",
            "Cust ID",
            "Car",
            "Races",
            f"Eligible (>= {min_races})",
            "Poles",
            "Wins",
            "Podiums",
            "Avg Incidents",
            "Total Incidents",
            "Inc/Lap",
            "Avg Start-to-Finish +/-",
            "Total +/-",
            "Avg Start",
            "Avg Finish",
            "Best Finish",
            "Worst Finish",
            "Finish Sequence",
        ]
    )
    for d in awards_data.get("drivers", []):
        writer.writerow(
            [
                d["driver_name"],
                d.get("cust_id") or "",
                d.get("car_name") or "",
                d["races_count"],
                "Yes" if d["eligible"] else "No",
                d["poles"],
                d["wins"],
                d["podiums"],
                f"{d['avg_incidents']:.3f}",
                d["total_incidents"],
                f"{d['inc_per_lap']:.4f}",
                f"{d['avg_pos_delta']:+.3f}" if d["avg_pos_delta"] is not None else "",
                f"{d['total_pos_delta']:+d}",
                f"{d['avg_start_pos']:.2f}" if d["avg_start_pos"] is not None else "",
                f"{d['avg_finish_pos']:.2f}" if d["avg_finish_pos"] is not None else "",
                f"P{d['best_finish']}" if d["best_finish"] is not None else "",
                f"P{d['worst_finish']}" if d["worst_finish"] is not None else "",
                " / ".join(f"P{f}" for f in d.get("finishes", [])),
            ]
        )

    return output.getvalue()

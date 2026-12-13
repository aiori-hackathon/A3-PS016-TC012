import csv
from pathlib import Path
from statistics import mean
from math import ceil

from fastapi import APIRouter

router = APIRouter(
    prefix="/api/handover-metrics",
    tags=["Handover Metrics"]
)

DATA = Path(__file__).resolve().parent / "data" / "handover_metrics"


def load(name):
    with (DATA / f"{name}.csv").open(newline="") as f:
        rows = list(csv.DictReader(f))

    for row in rows:
        for key, value in row.items():
            if key in ("speed_kmh", "rng_run", "packets_during_ho"):
                row[key] = int(value)
            elif key.endswith("_ms") or key.endswith("_s"):
                row[key] = float(value)

    return rows


def event_key(row):
    return (
        row["controller"],
        row["speed_kmh"],
        row["rng_run"],
        row["imsi"],
        row["source_cell"],
        row["target_cell"],
        row.get("start_time_s", row.get("ho_start_s"))
    )


def filter_rows(rows, controller, speed_kmh, rng_run):
    return [
        row for row in rows
        if (controller is None or row["controller"] == controller)
        and (speed_kmh is None or row["speed_kmh"] == speed_kmh)
        and (rng_run is None or row["rng_run"] == rng_run)
    ]


def percentile95(values):
    if not values:
        return None

    return sorted(values)[ceil(len(values) * 0.95) - 1]


def average(values):
    return round(mean(values), 6) if values else None


def combined_records():
    execution = load("execution")
    interruptions = load("interruption")
    decisions = load("decision")

    decision_map = {
        event_key(row): row for row in decisions
    }

    gap_map = {}

    for row in interruptions:
        key = event_key(row)
        gap_map.setdefault(key, []).append(row)

    for row in execution:
        key = event_key(row)
        row["decision"] = decision_map.get(key)
        row["packet_measurements"] = gap_map.get(key, [])

    return execution


@router.get("")
def handover_metrics(
    controller: str | None = None,
    speed_kmh: int | None = None,
    rng_run: int | None = None
):
    rows = filter_rows(
        combined_records(), controller, speed_kmh, rng_run
    )

    return {
        "source": "Recorded ns-3 LTE benchmark",
        "count": len(rows),
        "events": rows
    }


@router.get("/summary")
def timing_summary(
    controller: str | None = None,
    speed_kmh: int | None = None,
    rng_run: int | None = None
):
    rows = filter_rows(
        combined_records(), controller, speed_kmh, rng_run
    )

    results = []

    for model in sorted({r["controller"] for r in rows}):

        subset = [
            r for r in rows if r["controller"] == model
        ]

        durations = [r["duration_ms"] for r in subset]

        totals = [
            r["decision"]["total_ms"]
            for r in subset if r["decision"] is not None
        ]

        packets = [
            p for r in subset
            for p in r["packet_measurements"]
        ]

        dl = [
            p["max_reception_gap_ms"]
            for p in packets if p["direction"] == "DL"
        ]

        ul = [
            p["max_reception_gap_ms"]
            for p in packets if p["direction"] == "UL"
        ]

        results.append({
            "controller": model,
            "successful_handovers": len(subset),
            "mean_execution_ms": average(durations),
            "min_execution_ms": min(durations),
            "max_execution_ms": max(durations),
            "p95_execution_ms": percentile95(durations),
            "mean_decision_to_completion_ms": average(totals),
            "decision_samples": len(totals),
            "mean_dl_gap_ms": average(dl),
            "mean_ul_gap_ms": average(ul),
            "p95_dl_gap_ms": percentile95(dl),
            "p95_ul_gap_ms": percentile95(ul)
        })

    return {
        "successful_handovers": len(rows),
        "controllers": results
    }


@router.get("/decision")
def decision_metrics(
    controller: str | None = None,
    speed_kmh: int | None = None,
    rng_run: int | None = None
):
    rows = filter_rows(
        load("decision"), controller, speed_kmh, rng_run
    )

    return {
        "count": len(rows),
        "a3_internal_decision_available": False,
        "events": rows
    }

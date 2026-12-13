from backend.live_pingpong import calculate_pingpong
import re
from decimal import Decimal
from collections import defaultdict
from statistics import mean
from math import ceil
from bisect import bisect_left, bisect_right


def average(values):
    return round(mean(values), 6) if values else None


def percentile95(values):
    if not values:
        return None
    return round(sorted(values)[ceil(len(values) * 0.95) - 1], 6)


def parse_decisions(log, controller):

    decisions = []

    if controller == "a3":
        return decisions

    for line in log.splitlines():

        if controller == "rule":
            if "RULE CONTROLLER:" not in line:
                continue
        elif "AUTONOMOUS" not in line or "action=HANDOVER" not in line:
            continue

        fields = dict(re.findall(r"(\w+)=([^\s,]+)", line))

        timestamp = fields.get("time", fields.get("t"))
        imsi = fields.get("imsi", fields.get("IMSI"))
        source = fields.get("serving", fields.get("source"))
        target = fields.get("candidate", fields.get("target"))

        if None in (timestamp, imsi, source, target):
            continue

        decisions.append({
            "time": Decimal(timestamp),
            "imsi": imsi,
            "source": source,
            "target": target,
            "used": False
        })

    return decisions


def calculate_live_timing(events, packets, log, controller):

    decisions = parse_decisions(log, controller)

    flows = defaultdict(list)

    for packet in packets:
        key = (
            packet["imsi"],
            packet["direction"],
            packet["flow_id"]
        )
        flows[key].append(Decimal(packet["time_s"]))

    for times in flows.values():
        times.sort()

    pending = {}
    records = []
    failures = 0
    unmatched_successes = 0
    unmatched_failures = 0
    incomplete = 0
    missing_gaps = 0

    for row in sorted(events, key=lambda e: Decimal(e["time_s"])):

        imsi = row["imsi"]
        event = row["event"]
        cell = row["cell_id"]
        time = Decimal(row["time_s"])

        if event == "CONNECTION_ESTABLISHED":

            if pending.pop(imsi, None) is not None:
                incomplete += 1

        elif event == "HO_START":

            if imsi in pending:
                incomplete += 1

            pending[imsi] = (
                time, cell, row["target_cell_id"]
            )

        elif event == "HO_FAILURE":

            failures += 1

            if pending.pop(imsi, None) is None:
                unmatched_failures += 1

        elif event == "HO_SUCCESS":

            start = pending.pop(imsi, None)

            if start is None:
                unmatched_successes += 1
                continue

            begin, source, target = start

            if (
                not source or not target
                or target != cell
                or source == target
                or time < begin
            ):
                unmatched_successes += 1
                continue

            duration = float((time - begin) * 1000)

            candidates = [
                d for d in decisions
                if not d["used"]
                and d["imsi"] == imsi
                and d["source"] == source
                and d["target"] == target
                and Decimal("0") <= begin - d["time"] <= Decimal("0.2")
            ]

            decision_time = None
            delay = None
            total = None

            if len(candidates) == 1:
                decision = candidates[0]
                decision["used"] = True
                decision_time = float(decision["time"])
                delay = float((begin - decision["time"]) * 1000)
                total = float((time - decision["time"]) * 1000)

            measurements = []

            for direction in ("DL", "UL"):

                matching = [
                    (key, times)
                    for key, times in flows.items()
                    if key[0] == imsi and key[1] == direction
                ]

                if not matching:
                    missing_gaps += 1

                for key, times in matching:

                    left = bisect_left(times, begin) - 1
                    right = bisect_right(times, time)

                    if left < 0 or right >= len(times):
                        missing_gaps += 1
                        continue

                    window = times[left:right+1]

                    max_gap = max(
                        (b-a) * 1000
                        for a, b in zip(window, window[1:])
                    )

                    measurements.append({
                        "direction": direction,
                        "flow_id": key[2],
                        "max_reception_gap_ms": round(float(max_gap), 6),
                        "excess_gap_ms": round(
                            float(max(Decimal("0"), max_gap - 10)), 6
                        ),
                        "packets_during_ho": len(window) - 2
                    })

            records.append({
                "imsi": imsi,
                "source_cell": source,
                "target_cell": target,
                "decision_time_s": decision_time,
                "start_time_s": float(begin),
                "completion_time_s": float(time),
                "execution_ms": round(duration, 6),
                "decision_to_start_ms": delay,
                "decision_to_completion_ms": total,
                "packet_measurements": measurements
            })

    durations = [r["execution_ms"] for r in records]

    totals = [
        r["decision_to_completion_ms"]
        for r in records
        if r["decision_to_completion_ms"] is not None
    ]

    delays = [
        r["decision_to_start_ms"]
        for r in records
        if r["decision_to_start_ms"] is not None
    ]

    gaps = [
        p for r in records
        for p in r["packet_measurements"]
    ]

    dl = [
        p["max_reception_gap_ms"]
        for p in gaps if p["direction"] == "DL"
    ]

    ul = [
        p["max_reception_gap_ms"]
        for p in gaps if p["direction"] == "UL"
    ]

    return {
        "timed_handovers": len(records),
        "logged_failures": failures,
        "mean_execution_ms": average(durations),
        "min_execution_ms": min(durations, default=None),
        "max_execution_ms": max(durations, default=None),
        "p95_execution_ms": percentile95(durations),
        "mean_decision_delay_ms": average(delays),
        "mean_decision_to_completion_ms": average(totals),
        "matched_decisions": len(totals),
        "mean_dl_gap_ms": average(dl),
        "mean_ul_gap_ms": average(ul),
        "p95_dl_gap_ms": percentile95(dl),
        "p95_ul_gap_ms": percentile95(ul),
        "nominal_packet_interval_ms": 10,
        "decision_matching_window_ms": 200,
        "unmatched_successes": unmatched_successes,
        "unmatched_failures": unmatched_failures,
        "incomplete_starts": incomplete + len(pending),
        "missing_gap_measurements": missing_gaps,
        "pingpong": calculate_pingpong(events, window_s=4.0),
        "events": records
    }

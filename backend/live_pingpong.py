from decimal import Decimal
from statistics import mean


def calculate_pingpong(events, window_s=4.0):

    window = Decimal(str(window_s))

    if window <= 0:
        raise ValueError("Window must be positive")

    previous = {}
    pending = {}
    reversals = []
    successes = 0
    eligible_pairs = 0

    for row in sorted(events, key=lambda r: Decimal(r["time_s"])):

        imsi = str(row["imsi"])
        event = row["event"]
        cell = str(row["cell_id"])
        time = Decimal(row["time_s"])

        if event == "CONNECTION_ESTABLISHED":
            previous.pop(imsi, None)
            pending.pop(imsi, None)

        elif event == "HO_START":
            pending[imsi] = (
                time,
                cell,
                str(row["target_cell_id"])
            )

        elif event == "HO_FAILURE":
            pending.pop(imsi, None)

        elif event == "HO_SUCCESS":

            start = pending.pop(imsi, None)

            if start is None:
                previous.pop(imsi, None)
                continue

            begin, source, target = start

            if (
                not source or not target
                or source == target
                or target != cell
                or time < begin
            ):
                previous.pop(imsi, None)
                continue

            successes += 1

            if imsi in previous:

                old_time, old_source, old_target = previous[imsi]

                elapsed = time - old_time

                if old_target == source:

                    eligible_pairs += 1

                    if (
                        old_source == target
                        and 0 <= elapsed <= window
                    ):

                        reversals.append({
                            "imsi": imsi,
                            "first_cell": old_source,
                            "intermediate_cell": old_target,
                            "return_cell": target,
                            "first_success_time_s": float(old_time),
                            "return_success_time_s": float(time),
                            "elapsed_s": float(elapsed),
                            "elapsed_ms": float(elapsed * 1000)
                        })

            previous[imsi] = (time, source, target)

    count = len(reversals)

    intervals = [
        event["elapsed_ms"]
        for event in reversals
    ]

    return {
        "window_s": float(window),
        "successful_handovers": successes,
        "eligible_pairs": eligible_pairs,
        "pingpong_count": count,
        "pingpong_detected": count > 0,
        "pingpong_rate_pct": (
            round(count / successes * 100, 4)
            if successes else None
        ),
        "reversal_pair_rate_pct": (
            round(count / eligible_pairs * 100, 4)
            if eligible_pairs else None
        ),
        "mean_return_ms": (
            round(mean(intervals), 6)
            if intervals else None
        ),
        "min_return_ms": min(intervals, default=None),
        "max_return_ms": max(intervals, default=None),
        "events": reversals
    }

"""Read the structured fields printed by the three autonomous ns-3 controllers."""
import math

PREFIX = {"ml": "RF AUTONOMOUS ", "xgboost": "MODEL AUTONOMOUS ",
          "logistic": "MODEL AUTONOMOUS "}


def parse_decisions(stdout, controller):
    prefix = PREFIX.get(controller)
    if not prefix:
        return []
    decisions = []
    for line in stdout.splitlines():
        if prefix not in line:
            continue
        fields = dict(word.split("=", 1) for word in line.partition(prefix)[2].split()
                      if "=" in word)
        try:
            action = fields["action"]
            if action not in {"HANDOVER", "STAY", "INVALID"}:
                continue
            valid = fields["valid"] == "1"
            if valid == (action == "INVALID"):
                continue
            score = float(fields["probability"]) if valid else None
            if valid and not 0 <= score <= 1:
                continue
            time_s, delta = float(fields["time"]), float(fields["delta"])
            if not math.isfinite(time_s) or not math.isfinite(delta):
                continue
            decisions.append(dict(time_s=time_s, imsi=int(fields["imsi"]),
                                  serving_cell=int(fields["serving"]),
                                  candidate_cell=int(fields["candidate"]),
                                  rsrp_delta_db=delta, valid=valid,
                                  handover_score=score, action=action))
        except (KeyError, ValueError):
            continue
    return decisions

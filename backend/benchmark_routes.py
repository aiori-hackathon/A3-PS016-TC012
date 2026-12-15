import csv, math
from pathlib import Path
from collections import Counter
from datetime import datetime, timezone
from typing import Literal

def load(folder):
    def read(name):
        with (folder/name).open(newline="") as f:
            return list(csv.DictReader(f))
    cases=read("coverage.csv")
    stats=read("statistics.csv")
    if len(cases)!=350 or len(stats)!=126:
        raise ValueError("Expected 350 coverage rows and 126 statistics rows")
    counts=Counter(c["status"] for c in cases)
    if set(counts)-{"PASS","MISSING","REVIEW"}:
        raise ValueError("Unknown status")
    for r in stats:
        for k in ("speed","n"):
            r[k]=int(r[k])
        r["runs"]=[int(x) for x in r["runs"].split(",") if x]
        r["complete"]=r["complete"]=="True"
        if len(r["runs"])!=r["n"] or r["complete"]!=(r["n"]==10):
            raise ValueError("Inconsistent run count")
        for k in ("mean","sd","median","ci95_low","ci95_high"):
            r[k]=float(r[k]) if r[k] else None
            if r[k] is not None and not math.isfinite(r[k]):
                raise ValueError("Non-finite statistic")
    meta=dict(snapshot=folder.name,generated_utc=datetime.fromtimestamp(
        (folder/"statistics.csv").stat().st_mtime,timezone.utc).isoformat(),
        technology="LTE",rrc="ideal",cells=5,ues=10,dl_rb=100,ul_rb=100,
        total=350,passed=counts["PASS"],review=counts["REVIEW"],missing=counts["MISSING"],
        complete_speeds=sorted({v for v in range(30,211,30)
          if sum(c["speed"]==str(v) and c["status"]=="PASS" for c in cases)==50}))
    return meta,stats


def register(app):
    meta,stats=load(Path(__file__).parent/"data"/'scale-stats-mc5seifs')
    @app.get("/api/jobs-config")
    def config():
        from backend.simulation_jobs import SimulationRequest
        return SimulationRequest.model_json_schema()["properties"]
    @app.get("/api/benchmark/status")
    def status():
        return meta
    @app.get("/api/benchmark/statistics")
    def statistics(speed:int|None=None,
                   model:Literal["a3","rule","ml","xgboost","logistic"]|None=None,
                   complete_only:bool=True):
        return dict(metadata=meta,rows=[r for r in stats if
            (speed is None or r["speed"]==speed) and (model is None or r["model"]==model)
            and (not complete_only or r["complete"])])

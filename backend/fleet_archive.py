"""Expose only indexed scalability traces from the two local campaigns."""
from pathlib import Path
import json,csv,math
from fastapi import APIRouter,HTTPException
from typing import Literal

router=APIRouter(prefix="/api/fleet")
root=Path(__file__).resolve().parents[2]/'results'
Model=Literal["a3","rule","ml","xgboost","logistic"]
def locate(model,speed,run):
    if speed not in range(30,211,30) or run not in range(11,21):
        return None
    key=f"{model}_speed{speed}_run{run}"
    for size in ([70,350] if run<=12 else [350]):
        base=root/f"scale{size}-ideal-100rb-v1"
        marker=base/(key+".done")
        if not marker.is_file():continue
        job=marker.read_text().strip()
        if not job.startswith(key+"_") or Path(job).name!=job:continue
        folder=base/job
        if all((folder/n).is_file() for n in ("result.json","mobility.csv")):
            return folder

@router.get("/runs")
def runs(model:Model,speed:int):
    return [n for n in range(11,21) if locate(model,speed,n)]

@router.get("/trace")
def trace(model:Model,speed:int,run:int):
    folder=locate(model,speed,run)
    if not folder:raise HTTPException(404,"No completed trace")
    r=json.loads((folder/"result.json").read_text())
    s=r["scalability"]
    if (r["controller"],r["speed_kmh"],r["rng_run"],s["cells"],s["ues"],s["dl_rb"],s["ul_rb"],s["rrc_mode"])!=(model,speed,run,5,10,100,100,"ideal"):
        raise HTTPException(409,"Trace metadata mismatch")
    tracks={}
    with (folder/"mobility.csv").open() as f:
        for row in csv.DictReader(f):
            p=[float(row["time_s"]),float(row["x_m"])]
            if not all(map(math.isfinite,p)):raise HTTPException(409,"Invalid coordinates")
            tracks.setdefault(row["imsi"],[]).append(p)
    if set(tracks)!=set(map(str,range(1,11))):raise HTTPException(409,"Incomplete vehicle traces")
    for points in tracks.values():points.sort()
    return dict(controller=model,speed_kmh=speed,rng_run=run,cells=5,rrc="ideal",ul=100,
                tracks=tracks,events=r["handover_events"],success=r["ho_successes"],
                failures=r["logged_ho_failures"],dl=r["live_timing"]["mean_dl_gap_ms"],
                ulGap=r["live_timing"]["mean_ul_gap_ms"])

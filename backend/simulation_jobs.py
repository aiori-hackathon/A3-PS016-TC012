import csv
from backend.decision_log import parse_decisions
from backend.live_timing import calculate_live_timing
import json
import shutil
import subprocess
import threading
import time
import uuid
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict

REPO = Path(__file__).resolve().parents[1]
NS3 = REPO.parent / "ns-3.46.1"
OUTPUT = REPO / "backend" / "job_results"

PROGRAMS = {
    "a3": "mobi-ho-a3-matched",
    "rule": "mobi-ho-rf-1bearer",
    "ml": "mobi-ho-rf-live-1bearer",
    "xgboost": "mobi-ho-xgboost-live-1bearer",
    "logistic": "mobi-ho-logistic-live-1bearer",
}

PINGPONG_PROGRAMS = {
    "a3": "mobi-ho-pp-a3",
    "rule": "mobi-ho-pp-rule",
    "ml": "mobi-ho-pp-ml",
    "xgboost": "mobi-ho-pp-xgboost",
    "logistic": "mobi-ho-pp-logistic",
}

OUTPUT_FILES = (
    "radio_measurements.csv",
    "handover_events.csv",
    "mobility.csv",
    "traffic_rx.csv",
    "packets.csv",
)

TIMEOUT_SECONDS = 180
MAX_JOBS_IN_MEMORY = 30

router = APIRouter(prefix="/api/jobs", tags=["Simulation Jobs"])
lock = threading.Lock()
jobs = {}


class SimulationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    controller: Literal["a3", "rule", "ml", "xgboost", "logistic"]
    speed_kmh: Literal[30, 60, 90, 120, 150, 180, 210]
    rng_run: Literal[11, 12, 13, 14, 15, 16, 17, 18, 19, 20]
    scenario: Literal["normal", "pingpong", "scalability"] = "normal"
    cells: Literal[3, 5] = 3
    ues: Literal[1, 5, 10] = 1
    ul_rb: Literal[25, 100] | None = None
    rrc_mode: Literal["ideal", "real"] | None = None


import math
def tracks(rows):
    out={}
    for r in rows:
        point=[float(r['time_s']),float(r['x_m'])]
        if not all(map(math.isfinite,point)):
            raise ValueError('Invalid mobility trace')
        out.setdefault(str(r['imsi']),[]).append(point)
    for points in out.values():
        points.sort()
    return out

def scale_stats(events, packets, config):
    from collections import Counter
    counts = Counter((p["imsi"], p["direction"]) for p in packets)
    users = []
    for i in range(1, config.ues + 1):
        key = str(i)
        rows = [e for e in events if e["imsi"] == key]
        kinds = Counter(e["event"] for e in rows)
        path = [e["cell_id"] for e in rows
                if e["event"] in ("CONNECTION_ESTABLISHED", "HO_SUCCESS")]
        users.append(dict(imsi=key, cells=path, dl_rx=counts[key,"DL"],
                          ul_rx=counts[key,"UL"], ho_success=kinds["HO_SUCCESS"],
                          ho_failure=kinds["HO_FAILURE"],
                          connections=kinds["CONNECTION_ESTABLISHED"]))
    return dict(cells=config.cells, ues=config.ues, dl_rb=100, ul_rb=config.ul_rb or 100,
                rrc_mode=config.rrc_mode or "ideal", per_ue=users,
                reached_final_cell=sum(str(config.cells) in u["cells"] for u in users),
                reconnections=sum(max(0,u["connections"]-1) for u in users),
                active_directions=sum(u[k] > 0 for u in users for k in ("dl_rx","ul_rx")))


def read_csv(path):
    with path.open(newline="") as stream:
        return list(csv.DictReader(stream))


def execute_job(job_id, config):
    folder = OUTPUT / job_id
    folder.mkdir(parents=True, exist_ok=False)

    programs = (
        PINGPONG_PROGRAMS
        if config.scenario == "pingpong"
        else PROGRAMS
    )
    scale = config.scenario == "scalability"
    program = f"mobi-ho-scale-v2-{config.controller}" if scale else programs[config.controller]
    options = (
        f"scratch/{program} "
        f"--numberOfUes={config.ues} "
        f"--numberOfEnbs={config.cells} "
        f"--speedKmh={config.speed_kmh} "
        "--rngSeed=1 "
        f"--rngRun={config.rng_run} "
        "--disableDl=0 "
        "--disableUl=0"
    )
    if config.controller in ("ml", "xgboost", "logistic"):
        options += " --pilotAction=none"

    if scale:
        ideal = "false" if config.rrc_mode == "real" else "true"
        options += f" --ns3::LteHelper::UseIdealRrc={ideal} --ns3::LteEnbNetDevice::DlBandwidth=100 --ns3::LteEnbNetDevice::UlBandwidth={config.ul_rb or 100}"
    command = ["./ns3", "run", options]
    if scale:
        command.extend(["--cwd", str(folder)])

    try:
        jobs[job_id]["status"] = "running"
        jobs[job_id]["started_at"] = time.time()

        if not (NS3 / "ns3").is_file():
            raise RuntimeError("ns-3 executable not found")

        # Only one API simulation executes at a time.
        # ns-3 writes fixed filenames to its working directory.
        completed = subprocess.run(
            command,
            cwd=NS3,
            capture_output=True,
            text=True,
            timeout=1800 if scale else TIMEOUT_SECONDS,
            check=False,
        )

        (folder / "simulation.log").write_text(
            completed.stdout + "\n" + completed.stderr
        )

        if completed.returncode != 0:
            raise RuntimeError(
                f"ns-3 exited with code {completed.returncode}"
            )

        started = jobs[job_id]["started_at"]
        for filename in OUTPUT_FILES:
            source = (folder if scale else NS3) / filename
            if not source.is_file():
                raise RuntimeError(f"Missing output: {filename}")

            if source.stat().st_mtime < started - 2:
                raise RuntimeError(
                    f"Output not refreshed: {filename}"
                )

            if not scale:
                shutil.copy2(source, folder / filename)

        events = read_csv(folder / "handover_events.csv")
        packets = read_csv(folder / "packets.csv")

        starts = sum(
            row["event"] == "HO_START" for row in events
        )
        successes = sum(
            row["event"] == "HO_SUCCESS" for row in events
        )
        failures = sum(
            row["event"] == "HO_FAILURE" for row in events
        )

        result = {
            "job_id": job_id,
            "controller": config.controller,
            "scenario": config.scenario,
            "speed_kmh": config.speed_kmh,
            "rng_run": config.rng_run,
            "ho_starts": starts,
            "ho_successes": successes,
            "logged_ho_failures": failures,
            "received_packets_logged": len(packets),
            "handover_events": events,
            "model_decisions": parse_decisions(completed.stdout + "\n" + completed.stderr, config.controller),
            "live_timing": calculate_live_timing(
                events,
                packets,
                completed.stdout + "\n" + completed.stderr,
                config.controller
            ),
            "interpretation": (
                "Logged ns-3 results, not verified "
                "end-to-end service-failure measurements."
            ),
        }

        if scale:
            result["scalability"] = scale_stats(events, packets, config)
            result["replay_tracks"] = tracks(read_csv(folder / "mobility.csv"))
        (folder / "result.json").write_text(
            json.dumps(result, indent=2)
        )
        jobs[job_id]["result"] = result
        jobs[job_id]["status"] = "completed"

    except subprocess.TimeoutExpired:
        jobs[job_id]["status"] = "failed"
        jobs[job_id]["error"] = "Simulation exceeded timeout"

    except Exception as exc:
        jobs[job_id]["status"] = "failed"
        jobs[job_id]["error"] = str(exc)

    finally:
        jobs[job_id]["finished_at"] = time.time()
        lock.release()


@router.post("", status_code=202)
def create_job(config: SimulationRequest):
    if config.scenario != "scalability":
        if config.ul_rb is not None or config.cells != 3 or config.ues != 1 or config.rrc_mode is not None:
            raise HTTPException(422, "Custom bandwidth, topology or RRC requires scalability")
    elif config.controller == "a3" and config.ues == 10 and config.rrc_mode == "real":
        raise HTTPException(422, "A3 with 10 UEs crashes under real RRC. Use ideal RRC.")
    if not lock.acquire(blocking=False):
        raise HTTPException(
            status_code=409,
            detail="A simulation is already running",
        )

    try:
        if len(jobs) >= MAX_JOBS_IN_MEMORY:
            raise HTTPException(
                status_code=429,
                detail="Job limit reached; restart backend "
                       "after preserving results",
            )

        job_id = uuid.uuid4().hex
        jobs[job_id] = {
            "job_id": job_id,
            "status": "queued",
            "controller": config.controller,
            "scenario": config.scenario,
            "speed_kmh": config.speed_kmh,
            "rng_run": config.rng_run,
            "result": None,
            "error": None,
        }

        worker = threading.Thread(
            target=execute_job,
            args=(job_id, config),
            daemon=True,
        )
        worker.start()

        return {
            "job_id": job_id,
            "status": "queued",
        }
    except Exception:
        lock.release()
        raise


@router.get("/{job_id}")
def get_job(job_id: str):
    if job_id not in jobs:
        raise HTTPException(
            status_code=404,
            detail="Unknown job ID",
        )
    return jobs[job_id]

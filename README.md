# MOBI-HO Lab

**AIORI-3 · PS-016 · Team A3-PS016-TC012**  
Joe Francis Sebastian and Debayan Ghose

MOBI-HO measures how changing serving cells affects packet delivery. It connects ns-3.46.1 LTE simulations to FastAPI and a React dashboard for running experiments, inspecting controller decisions and replaying vehicle journeys.

[Prototype walkthrough](https://youtu.be/zuqGKWOaUuM) · [Proposal](A3-PS016-TC012.pdf) · [Pipeline](PIPELINE_README.md) · [Earlier documentation](README-legacy.md)

## Final scalability benchmark

**350 of 350 cases passed** with 14,000 successful handovers and zero logged failures under Ideal RRC. These are simulated 4G LTE results. They do not establish performance on a live network, 5G NR or 6G.

| Parameter | Value |
|---|---|
| Controllers | Native A3, rule-based, Random Forest, XGBoost and logistic regression |
| Topology | Five LTE cells spaced 200 m apart, ten moving UEs |
| Speed in km/h | 30, 60, 90, 120, 150, 180 and 210 |
| Randomness | Seed 1, ten matched RNG runs from 11 through 20 |
| Radio | Ideal RRC, round-robin scheduling, 100 resource blocks each for DL and UL |
| Traffic | One configured bearer per UE, bidirectional UDP with nominal 10 ms spacing |

Each passing case required four successful transitions per UE, all ten UEs reaching Cell 5, traffic in both directions, complete gap measurements and no logged failures. The original 70 cases for runs 11 and 12 count once.

[Case coverage](backend/data/scale-stats-mc5seifs/coverage.csv) · [Full statistics and paired comparisons](backend/data/scale-stats-mc5seifs/statistics.csv)

### Mean handover-associated reception gaps at 210 km/h

| Controller | Downlink | Uplink |
|---|---:|---:|
| A3 | 79.67 ms | 94.60 ms |
| Rule-based | 125.29 ms | 113.34 ms |
| Random Forest | 35.90 ms | 23.48 ms |
| XGBoost | 35.90 ms | 23.48 ms |
| Logistic regression | 35.90 ms | 23.48 ms |

The three ML controllers tied at this speed. Compared with A3, the paired mean reduction was 43.77 ms on DL (95% CI 36.23–51.31) and 71.12 ms on UL (95% CI 66.87–75.36). These results cover the whole controller, including shared candidate selection.

Each RNG run contributes one observation. The statistics include the mean, median, sample standard deviation and two-sided Student t intervals. Paired comparisons subtract A3 from the controller within matching runs. Negative differences indicate shorter gaps. Intervals are per comparison without multiple-comparison adjustment.

## Dashboard

- **Overview and Topology** replay ten vehicles across five cells. Select a controller, speed, RNG run and UE to inspect serving links and transitions. The schematic interpolates measured positions and separates vehicles into rows for readability.
- **Run simulation** submits normal, ping-pong or scalability jobs. Completed scalability results include per-UE packet counts, cell sequences and replay. The saved statistics table is separate from the current job.
- **Timeline, Compare and Models** retain the earlier archive and decision inspection. The original single-UE archive contains runs 11 and 12.
- A ping-pong event is a successful return to the previous serving cell within four seconds. Radio execution spans handover start to success. A reception gap measures packet spacing around that transition. A3 internal decision timestamps are unavailable.

## Local setup

Use Linux or WSL2, Python 3.12, Node.js 22.12+ and an ns-3.46.1 build with LTE. Place the checkout beside the simulator. Start from the checkout root with a dedicated simulator tree. The copy command skips existing files. Verify any skipped versions before comparing results.

```bash
cp -n scratch/mobi-ho-a3-matched.cc scratch/mobi-ho-*-1bearer.cc \
  scratch/mobi-ho-pp-*.cc scratch/mobi-ho-scale-v2-*.cc \
  scratch/rf_prototype.hpp scratch/handover_prototypes.hpp ../ns-3.46.1/scratch/
(cd ../ns-3.46.1 && ./ns3 configure && ./ns3 build)
python3 -m venv backend/.venv
source backend/.venv/bin/activate
python -m pip install fastapi 'pydantic>=2' uvicorn
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8016
```

Start the dashboard in a second terminal from the checkout root.

```bash
cd frontend
npm ci
VITE_API_BASE_URL=http://127.0.0.1:8016 npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open [the dashboard](http://127.0.0.1:5173/) or [API documentation](http://127.0.0.1:8016/docs). Keep the services local because the API launches simulator processes.

### Replay data

The final summaries and one saved drive are included. Full five-cell archive playback also requires the sibling folders `../results/scale70-ideal-100rb-v1` and `../results/scale350-ideal-100rb-v1`. Keep completion markers and their job directories with result.json and mobility.csv. Without the external traces, use the original archive, the saved drive under Run simulation or a fresh scalability job.

### Live regression example

```bash
curl -sS http://127.0.0.1:8016/api/benchmark/status
curl -sS -X POST http://127.0.0.1:8016/api/jobs \
  -H 'Content-Type: application/json' \
  -d '{"controller":"ml","scenario":"scalability","speed_kmh":120,"rng_run":20,"cells":5,"ues":10,"rrc_mode":"ideal","ul_rb":100}'
```

Poll `GET /api/jobs/{job_id}` with the returned ID. The verified run produced 40 timed handovers, 40 matched decisions, 57,451 received packet records and mean DL/UL gaps of 30.300/18.975 ms. For ten-run summaries use `GET /api/benchmark/statistics?speed=120`.

## Limitations

- A3 with ten UEs and realistic RRC previously aborted. The API blocks that combination.
- XGBoost and logistic regression used 16 paired training labels, four distinct inputs and just one STAY label. Both possible valid exported XGBoost scores exceed the 0.60 threshold. Shared eligibility checks can still suppress requests. The benchmark cannot establish model generalization.
- The offline preview predates the full scalability integration. The single-UE archive, controlled reversal experiment and five-cell campaign should be reported separately.

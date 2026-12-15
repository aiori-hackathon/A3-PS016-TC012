import { useState } from "react";
import { ChartNoAxesCombined, Table2 } from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { policyColors, type BenchmarkRun, type ControllerSummary, average } from "../benchmark";
import PolicyMeasures from "./PolicyMeasures";
import DonutBreakdown from "./DonutBreakdown";

const dashPatterns: Record<string,string> = {
  a3: "9 4", rule: "2 4", ml: "none", xgboost: "11 3 2 3", logistic: "5 3",
};

type Props = { runs: BenchmarkRun[]; speed: number; summaries: ControllerSummary[] };

export default function BenchmarkInsights({ runs, speed, summaries }: Props) {
  const [grouping, setGrouping] = useState<"speed" | "run">("speed");
  const selected = runs.filter(r => r.speed_kmh === speed);
  const chartRuns = grouping === "speed" ? runs : selected;
  const groupKey = grouping === "speed" ? "speed_kmh" : "rng_run";
  const groups = [...new Set(chartRuns.map(r => r[groupKey]))].sort((a, b) => a - b);
  const chart = groups.map(group => ({
    group: grouping === "speed" ? `${group} km/h` : `Run ${group}`,
    ...Object.fromEntries(summaries.map(({ policy }) => [
      policy, average(chartRuns.filter(r => r[groupKey] === group && r.controller === policy).map(r => r.throughput_mbps)),
    ])),
  }));
  const throughput = chartRuns.map(r => r.throughput_mbps);
  const from = throughput.length ? Math.floor((Math.min(...throughput) - 0.005) * 100) / 100 : 0;
  const to = throughput.length ? Math.ceil((Math.max(...throughput) + 0.005) * 100) / 100 : 1;

  return <div className="comparison-stack page-in">
    <div className="comparison-grid">
      <PolicyMeasures rows={summaries}/>
      <section className="surface">
        <div className="surface-head"><h2><ChartNoAxesCombined size={17}/>Throughput profile</h2>
          <div className="segmented small" role="group" aria-label="Throughput grouping">
            <button aria-pressed={grouping === "speed"} onClick={() => setGrouping("speed")}>By speed</button>
            <button aria-pressed={grouping === "run"} onClick={() => setGrouping("run")}>By run</button>
          </div>
        </div>
        <p className="chart-note">{grouping === "speed" ? "Mean throughput across speeds" : `Recorded throughput at ${speed} km/h`} · Mbps, zoomed scale</p>
        <div className="chart-area">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart} margin={{ top: 12, left: -7, right: 28, bottom: 6 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="2 5"/>
              <XAxis dataKey="group" tickLine={false} axisLine={false} stroke="var(--secondary)" fontSize={12} tickMargin={10} padding={{ left: 22, right: 22 }}/>
              <YAxis domain={[from, to]} tickFormatter={(n: number) => n.toFixed(2)} tickLine={false} axisLine={false} stroke="var(--secondary)" fontSize={12} width={55}/>
              <Tooltip contentStyle={{ backgroundColor: "var(--surface)", border: "1px solid var(--line-strong)", borderRadius: 8 }}
                formatter={(value: unknown) => typeof value === "number" ? `${value.toFixed(4)} Mbps` : "—"}/>
              <Legend iconType="line" iconSize={20} wrapperStyle={{ fontSize: 12, paddingTop: 10 }}/>
              {summaries.map(({ policy, controller }) => <Line key={policy} dataKey={policy} name={controller} stroke={policyColors[policy]} strokeDasharray={dashPatterns[policy]}
                isAnimationActive={false} strokeWidth={grouping === "speed" ? 2 : 0}
                dot={{ r: 4, fill: policyColors[policy] }} activeDot={{ r: 6 }}/>)}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
    <section className="surface">
      <div className="surface-head"><h2><Table2 size={17}/>Controller comparison</h2><span className="count-tag">{selected.length} runs</span></div>
      <div className="table-scroll"><table className="numeric-table"><thead><tr>
        <th>Controller</th><th>Throughput (Mbps)</th><th>Max excess gap (ms)</th><th>Successful HOs</th><th>Logged failures</th><th>Returns (1 s / 5 s)</th><th>Skipped seq.</th>{selected[0]?.archive && <><th>Raw gaps &gt;100 ms</th><th>Worst raw (ms)</th></>}
      </tr></thead><tbody>{summaries.map(r => <tr key={r.policy}>
        <td><i className="policy-dot" style={{ background: policyColors[r.policy] }}/>{r.controller}</td>
        <td>{r.throughput.toFixed(4)}</td><td>{r.gap.toFixed(1)}</td><td>{r.successes}</td><td>{r.failures}</td><td>{r.pingpong_1s} / {r.pingpong}</td><td>{r.skipped}</td>{selected[0]?.archive && <><td>{r.raw_gaps_over_100ms?.toFixed(1)}</td><td>{r.worst_raw_ms?.toFixed(3)}</td></>}
      </tr>)}</tbody></table></div>
      <p className="panel-footnote">Throughput and gap columns are means per run. Raw gaps use the published interarrival metric, without subtracting expected spacing. Event and sequence columns are totals. Skipped sequences are a reception diagnostic.</p>
    </section>
    <DonutBreakdown title="Handover outcomes" subtitle={`Logged events at ${speed} km/h across the selected runs`}
      items={[
        { name: "Completed", value: summaries.reduce((n, r) => n + r.successes, 0), color: "var(--decision-handover)" },
        { name: "Logged failures", value: summaries.reduce((n, r) => n + r.failures, 0), color: "var(--excess-gap)" },
      ]}/>
  </div>;
}

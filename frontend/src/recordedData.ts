const archived = {
  benchmark: "benchmark.json",
  "rf-decisions": "rf_decisions.json",
  "model-evaluation": "model_evaluation.json",
  "handover-prototypes": "handover-prototypes.json",
};

export async function loadRecordedData<T>(name: keyof typeof archived, signal: AbortSignal) {
  const offline = document.getElementById("mobi-recordings");
  if (offline?.textContent) {
    const data = JSON.parse(offline.textContent)[archived[name]] as T;
    if (!data) throw Error("Missing offline data for " + name);
    return {data,source:"archive" as const};
  }
  const api = import.meta.env.VITE_API_BASE_URL;
  const url = (api ?? "http://127.0.0.1:8000") + "/api/" + name;
  let response: Response;
  let source: "api" | "archive" = "api";
  try {
    response = await fetch(url, { signal });
  } catch (error) {
    // A configured server or a cancelled request must never silently change source.
    if (api || signal.aborted) throw error;
    source = "archive";
    response = await fetch(import.meta.env.BASE_URL + archived[name], { signal });
  }
  // PR #7 removed the two model asset routes. The pinned prototype files
  // remain part of the dashboard. Never substitute a benchmark or a live job.
  if (response.status===404 && source==="api" && (name==="model-evaluation" || name==="handover-prototypes")) {
    response=await fetch(import.meta.env.BASE_URL+archived[name],{signal});
    source="archive";
  }
  if (!response.ok) throw Error(name + " returned HTTP " + response.status);
  return { data: await response.json() as T, source };
}

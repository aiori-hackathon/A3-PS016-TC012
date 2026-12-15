import {
  Activity, BookOpen, ChartNoAxesCombined, CircuitBoard, LayoutDashboard, RadioTower, SlidersHorizontal,
} from "lucide-react";

export const pages = [
  { id: "overview", name: "Overview", title: "Network overview", group: "Workspace", Icon: LayoutDashboard,
    description: "Explore handover activity and controller performance across the LTE benchmark." },
  { id: "topology", name: "Topology", title: "Topology replay", group: "Analysis", Icon: RadioTower,
    description: "Follow a recorded run through the network, one handover at a time." },
  { id: "events", name: "Timeline", title: "Handover timeline", group: "Workspace", Icon: Activity,
    description: "Inspect connection requests and outcomes at their recorded timestamps." },
  { id: "comparison", name: "Compare", title: "Compare controllers", group: "Workspace", Icon: ChartNoAxesCombined,
    description: "Compare controller results under matching speed and run conditions." },
  { id: "model-evaluation", name: "Models", title: "ML performance", group: "Analysis", Icon: CircuitBoard,
    description: "Archived ns-3 simulations · International LTE · 1 bearer · Native A3-RSRP baseline" },
  { id: "methodology", name: "Methodology", title: "Methodology", group: "Analysis", Icon: BookOpen,
    description: "Read how the benchmark was recorded and what each measurement represents." },
  { id: "simulation-control", name: "Run simulation", title: "Run simulation", group: "Execution", Icon: SlidersHorizontal,
    description: "Jobs launched here stay separate from the archived ns-3 benchmark. Review handover timing, packet gaps and any model decisions returned by the server." },
] as const;

export type Page = typeof pages[number];
export type PageId = Page["id"];
export const pageFromHash = () => pages.find(page => page.id === window.location.hash.slice(1)) ?? pages[0];

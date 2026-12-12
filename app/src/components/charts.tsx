// Chart conventions: validated categorical palette (fixed order, never cycled), reserved status
// colors for severity, thin marks, recessive grid, tooltip on every chart, legend for >= 2 series.
import type { ReactNode } from "react";
import { ResponsiveContainer, Tooltip, Legend, CartesianGrid, XAxis, YAxis } from "recharts";

export const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"];
export const STATUS = { CRITICAL: "#dc3c3d", HIGH: "#f18a59", MEDIUM: "#fbb315", LOW: "#338ced", INFORMATIONAL: "#5d6a85" } as Record<string, string>;
export const CLASS_COLORS: Record<string, string> = { PUBLIC: "#0aac23", INTERNAL: "#338ced", CONFIDENTIAL: "#f18a59", RESTRICTED: "#dc3c3d" };
export const AXIS = { stroke: "#2a3550", tick: { fill: "#95a3c0", fontSize: 11, fontFamily: "IBM Plex Mono" }, tickLine: false };
export const Grid = () => <CartesianGrid stroke="#1e2638" strokeDasharray="0" vertical={false} />;
export const tip = { contentStyle: { background: "#0b0f19", border: "1px solid #2a3550", borderRadius: 6, fontSize: 12, color: "#d6deef" }, labelStyle: { color: "#95a3c0", fontFamily: "IBM Plex Mono", fontSize: 11 }, itemStyle: { color: "#d6deef" }, cursor: { fill: "rgba(34,211,238,0.06)", stroke: "#2a3550" } };
export const legend = { wrapperStyle: { fontSize: 11, color: "#95a3c0", paddingTop: 6 }, iconType: "circle" as const, iconSize: 8 };
export const shortDate = (t: string) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
export const shortHour = (t: string) => new Date(t).toLocaleTimeString(undefined, { hour: "2-digit" });

export function ChartBox({ height = 240, children, label }: { height?: number; children: ReactNode; label: string }) {
  return (
    <div role="img" aria-label={label} style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">{children as any}</ResponsiveContainer>
    </div>
  );
}
export { Tooltip, Legend, XAxis, YAxis };

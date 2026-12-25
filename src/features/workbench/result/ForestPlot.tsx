// stand-in: https://github.com/metacensus/library-ui/issues/606
import type { ReactNode } from "react";
import { Axis, ChartFrame, ChartMark, IntervalMark, PointMark, ReferenceLine, scaleBand, scaleLinear, scaleLog } from "@metacensus/library-ui";

/** One study: its estimate, 95% interval and weight; or a study left out, drawn as an empty row. */
export type ForestRow = { key: string; label: string } & (
  | { estimate: number; lower: number; upper: number; weight?: number }
  | { leftOut: true }
);

export type ForestEstimate = { label: string; estimate: number; lower: number; upper: number };

/** The axis two plots can share: log or linear, its domain, and where no effect falls. */
export type ForestScale = { kind: "log" | "linear"; domain: [number, number]; none: number };

export type ForestPlotProps = {
  label: string;
  /** What the axis measures: "Odds ratio". */
  measure: string;
  rows: readonly ForestRow[];
  /** The pooled estimate, drawn as a diamond beneath the rows. */
  pooled?: ForestEstimate;
  scale: ForestScale;
  /** The rows' keys top to bottom, which two plots can share; `rows`' own order when unset. */
  order?: readonly string[];
  /** How the readout and the table write a value; as JavaScript prints it when unset. */
  format?: (value: number) => string;
  /** Given, each row's values are printed at the plot's end, its estimate
   *  with its interval and its weight, each drawn by this from its words; the
   *  pooled row's key is "pooled". Unset, the plot prints none. */
  value?: (key: string, column: "estimate" | "weight", words: string) => ReactNode;
};

const drawn = (row: ForestRow): row is Extract<ForestRow, { estimate: number }> => !("leftOut" in row);

/** The scale that holds every interval and the line of no effect, with a margin on each side. */
export function forestScale(rows: readonly ForestRow[], pooled: ForestEstimate | undefined, kind: ForestScale["kind"], none = kind === "log" ? 1 : 0): ForestScale {
  const ends = [none, ...rows.filter(drawn).flatMap((r) => [r.lower, r.upper]), ...(pooled ? [pooled.lower, pooled.upper] : [])];
  const [lo, hi] = [Math.min(...ends), Math.max(...ends)];
  if (kind === "log") return { kind, domain: [lo / 1.25, hi * 1.25], none };
  const pad = (hi - lo || 1) * 0.1;
  return { kind, domain: [lo - pad, hi + pad], none };
}

const ROW = 32;
const POOLED = "pooled";
const LEFT = 240;
const RIGHT = 240;
const WEIGHT = 56;

/** A label short enough for the plot's left margin; the readout and the table carry it whole. */
const short = (label: string, most = 32) => (label.length > most ? `${label.slice(0, most - 1)}…` : label);



/** A forest plot: a row per study with its estimate and interval, its marker sized by weight, the pooled estimate as a diamond, and a dashed line at no effect. */
export function ForestPlot({ label, measure, rows, pooled, scale: shared, order, format = String, value }: ForestPlotProps) {
  const words = (label: string, { estimate, lower, upper }: ForestEstimate) =>
    `${label}: ${format(estimate)} (95% CI ${format(lower)} to ${format(upper)})`;
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const ordered = (order ?? rows.map((r) => r.key)).flatMap((key) => byKey.get(key) ?? []);
  const keys = [...ordered.map((r) => r.key), ...(pooled ? [POOLED] : [])];
  const marked = ordered.filter(drawn);
  const marks = [...marked.map((row) => words(row.label, row)), ...(pooled ? [words(pooled.label, pooled)] : [])];
  const heaviest = Math.max(0, ...marked.map((r) => r.weight ?? 0));
  const labels = new Map([...ordered.map((r) => [r.key, drawn(r) ? short(r.label) : `${short(r.label, 20)} (left out)`] as const), [POOLED, pooled?.label ?? ""]]);

  return (
    <ChartFrame
      label={label}
      height={keys.length * ROW + 72}
      margin={value ? { left: LEFT, right: RIGHT } : { left: LEFT }}
      marks={marks}
      table={
        <table>
          <thead>
            <tr>
              <th>Study</th>
              <th>{measure}</th>
              <th>95% CI</th>
              <th>Weight</th>
            </tr>
          </thead>
          <tbody>
            {[...ordered, ...(pooled ? [{ key: POOLED, ...pooled }] : [])].map((row) => (
              <tr key={row.key}>
                <td>{row.label}</td>
                <td>{drawn(row) ? format(row.estimate) : "left out"}</td>
                <td>{drawn(row) ? `${format(row.lower)} to ${format(row.upper)}` : ""}</td>
                <td>{drawn(row) && row.weight !== undefined ? format(row.weight) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      {(plot) => {
        const x = (shared.kind === "log" ? scaleLog : scaleLinear)(shared.domain, [0, plot.width]);
        const y = scaleBand(keys, [0, plot.height], { padding: 0.2 });
        const mid = (key: string) => y(key) + y.bandwidth / 2;
        // Each row's printed values, at the plot's end, as a forest plot prints them.
        const printed = (key: string, row: ForestEstimate & { weight?: number }) =>
          value && (
            <foreignObject key={`${key}-values`} x={plot.width + 16} y={y(key)} width={RIGHT - 16} height={y.bandwidth}>
              <div className="flex h-full items-center gap-3 text-sm tabular-nums">
                <span className="flex-1">{value(key, "estimate", `${format(row.estimate)} (${format(row.lower)} to ${format(row.upper)})`)}</span>
                <span className="text-end" style={{ width: WEIGHT }}>
                  {row.weight !== undefined && value(key, "weight", format(row.weight))}
                </span>
              </div>
            </foreignObject>
          );
        return (
          <>
            <Axis scale={y} side="left" format={(key: string) => labels.get(key) ?? key} />
            <Axis scale={x} side="bottom" label={measure} plot={plot} />
            <ReferenceLine x={x(shared.none)} label="No effect" />
            {marked.map((row) => printed(row.key, row))}
            {pooled && printed(POOLED, pooled)}
            {marked.map((row, i) => (
              <ChartMark key={row.key} index={i} hit={{ x: x(row.lower), y: y(row.key), width: x(row.upper) - x(row.lower), height: y.bandwidth }}>
                <IntervalMark x0={x(row.lower)} x1={x(row.upper)} y={mid(row.key)} />
                <PointMark x={x(row.estimate)} y={mid(row.key)} shape="square" size={heaviest > 0 ? 8 + 12 * ((row.weight ?? 0) / heaviest) : 10} />
              </ChartMark>
            ))}
            {pooled && (
              <ChartMark index={marked.length} hit={{ x: x(pooled.lower), y: y(POOLED), width: x(pooled.upper) - x(pooled.lower), height: y.bandwidth }}>
                <path
                  className="mc-chart-point mc-chart-series-ink"
                  d={`M${x(pooled.lower)} ${mid(POOLED)}L${x(pooled.estimate)} ${mid(POOLED) - 8}L${x(pooled.upper)} ${mid(POOLED)}L${x(pooled.estimate)} ${mid(POOLED) + 8}Z`}
                />
              </ChartMark>
            )}
          </>
        );
      }}
    </ChartFrame>
  );
}

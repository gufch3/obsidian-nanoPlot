import { MarkdownRenderChild, Plugin, parseYaml } from "obsidian";
import * as echarts from "echarts";

type ChartType = "line" | "scatter";
type AxisType = "category" | "value";
type PointValue = string | number | null;
type Point = [PointValue, PointValue];

type SeriesData = {
  name: string;
  data: Point[];
};

type ChartSpec = {
  type: ChartType;
  title?: string;
  height: number;
  smooth: boolean;
  legend: boolean;
  xLabel?: string;
  yLabel?: string;
  xAxisType: AxisType;
  yAxisType: AxisType;
  series: SeriesData[];
};

type LooseConfig = Record<string, unknown>;

export default class SimpleChartsPlugin extends Plugin {
  async onload(): Promise<void> {
    this.registerMarkdownCodeBlockProcessor("simplechart", (source, el, ctx) => {
      ctx.addChild(new SimpleChartBlock(el, source));
    });
  }
}

class SimpleChartBlock extends MarkdownRenderChild {
  private chart?: echarts.ECharts;
  private resizeObserver?: ResizeObserver;

  constructor(containerEl: HTMLElement, private readonly source: string) {
    super(containerEl);
  }

  onload(): void {
    try {
      this.containerEl.empty();
      const spec = parseChartSource(this.source);
      const frame = this.containerEl.createDiv({ cls: "simple-chart-frame" });
      const chartEl = frame.createDiv({ cls: "simple-chart-canvas" });

      chartEl.style.height = `${spec.height}px`;

      this.chart = echarts.init(chartEl);
      this.chart.setOption(buildChartOption(spec));

      this.resizeObserver = new ResizeObserver(() => this.chart?.resize());
      this.resizeObserver.observe(chartEl);
    } catch (error) {
      renderError(this.containerEl, error);
    }
  }

  onunload(): void {
    this.resizeObserver?.disconnect();
    this.chart?.dispose();
  }
}

function parseChartSource(source: string): ChartSpec {
  const lines = source
    .split("\n")
    .map((line) => line.replace(/\r/g, ""));

  const hasTable = lines.some((line) => line.trim().startsWith("|"));
  return hasTable ? parseTableChart(lines) : parseYamlChart(source);
}

function parseTableChart(lines: string[]): ChartSpec {
  const configLines: string[] = [];
  const tableLines: string[] = [];
  let inTable = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("|")) {
      inTable = true;
      tableLines.push(line);
      continue;
    }

    if (inTable) {
      if (trimmed.length > 0) {
        throw new Error("Markdown table must be the last block inside simplechart.");
      }
      continue;
    }

    configLines.push(line);
  }

  const rows = parseMarkdownTable(tableLines);
  const headers = Object.keys(rows[0] ?? {});
  if (headers.length < 2) {
    throw new Error("Table input needs at least two columns.");
  }

  const config = parseLooseConfig(configLines.join("\n"));
  const type = normalizeChartType(config.type);
  const xKey = pickString(config.x) ?? headers[0];

  if (!headers.includes(xKey)) {
    throw new Error(`Column "${xKey}" was not found in the table.`);
  }

  const defaultYKeys = headers.filter((header) => header !== xKey);
  const yKeys = readKeyList(config.y, defaultYKeys).filter((key) => headers.includes(key));

  if (yKeys.length === 0) {
    throw new Error("No usable y column was found.");
  }

  const seriesKeys = type === "scatter" ? [yKeys[0]] : yKeys;
  const series = seriesKeys.map((key) => ({
    name: key,
    data: rows.map((row): Point => [coerceValue(row[xKey]), coerceValue(row[key])])
  }));

  return createChartSpec({
    type,
    title: pickString(config.title),
    height: pickNumber(config.height),
    smooth: pickBoolean(config.smooth),
    legend: pickBoolean(config.legend),
    xLabel: pickString(config.xLabel) ?? xKey,
    yLabel: pickString(config.yLabel) ?? (type === "scatter" ? seriesKeys[0] : undefined),
    series
  });
}

function parseYamlChart(source: string): ChartSpec {
  const parsed = parseYaml(source);
  if (!isRecord(parsed)) {
    throw new Error("YAML input must be an object.");
  }

  const type = normalizeChartType(parsed.type);
  const title = pickString(parsed.title);
  const height = pickNumber(parsed.height);
  const smooth = pickBoolean(parsed.smooth);
  const legend = pickBoolean(parsed.legend);
  const xLabel = pickString(parsed.xLabel);
  const yLabel = pickString(parsed.yLabel);
  const name = pickString(parsed.name) ?? "Series 1";

  if (Array.isArray(parsed.points)) {
    const series = [
      {
        name,
        data: normalizePointList(parsed.points)
      }
    ];

    return createChartSpec({ type, title, height, smooth, legend, xLabel, yLabel, series });
  }

  const xValues = toValueArray(parsed.x);
  const yValues = toValueArray(parsed.y ?? parsed.values);

  if (xValues.length === 0 || yValues.length === 0) {
    throw new Error("YAML input needs either points, or x/y arrays.");
  }

  if (xValues.length !== yValues.length) {
    throw new Error("x and y arrays must have the same length.");
  }

  const series = [
    {
      name,
      data: xValues.map((value, index): Point => [value, yValues[index]])
    }
  ];

  return createChartSpec({ type, title, height, smooth, legend, xLabel, yLabel, series });
}

function createChartSpec(input: {
  type: ChartType;
  title?: string;
  height?: number;
  smooth?: boolean;
  legend?: boolean;
  xLabel?: string;
  yLabel?: string;
  series: SeriesData[];
}): ChartSpec {
  const xValues = input.series.flatMap((series) => series.data.map((point) => point[0]));
  const yValues = input.series.flatMap((series) => series.data.map((point) => point[1]));

  return {
    type: input.type,
    title: input.title,
    height: clampHeight(input.height),
    smooth: input.smooth ?? false,
    legend: input.legend ?? input.series.length > 1,
    xLabel: input.xLabel,
    yLabel: input.yLabel,
    xAxisType: inferAxisType(xValues),
    yAxisType: inferAxisType(yValues),
    series: input.series
  };
}

function buildChartOption(spec: ChartSpec): echarts.EChartsOption {
  const titleGap = spec.title ? 56 : 20;
  const legendGap = spec.legend ? 28 : 0;
  const series =
    spec.type === "line"
      ? spec.series.map(
          (item): echarts.LineSeriesOption => ({
            type: "line",
            name: item.name,
            data: item.data,
            smooth: spec.smooth,
            symbolSize: 8,
            showSymbol: true
          })
        )
      : spec.series.map(
          (item): echarts.ScatterSeriesOption => ({
            type: "scatter",
            name: item.name,
            data: item.data,
            symbolSize: 10
          })
        );

  return {
    animation: false,
    title: spec.title
      ? {
          text: spec.title,
          left: "center",
          top: 0,
          textStyle: {
            fontSize: 14,
            fontWeight: "normal"
          }
        }
      : undefined,
    tooltip: {
      trigger: spec.type === "line" ? "axis" : "item"
    },
    legend: spec.legend
      ? {
          top: spec.title ? 28 : 0
        }
      : undefined,
    grid: {
      top: titleGap + legendGap,
      right: 20,
      bottom: 36,
      left: 44,
      containLabel: true
    },
    xAxis: {
      type: spec.xAxisType,
      name: spec.xLabel,
      scale: spec.xAxisType === "value"
    },
    yAxis: {
      type: spec.yAxisType,
      name: spec.yLabel,
      scale: true
    },
    series
  };
}

function parseMarkdownTable(lines: string[]): Array<Record<string, string>> {
  const rawRows = lines
    .map((line) => splitTableRow(line))
    .filter((row) => row.length > 0);

  if (rawRows.length < 3) {
    throw new Error("Markdown table needs a header, divider, and at least one data row.");
  }

  const headers = rawRows[0];
  const bodyRows = rawRows.slice(1).filter((row) => !isDividerRow(row));

  if (bodyRows.length === 0) {
    throw new Error("Markdown table has no data rows.");
  }

  return bodyRows.map((row) => {
    const record: Record<string, string> = {};
    headers.forEach((header, index) => {
      record[header] = row[index] ?? "";
    });
    return record;
  });
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  if (!trimmed) {
    return [];
  }

  return trimmed.split("|").map((cell) => cell.trim());
}

function isDividerRow(row: string[]): boolean {
  return row.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function parseLooseConfig(source: string): LooseConfig {
  const config: LooseConfig = {};

  for (const rawLine of source.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const separator = line.indexOf(":");
    if (separator === -1) {
      continue;
    }

    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    config[key] = parseScalar(value);
  }

  return config;
}

function parseScalar(value: string): unknown {
  const clean = value.replace(/^['"]|['"]$/g, "");

  if (clean === "true") {
    return true;
  }

  if (clean === "false") {
    return false;
  }

  const asNumber = Number(clean);
  if (clean.length > 0 && !Number.isNaN(asNumber)) {
    return asNumber;
  }

  return clean;
}

function normalizeChartType(value: unknown): ChartType {
  if (value === "scatter") {
    return "scatter";
  }

  return "line";
}

function normalizePointList(points: unknown[]): Point[] {
  return points.map((point, index) => {
    if (Array.isArray(point) && point.length >= 2) {
      return [coerceUnknown(point[0]), coerceUnknown(point[1])];
    }

    if (isRecord(point) && "x" in point && "y" in point) {
      return [coerceUnknown(point.x), coerceUnknown(point.y)];
    }

    throw new Error(`Point ${index + 1} must be [x, y] or { x, y }.`);
  });
}

function toValueArray(value: unknown): PointValue[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.map((item) => coerceUnknown(item));
}

function coerceUnknown(value: unknown): PointValue {
  if (typeof value === "string") {
    return coerceValue(value);
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  return value == null ? null : String(value);
}

function coerceValue(value: string): PointValue {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const asNumber = Number(trimmed);
  if (!Number.isNaN(asNumber)) {
    return asNumber;
  }

  return trimmed;
}

function inferAxisType(values: unknown[]): AxisType {
  return values.length > 0 && values.every((value) => typeof value === "number") ? "value" : "category";
}

function readKeyList(value: unknown, fallback: string[]): string[] {
  if (typeof value !== "string") {
    return fallback;
  }

  const keys = value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  return keys.length > 0 ? keys : fallback;
}

function clampHeight(value: number | undefined): number {
  if (!value || Number.isNaN(value)) {
    return 320;
  }

  return Math.max(180, Math.min(720, value));
}

function pickString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function pickNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function pickBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function renderError(containerEl: HTMLElement, error: unknown): void {
  containerEl.empty();
  const errorEl = containerEl.createDiv({ cls: "simple-chart-error" });
  errorEl.setText(error instanceof Error ? error.message : "Failed to render chart.");
}

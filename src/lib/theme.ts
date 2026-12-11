/**
 * Shared chart color palette — Industrial Petroleum Engineering Workbench theme.
 * Industry-standard phase colors: Oil = Green, Gas = Crimson, Water = Cobalt.
 * Supports WCAG-compliant contrast in both Engineering Light Gray and Control-Room Charcoal modes.
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
export const CHART = {
  oil: "#1b7f4c",
  gas: "#c83232",
  water: "#1d5fa7",
  water2: "#2b6cb0",
  accent: "#b45309",
  accentSoft: "#d97706",
  navyLine: "#334e68",
  grid: "#dce3eb",
  axis: "#52606d",
  danger: "#b91c1c",
  ok: "#15803d",
  purple: "#5b4b8a",
  teal: "#0f766e",
  bg: "#ffffff",
  panel: "#f4f6f9",
  brushFill: "#eef2f6",
};

export const CHART_DARK: typeof CHART = {
  oil: "#34d399",
  gas: "#f87171",
  water: "#60a5fa",
  water2: "#38bdf8",
  accent: "#f59e0b",
  accentSoft: "#fbbf24",
  navyLine: "#cbd5e1",
  grid: "#334155",
  axis: "#94a3b8",
  danger: "#f87171",
  ok: "#4ade80",
  purple: "#a78bfa",
  teal: "#2dd4bf",
  bg: "#1e252e",
  panel: "#222933",
  brushFill: "#28313c",
};

export const TOOLTIP_STYLE = {
  backgroundColor: "#ffffff",
  border: "1px solid #9aa5b1",
  borderRadius: "3px",
  fontSize: "11px",
  color: "#102a43",
  boxShadow: "0 2px 6px rgba(16, 42, 67, 0.12)",
  padding: "6px 10px",
};

export const TOOLTIP_STYLE_DARK = {
  backgroundColor: "#1a2028",
  border: "1px solid #475569",
  borderRadius: "3px",
  fontSize: "11px",
  color: "#f1f5f9",
  boxShadow: "0 4px 12px rgba(0, 0, 0, 0.45)",
  padding: "6px 10px",
};

export function getChartTheme(mode: "light" | "dark" = "light"): {
  colors: typeof CHART;
  tooltipStyle: typeof TOOLTIP_STYLE;
} {
  return mode === "dark"
    ? { colors: CHART_DARK, tooltipStyle: TOOLTIP_STYLE_DARK }
    : { colors: CHART, tooltipStyle: TOOLTIP_STYLE };
}

export const CORRELATION_SCALE = (v: number): string => {
  const clamped = Math.max(-1, Math.min(1, v));
  if (clamped >= 0) {
    const t = clamped;
    const r = Math.round(236 + t * (190 - 236));
    const g = Math.round(240 + t * (48 - 240));
    const b = Math.round(244 + t * (48 - 244));
    return `rgb(${r},${g},${b})`;
  }
  const t = -clamped;
  const r = Math.round(236 + t * (29 - 236));
  const g = Math.round(240 + t * (95 - 240));
  const b = Math.round(244 + t * (167 - 244));
  return `rgb(${r},${g},${b})`;
};

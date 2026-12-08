/**
 * Shared chart color palette — Industrial Petroleum Engineering Workbench theme.
 * Industry-standard phase colors: Oil = Green, Gas = Crimson, Water = Cobalt.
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

export const TOOLTIP_STYLE = {
  backgroundColor: "#ffffff",
  border: "1px solid #9aa5b1",
  borderRadius: "3px",
  fontSize: "11px",
  color: "#102a43",
  boxShadow: "0 2px 6px rgba(16, 42, 67, 0.12)",
  padding: "6px 10px",
};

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

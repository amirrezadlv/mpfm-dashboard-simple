/**
 * Built-in and user-saved Google Sheet presets for One-Click live well connection.
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */

export interface SheetPreset {
  id: string;
  name: string;
  sheetId: string;
  url: string;
  isDefault?: boolean;
}

export const DEFAULT_LIVE_SHEET_ID = "1jw6nDDPPaWTWYa8mt60qVxY0O7yYixpF18A8wDOTeFQ";

export const DEFAULT_LIVE_SHEET_PRESET: SheetPreset = {
  id: "mpfm-live-primary",
  name: "MPFM Live Telemetry Sheet",
  sheetId: DEFAULT_LIVE_SHEET_ID,
  url: `https://docs.google.com/spreadsheets/d/${DEFAULT_LIVE_SHEET_ID}/edit`,
  isDefault: true,
};

const STORAGE_KEY = "mpfm_custom_sheet_presets_v1";

export function loadSavedPresets(): SheetPreset[] {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return [DEFAULT_LIVE_SHEET_PRESET];
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [DEFAULT_LIVE_SHEET_PRESET];
    const parsed = JSON.parse(raw) as SheetPreset[];
    const filtered = parsed.filter((p) => p && p.sheetId && p.sheetId !== DEFAULT_LIVE_SHEET_ID);
    return [DEFAULT_LIVE_SHEET_PRESET, ...filtered];
  } catch {
    return [DEFAULT_LIVE_SHEET_PRESET];
  }
}

export function saveCustomPreset(name: string, sheetId: string): SheetPreset[] {
  const existing = loadSavedPresets().filter((p) => !p.isDefault && p.sheetId !== sheetId);
  const nextCustom: SheetPreset = {
    id: `custom-${sheetId.slice(0, 8)}`,
    name: name.trim() || `Well Sheet (${sheetId.slice(0, 6)})`,
    sheetId,
    url: `https://docs.google.com/spreadsheets/d/${sheetId}/edit`,
  };
  const updatedCustom = [nextCustom, ...existing].slice(0, 8);
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedCustom));
    }
  } catch {
    // ignore storage quota errors
  }
  return [DEFAULT_LIVE_SHEET_PRESET, ...updatedCustom];
}

export function removeCustomPreset(sheetId: string): SheetPreset[] {
  const remaining = loadSavedPresets().filter((p) => !p.isDefault && p.sheetId !== sheetId);
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
    }
  } catch {
    // ignore
  }
  return [DEFAULT_LIVE_SHEET_PRESET, ...remaining];
}

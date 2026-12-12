/**
 * Global application state: dataset, time-window filtering, persistent
 * timestamp-anchored brush range lock (propagated across KPIs, diagnostics,
 * CSV export, and all charts), unit system, theme mode (Engineering Light Gray /
 * Control-Room Charcoal), live presets, meter health diagnostics,
 * single-pass derived-row memoization, and lazy-gated Asmary Causal Engine v2.2.0.
 *
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { AuxParams, CausalEngineConfig, DatasetMeta, MpfmRow } from "../types";
import { defaultAuxParams } from "../data/defaultsAux";
import { loadExcelFile, loadGoogleSheet, loadSampleDataset } from "../lib/ingest";
import { computeDerivedRow, type DerivedRow } from "../lib/pvt";
import {
  DEFAULT_CAUSAL_ENGINE_CONFIG,
  createIdleCausalResult,
  runAsmaryCausalEngineV21,
  summarizeCausalSubset,
  type CausalEngineResult,
  type CausalEngineSummary,
  type CausalRowOutput,
} from "../lib/causalEngineV21";
import { runAsmaryCausalEngineV41 } from "../lib/engineV41Production";
import {
  filterRowsByBrushRange,
  filterRowsByWindow,
  type TimeWindowMinutes,
} from "../lib/exportAndFilter";
import { computeMeterDiagnostics, type MeterDiagnosticsReport } from "../lib/diagnostics";
import type { UnitSystem } from "../lib/units";
import {
  DEFAULT_LIVE_SHEET_PRESET,
  loadSavedPresets,
  removeCustomPreset,
  saveCustomPreset,
  type SheetPreset,
} from "../lib/presets";

export type ThemeMode = "light" | "dark";

export interface BrushTimeRangeMs {
  startMs: number;
  endMs: number;
}

interface AppDataContextValue {
  rows: MpfmRow[];
  /** Rows filtered by top-bar time window AND active brush range lock. */
  filteredRows: MpfmRow[];
  derived: DerivedRow[];
  /** Derived rows for the top-bar time window (used by Brush-hosting charts so full slider context stays draggable). */
  windowedDerived: DerivedRow[];
  /** Derived rows restricted to BOTH top-bar time window and locked brush range (used by KPIs, diagnostics, CSV, and non-Brush charts). */
  filteredDerived: DerivedRow[];
  diagnostics: MeterDiagnosticsReport;
  meta: DatasetMeta | null;
  aux: AuxParams;
  setAux: (updater: (prev: AuxParams) => AuxParams) => void;
  resetAux: () => void;
  // --- Causal Engine v2.2.0 controls & outputs ---
  causalEngineEnabled: boolean;
  setCausalEngineEnabled: (enabled: boolean) => void;
  toggleCausalEngine: () => void;
  causalConfig: CausalEngineConfig;
  setCausalConfig: (updater: (prev: CausalEngineConfig) => CausalEngineConfig) => void;
  resetCausalConfig: () => void;
  causalResult: CausalEngineResult;
  causalByIdx: Map<number, CausalRowOutput>;
  /** Engine KPIs aggregated strictly over the active Time-Window + Brush subset. */
  filteredCausalSummary: CausalEngineSummary;
  /** Runs engine on demand for CSV export even when the overlay toggle is OFF. */
  computeCausalNow: () => Map<number, CausalRowOutput>;
  // --- Existing UI & live controls ---
  unitSystem: UnitSystem;
  setUnitSystem: (u: UnitSystem) => void;
  themeMode: ThemeMode;
  toggleThemeMode: () => void;
  timeWindowMinutes: TimeWindowMinutes;
  setTimeWindowMinutes: (w: TimeWindowMinutes) => void;
  brushRangeMs: BrushTimeRangeMs | null;
  setBrushRangeMs: (range: BrushTimeRangeMs | null) => void;
  clearBrushRange: () => void;
  autoRefreshEnabled: boolean;
  setAutoRefreshEnabled: (enabled: boolean) => void;
  lastRefreshedAt: Date | null;
  refreshNow: () => Promise<void>;
  isLoading: boolean;
  error: string | null;
  presets: SheetPreset[];
  addPreset: (name: string, sheetId: string) => void;
  deletePreset: (sheetId: string) => void;
  connectDefaultLiveSheet: () => Promise<void>;
  loadSample: () => void;
  loadExcel: (file: File) => Promise<void>;
  loadGoogleSheetUrl: (url: string) => Promise<void>;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

export const AppDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [rows, setRows] = useState<MpfmRow[]>([]);
  const [meta, setMeta] = useState<DatasetMeta | null>(null);
  const [aux, setAuxState] = useState<AuxParams>(defaultAuxParams);
  const [causalEngineEnabled, setCausalEngineEnabled] = useState<boolean>(false);
  const [causalConfig, setCausalConfigState] = useState<CausalEngineConfig>(DEFAULT_CAUSAL_ENGINE_CONFIG);
  const [unitSystem, setUnitSystem] = useState<UnitSystem>("oilfield");
  const [themeMode, setThemeMode] = useState<ThemeMode>("light");
  const [timeWindowMinutes, setTimeWindowMinutesState] = useState<TimeWindowMinutes>(null);
  const [brushRangeMs, setBrushRangeMs] = useState<BrushTimeRangeMs | null>(null);
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState<boolean>(true);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [presets, setPresets] = useState<SheetPreset[]>(() => loadSavedPresets());

  const isPollingRef = useRef(false);
  const currentSheetUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", themeMode === "dark");
    }
  }, [themeMode]);

  const toggleThemeMode = useCallback(() => {
    setThemeMode((prev) => (prev === "light" ? "dark" : "light"));
  }, []);

  const toggleCausalEngine = useCallback(() => {
    setCausalEngineEnabled((prev) => !prev);
  }, []);

  const setAux = useCallback((updater: (prev: AuxParams) => AuxParams) => {
    setAuxState((prev) => updater(prev));
  }, []);

  const resetAux = useCallback(() => setAuxState(defaultAuxParams), []);

  const setCausalConfig = useCallback(
    (updater: (prev: CausalEngineConfig) => CausalEngineConfig) => {
      setCausalConfigState((prev) => updater(prev));
    },
    []
  );

  const resetCausalConfig = useCallback(
    () => setCausalConfigState(DEFAULT_CAUSAL_ENGINE_CONFIG),
    []
  );

  /** Changing the top-bar quick time window intentionally clears any custom brush lock. */
  const setTimeWindowMinutes = useCallback((w: TimeWindowMinutes) => {
    setTimeWindowMinutesState(w);
    setBrushRangeMs(null);
  }, []);

  const clearBrushRange = useCallback(() => {
    setBrushRangeMs(null);
  }, []);

  const addPreset = useCallback((name: string, sheetId: string) => {
    setPresets(saveCustomPreset(name, sheetId));
  }, []);

  const deletePreset = useCallback((sheetId: string) => {
    setPresets(removeCustomPreset(sheetId));
  }, []);

  const loadSample = useCallback(() => {
    setIsLoading(true);
    setError(null);
    try {
      const result = loadSampleDataset();
      currentSheetUrlRef.current = null;
      setRows(result.rows);
      setMeta(result.meta);
      setBrushRangeMs(null);
      setLastRefreshedAt(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadExcel = useCallback(async (file: File) => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await loadExcelFile(file);
      currentSheetUrlRef.current = null;
      setRows(result.rows);
      setMeta(result.meta);
      setBrushRangeMs(null);
      setLastRefreshedAt(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadGoogleSheetUrl = useCallback(async (url: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await loadGoogleSheet(url);
      const switchingSheets =
        currentSheetUrlRef.current !== null && currentSheetUrlRef.current !== result.meta.label;
      currentSheetUrlRef.current = result.meta.label;
      setRows(result.rows);
      setMeta(result.meta);
      if (switchingSheets) {
        setBrushRangeMs(null);
      }
      setLastRefreshedAt(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setIsLoading(false);
    }
  }, []);

  const connectDefaultLiveSheet = useCallback(async () => {
    await loadGoogleSheetUrl(DEFAULT_LIVE_SHEET_PRESET.url);
  }, [loadGoogleSheetUrl]);

  const refreshNow = useCallback(async () => {
    if (meta?.source !== "google-sheet" || !meta?.label) return;
    await loadGoogleSheetUrl(meta.label);
  }, [meta?.source, meta?.label, loadGoogleSheetUrl]);

  useEffect(() => {
    if (meta?.source !== "google-sheet" || !meta?.label || !autoRefreshEnabled) return;

    const url = meta.label;
    const intervalMs = 30000;
    let cancelled = false;
    let activeController: AbortController | null = null;

    const intervalId = setInterval(async () => {
      if (isPollingRef.current || cancelled) return;

      activeController = new AbortController();
      try {
        isPollingRef.current = true;
        const result = await loadGoogleSheet(url, activeController.signal);
        if (cancelled) return;
        setRows(result.rows);
        setMeta(result.meta);
        setError(null);
        setLastRefreshedAt(new Date());
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        console.warn("Background data refresh failed:", e);
      } finally {
        isPollingRef.current = false;
        activeController = null;
      }
    }, intervalMs);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
      activeController?.abort();
    };
  }, [meta?.source, meta?.label, autoRefreshEnabled]);

  // Single-pass derived computation, then slice by time window and locked brush range.
  const derived = useMemo(() => rows.map((r) => computeDerivedRow(r, aux)), [rows, aux]);

  // Lazy-gated Asmary Zero-Bias Causal Engine v2.2.0: 0 ms overhead when toggle is OFF.
  const causalResult = useMemo(
    () =>
      causalEngineEnabled
        ? ((causalConfig.engineVersion ?? "v4.1") === "v2.2" ? runAsmaryCausalEngineV21(rows, aux, causalConfig) : runAsmaryCausalEngineV41(rows, aux, causalConfig))
        : createIdleCausalResult(causalConfig),
    [causalEngineEnabled, rows, aux, causalConfig]
  );

  const causalByIdx = useMemo(() => {
    const map = new Map<number, CausalRowOutput>();
    for (const r of causalResult.rows) {
      map.set(r.idx, r);
    }
    return map;
  }, [causalResult.rows]);

  const computeCausalNow = useCallback((): Map<number, CausalRowOutput> => {
    if (causalEngineEnabled && causalByIdx.size > 0) return causalByIdx;
    const res = ((causalConfig.engineVersion ?? "v4.1") === "v2.2" ? runAsmaryCausalEngineV21(rows, aux, causalConfig) : runAsmaryCausalEngineV41(rows, aux, causalConfig));
    const map = new Map<number, CausalRowOutput>();
    for (const r of res.rows) map.set(r.idx, r);
    return map;
  }, [causalEngineEnabled, causalByIdx, rows, aux, causalConfig]);

  const windowedRows = useMemo(
    () => filterRowsByWindow(rows, timeWindowMinutes),
    [rows, timeWindowMinutes]
  );

  const windowedDerived = useMemo(() => {
    if (windowedRows.length === rows.length) return derived;
    const allowed = new Set(windowedRows.map((r) => r.idx));
    return derived.filter((d) => allowed.has(d.row.idx));
  }, [derived, rows.length, windowedRows]);

  const filteredRows = useMemo(
    () => filterRowsByBrushRange(windowedRows, brushRangeMs),
    [windowedRows, brushRangeMs]
  );

  const filteredDerived = useMemo(() => {
    if (!brushRangeMs || filteredRows.length === windowedRows.length) return windowedDerived;
    const allowed = new Set(filteredRows.map((r) => r.idx));
    return windowedDerived.filter((d) => allowed.has(d.row.idx));
  }, [windowedDerived, windowedRows.length, filteredRows, brushRangeMs]);

  const filteredCausalSummary = useMemo(
    () =>
      causalEngineEnabled
        ? summarizeCausalSubset(
            filteredRows,
            causalByIdx,
            causalResult.summary,
            causalConfig.apiTolerancePct
          )
        : causalResult.summary,
    [causalEngineEnabled, filteredRows, causalByIdx, causalResult.summary, causalConfig.apiTolerancePct]
  );

  const diagnostics = useMemo(
    () => computeMeterDiagnostics(filteredRows, filteredDerived, aux),
    [filteredRows, filteredDerived, aux]
  );

  const value = useMemo<AppDataContextValue>(
    () => ({
      rows,
      filteredRows,
      derived,
      windowedDerived,
      filteredDerived,
      diagnostics,
      meta,
      aux,
      setAux,
      resetAux,
      causalEngineEnabled,
      setCausalEngineEnabled,
      toggleCausalEngine,
      causalConfig,
      setCausalConfig,
      resetCausalConfig,
      causalResult,
      causalByIdx,
      filteredCausalSummary,
      computeCausalNow,
      unitSystem,
      setUnitSystem,
      themeMode,
      toggleThemeMode,
      timeWindowMinutes,
      setTimeWindowMinutes,
      brushRangeMs,
      setBrushRangeMs,
      clearBrushRange,
      autoRefreshEnabled,
      setAutoRefreshEnabled,
      lastRefreshedAt,
      refreshNow,
      isLoading,
      error,
      presets,
      addPreset,
      deletePreset,
      connectDefaultLiveSheet,
      loadSample,
      loadExcel,
      loadGoogleSheetUrl,
    }),
    [
      rows,
      filteredRows,
      derived,
      windowedDerived,
      filteredDerived,
      diagnostics,
      meta,
      aux,
      setAux,
      resetAux,
      causalEngineEnabled,
      toggleCausalEngine,
      causalConfig,
      setCausalConfig,
      resetCausalConfig,
      causalResult,
      causalByIdx,
      filteredCausalSummary,
      computeCausalNow,
      unitSystem,
      themeMode,
      toggleThemeMode,
      timeWindowMinutes,
      setTimeWindowMinutes,
      brushRangeMs,
      clearBrushRange,
      autoRefreshEnabled,
      lastRefreshedAt,
      refreshNow,
      isLoading,
      error,
      presets,
      addPreset,
      deletePreset,
      connectDefaultLiveSheet,
      loadSample,
      loadExcel,
      loadGoogleSheetUrl,
    ]
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
};

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error("useAppData must be used within an AppDataProvider");
  return ctx;
}

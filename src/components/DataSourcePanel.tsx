/**
 * Data Ingestion & One-Click Live Well Preset Panel.
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React, { useRef, useState } from "react";
import { Database, FileSpreadsheet, Link2, Loader2, CheckCircle2, AlertTriangle, Share2, Zap, BookmarkPlus, Trash2 } from "lucide-react";
import { extractGoogleSheetId } from "../lib/ingest";
import { useAppData } from "../context/AppDataContext";

export const DataSourcePanel: React.FC = () => {
  const { meta, isLoading, error, presets, addPreset, deletePreset, loadSample, loadExcel, loadGoogleSheetUrl } = useAppData();
  const [sheetUrl, setSheetUrl] = useState("");
  const [presetName, setPresetName] = useState("");
  const [copiedShare, setCopiedShare] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSavePreset = () => {
    if (!sheetUrl.trim()) return;
    try {
      const id = extractGoogleSheetId(sheetUrl.trim());
      addPreset(presetName || `Well Sheet (${id.slice(0, 6)})`, id);
      setPresetName("");
    } catch {
      // ignore invalid URL
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-sm border border-[#cbd2d9] bg-white dark:border-slate-700 dark:bg-[#222933]">
        <div className="flex items-center justify-between border-b border-[#e4e7ec] bg-[#f4f6f9] px-4 py-2 dark:border-slate-700 dark:bg-[#1c222b]">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#102a43] dark:text-slate-100">
            <Zap size={14} className="text-[#1d5fa7]" />
            <span>One-Click Live Well Sheet Presets</span>
          </div>
          <span className="font-mono text-[10px] text-[#52606d] dark:text-slate-400">Auto-refreshes every 30s</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 p-4">
          {presets.map((p) => {
            const isActive = meta?.source === "google-sheet" && (meta?.label ?? "").includes(p.sheetId);
            return (
              <div key={p.id} className={`flex items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-xs ${isActive ? "border-[#15803d] bg-[#15803d]/10 text-[#15803d] dark:border-emerald-500/60 dark:text-emerald-300" : "border-[#cbd2d9] bg-[#f8fafc] text-[#102a43] dark:border-slate-600 dark:bg-[#2a3340] dark:text-slate-200"}`}>
                <button onClick={() => void loadGoogleSheetUrl(p.url)} disabled={isLoading} className="flex items-center gap-1.5 font-semibold hover:underline disabled:opacity-50">
                  <Zap size={12} />
                  <span>{p.name}</span>
                  {p.isDefault && <span className="rounded-[2px] bg-[#1d5fa7]/15 px-1 py-0.5 font-mono text-[9px] text-[#1d5fa7] dark:bg-sky-500/20 dark:text-sky-300">DEFAULT</span>}
                </button>
                {!p.isDefault && (
                  <button onClick={() => deletePreset(p.sheetId)} className="ml-1 text-[#616e7c] hover:text-[#b91c1c]" title="Remove saved preset">
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <div className="flex flex-col justify-between rounded-sm border border-[#cbd2d9] bg-white p-4 dark:border-slate-700 dark:bg-[#222933]">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#102a43] dark:text-slate-100">
              <Database size={15} className="text-[#334e68] dark:text-slate-300" />
              <span>Internal Sample Dataset</span>
            </div>
            <p className="text-xs leading-relaxed text-[#52606d] dark:text-slate-400">Load the built-in minute-by-minute Roxar multiphase flow meter benchmark log for offline diagnostics.</p>
          </div>
          <button onClick={loadSample} className="mt-3 rounded-sm bg-[#2b3440] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1f2730] disabled:opacity-50 dark:bg-slate-200 dark:text-[#102a43]" disabled={isLoading}>Load Sample Data</button>
        </div>

        <div className="flex flex-col justify-between rounded-sm border border-[#cbd2d9] bg-white p-4 dark:border-slate-700 dark:bg-[#222933]">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#102a43] dark:text-slate-100">
              <FileSpreadsheet size={15} className="text-[#1b7f4c]" />
              <span>Upload Excel / CSV</span>
            </div>
            <p className="text-xs leading-relaxed text-[#52606d] dark:text-slate-400">Import any .xlsx, .xls, or .csv export. Columns and engineering units are auto-detected from headers.</p>
          </div>
          <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void loadExcel(f); e.target.value = ""; }} />
          <button onClick={() => fileInputRef.current?.click()} className="mt-3 rounded-sm border border-[#1b7f4c] bg-[#1b7f4c]/10 px-3 py-1.5 text-xs font-semibold text-[#1b7f4c] transition hover:bg-[#1b7f4c]/20 disabled:opacity-50 dark:text-emerald-300" disabled={isLoading}>Choose File...</button>
        </div>

        <div className="flex flex-col justify-between rounded-sm border border-[#cbd2d9] bg-white p-4 dark:border-slate-700 dark:bg-[#222933]">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#102a43] dark:text-slate-100">
              <Link2 size={15} className="text-[#1d5fa7]" />
              <span>Custom Google Sheet URL</span>
            </div>
            <p className="text-xs leading-relaxed text-[#52606d] dark:text-slate-400">Paste any shareable Google Sheet link or Sheet ID ("Anyone with the link can view") to connect or save as a preset.</p>
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="flex gap-1.5">
              <input value={sheetUrl} onChange={(e) => setSheetUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/..." className="w-full min-w-0 rounded-sm border border-[#cbd2d9] bg-[#f8fafc] px-2.5 py-1.5 font-mono text-[11px] text-[#102a43] placeholder:text-[#9aa5b1] focus:border-[#1d5fa7] focus:outline-none dark:border-slate-600 dark:bg-[#1a2028] dark:text-slate-100" />
              <button onClick={() => sheetUrl && void loadGoogleSheetUrl(sheetUrl)} disabled={isLoading || !sheetUrl} className="shrink-0 rounded-sm bg-[#1d5fa7] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#164b85] disabled:opacity-50">Fetch</button>
            </div>
            <div className="flex gap-1.5">
              <input value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="Optional preset name (e.g. Well-220)" className="w-full min-w-0 rounded-sm border border-[#cbd2d9] bg-[#f8fafc] px-2.5 py-1 text-[11px] text-[#102a43] placeholder:text-[#9aa5b1] focus:border-[#1d5fa7] focus:outline-none dark:border-slate-600 dark:bg-[#1a2028] dark:text-slate-100" />
              <button onClick={handleSavePreset} disabled={!sheetUrl.trim()} className="flex shrink-0 items-center gap-1 rounded-sm border border-[#cbd2d9] bg-[#f4f6f9] px-2.5 py-1 text-[11px] font-medium text-[#334e68] hover:border-[#334e68] disabled:opacity-50 dark:border-slate-600 dark:bg-[#2a3340] dark:text-slate-200"><BookmarkPlus size={12} /> Save</button>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        {isLoading && <div className="flex items-center gap-2 rounded-sm border border-[#cbd2d9] bg-white px-3.5 py-2.5 text-xs text-[#334e68] dark:border-slate-700 dark:bg-[#222933] dark:text-slate-300"><Loader2 className="animate-spin text-[#1d5fa7]" size={15} /> Loading telemetry dataset...</div>}
        {!isLoading && error && <div className="flex items-start gap-2 rounded-sm border border-[#b91c1c]/50 bg-[#b91c1c]/10 px-3.5 py-2.5 text-xs text-[#b91c1c] dark:text-red-300"><AlertTriangle size={15} className="mt-0.5 shrink-0" /> {error}</div>}
        {!isLoading && !error && meta && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-sm border border-[#15803d]/40 bg-[#15803d]/5 px-3.5 py-2.5 text-xs text-[#15803d] dark:border-emerald-500/40 dark:text-emerald-300">
            <span className="flex items-center gap-1.5 font-semibold"><CheckCircle2 size={14} /> Dataset Loaded</span>
            <span className="font-mono text-[11px] text-[#334e68] dark:text-slate-300">Rows: <strong>{meta.rowCount}</strong> · Fields: <strong>{meta.matchedFieldCount}</strong></span>
            {meta.unmatchedHeaders.length > 0 && <span className="text-[11px] text-[#b45309] dark:text-amber-300">Ignored columns: {meta.unmatchedHeaders.join(", ")}</span>}
            {meta.source === "google-sheet" && (
              <button onClick={() => { try { const id = extractGoogleSheetId(meta.label); const shareUrl = `${window.location.origin}${window.location.pathname}?sheet=${id}`; void navigator.clipboard?.writeText(shareUrl); setCopiedShare(true); setTimeout(() => setCopiedShare(false), 2000); } catch {} }} className="ml-auto flex items-center gap-1 rounded-sm border border-[#15803d]/50 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#15803d] hover:bg-[#15803d]/10 dark:bg-[#1c222b] dark:text-emerald-300">
                <Share2 size={11} /> {copiedShare ? "Copied Share Link!" : "Copy One-Click Share Link"}
              </button>
            )}
          </div>
        )}
        {!isLoading && !error && meta?.warnings && meta.warnings.length > 0 && (
          <div className="flex items-start gap-2 rounded-sm border border-[#b45309]/40 bg-[#b45309]/10 px-3.5 py-2 text-xs text-[#92400e] dark:text-amber-200"><AlertTriangle size={14} className="mt-0.5 shrink-0 text-[#b45309]" /><div>{meta.warnings.join(" ")}</div></div>
        )}
      </div>
    </div>
  );
};

export default DataSourcePanel;

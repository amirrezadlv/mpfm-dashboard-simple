/**
 * Primary navigation sidebar — Precision Gray / Steel-Chrome Engineering Workbench.
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React from "react";
import { LayoutDashboard, Activity, Droplets, FlaskConical, Grid3x3, Settings2, Mail, Phone, Gauge, X } from "lucide-react";

export type TabKey = "overview" | "production" | "fluid" | "pvt" | "correlation" | "setup";

interface NavItem {
  key: TabKey;
  label: string;
  icon: React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  { key: "overview", label: "Overview & QC", icon: <LayoutDashboard size={15} /> },
  { key: "production", label: "Production & Venturi", icon: <Activity size={15} /> },
  { key: "fluid", label: "Fluid & Impedance", icon: <Droplets size={15} /> },
  { key: "pvt", label: "PVT Audit", icon: <FlaskConical size={15} /> },
  { key: "correlation", label: "Correlation Matrix", icon: <Grid3x3 size={15} /> },
  { key: "setup", label: "Data & Auxiliary Setup", icon: <Settings2 size={15} /> },
];

export const Sidebar: React.FC<{
  active: TabKey;
  onChange: (t: TabKey) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}> = ({ active, onChange, mobileOpen = false, onCloseMobile }) => {
  const handleSelect = (key: TabKey) => {
    onChange(key);
    onCloseMobile?.();
  };

  return (
    <>
      {mobileOpen && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={onCloseMobile} aria-hidden="true" />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex h-full w-56 shrink-0 flex-col border-r border-[#3e4c59] bg-[#2b3440] text-slate-200 transition-transform duration-150 lg:static lg:translate-x-0 ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex items-center justify-between border-b border-[#3e4c59] px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-sm border border-[#52606d] bg-[#1f2730]">
              <Gauge size={17} className="text-[#e4e7ec]" />
            </div>
            <div>
              <p className="text-xs font-bold tracking-wide text-white uppercase">MPFM Workbench</p>
              <p className="font-mono text-[10px] text-slate-400">v4.1 Field Telemetry</p>
            </div>
          </div>
          {onCloseMobile && (
            <button onClick={onCloseMobile} className="rounded-sm p-1 text-slate-400 hover:bg-[#3e4c59] hover:text-white lg:hidden" aria-label="Close navigation menu">
              <X size={16} />
            </button>
          )}
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
          {NAV_ITEMS.map((item) => {
            const isActive = active === item.key;
            return (
              <button key={item.key} onClick={() => handleSelect(item.key)} className={`flex w-full items-center gap-2.5 rounded-sm border-l-2 px-2.5 py-2 text-left text-xs font-medium transition ${isActive ? "border-[#38bdf8] bg-[#36414f] text-white" : "border-transparent text-slate-300 hover:bg-[#333d4a] hover:text-white"}`}>
                <span className={isActive ? "text-white" : "text-slate-400"}>{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#3e4c59] bg-[#232b35] px-4 py-3 text-[10px] leading-relaxed text-slate-400">
          <p className="mb-1 font-semibold text-slate-200">Amirreza Dalvand</p>
          <p className="flex items-center gap-1.5"><Mail size={10} /> a.rezadalvand@gmail.com</p>
          <p className="mt-0.5 flex items-center gap-1.5"><Phone size={10} /> +98 937 516 6637</p>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;

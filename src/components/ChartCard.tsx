/**
 * Reusable flat engineering chart panel wrapper.
 * Created by Amirreza Dalvand | a.rezadalvand@gmail.com | +989375166637
 */
import React from "react";

interface ChartCardProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
  actions?: React.ReactNode;
}

export const ChartCard: React.FC<ChartCardProps> = ({ title, subtitle, children, className, actions }) => {
  return (
    <div className={`rounded-sm border border-[#cbd2d9] bg-white dark:border-slate-700 dark:bg-[#222933] ${className ?? ""}`}>
      <div className="flex items-start justify-between gap-3 border-b border-[#e4e7ec] bg-[#f4f6f9] px-3.5 py-2 dark:border-slate-700 dark:bg-[#1c222b]">
        <div>
          <h3 className="text-xs font-bold tracking-wide text-[#102a43] uppercase dark:text-slate-100">{title}</h3>
          {subtitle && <p className="mt-0.5 text-[11px] text-[#52606d] dark:text-slate-400">{subtitle}</p>}
        </div>
        {actions}
      </div>
      <div className="p-3">{children}</div>
    </div>
  );
};

export default ChartCard;

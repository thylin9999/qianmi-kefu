import type { ReactNode } from "react";

export function ControlPage({
  lead,
  action,
  children,
}: {
  lead?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-6 pt-2 md:px-6 md:pb-8 md:pt-3">
      {lead || action ? (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          {lead ? <p className="max-w-2xl text-[15px] leading-6 text-slate-600">{lead}</p> : <span />}
          {action ? <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
        </div>
      ) : null}
      {children}
    </div>
  );
}

export function ControlPanel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section
      className={`overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_8px_24px_rgba(59,111,216,0.06)] ${className}`}
    >
      {children}
    </section>
  );
}

export const controlButtonPrimary =
  "inline-flex h-10 items-center justify-center rounded-lg bg-slate-950 px-4 text-[15px] font-medium text-white transition disabled:cursor-not-allowed disabled:opacity-60";

export const controlButtonSecondary =
  "inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-[15px] text-slate-700 shadow-sm disabled:opacity-60";
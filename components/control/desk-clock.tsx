"use client";

import { useEffect, useState } from "react";

export function DeskClock() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const time = now
    ? new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now)
    : "--:--";
  const date = now
    ? `${new Intl.DateTimeFormat("zh-CN", { weekday: "short" }).format(now)} ${now.getMonth() + 1}月${now.getDate()}日`
    : "";

  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white/15 px-3 py-3 text-white" aria-hidden="true">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white/20">
        <svg viewBox="0 0 24 24" className="size-7" fill="currentColor">
          <path fillRule="evenodd" d="M12 3.2a8.8 8.8 0 1 0 0 17.6 8.8 8.8 0 0 0 0-17.6Zm0 2a6.8 6.8 0 1 1 0 13.6 6.8 6.8 0 0 1 0-13.6Zm.9 2.6v4.1l2.7 1.6a.9.9 0 1 1-.9 1.56l-3.2-1.9A.9.9 0 0 1 11 12.3V7.8a.9.9 0 0 1 1.8 0Z" />
        </svg>
      </span>
      <span>
        <span className="block text-lg font-semibold tabular-nums leading-none tracking-wide">{time}</span>
        <span className="mt-1 block text-xs text-white/75">{date}</span>
      </span>
    </div>
  );
}

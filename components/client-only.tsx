"use client";

import { useSyncExternalStore, type ReactNode } from "react";

/** 仅在浏览器挂载后渲染 children，避免预渲染阶段用到当前时间等不稳定值。 */
export function ClientOnly({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  return mounted ? children : fallback;
}
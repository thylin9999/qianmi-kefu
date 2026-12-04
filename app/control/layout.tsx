import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ControlShell } from "@/components/control/shell";
import { ThemeProvider } from "@/components/theme-provider";
import { ToastProvider } from "@/components/toast-provider";

export const metadata: Metadata = {
  title: {
    default: "千米客服总控系统",
    template: "%s · 千米客服总控系统",
  },
  description: "千米客服总控系统。",
};

export default function ControlLayout({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider audience="control">
      <ToastProvider>
        <ControlShell>{children}</ControlShell>
      </ToastProvider>
    </ThemeProvider>
  );
}

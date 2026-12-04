import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SuperviseDesk } from "@/components/supervise-desk";
import { ToastProvider } from "@/components/toast-provider";
import { getSuperviseAccessSegment } from "@/lib/supervise-access";

export const metadata: Metadata = {
  title: "工作台",
  description: "",
  robots: { index: false, follow: false },
};

export default function SupervisePage() {
  if (getSuperviseAccessSegment()) {
    notFound();
  }

  return (
    <ToastProvider>
      <SuperviseDesk />
    </ToastProvider>
  );
}

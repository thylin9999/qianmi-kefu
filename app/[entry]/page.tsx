import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SuperviseDesk } from "@/components/supervise-desk";
import { ToastProvider } from "@/components/toast-provider";
import { getSuperviseAccessSegment } from "@/lib/supervise-access";

export const metadata: Metadata = {
  title: "工作台",
  description: "",
  robots: { index: false, follow: false },
};

export default function HiddenEntryPage({ params }: { params: Promise<{ entry: string }> }) {
  return (
    <Suspense fallback={null}>
      <HiddenEntry params={params} />
    </Suspense>
  );
}

async function HiddenEntry({ params }: { params: Promise<{ entry: string }> }) {
  const { entry } = await params;
  const segment = getSuperviseAccessSegment();

  if (!segment || entry !== segment) {
    notFound();
  }

  return (
    <ToastProvider>
      <SuperviseDesk />
    </ToastProvider>
  );
}

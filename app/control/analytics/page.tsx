import type { Metadata } from "next";
import { AnalyticsPage } from "@/components/control/analytics-page";

export const metadata: Metadata = {
  title: "数据图表",
  description: "总控接待数据曲线、柱状与占比图。",
};

export default function ControlAnalyticsPage() {
  return <AnalyticsPage />;
}
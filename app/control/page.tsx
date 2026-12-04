import type { Metadata } from "next";
import { ControlDashboard } from "@/components/control/dashboard";

export const metadata: Metadata = {
  title: { absolute: "工作台 · 千米客服总控系统" },
  description: "千米客服总控系统工作台。",
};

export default function ControlHomePage() {
  return <ControlDashboard />;
}

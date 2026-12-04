import type { Metadata } from "next";
import { VisitorsPage } from "@/components/control/visitors-page";

export const metadata: Metadata = {
  title: "来访用户",
  description: "进线访客和 IP 封禁。",
};

export default function ControlVisitorsPage() {
  return <VisitorsPage />;
}

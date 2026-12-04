import type { Metadata } from "next";
import { ControlData } from "@/components/control/dashboard";

export const metadata: Metadata = {
  title: "接待数据",
  description: "每位客服的接待数字。",
};

export default function ControlDataPage() {
  return <ControlData />;
}

import type { Metadata } from "next";
import { SitePage } from "@/components/control/site-page";

export const metadata: Metadata = {
  title: "客户页面",
  description: "配置客户打开的页面。",
};

export default function ControlSitePage() {
  return <SitePage />;
}

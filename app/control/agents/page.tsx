import type { Metadata } from "next";
import { AgentsPage } from "@/components/control/agents-page";

export const metadata: Metadata = {
  title: "客服管理",
  description: "创建客服、修改密码、编辑客户昵称。",
};

export default function ControlAgentsPage() {
  return <AgentsPage />;
}

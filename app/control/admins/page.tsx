import type { Metadata } from "next";
import { AdminsPage } from "@/components/control/admins-page";

export const metadata: Metadata = {
  title: "后台管理员",
  description: "创建总控管理员并重置密码。",
};

export default function ControlAdminsPage() {
  return <AdminsPage />;
}
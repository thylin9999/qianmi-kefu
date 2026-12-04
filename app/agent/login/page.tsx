import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { LoginShell } from "@/app/agent/login/login-form";

export const metadata: Metadata = {
  title: "客服登录",
  description: "千米客服登录。支持邮箱或简单账号，不需要邮箱验证。",
};

const missingEnvMessage =
  "还没有配置 Supabase。请把项目 URL 和 anon key 填进 .env.local，保存后重新运行 npm run dev。";

export default function AgentLoginPage() {
  return (
    <Suspense fallback={<LoginShell ready={false} />}>
      <LoginGate />
    </Suspense>
  );
}

async function LoginGate() {
  await connection();

  if (!getSupabaseEnv()) {
    return <LoginShell configError={missingEnvMessage} />;
  }

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();

  if (data.user?.email) {
    redirect("/agent");
  }

  return <LoginShell />;
}

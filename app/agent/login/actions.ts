"use server";

import { accountToEmail } from "@/lib/auth-account";
import { findStaffAccount } from "@/lib/staff-accounts";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export type LoginState = {
  error: string;
} | null;

const missingEnvMessage =
  "还没有配置 Supabase。请把项目 URL 和 anon key 填进 .env.local，保存后重新运行 npm run dev。";

export async function signIn(
  _previous: LoginState,
  formData: FormData,
): Promise<LoginState> {
  if (!getSupabaseEnv()) {
    return { error: missingEnvMessage };
  }

  const account = String(formData.get("account") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!account || !password) {
    return { error: "请填写账号和密码。" };
  }

  const staff = findStaffAccount(account);

  if (staff && password !== staff.password) {
    return { error: "账号或密码不正确。" };
  }

  const email = staff?.email ?? accountToEmail(account);
  const supabase = await createClient();
  const firstTry = await supabase.auth.signInWithPassword({ email, password });

  if (!firstTry.error) {
    const blocked = await disabledAccount(supabase, firstTry.data.user?.id);
    if (blocked) {
      return blocked;
    }
    redirect("/agent");
  }

  if (staff && isMissingAccount(firstTry.error.message, firstTry.error.code)) {
    const created = await supabase.auth.signUp({ email, password });

    if (created.error && isAlreadyRegistered(created.error.message)) {
      return {
        error: "这个账号已经存在，但密码不是 aa2222。请在 Supabase 删除该用户后再登录。",
      };
    }

    if (created.error) {
      return { error: loginErrorMessage(created.error.message, created.error.code) };
    }

    if (!created.data.session) {
      const secondTry = await supabase.auth.signInWithPassword({ email, password });

      if (secondTry.error) {
        return {
          error:
            "账号已经写好，但 Supabase 还开着邮箱验证。请关闭 Confirm email 后再登录。",
        };
      }

      const blocked = await disabledAccount(supabase, secondTry.data.user?.id);
      if (blocked) {
        return blocked;
      }
    }

    redirect("/agent");
  }

  return { error: loginErrorMessage(firstTry.error.message, firstTry.error.code) };
}

function loginErrorMessage(message: string, code?: string) {
  const normalized = message.toLowerCase();

  if (
    code === "email_not_confirmed" ||
    normalized.includes("email not confirmed")
  ) {
    return "这个账号还没启用。创建客服时请勾选 Auto Confirm User，并在 Supabase 里关闭 Confirm email。不需要邮箱验证码。";
  }

  if (
    code === "invalid_credentials" ||
    normalized.includes("invalid login credentials")
  ) {
    return "账号或密码不正确。";
  }

  if (
    normalized.includes("fetch") ||
    normalized.includes("network") ||
    normalized.includes("enotfound")
  ) {
    return "连不上 Supabase。请检查 .env.local 里的 URL 和 anon key，保存后重新运行 npm run dev。";
  }

  return `登录没有成功：${message}`;
}

function isMissingAccount(message: string, code?: string) {
  const normalized = message.toLowerCase();
  return code === "invalid_credentials" || normalized.includes("invalid login credentials");
}

async function disabledAccount(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string | undefined,
): Promise<LoginState> {
  if (!userId) {
    return null;
  }

  const { data } = await supabase
    .from("agent_profiles")
    .select("disabled")
    .eq("id", userId)
    .maybeSingle();

  if (!data?.disabled) {
    return null;
  }

  await supabase.auth.signOut();
  return { error: "这个客服账号已停用。" };
}

function isAlreadyRegistered(message: string) {
  const normalized = message.toLowerCase();
  return normalized.includes("already registered") || normalized.includes("already been registered");
}

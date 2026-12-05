"use client";

import { createContext, useContext, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { accountToEmail } from "@/lib/auth-account";
import { actionError } from "@/lib/chat";
import { watchTables } from "@/lib/realtime";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { getControlClient } from "@/lib/supabase/control";
import { DeskClock } from "@/components/control/desk-clock";
import { ThemeSwitch } from "@/components/theme-switch";
import { useToast } from "@/components/toast-provider";

const ADMIN_ACCOUNT = "admin";

export type SupervisorRow = {
  id: string;
  account: string;
  created_at: string;
};

export type AgentRow = {
  id: string;
  account: string;
  display_name: string;
  internal_name: string | null;
  is_online: boolean;
  disabled: boolean;
  can_delete_chats: boolean;
};

export type AgentStat = {
  agent_id: string;
  active_count: number;
  total_receptions: number;
  today_receptions: number;
  sent_messages: number;
};

export type ControlActivity = {
  id: string;
  visitor_name: string;
  status: "waiting" | "active";
  updated_at: string;
  agent_name: string | null;
};

export type SiteDraft = {
  pageTitle: string;
  welcomeText: string;
  pageTitleHant: string;
  welcomeTextHant: string;
  pageTitleEn: string;
  welcomeTextEn: string;
  offlineText: string;
  noticeText: string;
};

const emptySite: SiteDraft = {
  pageTitle: "千米",
  welcomeText: "",
  pageTitleHant: "",
  welcomeTextHant: "",
  pageTitleEn: "",
  welcomeTextEn: "",
  offlineText: "",
  noticeText: "",
};

function sameSite(left: SiteDraft, right: SiteDraft) {
  return (Object.keys(emptySite) as (keyof SiteDraft)[]).every((key) => left[key] === right[key]);
}

function siteFromRow(row: Record<string, string | null> | null): SiteDraft {
  if (!row) {
    return emptySite;
  }

  return {
    pageTitle: row.page_title || "千米",
    welcomeText: row.welcome_text ?? "",
    pageTitleHant: row.page_title_hant ?? "",
    welcomeTextHant: row.welcome_text_hant ?? "",
    pageTitleEn: row.page_title_en ?? "",
    welcomeTextEn: row.welcome_text_en ?? "",
    offlineText: row.offline_text ?? "",
    noticeText: row.notice_text ?? "",
  };
}

const emptyStat: AgentStat = {
  agent_id: "",
  active_count: 0,
  total_receptions: 0,
  today_receptions: 0,
  sent_messages: 0,
};

type ControlContextValue = {
  account: string;
  ready: boolean;
  agents: AgentRow[];
  supervisors: SupervisorRow[];
  stats: Record<string, AgentStat>;
  error: string | null;
  clearError: () => void;
  siteDraft: SiteDraft;
  setSiteDraft: (draft: SiteDraft) => void;
  savingSite: boolean;
  saveSite: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  resetSite: () => void;
  creating: boolean;
  creatingSupervisor: boolean;
  createAgent: (input: { account: string; password: string; name: string }) => Promise<boolean>;
  createSupervisor: (input: { account: string; password: string }) => Promise<boolean>;
  resetSupervisorPassword: (supervisorId: string, password: string) => Promise<boolean>;
  deleteSupervisor: (supervisorId: string) => Promise<boolean>;
  deleteAgent: (agentId: string) => Promise<boolean>;
  saveName: (agentId: string, name: string) => Promise<boolean>;
  saveInternalName: (agentId: string, name: string) => Promise<boolean>;
  savePassword: (agentId: string, password: string) => Promise<boolean>;
  toggleDisabled: (agent: AgentRow) => Promise<boolean>;
  forceOffline: (agent: AgentRow) => Promise<boolean>;
  setAgentCanDeleteChats: (agent: AgentRow, allowed: boolean) => Promise<boolean>;
  busyId: string | null;
  waitingCount: number;
  recentActivity: ControlActivity[];
  lastSyncedAt: number | null;
  refreshPage: () => Promise<void>;
  refreshing: boolean;
};

const ControlContext = createContext<ControlContextValue | null>(null);

export function useControl() {
  const value = useContext(ControlContext);

  if (!value) {
    throw new Error("总控页面需要放在总控布局里。");
  }

  return value;
}

export function statOf(stats: Record<string, AgentStat>, agentId: string) {
  return stats[agentId] ?? { ...emptyStat, agent_id: agentId };
}

type NavItem = {
  href: string;
  label: string;
  exact: boolean;
  icon: "home" | "chart" | "table" | "users" | "shield" | "layers" | "headset" | "user";
};

const navGroups: { title: string; items: NavItem[] }[] = [
  {
    title: "概览",
    items: [
      { href: "/control", label: "工作台", exact: true, icon: "home" as const },
      { href: "/control/analytics", label: "数据图表", exact: false, icon: "chart" as const },
      { href: "/control/data", label: "接待数据", exact: false, icon: "table" as const },
    ],
  },
  {
    title: "业务",
    items: [
      { href: "/control/admins", label: "后台管理员", exact: false, icon: "shield" as const },
      { href: "/control/agents", label: "客服管理", exact: false, icon: "users" as const },
      { href: "/control/visitors", label: "来访用户", exact: false, icon: "user" as const },
      { href: "/control/site", label: "客户页面", exact: false, icon: "layers" as const },
    ],
  },
];

export function ControlShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const toast = useToast();
  const [ready, setReady] = useState(false);
  const [account, setAccount] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [agents, setAgents] = useState<AgentRow[]>([]);
  const [stats, setStats] = useState<Record<string, AgentStat>>({});
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [creatingSupervisor, setCreatingSupervisor] = useState(false);
  const [supervisors, setSupervisors] = useState<SupervisorRow[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savedSite, setSavedSite] = useState<SiteDraft>(emptySite);
  const [siteDraft, setSiteDraft] = useState<SiteDraft>(emptySite);
  const [savingSite, setSavingSite] = useState(false);
  const [waitingCount, setWaitingCount] = useState(0);
  const [recentActivity, setRecentActivity] = useState<ControlActivity[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const savedSiteRef = useRef(savedSite);
  savedSiteRef.current = savedSite;

  const reload = useCallback(async (supabase: SupabaseClient) => {
    const { data: userData, error: userError } = await supabase.auth.getUser();

    if (userError || !userData.user) {
      setAccount(null);
      setReady(true);
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from("supervisor_profiles")
      .select("account, access_scope")
      .eq("id", userData.user.id)
      .maybeSingle();

    if (profileError) {
      throw new Error(profileError.message);
    }

    if (!profile || String(profile.access_scope) !== "control") {
      await supabase.auth.signOut({ scope: "global" });
      setAccount(null);
      setLoginError("这个账号不能进入总控。");
      setReady(true);
      return;
    }

    const [agentResult, supervisorResult, statResult, siteResult, waitingResult, activityResult] = await Promise.all([
      supabase
        .from("agent_profiles")
        .select("id, account, display_name, internal_name, is_online, disabled, can_delete_chats")
        .order("account"),
      supabase.from("supervisor_profiles").select("id, account, created_at").order("account"),
      supabase.rpc("agent_stats"),
      supabase
        .from("site_settings")
        .select("page_title, welcome_text, page_title_hant, welcome_text_hant, page_title_en, welcome_text_en, offline_text, notice_text")
        .eq("id", 1)
        .maybeSingle(),
      supabase.from("conversations").select("id", { count: "exact", head: true }).eq("status", "waiting"),
      supabase
        .from("conversations")
        .select("id, visitor_name, status, updated_at, agent_name")
        .order("updated_at", { ascending: false })
        .limit(10),
    ]);

    if (agentResult.error) {
      throw new Error(agentResult.error.message);
    }

    if (supervisorResult.error) {
      throw new Error(supervisorResult.error.message);
    }

    if (statResult.error) {
      throw new Error(statResult.error.message);
    }

    if (siteResult.error) {
      throw new Error(siteResult.error.message);
    }

    if (waitingResult.error) {
      throw new Error(waitingResult.error.message);
    }

    if (activityResult.error) {
      throw new Error(activityResult.error.message);
    }

    const nextStats: Record<string, AgentStat> = {};

    for (const row of (statResult.data ?? []) as AgentStat[]) {
      nextStats[row.agent_id] = row;
    }

    const nextSite = siteFromRow(siteResult.data);

    setAccount(String(profile.account));
    setAgents((agentResult.data ?? []) as AgentRow[]);
    setSupervisors((supervisorResult.data ?? []) as SupervisorRow[]);
    setStats(nextStats);
    setWaitingCount(waitingResult.count ?? 0);
    setRecentActivity((activityResult.data ?? []) as ControlActivity[]);
    setLastSyncedAt(Date.now());
    setSavedSite(nextSite);
    setSiteDraft((current) => (sameSite(current, savedSiteRef.current) ? nextSite : current));
    setReady(true);
  }, []);

  useEffect(() => {
    const supabase = getControlClient();

    if (!supabase) {
      return;
    }

    let active = true;

    void supabase.auth.getSession().then(() => {
      if (!active) {
        return;
      }

      void reload(supabase).catch((reason: Error) => {
        if (active) {
          setError(actionError(reason.message));
          setReady(true);
        }
      });
    });

    return () => {
      active = false;
    };
  }, [reload]);

  useEffect(() => {
    const supabase = getControlClient();

    if (!supabase) {
      return;
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session) {
        setAccount(null);
        setAgents([]);
        setSupervisors([]);
        setStats({});
        setWaitingCount(0);
        setRecentActivity([]);
        setLastSyncedAt(null);
        setReady(true);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const supabase = getControlClient();

    if (!supabase || !account) {
      return;
    }

    return watchTables(supabase, ["agent_profiles", "conversations", "agent_receptions", "site_settings"], () => {
      void reload(supabase).catch((reason: Error) => {
        setError(actionError(reason.message));
      });
    });
  }, [account, reload]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = getControlClient();

    if (!supabase || signingIn) {
      return;
    }

    const form = new FormData(event.currentTarget);
    const loginAccount = String(form.get("account") ?? "")
      .trim()
      .toLowerCase();
    const loginPassword = String(form.get("password") ?? "");

    if (!loginAccount || !loginPassword) {
      setLoginError("请填写账号和密码。");
      return;
    }

    setSigningIn(true);
    setLoginError(null);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: accountToEmail(loginAccount),
      password: loginPassword,
    });
    setSigningIn(false);

    if (signInError) {
      setLoginError("账号或密码不正确。");
      return;
    }

    try {
      await reload(supabase);
    } catch (reason) {
      setLoginError(actionError(reason instanceof Error ? reason.message : "登录没有成功。"));
    }
  }

  async function refreshPage() {
    const supabase = getControlClient();

    if (!supabase || refreshing) {
      return;
    }

    setRefreshing(true);
    setError(null);

    try {
      await reload(supabase);
      toast.success("已刷新");
    } catch (reason) {
      setError(actionError(reason instanceof Error ? reason.message : "当前界面没有刷新。"));
    } finally {
      setRefreshing(false);
    }
  }

  async function signOut() {
    const supabase = getControlClient();

    if (supabase) {
      await supabase.auth.signOut({ scope: "global" });
    }

    setAccount(null);
    setAgents([]);
    setSupervisors([]);
    setStats({});
    setWaitingCount(0);
    setRecentActivity([]);
    setLastSyncedAt(null);
    setLoginError(null);
    setReady(true);
  }

  async function createAgent(input: { account: string; password: string; name: string }) {
    const supabase = getControlClient();

    if (!supabase || creating) {
      return false;
    }

    setCreating(true);
    setError(null);
    const { error: createError } = await supabase.rpc("create_agent", {
      p_account: input.account,
      p_password: input.password,
      p_name: input.name,
    });
    setCreating(false);

    if (createError) {
      setError(actionError(createError.message));
      return false;
    }

    try {
      await reload(supabase);
    } catch (reason) {
      setError(actionError(reason instanceof Error ? reason.message : "客服列表没有刷新。"));
    }

    toast.success("客服已创建");
    return true;
  }

  async function createSupervisor(input: { account: string; password: string }) {
    const supabase = getControlClient();

    if (!supabase || creatingSupervisor) {
      return false;
    }

    setCreatingSupervisor(true);
    setError(null);
    const { error: createError } = await supabase.rpc("create_supervisor", {
      p_account: input.account,
      p_password: input.password,
    });
    setCreatingSupervisor(false);

    if (createError) {
      setError(actionError(createError.message));
      return false;
    }

    try {
      await reload(supabase);
    } catch (reason) {
      setError(actionError(reason instanceof Error ? reason.message : "管理员列表没有刷新。"));
    }

    toast.success("管理员已创建");
    return true;
  }

  async function resetSupervisorPassword(supervisorId: string, password: string) {
    const supabase = getControlClient();

    if (!supabase || busyId) {
      return false;
    }

    setBusyId(supervisorId);
    setError(null);
    const { error: saveError } = await supabase.rpc("reset_supervisor_password", {
      p_id: supervisorId,
      p_password: password,
    });
    setBusyId(null);

    if (saveError) {
      setError(actionError(saveError.message));
      return false;
    }

    toast.success("密码已重置");
    return true;
  }

  async function deleteSupervisor(supervisorId: string) {
    const supabase = getControlClient();

    if (!supabase || busyId) {
      return false;
    }

    setBusyId(supervisorId);
    setError(null);
    const { error: deleteError } = await supabase.rpc("delete_supervisor", {
      p_id: supervisorId,
    });
    setBusyId(null);

    if (deleteError) {
      setError(actionError(deleteError.message));
      return false;
    }

    try {
      await reload(supabase);
    } catch (reason) {
      setError(actionError(reason instanceof Error ? reason.message : "管理员已删除，列表没有刷新。"));
    }

    toast.success("管理员已删除");
    return true;
  }

  async function deleteAgent(agentId: string) {
    const supabase = getControlClient();

    if (!supabase || busyId) {
      return false;
    }

    setBusyId(agentId);
    setError(null);
    const { error: deleteError } = await supabase.rpc("delete_agent", {
      p_id: agentId,
    });
    setBusyId(null);

    if (deleteError) {
      setError(actionError(deleteError.message));
      return false;
    }

    try {
      await reload(supabase);
    } catch (reason) {
      setError(actionError(reason instanceof Error ? reason.message : "客服已删除，列表没有刷新。"));
    }

    toast.success("客服已删除");
    return true;
  }

  async function saveName(agentId: string, name: string) {
    const supabase = getControlClient();

    if (!supabase || busyId) {
      return false;
    }

    setBusyId(agentId);
    setError(null);
    const { error: saveError } = await supabase.rpc("update_agent_name", {
      p_id: agentId,
      p_name: name,
    });
    setBusyId(null);

    if (saveError) {
      setError(actionError(saveError.message));
      return false;
    }

    try {
      await reload(supabase);
    } catch (reason) {
      setError(actionError(reason instanceof Error ? reason.message : "昵称已保存，列表没有刷新。"));
    }

    toast.success("昵称已保存");
    return true;
  }

  async function savePassword(agentId: string, password: string) {
    const supabase = getControlClient();

    if (!supabase || busyId) {
      return false;
    }

    setBusyId(agentId);
    setError(null);
    const { error: saveError } = await supabase.rpc("reset_agent_password", {
      p_id: agentId,
      p_password: password,
    });
    setBusyId(null);

    if (saveError) {
      setError(actionError(saveError.message));
      return false;
    }

    toast.success("密码已重置");
    return true;
  }

  async function toggleDisabled(agent: AgentRow) {
    const supabase = getControlClient();

    if (!supabase || busyId) {
      return false;
    }

    setBusyId(agent.id);
    setError(null);
    const { error: saveError } = await supabase.rpc("set_agent_disabled", {
      p_id: agent.id,
      p_disabled: !agent.disabled,
    });
    setBusyId(null);

    if (saveError) {
      setError(actionError(saveError.message));
      return false;
    }

    try {
      await reload(supabase);
    } catch (reason) {
      setError(actionError(reason instanceof Error ? reason.message : "状态已更新，列表没有刷新。"));
    }

    toast.success(agent.disabled ? "客服已启用" : "客服已停用");
    return true;
  }

  async function saveInternalName(agentId: string, name: string) {
    const supabase = getControlClient();

    if (!supabase) {
      return false;
    }

    setBusyId(agentId);
    setError(null);
    const { error: saveError } = await supabase.rpc("set_agent_internal_name", {
      p_id: agentId,
      p_name: name,
    });
    setBusyId(null);

    if (saveError) {
      setError(actionError(saveError.message));
      return false;
    }

    try {
      await reload(supabase);
    } catch (reason) {
      setError(actionError(reason instanceof Error ? reason.message : "内部姓名已保存，列表没有刷新。"));
    }

    toast.success("内部姓名已保存");
    return true;
  }

  async function forceOffline(agent: AgentRow) {
    const supabase = getControlClient();

    if (!supabase) {
      return false;
    }

    setBusyId(agent.id);
    setError(null);
    const { error: saveError } = await supabase.rpc("force_agent_offline", { p_id: agent.id });
    setBusyId(null);

    if (saveError) {
      setError(actionError(saveError.message));
      return false;
    }

    try {
      await reload(supabase);
    } catch (reason) {
      setError(actionError(reason instanceof Error ? reason.message : "已经下线，列表没有刷新。"));
    }

    toast.success("已强制下线");
    return true;
  }

  async function setAgentCanDeleteChats(agent: AgentRow, allowed: boolean) {
    const supabase = getControlClient();

    if (!supabase) {
      return false;
    }

    setBusyId(agent.id);
    setError(null);
    const { error: saveError } = await supabase.rpc("set_agent_can_delete_chats", {
      p_id: agent.id,
      p_allowed: allowed,
    });
    setBusyId(null);

    if (saveError) {
      setError(actionError(saveError.message));
      return false;
    }

    try {
      await reload(supabase);
    } catch (reason) {
      setError(actionError(reason instanceof Error ? reason.message : "权限已保存，列表没有刷新。"));
    }

    toast.success(allowed ? "已允许删会话" : "已禁止删会话");
    return true;
  }

  async function saveSite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = getControlClient();

    if (!supabase || savingSite) {
      return;
    }

    setSavingSite(true);
    setError(null);
    const { error: saveError } = await supabase.rpc("save_site_settings", {
      p_title: siteDraft.pageTitle,
      p_welcome: siteDraft.welcomeText,
      p_title_hant: siteDraft.pageTitleHant,
      p_welcome_hant: siteDraft.welcomeTextHant,
      p_title_en: siteDraft.pageTitleEn,
      p_welcome_en: siteDraft.welcomeTextEn,
      p_offline: siteDraft.offlineText,
      p_notice: siteDraft.noticeText,
    });
    setSavingSite(false);

    if (saveError) {
      setError(actionError(saveError.message));
      return;
    }

    try {
      await reload(supabase);
    } catch (reason) {
      setError(actionError(reason instanceof Error ? reason.message : "客户页已保存，页面没有刷新。"));
    }

    toast.success("客户页已保存");
  }

  const value: ControlContextValue = {
    account: account ?? "",
    ready,
    agents,
    supervisors,
    stats,
    error,
    clearError: () => setError(null),
    siteDraft,
    setSiteDraft,
    savingSite,
    saveSite,
    resetSite: () => setSiteDraft(savedSite),
    creating,
    creatingSupervisor,
    createAgent,
    createSupervisor,
    resetSupervisorPassword,
    deleteSupervisor,
    deleteAgent,
    saveName,
    saveInternalName,
    savePassword,
    toggleDisabled,
    forceOffline,
    setAgentCanDeleteChats,
    busyId,
    waitingCount,
    recentActivity,
    lastSyncedAt,
    refreshPage,
    refreshing,
  };

  if (!getSupabaseEnv()) {
    return (
        <main className="flex min-h-dvh items-center justify-center bg-[#f4f5f7] px-6">
        <p className="max-w-md text-sm leading-6 text-slate-600">还没有配置 Supabase，总控打不开。</p>
      </main>
    );
  }

  return (
    <ControlContext.Provider value={value}>
      <div className={account ? "control-canvas flex h-dvh min-h-0 text-slate-900" : "hidden"}>
        <aside className="control-side relative hidden w-[220px] shrink-0 flex-col overflow-hidden text-white md:flex">
          <div className="flex items-center gap-3 px-4 pb-1 pt-5">
            <span className="flex size-10 items-center justify-center rounded-xl bg-white/15">
              <NavIcon name="headset" className="size-6" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold leading-5">千米客服总控</p>
              <p className="text-xs text-white/65">管理后台</p>
            </div>
          </div>
          <nav className="relative z-10 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-3 pb-4 pt-6">
            {navGroups.map((group) => (
              <div key={group.title}>
                <p className="px-3 pb-2 text-xs text-white/55">{group.title}</p>
                <div className="flex flex-col gap-1">
                  {group.items.map((item) => {
                    const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
                    const badge = item.href === "/control" && item.exact && waitingCount > 0 ? waitingCount : 0;

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] ${
                          active ? "bg-white/20 font-medium text-white" : "text-white/80 hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        <NavIcon name={item.icon} />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {badge > 0 ? (
                          <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs font-medium tabular-nums text-white">
                            {badge}
                          </span>
                        ) : null}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
          <div className="relative z-10 mt-auto space-y-3 px-4 pb-5">
            <SidebarStatus syncedAt={lastSyncedAt} />
            <DeskClock />
          </div>
          <SideWave />
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="relative z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200/70 bg-white/75 px-4 backdrop-blur-sm md:px-6">
            <div className="flex min-w-0 items-center gap-2.5 text-slate-800">
              <span className="flex size-9 items-center justify-center rounded-xl bg-[#e7f1ff] text-[#3b6fd8]">
                <NavIcon name={pageIcon(pathname)} className="size-5" />
              </span>
              <p className="truncate text-base font-semibold tracking-tight">{pageTitle(pathname)}</p>
            </div>
            <div className="ml-auto flex items-center gap-2 md:gap-3">
              <NotificationMenu />
              <ThemeSwitch variant="control" light="白天" dark="黑夜" />
              <AccountMenu account={account ?? ""} refreshing={refreshing} onRefresh={() => void refreshPage()} onSignOut={() => void signOut()} />
            </div>
          </header>
          <nav className="flex gap-2 px-4 pb-2 md:hidden">
            {navGroups.flatMap((group) => group.items).map((item) => {
              const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-full px-3 py-1.5 text-sm shadow-sm ${active ? "bg-[#3b6fd8] text-white" : "bg-white text-slate-600"}`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            {error ? (
              <div className="px-4 pt-4 md:px-6">
                <p className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">
                  <span>{error}</span>
                  <button type="button" onClick={() => setError(null)} className="shrink-0 text-red-700">
                    关闭
                  </button>
                </p>
              </div>
            ) : null}
            {children}
          </div>
        </div>
      </div>
      {!account && ready ? (
        <LoginScreen
          key="control-login"
          defaultAccount={ADMIN_ACCOUNT}
          error={loginError}
          signingIn={signingIn}
          onSubmit={(event) => void signIn(event)}
        />
      ) : null}
      {!account && !ready ? (
        <main className="flex min-h-dvh items-center justify-center bg-[#f4f5f7] text-sm text-slate-500">正在确认登录状态…</main>
      ) : null}
    </ControlContext.Provider>
  );
}

function SidebarStatus({ syncedAt }: { syncedAt: number | null }) {
  return (
    <div className="rounded-xl bg-white/10 px-3 py-2.5 text-xs text-white/75">
      <p className="flex items-center gap-2">
        <span className="size-2 shrink-0 animate-pulse rounded-full bg-emerald-300" />
        实时同步中
      </p>
      <p className="mt-1.5 text-white/55">千米客服 · 本地部署</p>
      {syncedAt ? <p className="mt-1 tabular-nums text-white/45">更新 {formatSyncTime(syncedAt)}</p> : null}
    </div>
  );
}

function formatSyncTime(ms: number) {
  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(ms));
}

function NotificationMenu() {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label="系统通知"
        onClick={() => setOpen((current) => !current)}
        className="relative inline-flex size-10 items-center justify-center rounded-full bg-white text-slate-600 shadow-sm"
      >
        <BellIcon className="size-5" />
      </button>
      {open ? (
        <>
          <button type="button" aria-label="关闭" className="fixed inset-0 z-20 cursor-default" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full z-30 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-4 shadow-lg">
            <p className="text-sm font-semibold text-slate-900">系统通知</p>
            <p className="mt-3 text-sm leading-6 text-slate-500">暂无系统通知。重要告警会出现在这里。</p>
          </div>
        </>
      ) : null}
    </div>
  );
}

function BellIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 7h18s-3 0-3-7Z" />
      <path strokeLinecap="round" d="M13.7 21a1.8 1.8 0 0 1-3.4 0" />
    </svg>
  );
}

function AccountMenu({
  account,
  refreshing,
  onRefresh,
  onSignOut,
}: {
  account: string;
  refreshing: boolean;
  onRefresh: () => void;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="inline-flex items-center gap-2 rounded-full bg-white py-1 pl-1 pr-2.5 shadow-sm"
      >
        <span className="flex size-10 items-center justify-center rounded-full bg-[#dbeafe] text-[#3b6fd8]">
          <NavIcon name="user" className="size-6" />
        </span>
        <span className="text-sm font-medium text-slate-700">{account}</span>
        <svg viewBox="0 0 16 16" className="size-3.5 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 6.5 8 10l4-3.5" />
        </svg>
      </button>
      <div className={open ? "absolute right-0 top-full z-30 pt-1.5" : "pointer-events-none invisible absolute right-0 top-full z-30 pt-1.5"}>
        <div className="w-40 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
          <button type="button" onClick={onSignOut} className="block w-full rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100">
            退出
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="block w-full rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-60"
          >
            {refreshing ? "正在刷新…" : "刷新当前界面"}
          </button>
        </div>
      </div>
    </div>
  );
}

function pageIcon(pathname: string) {
  if (pathname.startsWith("/control/analytics")) {
    return "chart" as const;
  }

  if (pathname.startsWith("/control/data")) {
    return "table" as const;
  }

  if (pathname.startsWith("/control/admins")) {
    return "shield" as const;
  }

  if (pathname.startsWith("/control/agents")) {
    return "users" as const;
  }

  if (pathname.startsWith("/control/visitors")) {
    return "user" as const;
  }

  if (pathname.startsWith("/control/site")) {
    return "layers" as const;
  }

  return "layers" as const;
}

function NavIcon({
  name,
  className = "size-7 shrink-0",
}: {
  name: "home" | "chart" | "table" | "users" | "shield" | "layers" | "headset" | "user";
  className?: string;
}) {
  const common = className;

  if (name === "home") {
    return (
      <svg viewBox="0 0 24 24" className={common} fill="currentColor" aria-hidden="true">
        <path d="M11.2 3.4a1.2 1.2 0 0 1 1.6 0l8 6.4a1.2 1.2 0 0 1 .4.9V20a1.5 1.5 0 0 1-1.5 1.5h-4.2a1 1 0 0 1-1-1v-5.2h-4v5.2a1 1 0 0 1-1 1H4.3A1.5 1.5 0 0 1 2.8 20V10.7a1.2 1.2 0 0 1 .4-.9l8-6.4Z" />
      </svg>
    );
  }

  if (name === "chart") {
    return (
      <svg viewBox="0 0 24 24" className={common} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path strokeLinecap="round" d="M4 18V7.5M12 18V4M20 18v-8" />
        <path strokeLinecap="round" d="M3.5 18h17" />
      </svg>
    );
  }

  if (name === "table") {
    return (
      <svg viewBox="0 0 24 24" className={common} fill="currentColor" aria-hidden="true">
        <path d="M4 18.5a1.2 1.2 0 0 1-1.2-1.2V11a1.2 1.2 0 0 1 2.4 0v6.3A1.2 1.2 0 0 1 4 18.5Zm8 1.3a1.2 1.2 0 0 1-1.2-1.2V5.4a1.2 1.2 0 0 1 2.4 0v13.2A1.2 1.2 0 0 1 12 19.8Zm8-.8a1.2 1.2 0 0 1-1.2-1.2V9.2a1.2 1.2 0 0 1 2.4 0v8.6a1.2 1.2 0 0 1-1.2 1.2Z" />
      </svg>
    );
  }

  if (name === "shield") {
    return (
      <svg viewBox="0 0 24 24" className={common} fill="currentColor" aria-hidden="true">
        <path d="M12 3.2 20 6.8V12c0 4.2-2.9 7.8-8 9.8-5.1-2-8-5.6-8-9.8V6.8L12 3.2Zm0 2.2-6 2.6V12c0 3.1 2.1 5.8 6 7.4 3.9-1.6 6-4.3 6-7.4V8l-6-2.6Z" />
      </svg>
    );
  }

  if (name === "users") {
    return (
      <svg viewBox="0 0 24 24" className={common} fill="currentColor" aria-hidden="true">
        <circle cx="9" cy="8" r="3.1" />
        <path d="M3.2 18.8c.5-3 2.8-4.6 5.8-4.6s5.3 1.6 5.8 4.6a1 1 0 0 1-1 1.2H4.2a1 1 0 0 1-1-1.2Z" />
        <circle cx="17.2" cy="9" r="2.3" />
        <path d="M15.4 14.6c1.6.3 2.9 1.3 3.5 3.1.2.6-.2 1.3-.9 1.3h-2.2a6 6 0 0 0-.4-4.4Z" />
      </svg>
    );
  }

  if (name === "user") {
    return (
      <svg viewBox="0 0 24 24" className={common} fill="currentColor" aria-hidden="true">
        <circle cx="12" cy="8" r="3.2" />
        <path d="M5.2 19.2c.7-3.2 3-5 6.8-5s6.1 1.8 6.8 5a1 1 0 0 1-1 1.2H6.2a1 1 0 0 1-1-1.2Z" />
      </svg>
    );
  }

  if (name === "headset") {
    return (
      <svg viewBox="0 0 24 24" className={common} fill="currentColor" aria-hidden="true">
        <path d="M12 4a7.2 7.2 0 0 0-7.2 7.2v.3A2.4 2.4 0 0 0 6.6 14h.8V9.6A4.6 4.6 0 0 1 16.6 9.6V14h.8a2.4 2.4 0 0 0 1.8-2.5v-.3A7.2 7.2 0 0 0 12 4Z" />
        <path d="M6.2 15.2h1.6v3.2a1.4 1.4 0 0 1-1.4 1.4H6.2a1.6 1.6 0 0 1-1.6-1.6v-1.4a1.6 1.6 0 0 1 1.6-1.6Zm11.6 0h1.6a1.6 1.6 0 0 1 1.6 1.6v1.4a1.6 1.6 0 0 1-1.6 1.6h-.2a1.4 1.4 0 0 1-1.4-1.4v-3.2Z" />
      </svg>
    );
  }

  return (
      <svg viewBox="0 0 24 24" className={common} fill="currentColor" aria-hidden="true">
      <path d="M12 2.8 21 7.2 12 11.6 3 7.2 12 2.8Z" />
      <path d="M3.4 10.2 12 14.4l8.6-4.2 1.6.8L12 16.6 1.8 11l1.6-.8Z" opacity="0.85" />
      <path d="M3.4 14.2 12 18.4l8.6-4.2 1.6.8L12 20.6 1.8 15l1.6-.8Z" opacity="0.7" />
    </svg>
  );
}

function SideWave() {
  return (
    <svg className="pointer-events-none absolute inset-x-0 bottom-0 h-44 w-full" viewBox="0 0 228 180" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 92c42-36 78-8 118-28 34-16 62-8 110-40v156H0V92Z" fill="#8ec4ff" fillOpacity="0.35" />
      <path d="M0 124c50-28 86 10 132-8 28-12 58-4 96-28v92H0V124Z" fill="#d7ebff" fillOpacity="0.28" />
    </svg>
  );
}

function pageTitle(pathname: string) {
  if (pathname.startsWith("/control/analytics")) {
    return "数据图表";
  }

  if (pathname.startsWith("/control/data")) {
    return "接待数据";
  }

  if (pathname.startsWith("/control/admins")) {
    return "后台管理员";
  }

  if (pathname.startsWith("/control/agents")) {
    return "客服管理";
  }

  if (pathname.startsWith("/control/visitors")) {
    return "来访用户";
  }

  if (pathname.startsWith("/control/site")) {
    return "客户页面";
  }

  return "工作台";
}

function LoginScreen({
  defaultAccount,
  error,
  signingIn,
  onSubmit,
}: {
  defaultAccount: string;
  error: string | null;
  signingIn: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <main className="grid min-h-dvh bg-[#eef3fb] lg:grid-cols-[420px_minmax(0,1fr)]">
      <section className="hidden flex-col justify-between bg-gradient-to-b from-[#143f86] via-[#1c4f9e] to-[#2f6ec4] px-10 py-12 text-white lg:flex">
        <div>
          <span className="flex size-10 items-center justify-center rounded-lg bg-white text-sm font-semibold text-[#1c4f9e]">控</span>
          <h1 className="mt-8 text-3xl font-semibold tracking-tight">千米客服总控系统</h1>
        </div>
        <p className="text-sm text-white/70">管理后台</p>
      </section>
      <section className="flex items-center justify-center px-6 py-12">
        <form onSubmit={onSubmit} className="w-full max-w-sm">
          <div className="mb-6 flex justify-end">
            <ThemeSwitch variant="control" light="白天" dark="黑夜" label="外观" />
          </div>
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <span className="flex size-10 items-center justify-center rounded-xl bg-[#3b6fd8] text-white">
              <NavIcon name="headset" className="size-6" />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">千米客服总控系统</p>
              <p className="text-xs text-slate-500">管理后台</p>
            </div>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-950">登录</h2>
          <p className="mt-2 text-[15px] leading-6 text-slate-500">退出后需要重新输入密码，不能一键进入。</p>
          {error ? <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm leading-6 text-red-800">{error}</p> : null}
          <label className="mt-6 block text-sm text-slate-700">
            账号
            <input
              name="account"
              type="text"
              autoComplete="username"
              defaultValue={defaultAccount}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
            />
          </label>
          <label className="mt-4 block text-sm text-slate-700">
            密码
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
            />
          </label>
          <button
            type="submit"
            disabled={signingIn}
            className="mt-6 w-full rounded-lg bg-[#3b6fd8] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
          >
            {signingIn ? "正在登录…" : "登录"}
          </button>
        </form>
      </section>
    </main>
  );
}

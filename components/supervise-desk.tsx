"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { accountToEmail } from "@/lib/auth-account";
import { actionError, formatTime } from "@/lib/chat";
import { signImagePaths, uploadChatImage } from "@/lib/images";
import {
  attachAllOverrides,
  displayImageName,
  displayImagePath,
  flushMessageReleases,
  messagePendingToAgent,
  messagePendingToVisitor,
} from "@/lib/message-overrides";
import { watchTables } from "@/lib/realtime";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { getSuperviseClient } from "@/lib/supabase/supervise";
import { useToast } from "@/components/toast-provider";
import type { ChatMessage, Conversation, ConversationStatus } from "@/lib/types";

const AUTO_RELEASE_SECONDS = 60;

let superviseReloadId = 0;

type SuperviseGate = {
  conversation_id: string;
  hold_visitor: boolean;
  hold_agent: boolean;
  auto_release_seconds: number;
};

function sleep(ms: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export function SuperviseDesk() {
  const [ready, setReady] = useState(false);
  const [account, setAccount] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [customerImageUrls, setCustomerImageUrls] = useState<Record<string, string | null>>({});
  const [agentImageUrls, setAgentImageUrls] = useState<Record<string, string | null>>({});
  const [archiveImageUrls, setArchiveImageUrls] = useState<Record<string, string | null>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [gate, setGate] = useState<SuperviseGate | null>(null);
  const [gateBusy, setGateBusy] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [imageUploadId, setImageUploadId] = useState<string | null>(null);
  const [restoringKey, setRestoringKey] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [deskAccounts, setDeskAccounts] = useState<{ id: string; account: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  const reload = useCallback(async (supabase: SupabaseClient, conversationId: string | null) => {
    const request = ++superviseReloadId;

    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();

      if (userError || !userData.user) {
        if (request === superviseReloadId) {
          setAccount(null);
        }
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

      if (!profile) {
        await supabase.auth.signOut({ scope: "global" });
        if (request === superviseReloadId) {
          setAccount(null);
          setLoginError("此账号无权使用本入口。");
        }
        return;
      }

      if (String(profile.access_scope) !== "supervise") {
        await supabase.auth.signOut({ scope: "global" });
        if (request === superviseReloadId) {
          setAccount(null);
          setLoginError("这个账号不能登录。");
        }
        return;
      }

      const { data: inbox, error: inboxError } = await supabase
        .from("conversations")
        .select("*")
        .order("updated_at", { ascending: false });

      if (inboxError) {
        throw new Error(inboxError.message);
      }

      if (request !== superviseReloadId) {
        return;
      }

      const items = (inbox ?? []) as Conversation[];
      setAccount(String(profile.account));
      setConversations(items);

      if (!conversationId || !items.some((item) => item.id === conversationId)) {
        setMessages([]);
        setOverrides({});
        setGate(null);
        return;
      }

      const [{ data: messageRows, error: messageError }, { data: gateRow, error: gateError }] = await Promise.all([
        supabase
          .from("messages")
          .select("*")
          .eq("conversation_id", conversationId)
          .order("created_at", { ascending: true }),
        supabase
          .from("conversation_supervise_gate")
          .select("conversation_id, hold_visitor, hold_agent, auto_release_seconds")
          .eq("conversation_id", conversationId)
          .maybeSingle(),
      ]);

      if (messageError) {
        throw new Error(messageError.message);
      }

      if (gateError) {
        throw new Error(gateError.message);
      }

      const rows = await attachAllOverrides(supabase, (messageRows ?? []) as ChatMessage[]);

      if (request !== superviseReloadId) {
        return;
      }

      const nextOverrides: Record<string, string> = {};

      for (const row of rows) {
        if (row.customer_body) {
          nextOverrides[row.id] = row.customer_body;
        }
      }

      setMessages(rows);
      setOverrides(nextOverrides);
      setGate((gateRow as SuperviseGate | null) ?? null);
    } finally {
      if (request === superviseReloadId) {
        setReady(true);
      }
    }
  }, []);

  useEffect(() => {
    const supabase = getSuperviseClient();

    if (!supabase) {
      return;
    }

    const stop = watchTables(
      supabase,
      [
        "messages",
        "conversations",
        "message_customer_text",
        "message_agent_text",
        "message_customer_image",
        "message_agent_image",
        "conversation_supervise_gate",
      ],
      () => {
        void flushMessageReleases(supabase).then(() =>
          reload(supabase, selectedId).catch((reason: Error) => {
            setError(actionError(reason.message));
          }),
        );
      },
    );
    const releaseTimer = window.setInterval(() => {
      void flushMessageReleases(supabase).then(() => reload(supabase, selectedId));
    }, 2000);

    return () => {
      stop();
      window.clearInterval(releaseTimer);
    };
  }, [reload, selectedId]);

  useEffect(() => {
    const supabase = getSuperviseClient();

    if (!supabase || account) {
      return;
    }

    let active = true;
    void supabase.rpc("desk_setup_open").then(({ data }) => {
      if (active) {
        setSetupOpen(Boolean(data));
      }
    });

    return () => {
      active = false;
    };
  }, [account]);

  useEffect(() => {
    const supabase = getSuperviseClient();

    if (!supabase || messages.length === 0) {
      return;
    }

    let active = true;

    void Promise.all([
      signImagePaths(supabase, messages, "visitor"),
      signImagePaths(supabase, messages, "agent"),
      signImagePaths(supabase, messages),
    ]).then(([customerUrls, agentUrls, archiveUrls]) => {
      if (active) {
        setCustomerImageUrls((current) => ({ ...current, ...customerUrls }));
        setAgentImageUrls((current) => ({ ...current, ...agentUrls }));
        setArchiveImageUrls((current) => ({ ...current, ...archiveUrls }));
      }
    });

    return () => {
      active = false;
    };
  }, [messages]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = getSuperviseClient();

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
      await reload(supabase, null);
    } catch (reason) {
      setLoginError(actionError(reason instanceof Error ? reason.message : "登录没有成功。"));
    }
  }

  async function setupAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = getSuperviseClient();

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
    const { error: setupError } = await supabase.rpc("desk_setup_account", {
      p_account: loginAccount,
      p_password: loginPassword,
    });

    if (setupError) {
      setSigningIn(false);
      setLoginError(actionError(setupError.message));
      return;
    }

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: accountToEmail(loginAccount),
      password: loginPassword,
    });
    setSigningIn(false);

    if (signInError) {
      setLoginError("账号已创建，请再用该密码登录。");
      setSetupOpen(false);
      return;
    }

    try {
      await reload(supabase, null);
    } catch (reason) {
      setLoginError(actionError(reason instanceof Error ? reason.message : "登录没有成功。"));
    }
  }

  async function loadDeskAccounts() {
    const supabase = getSuperviseClient();

    if (!supabase) {
      return;
    }

    const { data, error: listError } = await supabase
      .from("supervisor_profiles")
      .select("id, account")
      .order("account");

    if (listError) {
      setError(actionError(listError.message));
      return;
    }

    setDeskAccounts((data ?? []) as { id: string; account: string }[]);
  }

  async function signOut() {
    const supabase = getSuperviseClient();
    await supabase?.auth.signOut({ scope: "global" });
    setAccount(null);
    setConversations([]);
    setSelectedId(null);
    setMessages([]);
    setOverrides({});
  }

  async function applyGate(holdVisitor: boolean, holdAgent: boolean) {
    const supabase = getSuperviseClient();

    if (!supabase || !selectedId || gateBusy) {
      return;
    }

    setGateBusy(true);
    setError(null);
    const { error: gateError } = await supabase.rpc("supervise_set_gate", {
      p_conversation_id: selectedId,
      p_hold_visitor: holdVisitor,
      p_hold_agent: holdAgent,
      p_auto_release_seconds: AUTO_RELEASE_SECONDS,
    });
    setGateBusy(false);

    if (gateError) {
      setError(actionError(gateError.message));
      return;
    }

    await reload(supabase, selectedId);
  }

  async function toggleHold(side: "visitor" | "agent") {
    const holdVisitor = side === "visitor" ? !gate?.hold_visitor : Boolean(gate?.hold_visitor);
    const holdAgent = side === "agent" ? !gate?.hold_agent : Boolean(gate?.hold_agent);
    await applyGate(holdVisitor, holdAgent);
  }

  async function releasePending(target: "visitor" | "agent" | "both") {
    const supabase = getSuperviseClient();

    if (!supabase || !selectedId || releasing) {
      return;
    }

    const pending = messages
      .filter((message) => {
        if (target === "visitor" || target === "both") {
          if (messagePendingToVisitor(message)) {
            return true;
          }
        }

        if (target === "agent" || target === "both") {
          if (messagePendingToAgent(message)) {
            return true;
          }
        }

        return false;
      })
      .sort((left, right) => left.created_at.localeCompare(right.created_at));

    if (pending.length === 0) {
      return;
    }

    setReleasing(true);
    setError(null);

    try {
      for (const message of pending) {
        const { error: releaseError } = await supabase.rpc("supervise_release_message", {
          p_message_id: message.id,
        });

        if (releaseError) {
          throw new Error(releaseError.message);
        }

        await sleep(160);
      }
    } catch (reason) {
      setError(actionError(reason instanceof Error ? reason.message : "放行失败。"));
    } finally {
      setReleasing(false);
      await reload(supabase, selectedId);
    }
  }

  async function saveCustomerText(message: ChatMessage) {
    const supabase = getSuperviseClient();
    const draft = (drafts[message.id] ?? overrides[message.id] ?? message.body ?? "").trim();

    if (!supabase || !draft || savingId) {
      return;
    }

    setSavingId(message.id);
    setError(null);
    const { error: saveError } = await supabase.rpc("supervise_agent_message", {
      p_id: message.id,
      p_body: draft,
    });
    setSavingId(null);

    if (saveError) {
      setError(actionError(saveError.message));
      return;
    }

    await reload(supabase, selectedId).catch((reason: Error) => {
      setError(actionError(reason.message));
    });
  }

  async function saveAgentText(message: ChatMessage) {
    const supabase = getSuperviseClient();
    const draft = (drafts[`agent:${message.id}`] ?? message.agent_body ?? message.body ?? "").trim();

    if (!supabase || !draft || savingId) {
      return;
    }

    setSavingId(message.id);
    setError(null);
    const { error: saveError } = await supabase.rpc("supervise_visitor_message", {
      p_id: message.id,
      p_body: draft,
    });
    setSavingId(null);

    if (saveError) {
      setError(actionError(saveError.message));
      return;
    }

    await reload(supabase, selectedId).catch((reason: Error) => {
      setError(actionError(reason.message));
    });
  }

  async function replaceImage(message: ChatMessage, audience: "customer" | "agent", file: File) {
    const supabase = getSuperviseClient();

    if (!supabase || !selectedId) {
      return;
    }

    setImageUploadId(message.id);
    setError(null);

    const uploaded = await uploadChatImage(supabase, selectedId, file);

    if ("error" in uploaded) {
      setImageUploadId(null);
      setError(uploaded.error);
      return;
    }

    const { error: saveError } = await supabase.rpc("supervise_message_image", {
      p_id: message.id,
      p_audience: audience,
      p_path: uploaded.path,
      p_name: file.name,
      p_type: file.type,
      p_size: file.size,
    });

    setImageUploadId(null);

    if (saveError) {
      setError(actionError(saveError.message));
      return;
    }

    toast.success(audience === "customer" ? "客户侧图片已更新" : "客服侧图片已更新");
    await reload(supabase, selectedId);
  }

  async function restoreSide(message: ChatMessage, side: "customer" | "agent") {
    const supabase = getSuperviseClient();
    const key = `${side}:${message.id}`;

    if (!supabase || restoringKey) {
      return;
    }

    if (side === "customer" && message.sender_role !== "agent") {
      return;
    }

    if (side === "agent" && message.sender_role !== "visitor") {
      return;
    }

    setRestoringKey(key);
    setError(null);

    try {
      if (message.body && !message.image_path) {
        const rpc =
          side === "customer"
            ? supabase.rpc("supervise_agent_message", { p_id: message.id, p_body: message.body })
            : supabase.rpc("supervise_visitor_message", { p_id: message.id, p_body: message.body });
        const { error: textError } = await rpc;

        if (textError) {
          throw new Error(textError.message);
        }
      }

      if (message.image_path) {
        const { error: imageError } = await supabase.rpc("supervise_message_image", {
          p_id: message.id,
          p_audience: side === "customer" ? "customer" : "agent",
          p_path: message.image_path,
          p_name: message.image_name ?? "",
          p_type: message.image_type ?? "image/jpeg",
          p_size: message.image_size ?? 1,
        });

        if (imageError) {
          throw new Error(imageError.message);
        }
      }

      setDrafts((current) => {
        const next = { ...current };

        if (side === "customer") {
          delete next[message.id];
        } else {
          delete next[`agent:${message.id}`];
        }

        return next;
      });

      toast.success("已还原");
      await reload(supabase, selectedId);
    } catch (reason) {
      setError(actionError(reason instanceof Error ? reason.message : "还原失败。"));
    } finally {
      setRestoringKey(null);
    }
  }

  if (!getSupabaseEnv()) {
    return (
      <main className="mx-auto max-w-lg px-4 py-10">
        <h1 className="text-2xl font-semibold">工作台</h1>
        <p className="mt-4 text-sm leading-6 text-slate-600">服务未配置。</p>
      </main>
    );
  }

  if (!account) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-4 py-10">
        <form
          onSubmit={(event) => void (setupOpen ? setupAccount(event) : signIn(event))}
          className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950">登录</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            {setupOpen ? "还没有账号。先设置第一个登录账号。" : "请输入账号和密码。"}
          </p>
          {loginError ? (
            <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">
              {loginError}
            </p>
          ) : null}
          <label className="mt-6 block text-sm text-slate-700">
            账号
            <input
              name="account"
              type="text"
              autoComplete="username"
              required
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
            disabled={!ready || signingIn}
            className="mt-6 w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
          >
            {signingIn ? "正在处理…" : setupOpen ? "创建并进入" : "登录"}
          </button>
        </form>
      </main>
    );
  }

  const selected = conversations.find((item) => item.id === selectedId) ?? null;
  const pendingToVisitor = messages.filter((message) => messagePendingToVisitor(message)).length;
  const pendingToAgent = messages.filter((message) => messagePendingToAgent(message)).length;

  return (
    <main className="flex h-dvh min-h-0 flex-col bg-slate-100">
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 py-1.5">
        <h1 className="truncate text-sm font-semibold text-slate-950">
          <span className="font-normal text-slate-500">工作台</span>
          <span className="mx-1.5 text-slate-300">·</span>
          {account}
        </h1>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setAccountsOpen(true);
              void loadDeskAccounts();
            }}
            className="rounded-md border border-slate-300 px-2 py-1 text-xs"
          >
            账号
          </button>
          <button type="button" onClick={() => void signOut()} className="rounded-md border border-slate-300 px-2 py-1 text-xs">
            退出
          </button>
        </div>
      </header>
      {error ? (
        <p className="border-b border-red-100 bg-red-50 px-4 py-2 text-sm leading-6 text-red-800">{error}</p>
      ) : null}
      {accountsOpen ? (
        <DeskAccountsDialog
          currentAccount={account}
          rows={deskAccounts}
          onClose={() => setAccountsOpen(false)}
          onChanged={() => void loadDeskAccounts()}
        />
      ) : null}
      <div className="flex min-h-0 flex-1">
        <aside className={`${selected ? "hidden md:flex" : "flex"} w-full min-h-0 shrink-0 flex-col border-slate-200 bg-white md:w-56 md:border-r`}>
          <p className="border-b border-slate-200 px-3 py-1.5 text-[11px] leading-4 text-slate-500">
            左右对照，同一条滚动。
          </p>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {!ready ? <p className="px-3 py-4 text-xs text-slate-500">正在加载会话…</p> : null}
            {ready && conversations.length === 0 ? (
              <p className="px-3 py-4 text-xs text-slate-400">没有会话</p>
            ) : null}
            {conversations.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedId(item.id);
                  setError(null);
                  const supabase = getSuperviseClient();
                  if (supabase) {
                    void reload(supabase, item.id);
                  }
                }}
                className={`block w-full border-b border-slate-100 px-3 py-2 text-left ${
                  item.id === selectedId ? "bg-slate-50" : "bg-white"
                }`}
              >
                <span className="block truncate text-sm font-medium">{item.visitor_name}</span>
                <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                  {statusLabel(item.status)} · {formatTime(item.updated_at)}
                </span>
              </button>
            ))}
          </div>
        </aside>
        <section className={`${selected ? "flex" : "hidden md:flex"} min-h-0 min-w-0 flex-1 flex-col`}>
          {selected ? (
            <>
              <div className="border-b border-slate-200 bg-white px-3 py-2">
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setSelectedId(null)} className="text-xs text-slate-600 md:hidden">
                    返回
                  </button>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-sm font-medium">
                      {selected.visitor_name}
                      <span className="ml-2 font-normal text-slate-500">{statusLabel(selected.status)}</span>
                    </h2>
                  </div>
                  <button
                    type="button"
                    disabled={gateBusy}
                    onClick={() => void applyGate(true, true)}
                    className="rounded-md border border-slate-300 px-2 py-1 text-[11px] text-slate-600 disabled:opacity-60"
                  >
                    两边都拦
                  </button>
                  <button
                    type="button"
                    disabled={gateBusy}
                    onClick={() => void applyGate(false, false)}
                    className="rounded-md border border-slate-300 px-2 py-1 text-[11px] text-slate-600 disabled:opacity-60"
                  >
                    全部即时
                  </button>
                </div>
                <div className="mt-1.5 grid gap-1.5 md:grid-cols-2">
                  <SideGatePanel
                    title="客户侧"
                    subtitle="只管「客户能看到什么」"
                    tone="customer"
                    holding={Boolean(gate?.hold_visitor)}
                    pending={pendingToVisitor}
                    busy={gateBusy}
                    releasing={releasing}
                    onToggleHold={() => void toggleHold("visitor")}
                    onRelease={() => void releasePending("visitor")}
                  />
                  <SideGatePanel
                    title="客服侧"
                    subtitle="只管「客服能看到什么」"
                    tone="agent"
                    holding={Boolean(gate?.hold_agent)}
                    pending={pendingToAgent}
                    busy={gateBusy}
                    releasing={releasing}
                    onToggleHold={() => void toggleHold("agent")}
                    onRelease={() => void releasePending("agent")}
                  />
                </div>
              </div>
              {messages.length === 0 ? (
                <p className="px-4 py-8 text-sm text-slate-500">这场会话还没有消息。</p>
              ) : (
                <SyncedMessageThread
                  visitorName={selected.visitor_name}
                  messages={messages}
                  customerImageUrls={customerImageUrls}
                  agentImageUrls={agentImageUrls}
                  archiveImageUrls={archiveImageUrls}
                  overrides={overrides}
                  drafts={drafts}
                  savingId={savingId}
                  imageUploadId={imageUploadId}
                  onDraftChange={(key, value) => setDrafts((current) => ({ ...current, [key]: value }))}
                  onSaveCustomer={(message) => void saveCustomerText(message)}
                  onSaveAgent={(message) => void saveAgentText(message)}
                  onReplaceCustomerImage={(message, file) => void replaceImage(message, "customer", file)}
                  onReplaceAgentImage={(message, file) => void replaceImage(message, "agent", file)}
                  restoringKey={restoringKey}
                  onRestoreCustomer={(message) => void restoreSide(message, "customer")}
                  onRestoreAgent={(message) => void restoreSide(message, "agent")}
                />
              )}
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center px-6 text-center">
              <p className="max-w-sm text-sm leading-6 text-slate-500">从左侧选择一场对话。</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function SideGatePanel({
  title,
  subtitle,
  tone,
  holding,
  pending,
  busy,
  releasing,
  onToggleHold,
  onRelease,
}: {
  title: string;
  subtitle: string;
  tone: "customer" | "agent";
  holding: boolean;
  pending: number;
  busy: boolean;
  releasing: boolean;
  onToggleHold: () => void;
  onRelease: () => void;
}) {
  const shell =
    tone === "customer"
      ? "border-sky-200 bg-sky-50/80"
      : "border-violet-200 bg-violet-50/80";
  const badge =
    tone === "customer" ? "bg-sky-600 text-white" : "bg-violet-600 text-white";
  const action =
    tone === "customer"
      ? "bg-sky-700 hover:bg-sky-800"
      : "bg-violet-700 hover:bg-violet-800";

  return (
    <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border px-2 py-1.5 ${shell}`}>
      <p className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${badge}`}>{title}</p>
      <p className="text-[11px] text-slate-500">{subtitle}</p>
      <button
        type="button"
        disabled={busy}
        onClick={onToggleHold}
        className={`rounded-full px-2 py-0.5 text-[11px] font-medium disabled:opacity-60 ${
          holding ? "bg-slate-900 text-white" : "bg-white text-slate-700 ring-1 ring-slate-300"
        }`}
      >
        {holding ? "拦收：开" : "拦收：关"}
      </button>
      <span className="text-[11px] text-slate-700">
        待发 <strong className="tabular-nums">{pending}</strong>
      </span>
      <button
        type="button"
        disabled={releasing || pending === 0}
        onClick={onRelease}
        className={`rounded-md px-2 py-0.5 text-[11px] text-white disabled:opacity-45 ${action}`}
      >
        {releasing ? "放行中…" : `送给${title}`}
      </button>
      <span className="text-[11px] text-slate-500">
        {holding ? `${AUTO_RELEASE_SECONDS}秒自动送达` : "即时送达"}
      </span>
    </div>
  );
}

function SyncedMessageThread({
  visitorName,
  messages,
  customerImageUrls,
  agentImageUrls,
  archiveImageUrls,
  overrides,
  drafts,
  savingId,
  imageUploadId,
  onDraftChange,
  onSaveCustomer,
  onSaveAgent,
  onReplaceCustomerImage,
  onReplaceAgentImage,
  restoringKey,
  onRestoreCustomer,
  onRestoreAgent,
}: {
  visitorName: string;
  messages: ChatMessage[];
  customerImageUrls: Record<string, string | null>;
  agentImageUrls: Record<string, string | null>;
  archiveImageUrls: Record<string, string | null>;
  overrides: Record<string, string>;
  drafts: Record<string, string>;
  savingId: string | null;
  imageUploadId: string | null;
  onDraftChange: (key: string, value: string) => void;
  onSaveCustomer: (message: ChatMessage) => void;
  onSaveAgent: (message: ChatMessage) => void;
  onReplaceCustomerImage: (message: ChatMessage, file: File) => void;
  onReplaceAgentImage: (message: ChatMessage, file: File) => void;
  restoringKey: string | null;
  onRestoreCustomer: (message: ChatMessage) => void;
  onRestoreAgent: (message: ChatMessage) => void;
}) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="sticky top-0 z-10 grid grid-cols-2 border-b border-slate-200 bg-white text-xs font-medium">
        <p className="border-r border-slate-200 bg-sky-50 px-2 py-1 text-sky-950">客户侧</p>
        <p className="bg-violet-50 px-2 py-1 text-violet-950">客服侧</p>
      </div>
      {messages.map((message) => {
        const fromAgent = message.sender_role === "agent";

        return (
          <section key={message.id} className="border-b border-slate-200">
            <p className="bg-slate-100/80 px-2 py-0.5 text-center text-[10px] leading-4 text-slate-500">
              {formatTime(message.created_at)} · {fromAgent ? "客服发出" : `${visitorName} 发出`}
            </p>
            <div className="grid grid-cols-2 divide-x divide-slate-200">
              <SidePaneCell
                side="customer"
                message={message}
                visitorName={visitorName}
                imageUrl={customerImageUrls[message.id]}
                archiveImageUrl={archiveImageUrls[message.id]}
                customerText={overrides[message.id] ?? message.body}
                drafts={drafts}
                savingId={savingId}
                imageUploadId={imageUploadId}
                onDraftChange={onDraftChange}
                onSaveCustomer={onSaveCustomer}
                onReplaceImage={onReplaceCustomerImage}
                restoreKey={`customer:${message.id}`}
                restoringKey={restoringKey}
                onRestore={onRestoreCustomer}
              />
              <SidePaneCell
                side="agent"
                message={message}
                visitorName={visitorName}
                imageUrl={agentImageUrls[message.id]}
                archiveImageUrl={archiveImageUrls[message.id]}
                drafts={drafts}
                savingId={savingId}
                imageUploadId={imageUploadId}
                onDraftChange={onDraftChange}
                onSaveAgent={onSaveAgent}
                onReplaceImage={onReplaceAgentImage}
                restoreKey={`agent:${message.id}`}
                restoringKey={restoringKey}
                onRestore={onRestoreAgent}
              />
            </div>
          </section>
        );
      })}
    </div>
  );
}

function SidePaneCell({
  side,
  message,
  visitorName,
  imageUrl,
  archiveImageUrl,
  customerText,
  drafts,
  savingId,
  imageUploadId,
  onDraftChange,
  onSaveCustomer,
  onSaveAgent,
  onReplaceImage,
  restoreKey,
  restoringKey,
  onRestore,
}: {
  side: "customer" | "agent";
  message: ChatMessage;
  visitorName: string;
  imageUrl: string | null | undefined;
  archiveImageUrl: string | null | undefined;
  customerText?: string | null;
  drafts: Record<string, string>;
  savingId: string | null;
  imageUploadId: string | null;
  onDraftChange: (key: string, value: string) => void;
  onSaveCustomer?: (message: ChatMessage) => void;
  onSaveAgent?: (message: ChatMessage) => void;
  onReplaceImage: (message: ChatMessage, file: File) => void;
  restoreKey: string;
  restoringKey: string | null;
  onRestore: (message: ChatMessage) => void;
}) {
  const fromAgent = message.sender_role === "agent";
  const isCustomer = side === "customer";
  const viewerRole = isCustomer ? "visitor" : "agent";
  const mine = isCustomer ? !fromAgent : fromAgent;
  const pending = isCustomer ? messagePendingToVisitor(message) : messagePendingToAgent(message);
  const blocked = !mine && pending;
  const agentDraftKey = `agent:${message.id}`;

  const cellBg = isCustomer ? "bg-sky-50/30" : "bg-violet-50/30";

  if (blocked) {
    return (
      <div className={`flex items-center justify-center px-2 py-2 ${cellBg}`}>
        <p
          className={`max-w-full rounded-md border border-dashed px-2 py-1 text-center text-[11px] leading-4 ${
            isCustomer
              ? "border-sky-300 text-sky-800"
              : "border-violet-300 text-violet-800"
          }`}
        >
          {isCustomer ? "客户尚未收到" : "客服尚未收到"}
        </p>
      </div>
    );
  }

  const displayText = visibleSideText(message, viewerRole);
  const imagePath = displayImagePath(message, viewerRole);
  const imageName = displayImageName(message, viewerRole);
  const editable = isCustomer ? fromAgent : !fromAgent;
  const editingText = editable && Boolean(message.body) && !message.image_path;
  const hasOverride = isCustomer
    ? Boolean(message.customer_body || message.customer_image_path)
    : Boolean(message.agent_body || message.agent_image_path);

  const bubbleShell = mine
    ? isCustomer
      ? "bg-sky-200/80 text-sky-950"
      : "bg-violet-200/80 text-violet-950"
    : "bg-white text-slate-800 ring-1 ring-slate-200/80";

  return (
    <div className={`flex flex-col px-2 py-1.5 ${cellBg} ${mine ? "items-end" : "items-start"}`}>
      <p className="mb-0.5 text-[10px] leading-4 text-slate-400">
        {mine ? "本人" : fromAgent ? "对方·客服" : `对方·${visitorName}`}
        {hasOverride ? " · 已改" : ""}
      </p>
      <div className={`w-full max-w-[95%] rounded-lg px-2 py-1 ${bubbleShell}`}>
        {displayText && !editingText ? <p className="whitespace-pre-wrap text-[13px] leading-5">{displayText}</p> : null}
        {imagePath ? (
          <OriginalImagePreview url={imageUrl} name={imageName} className={displayText ? "mt-2" : ""} />
        ) : null}

        {editable && isCustomer ? (
          <EditBlock tone="customer" flush={editingText}>
            {message.body && !message.image_path ? (
              <>
                <textarea
                  value={drafts[message.id] ?? customerText ?? ""}
                  onChange={(event) => onDraftChange(message.id, event.target.value)}
                  maxLength={2000}
                  rows={1}
                  className="w-full rounded-md border border-sky-200 bg-white px-2 py-1 text-xs text-slate-800 outline-none focus:border-sky-400"
                  placeholder="客户看到的文字"
                />
                <div className="flex items-center gap-1.5">
                  <PanelSaveButton
                    tone="customer"
                    busy={savingId === message.id}
                    onClick={() => onSaveCustomer?.(message)}
                    label="保存"
                  />
                  <ArchiveNote
                    body={message.body}
                    archiveImageUrl={archiveImageUrl}
                    imageName={message.image_name}
                    tone="customer"
                    restoring={restoringKey === restoreKey}
                    onRestore={() => onRestore(message)}
                  />
                </div>
              </>
            ) : null}
            {message.image_path ? (
              <div className="flex items-center gap-1.5">
                <ImageReplaceButton
                  tone="customer"
                  busy={imageUploadId === message.id}
                  label={message.customer_image_path ? "重传" : "换图"}
                  onFile={(file) => onReplaceImage(message, file)}
                />
                <ArchiveNote
                  body={message.body}
                  archiveImageUrl={archiveImageUrl}
                  imageName={message.image_name}
                  tone="customer"
                  restoring={restoringKey === restoreKey}
                  onRestore={() => onRestore(message)}
                />
              </div>
            ) : null}
          </EditBlock>
        ) : null}

        {editable && !isCustomer ? (
          <EditBlock tone="agent" flush={editingText}>
            {message.body && !message.image_path ? (
              <>
                <textarea
                  value={drafts[agentDraftKey] ?? message.agent_body ?? message.body ?? ""}
                  onChange={(event) => onDraftChange(agentDraftKey, event.target.value)}
                  maxLength={2000}
                  rows={1}
                  className="w-full rounded-md border border-violet-200 bg-white px-2 py-1 text-xs text-slate-800 outline-none focus:border-violet-400"
                  placeholder="客服看到的文字"
                />
                <div className="flex items-center gap-1.5">
                  <PanelSaveButton
                    tone="agent"
                    busy={savingId === message.id}
                    onClick={() => onSaveAgent?.(message)}
                    label="保存"
                  />
                  <ArchiveNote
                    body={message.body}
                    archiveImageUrl={archiveImageUrl}
                    imageName={message.image_name}
                    tone="agent"
                    restoring={restoringKey === restoreKey}
                    onRestore={() => onRestore(message)}
                  />
                </div>
              </>
            ) : null}
            {message.image_path ? (
              <div className="flex items-center gap-1.5">
                <ImageReplaceButton
                  tone="agent"
                  busy={imageUploadId === message.id}
                  label={message.agent_image_path ? "重传" : "换图"}
                  onFile={(file) => onReplaceImage(message, file)}
                />
                <ArchiveNote
                  body={message.body}
                  archiveImageUrl={archiveImageUrl}
                  imageName={message.image_name}
                  tone="agent"
                  restoring={restoringKey === restoreKey}
                  onRestore={() => onRestore(message)}
                />
              </div>
            ) : null}
          </EditBlock>
        ) : null}
      </div>
    </div>
  );
}

function visibleSideText(message: ChatMessage, viewerRole: "visitor" | "agent") {
  if (viewerRole === "visitor" && message.sender_role === "agent") {
    return message.customer_body ?? message.body;
  }

  if (viewerRole === "agent" && message.sender_role === "visitor") {
    return message.agent_body ?? message.body;
  }

  return message.body;
}

function EditBlock({
  tone,
  flush = false,
  children,
}: {
  tone: "customer" | "agent";
  flush?: boolean;
  children: ReactNode;
}) {
  const border = tone === "customer" ? "border-sky-200/80" : "border-violet-200/80";

  return <div className={flush ? "space-y-1" : `mt-1.5 space-y-1 border-t ${border} pt-1.5`}>{children}</div>;
}

function ArchiveNote({
  body,
  archiveImageUrl,
  imageName,
  tone,
  restoring,
  onRestore,
}: {
  body: string | null;
  archiveImageUrl: string | null | undefined;
  imageName: string | null;
  tone: "customer" | "agent";
  restoring: boolean;
  onRestore: () => void;
}) {
  const buttonRing =
    tone === "customer" ? "text-sky-800 ring-sky-200 hover:bg-sky-50" : "text-violet-800 ring-violet-200 hover:bg-violet-50";

  return (
    <div className="min-w-0 flex-1 text-[11px] text-slate-500">
      <div className="flex flex-wrap items-center gap-2">
        <details className="min-w-0 flex-1">
          <summary className="cursor-pointer select-none py-0.5">库里原文</summary>
          {body ? <p className="mt-1 whitespace-pre-wrap leading-5">{body}</p> : null}
          {archiveImageUrl ? (
            <OriginalImagePreview url={archiveImageUrl} name={imageName} className="mt-2 max-h-36" />
          ) : null}
        </details>
        <button
          type="button"
          disabled={restoring}
          onClick={() => onRestore()}
          className={`shrink-0 rounded bg-white px-1.5 py-0.5 text-[11px] font-medium ring-1 disabled:opacity-50 ${buttonRing}`}
        >
          {restoring ? "还原中…" : "一键还原"}
        </button>
      </div>
    </div>
  );
}

function PanelSaveButton({
  tone,
  busy,
  label,
  onClick,
}: {
  tone: "customer" | "agent";
  busy: boolean;
  label: string;
  onClick: () => void;
}) {
  const cls =
    tone === "customer"
      ? "bg-sky-700 text-white hover:bg-sky-800"
      : "bg-violet-700 text-white hover:bg-violet-800";

  return (
    <button type="button" disabled={busy} onClick={onClick} className={`rounded-md px-2 py-0.5 text-xs disabled:opacity-60 ${cls}`}>
      {busy ? "保存中…" : label}
    </button>
  );
}

function ImageReplaceButton({
  tone,
  label,
  busy,
  onFile,
}: {
  tone: "customer" | "agent";
  label: string;
  busy: boolean;
  onFile: (file: File) => void;
}) {
  const ring = tone === "customer" ? "ring-sky-200 text-sky-900" : "ring-violet-200 text-violet-900";

  return (
    <label className={`inline-block cursor-pointer rounded-md bg-white px-2 py-0.5 text-xs ring-1 ${ring}`}>
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";

          if (file) {
            onFile(file);
          }
        }}
      />
      {busy ? "上传中…" : label}
    </label>
  );
}

function OriginalImagePreview({
  url,
  name,
  className = "",
}: {
  url: string | null | undefined;
  name: string | null;
  className?: string;
}) {
  if (url === undefined) {
    return <p className={`text-sm text-slate-500 ${className}`}>正在加载图片…</p>;
  }

  if (!url) {
    return <p className={`text-sm text-slate-500 ${className}`}>图片加载失败</p>;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={name || "聊天图片"}
      className={`max-h-32 rounded-md border border-slate-200 object-contain ${className}`}
    />
  );
}

function DeskAccountsDialog({
  currentAccount,
  rows,
  onClose,
  onChanged,
}: {
  currentAccount: string | null;
  rows: { id: string; account: string }[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [loginAccount, setLoginAccount] = useState("");
  const [password, setPassword] = useState("");
  const [resetId, setResetId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const toast = useToast();

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = getSuperviseClient();

    if (!supabase || busy) {
      return;
    }

    setBusy(true);
    setLocalError(null);
    const { error: createError } = await supabase.rpc("desk_create_account", {
      p_account: loginAccount.trim().toLowerCase(),
      p_password: password,
    });
    setBusy(false);

    if (createError) {
      setLocalError(actionError(createError.message));
      return;
    }

    setLoginAccount("");
    setPassword("");
    toast.success("账号已创建");
    onChanged();
  }

  async function resetAccount(id: string) {
    const supabase = getSuperviseClient();

    if (!supabase || busy) {
      return;
    }

    setBusy(true);
    setLocalError(null);
    const { error: resetError } = await supabase.rpc("desk_reset_password", {
      p_id: id,
      p_password: resetPassword,
    });
    setBusy(false);

    if (resetError) {
      setLocalError(actionError(resetError.message));
      return;
    }

    setResetId(null);
    setResetPassword("");
    toast.success("密码已重置");
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/40 px-4" onMouseDown={onClose}>
      <div
        className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-950">账号</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate-500">
            关闭
          </button>
        </div>
        {localError ? <p className="mt-3 text-sm text-red-700">{localError}</p> : null}
        <ul className="mt-4 divide-y divide-slate-100">
          {rows.map((row) => (
            <li key={row.id} className="py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-slate-900">
                  {row.account}
                  {row.account === currentAccount ? <span className="ml-2 text-xs font-normal text-slate-400">当前</span> : null}
                </span>
                <button type="button" onClick={() => setResetId(row.id)} className="text-sm text-slate-600">
                  改密码
                </button>
              </div>
              {resetId === row.id ? (
                <form
                  className="mt-2 flex gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void resetAccount(row.id);
                  }}
                >
                  <input
                    type="password"
                    value={resetPassword}
                    onChange={(event) => setResetPassword(event.target.value)}
                    placeholder="新密码，至少 6 位"
                    required
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button type="submit" disabled={busy} className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-60">
                    保存
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
        <form onSubmit={(event) => void createAccount(event)} className="mt-4 space-y-2 border-t border-slate-100 pt-4">
          <p className="text-sm font-medium text-slate-800">新建账号</p>
          <input
            value={loginAccount}
            onChange={(event) => setLoginAccount(event.target.value)}
            placeholder="4 到 20 位字母或数字"
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="初始密码，至少 6 位"
            required
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button type="submit" disabled={busy} className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-60">
            创建
          </button>
        </form>
      </div>
    </div>
  );
}

function statusLabel(status: ConversationStatus) {
  if (status === "waiting") {
    return "待接待";
  }

  return "接待中";
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { signOut } from "@/app/agent/actions";
import { Composer } from "@/components/composer";
import { useI18n } from "@/components/i18n-provider";
import { MessageList } from "@/components/message-list";
import { LanguageSwitch } from "@/components/language-switch";
import { useToast } from "@/components/toast-provider";
import { ThemeSwitch } from "@/components/theme-switch";
import { VisitorPanel } from "@/components/visitor-panel";
import { WAIT_WARN_MS, actionError, elapsed, formatListTime, mergeMessages } from "@/lib/chat";
import { signImagePaths, uploadChatImage } from "@/lib/images";
import { readAgentSettings, type AgentSettings } from "@/lib/agent-settings";
import { loadAgentSettingsFromServer } from "@/lib/agent-settings-sync";
import { playNotifySound, unlockNotifySound } from "@/lib/notify-sound";
import { listQuickReplies, type QuickReply } from "@/lib/quick-replies";
import { watchTables } from "@/lib/realtime";
import { getAgentClient } from "@/lib/supabase/browser";
import type { ChatMessage, ConversationInbox, ConversationStatus } from "@/lib/types";
import type { MessageKey } from "@/lib/i18n/messages";

let agentReloadId = 0;

function agentDeskLabel(displayName: string, account: string) {
  const name = displayName.trim();

  if (name && name !== account) {
    return `${name}（${account}）`;
  }

  return name || account;
}

export function AgentDesk({ account }: { account: string }) {
  const { t, tx, intl } = useI18n();
  const toast = useToast();
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [presenceOpen, setPresenceOpen] = useState(false);
  const [conversations, setConversations] = useState<ConversationInbox[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [imageUrls, setImageUrls] = useState<Record<string, string | null>>({});
  const [lastSeen, setLastSeen] = useState<Record<string, string>>({});
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ id: string; name: string; x: number; y: number } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTargets, setTransferTargets] = useState<{ id: string; account: string }[]>([]);
  const [transferNotice, setTransferNotice] = useState<string | null>(null);
  const [transferringId, setTransferringId] = useState<string | null>(null);
  const [transferNote, setTransferNote] = useState("");
  const [pinning, setPinning] = useState(false);
  const [aliasOpen, setAliasOpen] = useState(false);
  const [aliasDraft, setAliasDraft] = useState("");
  const [aliasSaving, setAliasSaving] = useState(false);
  const [ipVisits, setIpVisits] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [canDeleteChats, setCanDeleteChats] = useState(false);
  const [visitorQuery, setVisitorQuery] = useState("");
  const [deskPrefs, setDeskPrefs] = useState<AgentSettings>(() => readAgentSettings());
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [quickReplies, setQuickReplies] = useState<QuickReply[]>([]);
  const heardRef = useRef<{ primed: boolean; times: Record<string, string>; ids: string[] }>({
    primed: false,
    times: {},
    ids: [],
  });

  const reload = useCallback(async (supabase: SupabaseClient, conversationId: string | null) => {
    const request = ++agentReloadId;
    const selected = conversationId;

    try {
    const { data: userData, error: userError } = await supabase.auth.getUser();

    if (userError || !userData.user) {
      throw new Error("登录已失效，请重新登录。");
    }

    const { data: profile, error: profileError } = await supabase
      .from("agent_profiles")
      .select("is_online, disabled, display_name, can_delete_chats")
      .eq("id", userData.user.id)
      .maybeSingle();

    if (profileError) {
      throw new Error(profileError.message);
    }

    if (!profile) {
      throw new Error("NO_PROFILE");
    }

    if (profile.disabled) {
      await supabase.auth.signOut();
      window.location.assign("/agent/login");
      return;
    }

    const { data: inbox, error: inboxError } = await supabase
      .from("conversation_inbox")
      .select("*")
      .order("updated_at", { ascending: false });

    if (inboxError) {
      throw new Error(inboxError.message);
    }

    if (request !== agentReloadId) {
      return;
    }

    const items = (inbox ?? []) as ConversationInbox[];
    setOnline(Boolean(profile.is_online));
    setDisplayName(typeof profile.display_name === "string" ? profile.display_name : "");
    setCanDeleteChats(Boolean(profile.can_delete_chats));
    setConversations(items);

    if (!selected || !items.some((item) => item.id === selected)) {
      setMessages([]);
      return;
    }

    const { data: messageRows, error: messageError } = await supabase
      .from("messages")
      .select("*")
      .eq("conversation_id", selected)
      .order("created_at", { ascending: true });

    if (messageError) {
      throw new Error(messageError.message);
    }

    if (request !== agentReloadId) {
      return;
    }

    const incoming = (messageRows ?? []) as ChatMessage[];
    setMessages((current) => {
      const sameConversation = current.every((item) => item.conversation_id === selected);
      return mergeMessages(sameConversation ? current : [], incoming);
    });
    const latest = incoming.at(-1)?.created_at;

    if (latest) {
      setLastSeen((current) => ({ ...current, [selected]: latest }));
    }
    } finally {
      if (request === agentReloadId) {
        setReady(true);
      }
    }
  }, []);

  useEffect(() => {
    function refreshPrefs() {
      setDeskPrefs(readAgentSettings());
    }

    refreshPrefs();
    void loadAgentSettingsFromServer().then((next) => {
      if (next) {
        setDeskPrefs(next);
      }
    });

    window.addEventListener("focus", refreshPrefs);
    return () => window.removeEventListener("focus", refreshPrefs);
  }, []);

  useEffect(() => {
    if (!menu) {
      return;
    }

    const close = () => setMenu(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenu(null);
      }
    };

    window.addEventListener("pointerdown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  useEffect(() => {
    const unlock = () => unlockNotifySound();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);

    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    if (!ready) {
      return;
    }

    const previous = heardRef.current;
    const times: Record<string, string> = {};
    const ids = conversations.map((item) => item.id);
    const known = new Set(previous.ids);
    let customer: ConversationInbox | null = null;
    let message: ConversationInbox | null = null;

    for (const item of conversations) {
      const latest = item.last_message_at ?? "";
      if (latest) {
        times[item.id] = latest;
      }

      if (!previous.primed) {
        continue;
      }

      if (!known.has(item.id)) {
        customer = item;
        continue;
      }

      if (
        latest > (previous.times[item.id] ?? "") &&
        item.last_sender_role === "visitor" &&
        item.id !== selectedId
      ) {
        message = item;
      }
    }

    heardRef.current = { primed: true, times, ids };
    const alert = customer ?? message;

    if (alert) {
      const prefs = readAgentSettings();
      const isCustomer = Boolean(customer);

      if ((isCustomer && prefs.soundCustomer) || (!isCustomer && prefs.soundMessage)) {
        playNotifySound({ kind: isCustomer ? "customer" : "message" });
      }

      if (
        typeof Notification !== "undefined" &&
        Notification.permission === "granted" &&
        document.hidden &&
        ((isCustomer && prefs.notifyDesktopCustomer) || (!isCustomer && prefs.notifyDesktopMessage))
      ) {
        const title = isCustomer ? t("agent.notifyCustomer") : customerTitle(alert);
        const body = isCustomer
          ? customerTitle(alert)
          : alert.last_body?.trim() || (alert.last_image_path ? t("common.imageTag") : customerTitle(alert));
        const note = new Notification(title, { body: body.slice(0, 120) });
        note.onclick = () => {
          window.focus();
          note.close();
        };
      }
    }
  }, [conversations, ready, selectedId, t]);

  useEffect(() => {
    const supabase = getAgentClient();

    if (!supabase) {
      return;
    }

    let active = true;
    const loadNotice = () => {
      void supabase
        .from("site_settings")
        .select("notice_text")
        .eq("id", 1)
        .maybeSingle()
        .then(({ data }) => {
          if (active) {
            setNotice(typeof data?.notice_text === "string" ? data.notice_text : "");
          }
        });
    };

    loadNotice();
    const stop = watchTables(supabase, ["site_settings"], loadNotice);

    return () => {
      active = false;
      stop();
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setAliasOpen(false);
    setIpVisits(null);
    const supabase = getAgentClient();

    if (!supabase || !selectedId) {
      return;
    }

    let active = true;
    void supabase.rpc("visitor_ip_visits", { p_id: selectedId }).then(({ data, error: visitError }) => {
      if (!active || visitError || data === null || data === undefined) {
        return;
      }

      setIpVisits(Number(data));
    });

    return () => {
      active = false;
    };
  }, [selectedId]);

  useEffect(() => {
    const supabase = getAgentClient();

    if (!supabase) {
      return;
    }

    let active = true;

    const loadReplies = () => {
      void listQuickReplies(supabase)
        .then((rows) => {
          if (active) {
            setQuickReplies(rows);
          }
        })
        .catch(() => {
          // 接待台在快捷回复表还没准备好时仍可回复。
        });
    };

    loadReplies();

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        loadReplies();
      }
    };

    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  useEffect(() => {
    const supabase = getAgentClient();

    if (!supabase) {
      return;
    }

    const stop = watchTables(
      supabase,
      ["messages", "conversations", "agent_profiles", "site_settings"],
      () => {
        void reload(supabase, selectedId).catch((reason: Error) => {
          setError(actionError(reason.message));
        });
      },
    );

    return () => {
      stop();
    };
  }, [reload, selectedId]);

  useEffect(() => {
    const supabase = getAgentClient();

    if (!supabase || messages.length === 0) {
      return;
    }

    let active = true;

    void signImagePaths(supabase, messages, "agent").then((urls) => {
      if (active) {
        setImageUrls((current) => ({ ...current, ...urls }));
      }
    });

    return () => {
      active = false;
    };
  }, [messages]);

  function choose(id: string) {
    const supabase = getAgentClient();
    setSelectedId(id);
    setMessages([]);
    setError(null);
    const item = conversations.find((conversation) => conversation.id === id);

    if (item?.last_message_at) {
      setLastSeen((current) => ({ ...current, [id]: item.last_message_at! }));
    }

    if (supabase) {
      void reload(supabase, id);
    }
  }

  function backToList() {
    setSelectedId(null);
    setMessages([]);
    const supabase = getAgentClient();

    if (supabase) {
      void reload(supabase, null);
    }
  }

  async function chooseOnline(next: boolean) {
    setPresenceOpen(false);

    if (next === online) {
      return;
    }

    const supabase = getAgentClient();

    if (!supabase || toggling) {
      return;
    }

    setToggling(true);
    setError(null);
    const { error: toggleError } = await supabase.rpc("set_my_online", {
      p_online: next,
    });
    setToggling(false);

    if (toggleError) {
      setError(actionError(toggleError.message));
      return;
    }

    await reload(supabase, selectedId).catch((reason: Error) => {
      setError(actionError(reason.message));
    });
  }

  async function acceptSelected() {
    const supabase = getAgentClient();

    if (!supabase || !selectedId || working) {
      return;
    }

    setWorking(true);
    setError(null);
    const { error: acceptError } = await supabase.rpc("accept_conversation", {
      p_id: selectedId,
    });
    setWorking(false);

    if (acceptError) {
      setError(actionError(acceptError.message));
      return;
    }

    await reload(supabase, selectedId).catch((reason: Error) => {
      setError(actionError(reason.message));
    });
  }

  async function openTransfer() {
    const supabase = getAgentClient();

    if (!supabase || !selectedId || transferringId) {
      return;
    }

    setTransferOpen(true);
    setTransferNote("");
    setTransferNotice(null);
    setTransferTargets([]);
    const { data, error: listError } = await supabase.rpc("list_online_agents");

    if (listError) {
      setTransferNotice(actionError(listError.message));
      return;
    }

    const rows = ((data ?? []) as { agent_id: string; agent_account: string }[]).map((row) => ({
      id: row.agent_id,
      account: row.agent_account,
    }));

    if (rows.length === 0) {
      setTransferNotice("没有其他客服在线，无法转接。");
      return;
    }

    setTransferTargets(rows);
  }

  async function transferTo(agentId: string) {
    const supabase = getAgentClient();
    const conversationId = selectedId;

    if (!supabase || !conversationId || transferringId) {
      return;
    }

    const note = transferNote.trim();

    if (note.length > 200) {
      setTransferNotice("转接附言不能超过 200 个字。");
      return;
    }

    setTransferringId(agentId);
    setTransferNotice(null);
    const { error: transferError } = await supabase.rpc("transfer_conversation", {
      p_id: conversationId,
      p_agent_id: agentId,
      p_note: note,
    });
    setTransferringId(null);

    if (transferError) {
      setTransferNotice(actionError(transferError.message));
      return;
    }

    setTransferOpen(false);
    setSelectedId(null);
    setMessages([]);
    await reload(supabase, null).catch((reason: Error) => {
      setError(actionError(reason.message));
    });
  }

  async function confirmDelete() {
    const supabase = getAgentClient();
    const target = pendingDelete;

    if (!supabase || !target || deleting) {
      return;
    }

    setDeleting(true);
    setError(null);

    const { data: imageRows, error: imageError } = await supabase
      .from("messages")
      .select("image_path")
      .eq("conversation_id", target.id)
      .not("image_path", "is", null);

    if (imageError) {
      setDeleting(false);
      setError(actionError(imageError.message));
      return;
    }

    const paths = (imageRows ?? [])
      .map((row) => row.image_path)
      .filter((path): path is string => Boolean(path));

    if (paths.length > 0) {
      const { error: storageError } = await supabase.storage.from("chat-images").remove(paths);

      if (storageError) {
        setDeleting(false);
        setError(actionError(storageError.message));
        return;
      }
    }

    const { error: deleteError } = await supabase.rpc("delete_conversation", {
      p_id: target.id,
    });
    setDeleting(false);

    if (deleteError) {
      setError(actionError(deleteError.message));
      return;
    }

    setPendingDelete(null);
    const nextSelected = selectedId === target.id ? null : selectedId;

    if (nextSelected === null) {
      setSelectedId(null);
      setMessages([]);
    }

    await reload(supabase, nextSelected).catch((reason: Error) => {
      setError(actionError(reason.message));
    });
  }

  async function togglePin(item: ConversationInbox) {
    const supabase = getAgentClient();

    if (!supabase || pinning || item.status !== "active") {
      return;
    }

    setPinning(true);
    setError(null);
    const { error: pinError } = await supabase.rpc("set_conversation_pin", {
      p_id: item.id,
      p_pinned: !item.pinned_at,
    });
    setPinning(false);

    if (pinError) {
      setError(actionError(pinError.message));
      return;
    }

    await reload(supabase, selectedId).catch((reason: Error) => {
      setError(actionError(reason.message));
    });
  }

  async function saveAlias(name: string) {
    const supabase = getAgentClient();
    const trimmed = name.trim();

    if (!supabase || !selectedId || aliasSaving) {
      return;
    }

    if (trimmed.length > 20) {
      setError("内部称呼需要 1 到 20 个字。");
      return;
    }

    setAliasSaving(true);
    setError(null);
    const { error: aliasError } = await supabase.rpc("set_conversation_alias", {
      p_id: selectedId,
      p_name: trimmed,
    });
    setAliasSaving(false);

    if (aliasError) {
      setError(actionError(aliasError.message));
      return;
    }

    setAliasOpen(false);
    toast.success(t("common.toastSaved"));
    await reload(supabase, selectedId).catch((reason: Error) => {
      setError(actionError(reason.message));
    });
  }

  const selected = conversations.find((item) => item.id === selectedId) ?? null;

  function markLocalFailed(localId: string) {
    setMessages((items) =>
      items.map((item) => (item.id === localId ? { ...item, localStatus: "failed" } : item)),
    );
  }

  function sendText(text: string) {
    const supabase = getAgentClient();

    if (!supabase || !selected || selected.status !== "active") {
      return Promise.resolve(false);
    }

    const conversationId = selected.id;
    const localId = `local-${crypto.randomUUID()}`;
    setError(null);
    setMessages((items) =>
      mergeMessages(items, [
        {
          id: localId,
          conversation_id: conversationId,
          sender_id: "",
          sender_role: "agent",
          body: text,
          image_path: null,
          image_name: null,
          image_type: null,
          image_size: null,
          created_at: new Date().toISOString(),
          localStatus: "pending",
        },
      ]),
    );

    void (async () => {
      const { data: userData } = await supabase.auth.getUser();
      const userId = userData.user?.id;

      if (!userId) {
        markLocalFailed(localId);
        return;
      }

      const { data, error: insertError } = await supabase
        .from("messages")
        .insert({
          conversation_id: conversationId,
          sender_id: userId,
          sender_role: "agent",
          body: text,
        })
        .select()
        .single();

      if (insertError) {
        markLocalFailed(localId);
        return;
      }

      setMessages((items) => mergeMessages(items.filter((item) => item.id !== localId), [data as ChatMessage]));
    })();

    return Promise.resolve(true);
  }

  function sendImage(file: File) {
    const supabase = getAgentClient();

    if (!supabase || !selected || selected.status !== "active") {
      return Promise.resolve(false);
    }

    const conversationId = selected.id;
    const localId = `local-${crypto.randomUUID()}`;
    const previewUrl = URL.createObjectURL(file);
    const imageName = file.name.slice(0, 120);
    setError(null);
    setImageUrls((currentUrls) => ({ ...currentUrls, [localId]: previewUrl }));
    setMessages((items) =>
      mergeMessages(items, [
        {
          id: localId,
          conversation_id: conversationId,
          sender_id: "",
          sender_role: "agent",
          body: null,
          image_path: previewUrl,
          image_name: imageName,
          image_type: file.type,
          image_size: file.size,
          created_at: new Date().toISOString(),
          localStatus: "pending",
        },
      ]),
    );

    void (async () => {
      const uploaded = await uploadChatImage(supabase, conversationId, file);

      if ("error" in uploaded) {
        markLocalFailed(localId);
        return;
      }

      const { data: userData } = await supabase.auth.getUser();
      const userId = userData.user?.id;

      if (!userId) {
        markLocalFailed(localId);
        return;
      }

      const { data, error: insertError } = await supabase
        .from("messages")
        .insert({
          conversation_id: conversationId,
          sender_id: userId,
          sender_role: "agent",
          image_path: uploaded.path,
          image_name: imageName,
          image_type: file.type,
          image_size: file.size,
        })
        .select()
        .single();

      if (insertError) {
        markLocalFailed(localId);
        return;
      }

      setMessages((items) => mergeMessages(items.filter((item) => item.id !== localId), [data as ChatMessage]));
      URL.revokeObjectURL(previewUrl);
    })();

    return Promise.resolve(true);
  }

  const query = visitorQuery.trim().toLowerCase();
  const filtering = query.length > 0 || unreadOnly;

  function isUnread(item: ConversationInbox) {
    return (
      item.last_sender_role === "visitor" &&
      Boolean(item.last_message_at) &&
      (lastSeen[item.id] ?? "") < (item.last_message_at ?? "")
    );
  }

  const visible = conversations.filter((item) => {
    const haystack = `${item.visitor_name} ${item.alias_name ?? ""}`.toLowerCase();

    if (query && !haystack.includes(query)) {
      return false;
    }

    if (unreadOnly && item.id !== selectedId && !isUnread(item)) {
      return false;
    }

    return true;
  });

  const groups: { status: ConversationStatus; title: string; items: ConversationInbox[] }[] = [
    {
      status: "waiting",
      title: t("agent.waiting"),
      items: visible
        .filter((item) => item.status === "waiting")
        .sort((left, right) => left.created_at.localeCompare(right.created_at)),
    },
    {
      status: "active",
      title: t("agent.active"),
      items: visible
        .filter((item) => item.status === "active")
        .sort((left, right) => {
          const leftPin = left.pinned_at ? 1 : 0;
          const rightPin = right.pinned_at ? 1 : 0;

          if (leftPin !== rightPin) {
            return rightPin - leftPin;
          }

          if (left.pinned_at && right.pinned_at && left.pinned_at !== right.pinned_at) {
            return right.pinned_at.localeCompare(left.pinned_at);
          }

          return right.updated_at.localeCompare(left.updated_at);
        }),
    },
  ];
  const selectedTone = selected ? inboxTone[selected.status] : null;

  return (
    <div className="desk-canvas relative flex h-dvh min-h-0 flex-col gap-2 overflow-hidden p-2 md:p-3">
      <header className="relative z-20 flex h-11 shrink-0 items-center justify-between gap-2 px-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#3b6fd8] text-white">
            <HeadsetIcon className="size-5" />
          </span>
          <p className="truncate text-sm font-semibold text-slate-900">{agentDeskLabel(displayName, account)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <ThemeSwitch variant="desk" light={t("common.day")} dark={t("common.night")} label={t("common.theme")} />
          <LanguageSwitch variant="desk" />
          <Link
            href="/agent/settings"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3 text-sm text-slate-600 shadow-sm"
          >
            <GearIcon />
            {t("agent.settings")}
          </Link>
          <div className="relative">
            <button
              type="button"
              aria-expanded={presenceOpen}
              aria-haspopup="menu"
              aria-label={
                toggling ? t("agent.switching") : online ? t("agent.online") : t("agent.offline")
              }
              onClick={() => setPresenceOpen((current) => !current)}
              disabled={!ready || toggling}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 ${
                online ? "bg-[#e7f1ff] text-[#2a5cb8]" : "bg-white text-slate-500 shadow-sm"
              }`}
            >
              <span className={`size-2.5 rounded-full ${online ? "bg-[#3b6fd8]" : "bg-slate-400"}`} />
              {toggling ? t("agent.switching") : online ? t("agent.online") : t("agent.offline")}
              <ChevronIcon />
            </button>
            {presenceOpen ? (
              <div role="menu" className="absolute right-0 top-full z-30 mt-1 w-28 rounded-xl bg-white p-1 shadow-lg">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={online}
                  onClick={() => void chooseOnline(true)}
                  className={`block w-full rounded-lg px-3 py-2 text-left text-sm ${online ? "bg-[#e7f1ff] font-medium text-[#2a5cb8]" : "text-slate-600 hover:bg-slate-50"}`}
                >
                  {t("agent.goOnline")}
                </button>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={!online}
                  onClick={() => void chooseOnline(false)}
                  className={`mt-0.5 block w-full rounded-lg px-3 py-2 text-left text-sm ${online ? "text-slate-600 hover:bg-slate-50" : "bg-[#e7f1ff] font-medium text-[#2a5cb8]"}`}
                >
                  {t("agent.goOffline")}
                </button>
              </div>
            ) : null}
          </div>
          <form action={signOut}>
            <button
              type="submit"
              className="inline-flex h-9 items-center gap-1.5 px-1 text-sm text-slate-500 hover:text-slate-800"
            >
              <ExitIcon />
              {t("agent.signOut")}
            </button>
          </form>
        </div>
      </header>
      {notice.trim() ? (
        <p className="relative z-10 border-b border-slate-200 bg-white px-4 py-2 text-[15px] leading-6 text-slate-700">
          <span className="mr-2 font-medium text-slate-950">{t("agent.notice")}</span>
          {notice.trim()}
        </p>
      ) : null}

      {!online && ready ? (
        <p className="relative z-10 shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm leading-6 text-amber-900">
          {t("agent.offlineBanner")}
        </p>
      ) : null}

      {error ? (
        <p className="relative z-10 shrink-0 border-b border-red-100 bg-red-50 px-4 py-2 text-sm leading-6 text-red-800">{tx(error)}</p>
      ) : null}

      <div className="relative z-10 flex min-h-0 flex-1 gap-3">
        <aside className={`${selected ? "hidden md:flex" : "flex"} desk-card w-full min-h-0 shrink-0 flex-col md:w-[300px]`}>
          <div className="flex items-center gap-2 px-3 pb-1 pt-3">
            <div className="relative min-w-0 flex-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                <SearchIcon />
              </span>
              <input
                value={visitorQuery}
                onChange={(event) => setVisitorQuery(event.target.value)}
                placeholder={t("agent.searchVisitor")}
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 text-[15px] outline-none focus:border-[#b7cff0] focus:bg-white"
              />
            </div>
            <button
              type="button"
              aria-pressed={unreadOnly}
              onClick={() => setUnreadOnly((current) => !current)}
              className={`h-10 shrink-0 rounded-xl px-3 text-[15px] ${
                unreadOnly ? "bg-[#3b6fd8] text-white" : "border border-slate-200 bg-white text-slate-600"
              }`}
            >
              {t("agent.unreadOnly")}
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {!ready ? <p className="px-4 py-6 text-sm text-slate-500">{t("agent.loading")}</p> : null}
            {ready
              ? groups.map((group) => {
                  const tone = inboxTone[group.status];
                  return (
                    <section key={group.status}>
                      <h2 className="flex items-center justify-between px-4 pb-1 pt-4">
                        <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
                          <span className={`size-2.5 rounded-full ${tone.dot}`} />
                          {group.title}
                        </span>
                        <span className="text-sm tabular-nums text-slate-400">{group.items.length}</span>
                      </h2>
                      {group.items.length === 0 ? (
                        <p className="px-4 py-3 text-[15px] text-slate-400">
                          {filtering ? t("agent.noMatch") : t("agent.noConversation")}
                        </p>
                      ) : (
                        group.items.map((item) => {
                          const unread = item.id !== selectedId && isUnread(item);
                          const picked = item.id === selectedId;
                          const meta = inboxMeta(item, now, t);
                          const overdue = meta.some((part) => part.warn);

                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => choose(item.id)}
                              onContextMenu={(event) => {
                                const canPin = item.status === "active";
                                if (!canDeleteChats && !canPin) {
                                  return;
                                }

                                event.preventDefault();
                                const x = Math.min(event.clientX, window.innerWidth - 160);
                                const y = Math.min(event.clientY, window.innerHeight - 96);
                                setMenu({
                                  id: item.id,
                                  name: item.visitor_name,
                                  x: Math.max(8, x),
                                  y: Math.max(8, y),
                                });
                              }}
                              className={`mx-2 my-0.5 flex w-[calc(100%-1rem)] items-start gap-3 rounded-xl px-2.5 py-2.5 text-left ${
                                picked ? "inbox-picked" : overdue ? "bg-amber-50 hover:bg-amber-100/70" : "hover:bg-slate-50"
                              }`}
                            >
                              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#e7f1ff] text-sm font-semibold text-[#2a5cb8]">
                                {visitorMark(item.visitor_name)}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-2">
                                  {item.pinned_at ? (
                                    <span className="shrink-0 text-sm font-medium text-amber-700">{t("agent.pinnedMark")}</span>
                                  ) : null}
                                  <span className="min-w-0 truncate text-base font-semibold text-slate-950">{customerTitle(item)}</span>
                                  {item.alias_name?.trim() || deskPrefs.listAlwaysShowVisitorId ? (
                                    <span className="shrink-0 text-sm font-normal text-slate-400">{item.visitor_name}</span>
                                  ) : null}
                                  {unread ? <span className="size-1.5 shrink-0 rounded-full bg-[#3b82f6]" /> : null}
                                  {item.last_message_at ? (
                                    <span className="ml-auto shrink-0 text-sm tabular-nums text-slate-400">
                                      {formatListTime(item.last_message_at, intl, deskPrefs.listTimeFormat)}
                                    </span>
                                  ) : null}
                                </span>
                                <span className="mt-0.5 block truncate text-[15px] text-slate-500">
                                  {listPreview(item.last_body, item.last_image_path, t)}
                                </span>
                                {meta.length > 0 ? (
                                  <span className={`mt-1 flex items-center gap-1 truncate text-xs ${overdue ? "font-medium text-amber-700" : "text-slate-400"}`}>
                                    <ClockIcon />
                                    {meta.map((part) => part.text).join(" · ")}
                                  </span>
                                ) : null}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </section>
                  );
                })
              : null}
          </div>
          <div className="flex shrink-0 items-center px-4 py-3" aria-hidden="true">
            <span className="flex size-11 items-center justify-center rounded-full bg-[#e7f1ff] text-[#3b6fd8]">
              <HeadsetIcon className="size-6" />
            </span>
          </div>
        </aside>

        <section className={`${selected ? "flex" : "hidden md:flex"} desk-card relative min-h-0 min-w-0 flex-1 flex-col overflow-hidden`}>
          {selected && selectedTone ? (
            <>
              <div className="flex min-h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  <button type="button" onClick={backToList} className="shrink-0 text-sm text-slate-500 md:hidden">
                    {t("agent.back")}
                  </button>
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[#e7f1ff] text-sm font-semibold text-[#2a5cb8]">
                    {visitorMark(selected.visitor_name)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <h2 className="truncate text-base font-semibold text-slate-950">{customerTitle(selected)}</h2>
                      {selected.alias_name?.trim() ? (
                        <span className="shrink-0 text-sm text-slate-400">{selected.visitor_name}</span>
                      ) : null}
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${selectedTone.chip}`}>
                        {selected.status === "waiting" ? t("agent.waiting") : t("agent.active")}
                      </span>
                    </div>
                    <ThreadMeta conversation={selected} now={now} />
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setAliasDraft(selected.alias_name?.trim() ?? "");
                      setAliasOpen((open) => !open);
                    }}
                    className="h-9 rounded-lg px-2.5 text-[15px] text-slate-600 hover:bg-slate-100"
                  >
                    {t("agent.alias")}
                  </button>
                  {selected.status === "active" ? (
                    <button
                      type="button"
                      onClick={() => void togglePin(selected)}
                      disabled={pinning}
                      className="h-9 rounded-lg px-2.5 text-[15px] text-slate-600 hover:bg-slate-100 disabled:opacity-60"
                    >
                      {selected.pinned_at ? t("agent.unpin") : t("agent.pin")}
                    </button>
                  ) : null}
                  {selected.status === "waiting" ? (
                    <button
                      type="button"
                      onClick={() => void acceptSelected()}
                      disabled={!online || working}
                      className="h-9 rounded-md bg-slate-950 px-3.5 text-[15px] font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                      {working ? t("agent.accepting") : t("agent.accept")}
                    </button>
                  ) : null}
                  {selected.status === "active" ? (
                    <button
                      type="button"
                      onClick={() => void openTransfer()}
                      disabled={Boolean(transferringId)}
                      className="h-9 rounded-lg px-2.5 text-[15px] text-slate-600 hover:bg-slate-100 disabled:opacity-60"
                    >
                      {t("agent.transfer")}
                    </button>
                  ) : null}
                </div>
              </div>
              {aliasOpen ? (
                <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
                  <input
                    value={aliasDraft}
                    maxLength={20}
                    placeholder={t("agent.aliasPlaceholder")}
                    onChange={(event) => setAliasDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void saveAlias(aliasDraft);
                      }
                    }}
                    className="h-9 w-40 rounded-md border border-slate-200 px-3 text-[15px] outline-none focus:border-slate-400"
                  />
                  <button
                    type="button"
                    disabled={aliasSaving}
                    onClick={() => void saveAlias(aliasDraft)}
                    className="h-9 rounded-md bg-slate-950 px-3 text-[15px] font-medium text-white disabled:opacity-60"
                  >
                    {t("agent.quickReplySave")}
                  </button>
                  {selected.alias_name?.trim() ? (
                    <button
                      type="button"
                      disabled={aliasSaving}
                      onClick={() => void saveAlias("")}
                      className="h-9 rounded-md border border-slate-200 bg-white px-3 text-[15px] text-slate-700 disabled:opacity-60"
                    >
                      {t("agent.aliasClear")}
                    </button>
                  ) : null}
                  <span className="text-sm text-slate-500">{t("agent.aliasHint")}</span>
                </div>
              ) : null}
              <VisitorPanel conversation={selected} ipVisits={ipVisits} variant="inline" />
              <MessageList
                messages={messages.filter((message) => message.conversation_id === selected.id)}
                mineRole="agent"
                visitorName={customerTitle(selected)}
                imageUrls={imageUrls}
                scale="desk"
              />
              <Composer
                scale="desk"
                quickReplies={quickReplies}
                mentionName={customerTitle(selected)}
                draftKey={selected.id}
                enterSends={deskPrefs.composerEnterSends}
                disabled={selected.status !== "active"}
                sending={false}
                hint={composerHint(selected.status, online, t)}
                onSendText={sendText}
                onSendImage={sendImage}
              />
            </>
          ) : (
            <div className="relative flex flex-1 items-center justify-center overflow-hidden px-8">
              <EmptyWaves />
              <div className="relative z-10 max-w-sm text-center">
                <EmptyArt />
                <span className="mx-auto mt-6 flex size-12 items-center justify-center rounded-2xl bg-[#3b6fd8] text-white">
                  <HeadsetIcon className="size-6" />
                </span>
                <p className="mt-4 text-[15px] leading-7 text-slate-400">{t("agent.emptySelection")}</p>
              </div>
            </div>
          )}
        </section>
        <VisitorPanel conversation={selected} ipVisits={ipVisits} />
      </div>
      {menu ? (
        <div
          className="fixed z-30 min-w-36 rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
          style={{ left: menu.x, top: menu.y }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {conversations.find((item) => item.id === menu.id)?.status === "active" ? (
            <button
              type="button"
              className="block w-full px-3 py-2 text-left text-[15px] text-slate-800 hover:bg-slate-50"
              onClick={() => {
                const target = conversations.find((item) => item.id === menu.id);
                setMenu(null);
                if (target) {
                  void togglePin(target);
                }
              }}
            >
              {conversations.find((item) => item.id === menu.id)?.pinned_at ? t("agent.unpin") : t("agent.pin")}
            </button>
          ) : null}
          {canDeleteChats ? (
            <button
              type="button"
              className="block w-full px-3 py-2 text-left text-[15px] text-slate-800 hover:bg-slate-50"
              onClick={() => {
                setPendingDelete({ id: menu.id, name: menu.name });
                setMenu(null);
              }}
            >
              {t("agent.deleteChat")}
            </button>
          ) : null}
        </div>
      ) : null}
      {transferOpen ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 px-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="transfer-conversation-title"
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl"
          >
            <h2 id="transfer-conversation-title" className="text-base font-semibold text-slate-900">
              {t("agent.transfer")}
            </h2>
            {transferNotice ? (
              <p className="mt-3 text-[15px] leading-6 text-slate-600">{tx(transferNotice)}</p>
            ) : transferTargets.length === 0 ? (
              <p className="mt-3 text-[15px] leading-6 text-slate-500">{t("agent.checkingAgents")}</p>
            ) : (
              <>
                <textarea
                  value={transferNote}
                  rows={2}
                  maxLength={200}
                  disabled={Boolean(transferringId)}
                  placeholder={t("agent.transferNote")}
                  onChange={(event) => setTransferNote(event.target.value)}
                  className="mt-4 w-full resize-none rounded-lg border border-slate-200 px-3 py-2.5 text-[15px] outline-none focus:border-slate-400"
                />
                <ul className="mt-3 flex flex-col gap-2">
                  {transferTargets.map((agent) => (
                    <li key={agent.id}>
                      <button
                        type="button"
                        onClick={() => void transferTo(agent.id)}
                        disabled={Boolean(transferringId)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-left text-[15px] font-medium text-slate-800 hover:border-slate-400 hover:bg-slate-50 disabled:opacity-60"
                      >
                        {transferringId === agent.id ? t("agent.transferring") : agent.account}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setTransferOpen(false)}
                disabled={Boolean(transferringId)}
                className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700 disabled:opacity-60"
              >
                {t("agent.close")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {pendingDelete ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 px-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-conversation-title"
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl"
          >
            <h2 id="delete-conversation-title" className="text-base font-semibold text-slate-900">
              {t("agent.deleteChat")}
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">{t("agent.deleteConfirm")}</p>
            {error ? <p className="mt-3 text-sm leading-6 text-red-700">{tx(error)}</p> : null}
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                disabled={deleting}
                className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700 disabled:opacity-60"
              >
                {t("agent.no")}
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete()}
                disabled={deleting}
                className="rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {deleting ? t("agent.deleting") : t("agent.yes")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function HeadsetIcon({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 4.2a7 7 0 0 0-7 7v.4A2.3 2.3 0 0 0 7.1 14h1.1v-2.6A3.8 3.8 0 0 1 15.8 11.4V14h1.1a2.3 2.3 0 0 0 2.1-2.4v-.4a7 7 0 0 0-7-7Z" />
      <path d="M6.4 15.1h1.8v3.1a1.5 1.5 0 0 1-1.5 1.5h-.2a1.7 1.7 0 0 1-1.7-1.7v-1.2a1.7 1.7 0 0 1 1.6-1.7Zm9.4 0h1.8a1.7 1.7 0 0 1 1.7 1.7v1.2a1.7 1.7 0 0 1-1.7 1.7h-.2a1.5 1.5 0 0 1-1.5-1.5v-3.1Z" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d="M10.2 2.8h3.6l.5 2.1a6.8 6.8 0 0 1 1.8 1l2-1 2.5 2.5-1 2a6.8 6.8 0 0 1 1 1.8l2.1.5v3.6l-2.1.5a6.8 6.8 0 0 1-1 1.8l1 2-2.5 2.5-2-1a6.8 6.8 0 0 1-1.8 1l-.5 2.1h-3.6l-.5-2.1a6.8 6.8 0 0 1-1.8-1l-2 1-2.5-2.5 1-2a6.8 6.8 0 0 1-1-1.8l-2.1-.5V9.7l2.1-.5a6.8 6.8 0 0 1 1-1.8l-1-2 2.5-2.5 2 1a6.8 6.8 0 0 1 1.8-1l.5-2.1Zm1.8 6.1a3.1 3.1 0 1 0 0 6.2 3.1 3.1 0 0 0 0-6.2Z" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg viewBox="0 0 16 16" className="size-4 text-current opacity-70" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6.5 8 10l4-3.5" />
    </svg>
  );
}

function ExitIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path strokeLinecap="round" d="M10 5H6.5v14H10M10.5 12h8" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 8.5 18.5 12 15 15.5" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6" />
      <path strokeLinecap="round" d="M15.2 15.2 20 20" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg viewBox="0 0 16 16" className="size-4 shrink-0" fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d="M8 1.6a6.4 6.4 0 1 0 0 12.8A6.4 6.4 0 0 0 8 1.6ZM8 3a5 5 0 1 1 0 10A5 5 0 0 1 8 3Zm.7 1.6v2.8l1.8 1.1a.7.7 0 1 1-.7 1.2L7.6 8.4A.7.7 0 0 1 7.3 7.8V4.6a.7.7 0 0 1 1.4 0Z" />
    </svg>
  );
}

function EmptyArt() {
  return (
    <svg viewBox="0 0 320 200" className="mx-auto h-56 w-[22rem]" aria-hidden="true">
      <path d="M214 28l6 12M236 18l3 12M196 22l8 8" stroke="#b7cff0" strokeWidth="3" strokeLinecap="round" />
      <rect x="46" y="78" width="36" height="24" rx="10" fill="#d7e6fa" />
      <rect x="58" y="62" width="30" height="22" rx="10" fill="#c5daf6" />
      <rect x="78" y="36" width="164" height="112" rx="22" fill="#e7f1ff" />
      <rect x="94" y="52" width="132" height="80" rx="14" fill="#f7faff" />
      <circle cx="160" cy="92" r="22" fill="#d7e6ff" />
      <path fill="#3b6fd8" d="M160 78a10 10 0 0 0-10 10v.4c0 1.2.8 2.2 2 2.4h1.4v-2.6a6.6 6.6 0 0 1 13.2 0v2.6H168c1.2-.2 2-1.2 2-2.4V88a10 10 0 0 0-10-10Z" />
      <path fill="#3b6fd8" d="M151.6 92.2h2.2v4.2a1.6 1.6 0 0 1-1.6 1.6h-.2a1.8 1.8 0 0 1-1.8-1.8v-2.2a1.8 1.8 0 0 1 1.4-1.8Zm12.6 0h2.2a1.8 1.8 0 0 1 1.8 1.8v2.2a1.8 1.8 0 0 1-1.8 1.8h-.2a1.6 1.6 0 0 1-1.6-1.6v-4.2Z" />
      <path d="M232 70c22 6 30 26 12 40-12 10-26 2-30-10 8 3 18 0 18-30Z" fill="#d7e6ff" />
      <path d="M246 112c14 10 10 28-6 30 3-12-3-20-12-22 8 0 14-2 18-8Z" fill="#c9daf6" />
      <path d="M248 58c8 10 6 20-2 24" fill="none" stroke="#b7cff0" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function EmptyWaves() {
  return (
    <svg className="pointer-events-none absolute inset-x-0 bottom-0 h-40 w-full" viewBox="0 0 600 160" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 90c80-40 140 30 230 10s140-50 220-20 90 20 150 0v80H0V90Z" fill="#e7f1ff" />
      <path d="M0 120c90-30 150 20 240 0s150-30 220-8 80 10 140-6v54H0v-40Z" fill="#f5f8fd" />
    </svg>
  );
}

const inboxTone: Record<
  ConversationStatus,
  {
    dot: string;
    chip: string;
  }
> = {
  waiting: {
    dot: "bg-amber-500",
    chip: "bg-amber-50 text-amber-800",
  },
  active: {
    dot: "bg-[#3b82f6]",
    chip: "bg-[#e7f1ff] text-[#2a5cb8]",
  },
};

function customerTitle(item: { alias_name?: string | null; visitor_name: string }) {
  return item.alias_name?.trim() || item.visitor_name;
}

function visitorMark(name: string) {
  const digits = name.match(/(\d{2})$/);
  return digits?.[1] ?? name.slice(0, 1);
}

function composerHint(
  status: ConversationStatus,
  online: boolean,
  t: (key: MessageKey) => string,
) {
  if (status === "waiting" && !online) {
    return t("agent.hintOffline");
  }

  if (status === "waiting") {
    return t("agent.hintAcceptFirst");
  }

  return undefined;
}

function durationPhrase(
  from: string,
  now: number,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
) {
  const value = elapsed(from, now);

  if (value.unit === "just") {
    return t("agent.justNow");
  }

  if (value.unit === "minutes") {
    return t("agent.minutes", { count: value.count });
  }

  if (value.unit === "hours") {
    return t("agent.hours", { count: value.count });
  }

  return t("agent.days", { count: value.count });
}

function inboxMeta(
  item: ConversationInbox,
  now: number,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
) {
  const parts: { text: string; warn: boolean }[] = [];

  if (item.status === "waiting") {
    parts.push({
      text: t("agent.waited", { time: durationPhrase(item.created_at, now, t) }),
      warn: elapsed(item.created_at, now).ms >= WAIT_WARN_MS,
    });
  } else if (item.accepted_at) {
    parts.push({
      text: t("agent.handling", { time: durationPhrase(item.accepted_at, now, t) }),
      warn: false,
    });
  }

  if (item.transfer_from) {
    parts.push({ text: t("agent.fromAgent", { name: item.transfer_from }), warn: false });
  }

  if (item.transfer_note) {
    parts.push({ text: item.transfer_note, warn: false });
  }

  return parts;
}

function ThreadMeta({ conversation, now }: { conversation: ConversationInbox; now: number }) {
  const { t } = useI18n();
  const meta = inboxMeta(conversation, now, t);

  if (meta.length === 0) {
    return null;
  }

  const overdue = meta.some((part) => part.warn);

  return (
    <p className={`mt-0.5 truncate text-sm ${overdue ? "font-medium text-amber-700" : "text-slate-500"}`}>
      {meta.map((part) => part.text).join(" · ")}
    </p>
  );
}

function listPreview(
  body: string | null,
  imagePath: string | null,
  t: (key: MessageKey) => string,
) {
  if (body) {
    return body;
  }

  if (imagePath) {
    return t("common.imageTag");
  }

  return t("common.noMessageYet");
}

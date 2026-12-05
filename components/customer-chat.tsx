"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BrandMark } from "@/components/brand-mark";
import { Composer } from "@/components/composer";
import { useI18n } from "@/components/i18n-provider";
import { MessageList } from "@/components/message-list";
import { actionError, mergeMessages, visitorIdentityMissing } from "@/lib/chat";
import { signImagePaths, uploadChatImage } from "@/lib/images";
import { watchTables } from "@/lib/realtime";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { getVisitorClient } from "@/lib/supabase/visitor";
import type { ChatMessage, Conversation } from "@/lib/types";
import { collectClientVisitorInfo } from "@/lib/visitor-info";

const missingEnvMessage =
  "还没有配置 Supabase。请把项目 URL 和 anon key 填进 .env.local，保存后重新运行 npm run dev。";

let lineIpCache: Promise<string> | null = null;

function currentLineIp() {
  if (!lineIpCache) {
    lineIpCache = fetch("/api/visitor-context", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          return "";
        }

        const body = (await response.json()) as { ip?: string };
        return body.ip?.trim() ?? "";
      })
      .then((ip) => {
        if (!ip) {
          lineIpCache = null;
        }

        return ip;
      })
      .catch(() => {
        lineIpCache = null;
        return "";
      });
  }

  return lineIpCache;
}

async function freshVisitor(supabase: SupabaseClient) {
  await supabase.auth.signOut({ scope: "local" });
  const { data, error } = await supabase.auth.signInAnonymously();

  if (error || !data.user) {
    throw new Error(error?.message ?? "没有拿到访客身份。");
  }

  return data.user.id;
}

async function saveVisitorInfo(supabase: SupabaseClient, conversationId: string) {
  try {
    const clientInfo = collectClientVisitorInfo();
    const response = await fetch("/api/visitor-context", { cache: "no-store" });
    const network = response.ok
      ? ((await response.json()) as { ip?: string; region?: string })
      : {};
    const { error } = await supabase.rpc("save_visitor_info", {
      p_id: conversationId,
      p_info: {
        ...clientInfo,
        ip: network.ip ?? "",
        region: network.region ?? "",
      },
    });

    return !error;
  } catch {
    return false;
  }
}


export function CustomerChat() {
  const { locale, t, tx } = useI18n();
  const configured = Boolean(getSupabaseEnv());
  const [ready, setReady] = useState(false);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [imageUrls, setImageUrls] = useState<Record<string, string | null>>({});
  const [agentOnline, setAgentOnline] = useState(false);
  const [siteCopy, setSiteCopy] = useState<SiteCopy | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lineBlocked, setLineBlocked] = useState(false);
  const requestRef = useRef(0);
  const recordedRef = useRef<string | null>(null);

  const reload = useCallback(async (supabase: SupabaseClient) => {
    const request = ++requestRef.current;

    try {
    const { data: sessionData } = await supabase.auth.getSession();
    let userId = sessionData.session?.user.id;

    if (!userId) {
      userId = await freshVisitor(supabase);
    }

    const { data: available } = await supabase.rpc("agent_is_available");

    if (request !== requestRef.current) {
      return;
    }

    setAgentOnline(Boolean(available));

    const lineIp = await currentLineIp();
    const { data: blocked, error: blockedError } = await supabase.rpc("my_line_blocked", { p_ip: lineIp });

    if (request !== requestRef.current) {
      return;
    }

    if (!blockedError) {
      setLineBlocked(Boolean(blocked));
    }

    const { data: settings } = await supabase
      .from("site_settings")
      .select("page_title, welcome_text, page_title_hant, welcome_text_hant, page_title_en, welcome_text_en, offline_text")
      .eq("id", 1)
      .maybeSingle();

    if (request !== requestRef.current) {
      return;
    }

    if (settings) {
      setSiteCopy({
        titleHans: settings.page_title || "千米",
        titleHant: settings.page_title_hant ?? "",
        titleEn: settings.page_title_en ?? "",
        welcomeHans: settings.welcome_text ?? "",
        welcomeHant: settings.welcome_text_hant ?? "",
        welcomeEn: settings.welcome_text_en ?? "",
        offline: settings.offline_text ?? "",
      });
    }

    const { data: rows, error: listError } = await supabase
      .from("conversations")
      .select("*")
      .eq("visitor_id", userId)
      .order("created_at", { ascending: false })
      .limit(1);

    if (listError) {
      throw new Error(listError.message);
    }

    if (request !== requestRef.current) {
      return;
    }

    const latest = (rows?.[0] as Conversation | undefined) ?? null;
    setConversation(latest);

    if (!latest) {
      setMessages([]);
      return;
    }

    const { data: messageRows, error: messageError } = await supabase
      .from("messages")
      .select("*")
      .eq("conversation_id", latest.id)
      .order("created_at", { ascending: true });

    if (messageError) {
      throw new Error(messageError.message);
    }

    if (request !== requestRef.current) {
      return;
    }

    const incoming = (messageRows ?? []) as ChatMessage[];
    setMessages((current) => {
      const sameConversation = current.every((item) => item.conversation_id === latest.id);
      return mergeMessages(sameConversation ? current : [], incoming);
    });
    } finally {
      if (request === requestRef.current) {
        setReady(true);
      }
    }
  }, []);

  useEffect(() => {
    const supabase = getVisitorClient();

    if (!supabase) {
      return;
    }

    const stop = watchTables(supabase, ["messages", "conversations", "site_settings"], () => {
      void reload(supabase).catch((reason: Error) => {
        setError(actionError(reason.message));
      });
    });
    const timer = window.setInterval(() => {
      void supabase.rpc("agent_is_available").then(({ data }) => {
        setAgentOnline(Boolean(data));
      });
      void currentLineIp().then(async (ip) => {
        const { data, error: blockedError } = await supabase.rpc("my_line_blocked", { p_ip: ip });

        if (!blockedError) {
          setLineBlocked(Boolean(data));
        }
      });
    }, 15000);

    return () => {
      stop();
      window.clearInterval(timer);
    };
  }, [reload]);

  useEffect(() => {
    const supabase = getVisitorClient();

    if (!supabase || messages.length === 0) {
      return;
    }

    let active = true;

    void signImagePaths(supabase, messages, "visitor").then((urls) => {
      if (active) {
        setImageUrls((current) => ({ ...current, ...urls }));
      }
    });

    return () => {
      active = false;
    };
  }, [messages]);

  useEffect(() => {
    const current = conversation;

    if (!current || lineBlocked || recordedRef.current === current.id) {
      return;
    }

    recordedRef.current = current.id;
    const supabase = getVisitorClient();

    if (!supabase) {
      recordedRef.current = null;
      return;
    }

    void saveVisitorInfo(supabase, current.id).then((saved) => {
      if (!saved) {
        recordedRef.current = null;
      }
    });
  }, [conversation, lineBlocked]);

  async function createConversation() {
    const supabase = getVisitorClient();

    if (!supabase || creating) {
      return;
    }

    setCreating(true);
    setError(null);

    try {
      const lineIp = await currentLineIp();
      const visitorName = `访客${Math.floor(1000 + Math.random() * 9000)}`;
      let { error: createError } = await supabase.rpc("create_conversation", {
        p_name: visitorName,
        p_ip: lineIp,
      });

      if (createError && visitorIdentityMissing(createError.message)) {
        await freshVisitor(supabase);
        const retry = await supabase.rpc("create_conversation", {
          p_name: visitorName,
          p_ip: lineIp,
        });
        createError = retry.error;
      }

      if (createError) {
        if (createError.message.includes("IP_BANNED")) {
          setLineBlocked(true);
          setError(null);
          return;
        }

        setError(actionError(createError.message));
        return;
      }

      await reload(supabase);
    } catch (reason) {
      setError(actionError(reason instanceof Error ? reason.message : "创建会话没有成功。"));
    } finally {
      setCreating(false);
    }
  }

  function markLocalFailed(localId: string) {
    setMessages((items) =>
      items.map((item) => (item.id === localId ? { ...item, localStatus: "failed" } : item)),
    );
  }

  function sendText(text: string) {
    const supabase = getVisitorClient();
    const current = conversation;

    if (!supabase || !current) {
      return Promise.resolve(false);
    }

    const localId = `local-${crypto.randomUUID()}`;
    setError(null);
    setMessages((items) =>
      mergeMessages(items, [
        {
          id: localId,
          conversation_id: current.id,
          sender_id: "",
          sender_role: "visitor",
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
          conversation_id: current.id,
          sender_id: userId,
          sender_role: "visitor",
          body: text,
        })
        .select()
        .single();

      if (insertError) {
        markLocalFailed(localId);

        if (insertError.message.includes("IP_BANNED")) {
          setLineBlocked(true);
        }

        return;
      }

      setMessages((items) => mergeMessages(items.filter((item) => item.id !== localId), [data as ChatMessage]));
    })();

    return Promise.resolve(true);
  }

  function sendImage(file: File): Promise<boolean> {
    const supabase = getVisitorClient();
    const current = conversation;

    if (!supabase || !current) {
      return Promise.resolve(false);
    }

    const localId = `local-${crypto.randomUUID()}`;
    const previewUrl = URL.createObjectURL(file);
    const imageName = file.name.slice(0, 120);
    setError(null);
    setImageUrls((currentUrls) => ({ ...currentUrls, [localId]: previewUrl }));
    setMessages((items) =>
      mergeMessages(items, [
        {
          id: localId,
          conversation_id: current.id,
          sender_id: "",
          sender_role: "visitor",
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
      const uploaded = await uploadChatImage(supabase, current.id, file);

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
          conversation_id: current.id,
          sender_id: userId,
          sender_role: "visitor",
          image_path: uploaded.path,
          image_name: imageName,
          image_type: file.type,
          image_size: file.size,
        })
        .select()
        .single();

      if (insertError) {
        markLocalFailed(localId);

        if (insertError.message.includes("IP_BANNED")) {
          setLineBlocked(true);
        }

        return;
      }

      const saved = data as ChatMessage;
      setMessages((items) => mergeMessages(items.filter((item) => item.id !== localId), [saved]));
      URL.revokeObjectURL(previewUrl);
    })();

    return Promise.resolve(true);
  }

  if (!configured) {
    return <Notice>{tx(missingEnvMessage)}</Notice>;
  }

  if (!ready) {
    return <Notice>{t("customer.connecting")}</Notice>;
  }

  const showStartForm = !conversation || lineBlocked;
  const connectedName =
    !lineBlocked && conversation?.status === "active" ? conversation.agent_name?.trim() ?? "" : "";
  const configuredTitle = siteCopy ? localized(locale, siteCopy.titleHans, siteCopy.titleHant, siteCopy.titleEn) : "";
  const pageTitle = configuredTitle === "千米" ? "" : configuredTitle;
  const welcomeText = siteCopy ? localized(locale, siteCopy.welcomeHans, siteCopy.welcomeHant, siteCopy.welcomeEn) : "";
  const offlineText = !agentOnline ? siteCopy?.offline.trim() ?? "" : "";

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center gap-2.5 border-b border-slate-200 px-3 py-2">
        <BrandMark className="size-8 shrink-0" />
        <div className="min-w-0 flex-1">
          {connectedName ? (
            <h2 className="truncate text-sm font-semibold leading-5 tracking-tight text-slate-950">
              <span className="font-bold text-[#1a3d72]">{t("common.agent")}：</span>
              {connectedName}
            </h2>
          ) : pageTitle ? (
            <h2 className="truncate text-sm font-semibold leading-5 tracking-tight text-slate-950">{pageTitle}</h2>
          ) : null}
          {showStartForm ? (
            <p className="text-[11px] leading-4 text-slate-500">
              {agentOnline ? t("customer.online") : t("customer.offline")}
            </p>
          ) : null}
        </div>
        <span className={`shrink-0 rounded-md px-2 py-1 text-xs font-medium ${statusClass(conversation, showStartForm)}`}>
          {statusName(conversation, showStartForm, t)}
        </span>
      </div>

      {error ? (
        <p className="border-b border-red-100 bg-red-50 px-4 py-2 text-sm leading-6 text-red-800">{tx(error)}</p>
      ) : null}

      {lineBlocked ? (
        <p className="flex flex-1 items-center justify-center px-6 text-center text-[15px] leading-7 text-slate-600">
          {t("customer.banned")}
        </p>
      ) : !conversation || showStartForm ? (
        <form
          className="flex flex-1 flex-col justify-center gap-4 px-6 py-10"
          onSubmit={(event) => {
            event.preventDefault();
            void createConversation();
          }}
        >
          <div className="mx-auto w-full max-w-sm">
            {welcomeText.trim() ? (
              <p className="mb-6 text-center text-[15px] leading-7 text-slate-600">{welcomeText}</p>
            ) : null}
            {offlineText ? (
              <p className="mb-6 text-center text-[15px] leading-7 text-slate-600">{offlineText}</p>
            ) : null}
            <button
              type="submit"
              disabled={creating}
              className="h-11 w-full rounded-lg bg-slate-950 px-4 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {creating ? t("customer.creating") : t("customer.start")}
            </button>
          </div>
        </form>
      ) : (
        <>
          {offlineText ? (
            <p className="border-b border-slate-200 bg-slate-50 px-5 py-2 text-sm leading-6 text-slate-600">{offlineText}</p>
          ) : null}
          <MessageList
            messages={messages}
            mineRole="visitor"
            visitorName={conversation.visitor_name}
            agentName={conversation.agent_name}
            imageUrls={imageUrls}
          />
          <Composer
            disabled={false}
            sending={false}
            hint={conversation.status === "waiting" ? t("customer.hintWaiting") : undefined}
            onSendText={sendText}
            onSendImage={sendImage}
          />
        </>
      )}
    </section>
  );
}

type SiteCopy = {
  titleHans: string;
  titleHant: string;
  titleEn: string;
  welcomeHans: string;
  welcomeHant: string;
  welcomeEn: string;
  offline: string;
};

function localized(locale: string, hans: string, hant: string, en: string) {
  const chosen = locale === "en" ? en : locale === "zh-Hant" ? hant : hans;
  return chosen.trim() || hans;
}

function Notice({ children }: { children: string }) {
  return (
    <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
      {children}
    </p>
  );
}

function statusName(
  conversation: Conversation | null,
  showStartForm: boolean,
  t: (key: "customer.statusNew" | "customer.statusWaiting" | "customer.statusActive") => string,
) {
  if (!conversation || showStartForm) {
    return t("customer.statusNew");
  }

  if (conversation.status === "waiting") {
    return t("customer.statusWaiting");
  }

  return t("customer.statusActive");
}

function statusClass(conversation: Conversation | null, showStartForm: boolean) {
  if (!conversation || showStartForm) {
    return "bg-slate-100 text-slate-600";
  }

  if (conversation.status === "waiting") {
    return "bg-amber-100 text-amber-800";
  }

  return "bg-[#eaf3ff] text-[#3a6494]";
}

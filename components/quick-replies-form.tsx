"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import type { MessageKey } from "@/lib/i18n/messages";
import {
  QUICK_REPLY_MAX,
  createQuickReply,
  deleteQuickReply,
  listQuickReplies,
  updateQuickReply,
  validateQuickReply,
  type QuickReply,
} from "@/lib/quick-replies";
import { getAgentClient } from "@/lib/supabase/browser";
import { useToast } from "@/components/toast-provider";

function quickReplyError(message: string): MessageKey {
  if (message.includes("QUICK_REPLY_LIMIT")) {
    return "agent.quickReplyLimit";
  }

  if (message.includes("QUICK_REPLY_LENGTH") || message.includes("agent_quick_replies_body_length")) {
    return "agent.quickReplyLength";
  }

  if (message.includes("SESSION") || message.includes("JWT")) {
    return "error.session";
  }

  if (message.includes("agent_quick_replies") || message.includes("schema cache")) {
    return "agent.quickReplyMigration";
  }

  return "error.permission";
}

export function QuickRepliesSection() {
  const { t } = useI18n();
  const toast = useToast();
  const [items, setItems] = useState<QuickReply[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState("");
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getAgentClient();

    if (!supabase) {
      setError("missing");
      setReady(true);
      return;
    }

    let active = true;

    void listQuickReplies(supabase)
      .then((rows) => {
        if (!active) {
          return;
        }

        setItems(rows);
        setDrafts(Object.fromEntries(rows.map((item) => [item.id, item.body])));
      })
      .catch((reason: Error) => {
        if (active) {
          setError(reason.message);
        }
      })
      .finally(() => {
        if (active) {
          setReady(true);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  async function add() {
    const supabase = getAgentClient();
    const invalid = validateQuickReply(adding, items.length, "add");

    if (!supabase || invalid || pending) {
      if (invalid) {
        setError(invalid);
      }

      return;
    }

    setPending("add");
    setError(null);

    try {
      const sortOrder = items.reduce((max, item) => Math.max(max, item.sort_order), 0) + 1;
      const created = await createQuickReply(supabase, adding, sortOrder);
      setItems((current) => [...current, created]);
      setDrafts((current) => ({ ...current, [created.id]: created.body }));
      setAdding("");
      toast.success(t("common.toastSaved"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "QUICK_REPLY_LENGTH");
    } finally {
      setPending(null);
    }
  }

  async function save(id: string) {
    const supabase = getAgentClient();
    const invalid = validateQuickReply(drafts[id] ?? "", items.length, "edit");

    if (!supabase || invalid || pending) {
      if (invalid) {
        setError(invalid);
      }

      return;
    }

    setPending(id);
    setError(null);

    try {
      const saved = await updateQuickReply(supabase, id, drafts[id] ?? "");
      setItems((current) => current.map((item) => (item.id === id ? saved : item)));
      setDrafts((current) => ({ ...current, [id]: saved.body }));
      toast.success(t("common.toastSaved"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "QUICK_REPLY_LENGTH");
    } finally {
      setPending(null);
    }
  }

  async function remove(id: string) {
    const supabase = getAgentClient();

    if (!supabase || pending) {
      return;
    }

    setPending(id);
    setError(null);

    try {
      await deleteQuickReply(supabase, id);
      setItems((current) => current.filter((item) => item.id !== id));
      setDrafts((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      toast.success(t("common.toastSuccess"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "permission");
    } finally {
      setPending(null);
    }
  }

  const shownError = error === "missing" ? t("error.missingEnv") : error ? t(quickReplyError(error)) : null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 className="text-base font-semibold text-slate-900">{t("agent.quickReply")}</h2>
          <span className="text-xs font-medium text-emerald-700">{t("agent.quickReplySaveNow")}</span>
        </div>
        <span className="text-sm tabular-nums text-slate-500">
          {items.length}/{QUICK_REPLY_MAX}
        </span>
      </div>
      <p className="mt-1 text-[15px] leading-6 text-slate-500">{t("agent.quickReplyHint")}</p>
      {shownError ? <p className="mt-3 text-[15px] leading-6 text-red-700">{shownError}</p> : null}
      {!ready ? <p className="mt-4 text-[15px] text-slate-500">{t("agent.quickReplyLoading")}</p> : null}
      {ready && items.length === 0 ? (
        <p className="mt-4 text-[15px] text-slate-500">{t("agent.quickReplyEmpty")}</p>
      ) : null}
      <ul className="mt-4 flex flex-col gap-3">
        {items.map((item) => {
          const dirty = (drafts[item.id] ?? "") !== item.body;
          const busy = pending === item.id;

          return (
            <li key={item.id} className="flex items-start gap-2">
              <textarea
                value={drafts[item.id] ?? ""}
                rows={2}
                maxLength={200}
                disabled={busy}
                onChange={(event) => {
                  setError(null);
                  setDrafts((current) => ({ ...current, [item.id]: event.target.value }));
                }}
                className="min-h-11 min-w-0 flex-1 resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-[15px] outline-none focus:border-slate-400 focus:bg-white disabled:bg-slate-100"
              />
              {dirty ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void save(item.id)}
                  className="h-10 shrink-0 rounded-md bg-slate-950 px-3 text-[15px] font-medium text-white disabled:opacity-60"
                >
                  {t("agent.quickReplySave")}
                </button>
              ) : null}
              <button
                type="button"
                disabled={busy}
                onClick={() => void remove(item.id)}
                className="h-10 shrink-0 rounded-md border border-slate-200 bg-white px-3 text-[15px] text-slate-700 disabled:opacity-60"
              >
                {t("agent.quickReplyDelete")}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex items-start gap-2">
        <textarea
          value={adding}
          rows={2}
          maxLength={200}
          disabled={!ready || pending === "add" || items.length >= QUICK_REPLY_MAX}
          placeholder={t("agent.quickReplyPlaceholder")}
          onChange={(event) => {
            setError(null);
            setAdding(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              void add();
            }
          }}
          className="min-h-11 min-w-0 flex-1 resize-none rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[15px] outline-none focus:border-slate-400 disabled:bg-slate-100"
        />
        <button
          type="button"
          disabled={!ready || pending === "add" || adding.trim().length === 0 || items.length >= QUICK_REPLY_MAX}
          onClick={() => void add()}
          className="h-10 shrink-0 rounded-md bg-slate-950 px-3 text-[15px] font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {t("agent.quickReplyAdd")}
        </button>
      </div>
    </section>
  );
}

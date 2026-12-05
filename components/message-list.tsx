"use client";

import { useCallback, useEffect, useRef } from "react";
import { useI18n } from "@/components/i18n-provider";
import { formatTime } from "@/lib/chat";
import { displayImagePath } from "@/lib/message-overrides";
import type { ChatMessage, SenderRole } from "@/lib/types";

export function MessageList({
  messages,
  mineRole,
  visitorName,
  agentName,
  imageUrls,
  scale = "default",
}: {
  messages: ChatMessage[];
  mineRole: SenderRole;
  visitorName: string;
  agentName?: string | null;
  imageUrls: Record<string, string | null>;
  scale?: "default" | "desk";
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const lastMessageIdRef = useRef<string | null>(null);
  const { t, intl } = useI18n();

  const scrollToBottom = useCallback((force = false) => {
    const root = rootRef.current;
    if (!root) {
      return;
    }

    if (!force && !stickToBottomRef.current) {
      return;
    }

    root.scrollTop = root.scrollHeight;
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) {
      return;
    }

    const onScroll = () => {
      stickToBottomRef.current = root.scrollHeight - root.scrollTop - root.clientHeight < 120;
    };

    onScroll();
    root.addEventListener("scroll", onScroll, { passive: true });
    return () => root.removeEventListener("scroll", onScroll);
  }, [messages.length]);

  useEffect(() => {
    const lastId = messages.at(-1)?.id ?? null;
    const tailChanged = lastId !== lastMessageIdRef.current;
    lastMessageIdRef.current = lastId;

    if (tailChanged) {
      stickToBottomRef.current = true;
    }

    scrollToBottom(tailChanged);
    const frame = requestAnimationFrame(() => scrollToBottom(tailChanged));
    return () => cancelAnimationFrame(frame);
  }, [messages, scrollToBottom]);

  useEffect(() => {
    scrollToBottom();
    const frame = requestAnimationFrame(() => scrollToBottom());
  }, [imageUrls, scrollToBottom]);

  useEffect(() => {
    function onVisible() {
      if (document.visibilityState !== "visible") {
        return;
      }

      stickToBottomRef.current = true;
      scrollToBottom(true);
      requestAnimationFrame(() => scrollToBottom(true));
    }

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [scrollToBottom]);

  const onImageReady = useCallback(() => {
    scrollToBottom();
    requestAnimationFrame(() => scrollToBottom());
  }, [scrollToBottom]);

  if (messages.length === 0) {
    return (
      <div className="thread-stage flex min-h-0 flex-1 items-center justify-center px-6 text-center">
        <p className={`max-w-xs text-slate-500 ${scale === "desk" ? "text-base leading-7" : "text-sm leading-6"}`}>{t("common.emptyThread")}</p>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className={`thread-stage flex min-h-0 flex-1 flex-col overflow-y-auto ${scale === "desk" ? "gap-3 px-6 py-5" : "gap-3 px-4 py-4"}`}
    >
      {messages.map((message) => {
        const mine = message.sender_role === mineRole;
        const label = message.sender_role === "agent" ? agentName?.trim() || t("common.agent") : visitorName;
        const text = visibleText(message, mineRole);
        const time = formatTime(message.created_at, intl);
        const imagePath = displayImagePath(message, mineRole);
        const imageOnly = Boolean(imagePath) && !text;

        return (
          <article key={message.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
            <p className={`mb-1 text-xs text-slate-400 ${mine ? "pr-1" : "pl-1"}`}>
              {scale === "desk" ? time : `${mine ? t("common.me") : label} · ${time}`}
            </p>
            <div
              className={`max-w-[72%] overflow-hidden text-[15px] leading-6 ${
                imageOnly ? "rounded-[14px]" : `rounded-[18px] px-3.5 py-2 ${mine ? "bubble-mine" : "bubble-other"}`
              }`}
            >
              {text ? <p className="whitespace-pre-wrap break-words">{text}</p> : null}
              {imagePath ? (
                <ImageBubble
                  url={imageUrls[message.id]}
                  name={message.image_name}
                  mine={mine}
                  flush={imageOnly}
                  onReady={onImageReady}
                />
              ) : null}
            </div>
            {message.localStatus === "failed" ? (
              <p className={`mt-1 text-xs text-red-600 ${mine ? "pr-1" : "pl-1"}`}>{t("common.sendFailed")}</p>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}

function visibleText(message: ChatMessage, mineRole: SenderRole) {
  if (mineRole === "visitor" && message.sender_role === "agent" && message.customer_body) {
    return message.customer_body;
  }

  if (mineRole === "agent" && message.sender_role === "visitor" && message.agent_body) {
    return message.agent_body;
  }

  return message.body;
}

function ImageBubble({
  url,
  name,
  mine,
  flush,
  onReady,
}: {
  url: string | null | undefined;
  name: string | null;
  mine: boolean;
  flush: boolean;
  onReady?: () => void;
}) {
  const { t } = useI18n();
  if (url === undefined) {
    return <p className={mine ? "text-slate-600" : "text-slate-500"}>{t("common.imageLoading")}</p>;
  }

  if (!url) {
    return <p className={mine ? "text-slate-600" : "text-red-700"}>{t("common.imageFailed")}</p>;
  }

  return (
    <a href={url} target="_blank" rel="noreferrer" className={flush ? "block" : "mt-2 block"}>
      {/* Signed URLs change per project, so this cannot use next/image remote patterns. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={name || t("common.imageAlt")}
        onLoad={onReady}
        onError={onReady}
        className={flush ? "block max-h-64 max-w-full" : "-mx-3.5 -mb-2 mt-0 block max-h-64 w-[calc(100%+1.75rem)] max-w-none"}
      />
    </a>
  );
}

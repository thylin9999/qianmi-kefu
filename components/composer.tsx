"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/components/i18n-provider";
import { MAX_TEXT_LENGTH, validateImage } from "@/lib/chat";
import type { QuickReply } from "@/lib/quick-replies";

export function Composer({
  disabled,
  hint,
  sending,
  scale = "default",
  quickReplies,
  mentionName,
  draftKey,
  enterSends = true,
  onSendText,
  onSendImage,
}: {
  disabled: boolean;
  hint?: string;
  sending: boolean;
  scale?: "default" | "desk";
  quickReplies?: QuickReply[];
  mentionName?: string;
  draftKey?: string;
  enterSends?: boolean;
  onSendText: (text: string) => Promise<boolean>;
  onSendImage: (file: File) => Promise<boolean>;
}) {
  const [text, setText] = useState("");
  const [pendingImage, setPendingImage] = useState<{ file: File; url: string } | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [forcedOpen, setForcedOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);
  const { t, tx } = useI18n();
  const slash = text.match(/^\/(\S*)$/);
  const slashQuery = slash ? slash[1] : null;
  const menuVisible = Boolean(quickReplies) && !disabled && (forcedOpen || (slashQuery !== null && !dismissed));
  const filtered = useMemo(() => {
    const replies = quickReplies ?? [];
    const query = (slashQuery ?? "").toLowerCase();

    if (!query) {
      return replies;
    }

    return replies.filter((item) => item.body.toLowerCase().includes(query));
  }, [quickReplies, slashQuery]);
  const activeIndex = filtered.length === 0 ? 0 : Math.min(active, filtered.length - 1);

  useEffect(() => {
    if (!draftKey) {
      return;
    }

    setText(window.localStorage.getItem(draftStorageKey(draftKey)) ?? "");
    setPendingImage((current) => {
      if (current) {
        URL.revokeObjectURL(current.url);
      }

      return null;
    });
    setDismissed(true);
    setForcedOpen(false);
  }, [draftKey]);

  function remember(next: string) {
    setText(next);

    if (!draftKey) {
      return;
    }

    if (next) {
      window.localStorage.setItem(draftStorageKey(draftKey), next);
      return;
    }

    window.localStorage.removeItem(draftStorageKey(draftKey));
  }

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>("[data-active='true']")?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, menuVisible, filtered.length]);

  function applyReply(body: string) {
    const filled = mentionName ? body.split("{称呼}").join(mentionName) : body;
    const current = textRef.current?.value ?? text;
    remember(/^\/\S*$/.test(current) || current.trim().length === 0 ? filled : current.endsWith("\n") ? `${current}${filled}` : `${current}\n${filled}`);
    setForcedOpen(false);
    setDismissed(true);
    setLocalError(null);
    requestAnimationFrame(() => textRef.current?.focus());
  }

  function toggleMenu() {
    if (menuVisible) {
      setForcedOpen(false);
      setDismissed(true);
      return;
    }

    setForcedOpen(true);
    setDismissed(false);
    setActive(0);
    textRef.current?.focus();
  }

  function stageImage(file: File) {
    const invalid = validateImage(file);

    if (invalid) {
      setLocalError(invalid);
      return;
    }

    const url = URL.createObjectURL(file);
    setPendingImage((current) => {
      if (current) {
        URL.revokeObjectURL(current.url);
      }

      return { file, url };
    });
    setLocalError(null);
  }

  function clearPendingImage() {
    setPendingImage((current) => {
      if (current) {
        URL.revokeObjectURL(current.url);
      }

      return null;
    });
  }

  useEffect(() => {
    return () => {
      setPendingImage((current) => {
        if (current) {
          URL.revokeObjectURL(current.url);
        }

        return null;
      });
    };
  }, []);

  async function submit() {
    const trimmed = text.trim();
    const image = pendingImage;

    if ((!trimmed && !image) || disabled || sending || busyRef.current) {
      return;
    }

    if (trimmed.length > MAX_TEXT_LENGTH) {
      setLocalError("TOO_LONG");
      return;
    }

    busyRef.current = true;
    setLocalError(null);

    try {
      if (image) {
        const sentImage = await onSendImage(image.file);

        if (!sentImage) {
          return;
        }

        clearPendingImage();
      }

      if (!trimmed) {
        return;
      }

      const sent = await onSendText(trimmed);

      if (sent) {
        remember("");
        setForcedOpen(false);
        setDismissed(false);
      }
    } finally {
      busyRef.current = false;
    }
  }

  return (
    <div className="border-t border-slate-200 bg-white px-4 py-3 shadow-[0_-6px_16px_rgba(15,23,42,0.04)]">
      {hint ? <p className={`mb-2 leading-6 text-slate-600 ${scale === "desk" ? "text-[15px]" : "text-sm"}`}>{hint}</p> : null}
      {localError ? (
        <p className="mb-2 text-sm leading-6 text-red-700">
          {localError === "TOO_LONG" ? t("common.tooLong", { max: MAX_TEXT_LENGTH }) : tx(localError)}
        </p>
      ) : null}
      {menuVisible ? (
        <div
          ref={listRef}
          role="listbox"
          aria-label={t("agent.quickReply")}
          className="mb-2 max-h-52 overflow-y-auto rounded-lg border border-slate-200 bg-white"
        >
          {filtered.length === 0 ? (
            <p className="px-3 py-2.5 text-[15px] text-slate-500">
              {quickReplies && quickReplies.length > 0 ? t("agent.quickReplyNoMatch") : t("agent.quickReplyEmpty")}
              {quickReplies && quickReplies.length === 0 ? (
                <>
                  {" "}
                  <Link href="/agent/settings" className="text-slate-950 underline">
                    {t("agent.quickReplyGoSettings")}
                  </Link>
                </>
              ) : null}
            </p>
          ) : (
            filtered.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                data-active={index === activeIndex ? "true" : "false"}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => applyReply(item.body)}
                className={`block w-full px-3 py-2.5 text-left text-[15px] leading-6 text-slate-900 ${index === activeIndex ? "bg-slate-100" : "hover:bg-slate-50"}`}
              >
                <span className="line-clamp-2">{item.body}</span>
              </button>
            ))
          )}
        </div>
      ) : null}
      <div className={`rounded-xl border border-slate-200 bg-slate-50 focus-within:border-slate-400 focus-within:bg-white ${disabled || sending ? "bg-slate-100" : ""}`}>
        <textarea
          ref={textRef}
          value={text}
          disabled={disabled || sending}
          rows={2}
          maxLength={MAX_TEXT_LENGTH}
          placeholder={disabled ? t("common.cannotSend") : quickReplies ? t("agent.placeholderSlash") : t("common.placeholder")}
          onPaste={(event) => {
            if (disabled || sending) {
              return;
            }

            const file = imageFromClipboard(event.clipboardData);

            if (!file) {
              return;
            }

            event.preventDefault();
            stageImage(file);
          }}
          onChange={(event) => {
            remember(event.target.value);
            setDismissed(false);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.key === "Process") {
              return;
            }

            if (menuVisible && filtered.length > 0) {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActive((activeIndex + 1) % filtered.length);
                return;
              }

              if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((activeIndex - 1 + filtered.length) % filtered.length);
                return;
              }

              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                const chosen = filtered[activeIndex];

                if (chosen) {
                  applyReply(chosen.body);
                }

                return;
              }

              if (event.key === "Escape") {
                event.preventDefault();
                setForcedOpen(false);
                setDismissed(true);
                return;
              }
            }

            if (event.key === "Escape" && menuVisible) {
              event.preventDefault();
              setForcedOpen(false);
              setDismissed(true);
              return;
            }

            if (enterSends) {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void submit();
              }
            } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void submit();
            }
          }}
          className={`block w-full resize-none bg-transparent px-3.5 pt-3 pb-1 outline-none disabled:cursor-not-allowed ${scale === "desk" ? "text-base" : "text-sm"}`}
        />
        {pendingImage ? (
          <div className="px-3 pb-1">
            <div className="relative inline-block">
              <img src={pendingImage.url} alt={t("common.imageAlt")} className="h-16 max-w-40 rounded-lg object-cover" />
              <button
                type="button"
                onClick={clearPendingImage}
                aria-label={t("common.removeImage")}
                className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-slate-800 text-xs leading-none text-white"
              >
                ×
              </button>
            </div>
          </div>
        ) : null}
        <div className="flex items-center justify-between gap-2 px-2 pb-2">
          <div className="flex items-center gap-1">
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";

            if (!file || disabled || sending) {
              return;
            }

            const invalid = validateImage(file);

            if (invalid) {
              setLocalError(invalid);
              return;
            }

            stageImage(file);
          }}
        />
        {quickReplies ? (
          <button
            type="button"
            disabled={disabled || sending}
            aria-expanded={menuVisible}
            onClick={toggleMenu}
            className={`h-9 rounded-lg px-2.5 text-slate-600 hover:bg-white disabled:cursor-not-allowed disabled:text-slate-400 ${scale === "desk" ? "text-[15px]" : "text-sm"}`}
          >
            {t("agent.quickReplyShort")}
          </button>
        ) : null}
        <button
          type="button"
          disabled={disabled || sending}
          aria-label={t("common.image")}
          onClick={() => fileRef.current?.click()}
          className="inline-flex size-9 items-center justify-center rounded-lg text-slate-600 hover:bg-white disabled:cursor-not-allowed disabled:text-slate-400"
        >
          <ImageIcon className={scale === "desk" ? "size-6" : "size-5"} />
        </button>
          </div>
          <button
            type="button"
            disabled={disabled || sending || (text.trim().length === 0 && !pendingImage)}
            onClick={() => void submit()}
            className={`h-9 rounded-lg bg-slate-950 px-4 font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 ${scale === "desk" ? "text-[15px]" : "text-sm"}`}
          >
            {sending ? t("common.sending") : t("common.send")}
          </button>
        </div>
      </div>
    </div>
  );
}

function ImageIcon({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.3" fill="currentColor" stroke="none" />
      <path d="M4.2 16.2 8.4 12.8l2.6 2.1 3.1-2.5 5.4 4.2" strokeLinejoin="round" />
    </svg>
  );
}

function imageFromClipboard(data: DataTransfer) {
  const file = Array.from(data.files).find((item) => item.type.startsWith("image/"));

  if (file) {
    return file;
  }

  const item = Array.from(data.items).find((entry) => entry.type.startsWith("image/"));
  return item?.getAsFile() ?? null;
}

function draftStorageKey(id: string) {
  return `kefu-draft:${id}`;
}

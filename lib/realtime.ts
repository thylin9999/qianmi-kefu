import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

export function watchTables(
  supabase: SupabaseClient,
  tables: string[],
  onChange: () => void,
): () => void {
  let stopped = false;
  let generation = 0;
  let channel: RealtimeChannel | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  const connect = () => {
    if (stopped) {
      return;
    }

    const current = ++generation;

    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = undefined;
    }

    if (channel) {
      const previous = channel;
      channel = null;
      void supabase.removeChannel(previous);
    }

    let next = supabase.channel(`watch-${current}-${crypto.randomUUID()}`);

    for (const table of tables) {
      next = next.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        () => {
          if (!stopped && current === generation) {
            onChange();
          }
        },
      );
    }

    queueMicrotask(() => {
      if (!stopped && current === generation) {
        onChange();
      }
    });

    channel = next.subscribe((status) => {
      if (stopped || current !== generation) {
        return;
      }

      if (status === "SUBSCRIBED") {
        onChange();
        return;
      }

      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        retryTimer = setTimeout(() => {
          if (!stopped && current === generation) {
            connect();
          }
        }, 1500);
      }
    });
  };

  connect();

  const onOnline = () => {
    onChange();
    connect();
  };

  const onVisible = () => {
    if (document.visibilityState === "visible") {
      onChange();
    }
  };

  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", onVisible);

  return () => {
    stopped = true;
    generation += 1;

    if (retryTimer) {
      clearTimeout(retryTimer);
    }

    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onVisible);

    if (channel) {
      void supabase.removeChannel(channel);
    }
  };
}

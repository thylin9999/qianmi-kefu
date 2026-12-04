export type AgentListTimeFormat = "smart" | "time" | "datetime";

export type AgentSettings = {
  notifyVolume: number;
  soundCustomer: boolean;
  soundMessage: boolean;
  notifyDesktopCustomer: boolean;
  notifyDesktopMessage: boolean;
  composerEnterSends: boolean;
  listAlwaysShowVisitorId: boolean;
  listTimeFormat: AgentListTimeFormat;
};

export const defaultAgentSettings: AgentSettings = {
  notifyVolume: 50,
  soundCustomer: true,
  soundMessage: true,
  notifyDesktopCustomer: true,
  notifyDesktopMessage: true,
  composerEnterSends: true,
  listAlwaysShowVisitorId: false,
  listTimeFormat: "smart",
};

const STORAGE_KEY = "kefu-agent-settings";
const LEGACY_VOLUME_KEY = "kefu-notify-volume";

function clampVolume(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) {
    return defaultAgentSettings.notifyVolume;
  }

  return Math.min(100, Math.max(0, Math.round(number)));
}

function clampBool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function clampListTimeFormat(value: unknown): AgentListTimeFormat {
  if (value === "time" || value === "datetime" || value === "smart") {
    return value;
  }

  return defaultAgentSettings.listTimeFormat;
}

export function normalizeAgentSettings(value: unknown): AgentSettings {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};

  return {
    notifyVolume: clampVolume(raw.notifyVolume),
    soundCustomer: clampBool(raw.soundCustomer, defaultAgentSettings.soundCustomer),
    soundMessage: clampBool(raw.soundMessage, defaultAgentSettings.soundMessage),
    notifyDesktopCustomer: clampBool(raw.notifyDesktopCustomer, defaultAgentSettings.notifyDesktopCustomer),
    notifyDesktopMessage: clampBool(raw.notifyDesktopMessage, defaultAgentSettings.notifyDesktopMessage),
    composerEnterSends: clampBool(raw.composerEnterSends, defaultAgentSettings.composerEnterSends),
    listAlwaysShowVisitorId: clampBool(raw.listAlwaysShowVisitorId, defaultAgentSettings.listAlwaysShowVisitorId),
    listTimeFormat: clampListTimeFormat(raw.listTimeFormat),
  };
}

export function mergeAgentSettings(local: AgentSettings, remote: unknown): AgentSettings {
  const parsed = normalizeAgentSettings(remote);
  const remoteRaw = remote && typeof remote === "object" ? (remote as Record<string, unknown>) : {};
  const hasRemote = Object.keys(remoteRaw).length > 0;

  if (!hasRemote) {
    return normalizeAgentSettings(local);
  }

  return normalizeAgentSettings({ ...local, ...parsed });
}

export function readAgentSettings(): AgentSettings {
  if (typeof window === "undefined") {
    return defaultAgentSettings;
  }

  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored) {
    try {
      return normalizeAgentSettings(JSON.parse(stored) as unknown);
    } catch {
      return defaultAgentSettings;
    }
  }

  const legacyVolume = window.localStorage.getItem(LEGACY_VOLUME_KEY);
  if (legacyVolume !== null && legacyVolume !== "") {
    return { ...defaultAgentSettings, notifyVolume: clampVolume(legacyVolume) };
  }

  return defaultAgentSettings;
}

export function writeAgentSettings(value: AgentSettings): AgentSettings {
  const next = normalizeAgentSettings(value);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}
import { mergeAgentSettings, normalizeAgentSettings, readAgentSettings, writeAgentSettings, type AgentSettings } from "@/lib/agent-settings";
import { getAgentClient } from "@/lib/supabase/browser";

export async function loadAgentSettingsFromServer(): Promise<AgentSettings | null> {
  const supabase = getAgentClient();
  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase.rpc("my_desk_settings");
  if (error) {
    return null;
  }

  const merged = mergeAgentSettings(readAgentSettings(), data);
  return writeAgentSettings(merged);
}

export async function saveAgentSettingsToServer(settings: AgentSettings): Promise<boolean> {
  const supabase = getAgentClient();
  if (!supabase) {
    return false;
  }

  const payload = normalizeAgentSettings(settings);
  const { error } = await supabase.rpc("save_my_desk_settings", { p_settings: payload });
  return !error;
}
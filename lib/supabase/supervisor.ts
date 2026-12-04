/** @deprecated 总控请用 getControlClient，监管请用 getSuperviseClient。 */
export { getControlClient, getControlClient as getSupervisorClient } from "@/lib/supabase/control";
export { getSuperviseClient } from "@/lib/supabase/supervise";

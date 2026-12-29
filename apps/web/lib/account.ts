import { createClient } from "@supabase/supabase-js";
import type { Session } from "@supabase/supabase-js";

export type AccountConfig = { url: string; publicKey: string };
export type Profile = { id: string; username: string; created_at: string };
export type VerifiedAccount = { id: string; profile: Profile | null };
export type MatchResult = {
  match_id: string;
  mode: "matgo" | "gostop";
  outcome: "win" | "loss" | "tie";
  points: number;
  rounds_completed: number;
  termination: "finished" | "forfeited";
  ended_at: string;
};
export type MatchStatistics = {
  matches: number;
  wins: number;
  losses: number;
  ties: number;
  points: number;
};

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function validUsername(value: string): boolean {
  return value.trim() === value && /^[a-z][a-z0-9_]{2,19}$/.test(value);
}

// Only a publishable key or legacy anon JWT belongs in a browser environment.
function publicKeyFormat(key: string): boolean {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  try {
    const parts = key.split(".");
    if (parts.length !== 3) return false;
    return JSON.parse(atob(parts[1]!.replaceAll("-", "+").replaceAll("_", "/"))).role === "anon";
  } catch {
    return false;
  }
}

export function accountConfig(
  url: string | undefined,
  publicKey: string | undefined,
): AccountConfig | null {
  if (!url?.trim() && !publicKey?.trim()) return null;
  if (!url?.trim() || !publicKey?.trim() || !publicKeyFormat(publicKey.trim())) {
    throw new Error("Configure the Supabase URL and publishable (or legacy anon) key.");
  }
  const parsed = new URL(url.trim());
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
  if (
    (parsed.protocol !== "https:" && !(local && parsed.protocol === "http:")) ||
    parsed.username ||
    parsed.password ||
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error("Use a root HTTPS Supabase URL, or HTTP on localhost for development.");
  }
  return { url: parsed.origin, publicKey: publicKey.trim() };
}

function readProfile(value: unknown, id: string): Profile {
  if (typeof value !== "object" || value === null) throw new Error("Invalid profile response.");
  const row = value as Record<string, unknown>;
  if (
    row.id !== id ||
    typeof row.username !== "string" ||
    !validUsername(row.username) ||
    typeof row.created_at !== "string"
  ) {
    throw new Error("Invalid profile response.");
  }
  return { id, username: row.username, created_at: row.created_at };
}

type SessionIdentity = Pick<Session, "access_token" | "user">;
const columns = "id,username,created_at";

export function createAccountClient(config: AccountConfig, fetcher?: typeof fetch) {
  const global = fetcher ? { fetch: fetcher } : {};
  const client = createClient(config.url, config.publicKey, {
    global,
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: "pkce",
    },
  });

  // Pin each data request to the session that initiated it. A login in another
  // tab must not silently change the identity used for an in-flight claim.
  const profileClient = (token: string) =>
    createClient(config.url, config.publicKey, {
      global,
      accessToken: async () => token,
    });

  async function load(session: SessionIdentity): Promise<VerifiedAccount> {
    const { data, error } = await client.auth.getUser(session.access_token);
    if (error || !data.user || data.user.id !== session.user.id) {
      throw new Error("Could not verify this session.");
    }
    const id = data.user.id;
    const result = await profileClient(session.access_token)
      .from("profiles")
      .select(columns)
      .eq("id", id)
      .maybeSingle();
    if (result.error) throw result.error;
    return { id, profile: result.data === null ? null : readProfile(result.data, id) };
  }

  async function claim(session: SessionIdentity, username: string): Promise<Profile> {
    if (!validUsername(username)) throw new Error("Invalid username.");
    const result = await profileClient(session.access_token)
      .from("profiles")
      .insert({ username })
      .select(columns)
      .single();
    if (result.error) throw result.error;
    return readProfile(result.data, session.user.id);
  }

  async function history(session: SessionIdentity, offset = 0) {
    if (!Number.isSafeInteger(offset) || offset < 0) throw new Error("Invalid history offset.");
    const result = await profileClient(session.access_token)
      .from("match_results")
      .select("match_id,mode,outcome,points,rounds_completed,termination,ended_at")
      .eq("player_id", session.user.id)
      .order("ended_at", { ascending: false })
      .order("match_id", { ascending: true })
      .range(offset, offset + 9);
    if (result.error) throw result.error;
    return result.data as MatchResult[];
  }

  async function statistics(session: SessionIdentity): Promise<MatchStatistics> {
    const result = await profileClient(session.access_token).rpc("my_match_statistics").single();
    if (result.error) throw result.error;
    const data = result.data as MatchStatistics;
    const stats = {
      matches: Number(data.matches),
      wins: Number(data.wins),
      losses: Number(data.losses),
      ties: Number(data.ties),
      points: Number(data.points),
    };
    if (
      !Object.values(stats).every(Number.isSafeInteger) ||
      stats.matches !== stats.wins + stats.losses + stats.ties
    )
      throw new Error("Invalid statistics.");
    return stats;
  }

  // Read only public provider availability. Never send a player's token here.
  async function googleEnabled(signal: AbortSignal) {
    try {
      const response = await (fetcher ?? fetch)(config.url + "/auth/v1/settings", {
        headers: { apikey: config.publicKey },
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        signal,
      });
      return response.ok && (await response.json())?.external?.google === true;
    } catch {
      return false;
    }
  }

  return { auth: client.auth, load, claim, history, statistics, googleEnabled };
}

export type AccountClient = ReturnType<typeof createAccountClient>;

let browserClient: AccountClient | null = null;
export function browserAccountClient(): AccountClient | null {
  if (typeof window === "undefined") return null;
  const config = accountConfig(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
  if (!config) return null;
  if (!window.isSecureContext) throw new Error("Accounts require localhost or HTTPS.");
  browserClient ??= createAccountClient(config);
  return browserClient;
}

export function errorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null || !("code" in error)) return null;
  return typeof error.code === "string" ? error.code : null;
}

import type { RoomSettings } from "../../../packages/protocol/src/index.ts";

export interface MatchResultRow {
  match_id: string;
  player_id: string;
  mode: RoomSettings["mode"];
  outcome: "win" | "loss" | "tie";
  points: number;
  rounds_completed: number;
  termination: "finished" | "forfeited";
  ended_at: string;
}

export interface AccountServices {
  verify(token: string): Promise<string | null>;
  record(rows: readonly MatchResultRow[]): void;
  flush(): Promise<void>;
}

function keyRole(key: string): "anon" | "service_role" | null {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return "anon";
  if (/^sb_secret_[A-Za-z0-9_-]+$/.test(key)) return "service_role";
  try {
    const parts = key.split(".");
    if (parts.length !== 3) return null;
    const role = JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8")).role;
    return role === "anon" || role === "service_role" ? role : null;
  } catch {
    return null;
  }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createAccountServices(
  config: { url: string; publicKey: string; serviceKey: string },
  fetcher: typeof fetch = fetch,
  report: () => void = () => console.error("Match history persistence failed."),
): AccountServices {
  const url = new URL(config.url);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    url.username ||
    url.password ||
    keyRole(config.publicKey) !== "anon" ||
    keyRole(config.serviceKey) !== "service_role"
  )
    throw new Error("Invalid server account configuration");
  const base = url.origin;
  const authHeaders = { apikey: config.publicKey };
  const serviceHeaders = {
    apikey: config.serviceKey,
    ...(!config.serviceKey.startsWith("sb_secret_")
      ? { Authorization: `Bearer ${config.serviceKey}` }
      : {}),
    "Content-Type": "application/json",
    Prefer: "resolution=ignore-duplicates,return=minimal",
  };
  const pending: MatchResultRow[][] = [];
  let queuedRows = 0;
  let worker: Promise<void> | null = null;

  async function write(rows: MatchResultRow[]) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await fetcher(
          `${base}/rest/v1/match_results?on_conflict=match_id,player_id`,
          {
            method: "POST",
            headers: serviceHeaders,
            body: JSON.stringify(rows),
            redirect: "error",
            signal: AbortSignal.timeout(4000),
          },
        );
        if (response.ok) return;
        if (response.status !== 429 && response.status < 500) break;
      } catch {
        // Transient network failures can safely retry the same immutable key.
      }
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 100 * 2 ** attempt));
    }
    report();
  }
  async function drain() {
    while (pending.length) {
      const batch = pending.shift()!;
      queuedRows -= batch.length;
      await write(batch);
    }
  }
  function start() {
    if (!worker)
      worker = drain().finally(() => {
        worker = null;
        if (pending.length) start();
      });
  }

  return {
    async verify(token) {
      try {
        const res = await fetcher(`${base}/auth/v1/user`, {
          headers: { ...authHeaders, Authorization: `Bearer ${token}` },
          redirect: "error",
          signal: AbortSignal.timeout(4000),
        });
        if (!res.ok) return null;
        const user = (await res.json()) as { id?: unknown; is_anonymous?: unknown };
        return typeof user.id === "string" && uuid.test(user.id) && user.is_anonymous !== true
          ? user.id.toLowerCase()
          : null;
      } catch {
        return null;
      }
    },
    record(rows) {
      // Admit a complete match or none of it. Retry that match as a single
      // idempotent PostgREST insert without blocking any gameplay commands.
      if (!rows.length) return;
      if (queuedRows + rows.length > 1000) return report();
      pending.push(rows.map((row) => ({ ...row })));
      queuedRows += rows.length;
      start();
    },
    async flush() {
      while (worker) await worker;
    },
  };
}

export function accountServicesFromEnv(env: NodeJS.ProcessEnv): AccountServices | undefined {
  const url = env.SUPABASE_URL?.trim();
  const publicKey = env.SUPABASE_PUBLISHABLE_KEY?.trim();
  const serviceKey = env.SUPABASE_SERVICE_KEY?.trim();
  if (!url && !publicKey && !serviceKey) return undefined;
  if (!url || !publicKey || !serviceKey)
    throw new Error("Configure all server Supabase variables or none");
  return createAccountServices({ url, publicKey, serviceKey });
}

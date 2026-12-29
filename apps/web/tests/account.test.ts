import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";
import {
  accountConfig,
  createAccountClient,
  normalizeUsername,
  validUsername,
} from "../lib/account.ts";
import { AccountPanel } from "../components/account-panel.tsx";

const config = { url: "http://127.0.0.1:54321", publicKey: "sb_publishable_test" };
const user = {
  id: "11111111-1111-4111-8111-111111111111",
  aud: "authenticated",
  created_at: "2026-12-24",
};
const other = { ...user, id: "22222222-2222-4222-8222-222222222222" };
const session = { user, access_token: "account-token-a" } as Session;
const profile = { id: user.id, username: "test_player", created_at: "2026-12-24T00:00:00Z" };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("account configuration and usernames", () => {
  it("allows guest-only development without any Supabase configuration", () => {
    expect(accountConfig(undefined, undefined)).toBeNull();
    expect(accountConfig("", "")).toBeNull();
    expect(renderToStaticMarkup(createElement(AccountPanel))).toContain("Loading account service");
  });

  it("requires a public key and secure or loopback URL", () => {
    expect(accountConfig(config.url, config.publicKey)).toEqual(config);
    const jwt = (role: string) =>
      `header.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.signature`;
    expect(accountConfig("https://example.supabase.co", jwt("anon"))).not.toBeNull();
    for (const key of [undefined, "sb_secret_test", jwt("service_role"), "invalid"]) {
      expect(() => accountConfig(config.url, key)).toThrow();
    }
    for (const url of [
      "http://example.com",
      "https://example.com/path",
      "https://user:pass@example.com",
      "https://example.com/?a=b",
    ]) {
      expect(() => accountConfig(url, config.publicKey)).toThrow();
    }
  });

  it("normalizes and checks the same naming format as the database", () => {
    expect(normalizeUsername("  Player_01  ")).toBe("player_01");
    for (const name of ["abc", "player_01", "abcdefghijklmnopqrst"])
      expect(validUsername(name)).toBe(true);
    for (const name of [
      "ab",
      "abcdefghijklmnopqrstu",
      "_player",
      "1player",
      "Uppercase",
      "bad name",
      "playeré",
      "abc\n",
    ]) {
      expect(validUsername(name)).toBe(false);
    }
  });
});

describe("verified profile access through the Supabase SDK", () => {
  it("verifies the actual session token before reading only that user's profile", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input));
      const headers = new Headers(init?.headers);
      expect(headers.get("authorization")).toBe("Bearer account-token-a");
      if (url.pathname === "/auth/v1/user") return json(user);
      expect(url.pathname).toBe("/rest/v1/profiles");
      expect(url.searchParams.get("id")).toBe(`eq.${user.id}`);
      expect(url.searchParams.get("select")).toBe("id,username,created_at");
      return json([profile]);
    });
    const account = createAccountClient(config, fetcher);
    await expect(account.load(session)).resolves.toEqual({ id: user.id, profile });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("rejects an unverified or mismatched identity without querying profiles", async () => {
    for (const response of [json(other), json({ code: "bad_jwt", msg: "invalid" }, 401)]) {
      const fetcher = vi.fn<typeof fetch>(async () => response);
      const account = createAccountClient(config, fetcher);
      await expect(account.load(session)).rejects.toThrow("Could not verify this session.");
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
  });

  it("treats a missing profile as onboarding rather than a failed login", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) =>
      new URL(String(input)).pathname === "/auth/v1/user" ? json(user) : json([]),
    );
    await expect(createAccountClient(config, fetcher).load(session)).resolves.toEqual({
      id: user.id,
      profile: null,
    });
  });

  it("claims only a username using the initiating token, never a client-supplied UUID", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      expect(new URL(String(input)).pathname).toBe("/rest/v1/profiles");
      expect(init?.method).toBe("POST");
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer account-token-a");
      expect(JSON.parse(String(init?.body))).toEqual({ username: "test_player" });
      return json(profile, 201);
    });
    const account = createAccountClient(config, fetcher);
    await expect(account.claim(session, profile.username)).resolves.toEqual(profile);
    await expect(account.claim(session, "BAD")).rejects.toThrow("Invalid username.");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("propagates database uniqueness errors and rejects mismatched profile data", async () => {
    const conflict = createAccountClient(config, async () =>
      json({ code: "23505", message: "duplicate" }, 409),
    );
    await expect(conflict.claim(session, profile.username)).rejects.toMatchObject({
      code: "23505",
    });
    const wrong = createAccountClient(config, async () => json({ ...profile, id: other.id }));
    await expect(wrong.claim(session, profile.username)).rejects.toThrow(
      "Invalid profile response.",
    );
  });
});

it("loads only the initiating account's paginated history and full statistics", async () => {
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input));
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer account-token-a");
    if (url.pathname.endsWith("/my_match_statistics")) {
      return json({ matches: 12, wins: 4, losses: 7, ties: 1, points: -20 });
    }
    expect(url.pathname).toBe("/rest/v1/match_results");
    expect(url.searchParams.get("player_id")).toBe("eq." + user.id);
    expect(url.searchParams.get("offset")).toBe("10");
    expect(url.searchParams.get("order")).toBe("ended_at.desc,match_id.asc");
    expect(new Headers(init?.headers).get("prefer") ?? "").not.toContain("count=exact");
    expect(url.searchParams.get("limit")).toBe("10");
    return new Response(JSON.stringify([]), {
      headers: { "Content-Type": "application/json", "Content-Range": "10-11/12" },
    });
  });
  const account = createAccountClient(config, fetcher);
  await expect(account.history(session, 10)).resolves.toEqual([]);
  await expect(account.statistics(session)).resolves.toEqual({
    matches: 12,
    wins: 4,
    losses: 7,
    ties: 1,
    points: -20,
  });
});

describe("Google provider availability", () => {
  it.each([true, false, "true", null])("requires a public boolean flag (%s)", async (google) => {
    const fetcher = vi.fn(async () => json({ external: { google } }));
    const client = createAccountClient(config, fetcher);
    expect(await client.googleEnabled(new AbortController().signal)).toBe(google === true);
    expect(fetcher).toHaveBeenCalledWith(
      config.url + "/auth/v1/settings",
      expect.objectContaining({
        headers: { apikey: config.publicKey },
        credentials: "omit",
        redirect: "error",
      }),
    );
  });
  it("keeps email sign-in available if discovery fails", async () => {
    const client = createAccountClient(config, async () => {
      throw new Error("offline");
    });
    expect(await client.googleEnabled(new AbortController().signal)).toBe(false);
  });
});

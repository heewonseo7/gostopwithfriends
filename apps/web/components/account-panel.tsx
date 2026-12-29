"use client";

import styles from "./account-panel.module.css";
import { Button } from "./ui/button.tsx";
import { AccountLook } from "./table-style.tsx";
import { MatchHistory } from "./match-history.tsx";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  browserAccountClient,
  errorCode,
  normalizeUsername,
  validUsername,
} from "../lib/account.ts";
import type { AccountClient, VerifiedAccount } from "../lib/account.ts";

type LoadState =
  | { session: Session; kind: "ready"; account: VerifiedAccount }
  | { session: Session; kind: "error" };

export function AccountPanel({ returning = false }: { returning?: boolean } = {}) {
  const [incomplete, setIncomplete] = useState(returning);
  const [google, setGoogle] = useState(false);
  const [client, setClient] = useState<AccountClient | null | undefined>(undefined);
  const [setupError, setSetupError] = useState(false);
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const currentSession = useRef<Session | null | undefined>(undefined);
  const [loaded, setLoaded] = useState<LoadState | null>(null);
  const [retry, setRetry] = useState(0);
  const [register, setRegister] = useState(false);
  const [username, setUsername] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  useEffect(() => {
    try {
      const instance = browserAccountClient();
      setClient(instance);
      if (!instance) return;
      // Do not call another Auth or database operation from inside this callback.
      const {
        data: { subscription },
      } = instance.auth.onAuthStateChange((_event, next) => {
        const changedIdentity = currentSession.current?.user.id !== next?.user.id;
        currentSession.current = next;
        setSession(next);
        if (next) setIncomplete(false);
        if (changedIdentity) {
          setLoaded(null);
          setRegister(false);
          setUsername("");
          setMessage("");
          setError("");
        }
      });
      return () => subscription.unsubscribe();
    } catch {
      setSetupError(true);
      setClient(null);
    }
  }, []);

  useEffect(() => {
    if (!client || session !== null) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 6000);
    void client.googleEnabled(controller.signal).then((enabled) => {
      window.clearTimeout(timeout);
      if (!controller.signal.aborted) setGoogle(enabled);
    });
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [client, session]);

  useEffect(() => {
    if (!client || !session) return;
    let current = true;
    client.load(session).then(
      (account) => {
        if (current) setLoaded({ session, kind: "ready", account });
      },
      () => {
        if (current) setLoaded({ session, kind: "error" });
      },
    );
    return () => {
      current = false;
    };
  }, [client, session, retry]);

  const begin = () => {
    if (running.current) return false;
    running.current = true;
    setIncomplete(false);
    setBusy(true);
    setError("");
    setMessage("");
    return true;
  };
  const end = () => {
    running.current = false;
    setBusy(false);
  };

  async function signInWithGoogle() {
    if (!client || !google || currentSession.current || !begin()) return;
    try {
      const { error } = await client.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: new URL("/", window.location.origin).href },
      });
      if (error) throw error;
    } catch {
      setError("Couldn’t open Google sign-in. Try again or use email.");
      end();
    }
  }

  const authenticate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!client || currentSession.current || !begin()) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const email = String(fields.get("email") ?? "").trim();
    const password = String(fields.get("password") ?? "");
    // Don't retain the password in React state or the input after submission.
    const passwordField = form.elements.namedItem("password");
    if (passwordField instanceof HTMLInputElement) passwordField.value = "";
    try {
      if (register) {
        const result = await client.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin + "/" },
        });
        if (result.error) throw result.error;
        if (!result.data.session) {
          setRegister(false);
          setMessage(
            "If registration is successful, check your email to confirm your account, then sign in.",
          );
        }
      } else {
        const result = await client.auth.signInWithPassword({ email, password });
        if (result.error) throw result.error;
      }
    } catch (failure) {
      setError(
        errorCode(failure) === "email_not_confirmed"
          ? "Confirm your email before signing in."
          : register
            ? "Could not complete registration. Check your details or try signing in."
            : "Could not sign in. Check your email and password and try again.",
      );
    } finally {
      end();
    }
  };

  const signOut = async () => {
    if (!client || !begin()) return;
    try {
      const result = await client.auth.signOut({ scope: "local" });
      if (result.error) throw result.error;
    } catch {
      setError("Could not sign out. Please retry.");
    } finally {
      end();
    }
  };

  const claim = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = normalizeUsername(username);
    if (!client || !session || currentSession.current !== session || !begin()) return;
    if (!validUsername(name)) {
      setError("Use 3–20 letters, digits or underscores, starting with a letter.");
      end();
      return;
    }
    try {
      const profile = await client.claim(session, name);
      if (currentSession.current === session) {
        setLoaded({ session, kind: "ready", account: { id: profile.id, profile } });
        setUsername("");
      }
    } catch (failure) {
      if (currentSession.current === session) {
        setError(
          errorCode(failure) === "23505"
            ? "That username may already be taken. Try another."
            : "Could not save your username. Please retry.",
        );
        // A second tab may have completed onboarding already.
        if (errorCode(failure) === "23505") setRetry((n) => n + 1);
      }
    } finally {
      end();
    }
  };

  const account =
    loaded && loaded.session === session && loaded.kind === "ready" ? loaded.account : null;
  const failed = loaded && loaded.session === session && loaded.kind === "error";
  return (
    <section className={styles.panel + " panel account-panel"} aria-labelledby="account-heading">
      <h2 id="account-heading">
        {session === null && client ? (register ? "Create account" : "Sign in") : "Account"}
      </h2>
      {client === undefined ? (
        <p role="status">Loading account service…</p>
      ) : client === null ? (
        <p className="muted">
          {setupError
            ? "Account service configuration is invalid."
            : "Account service is not configured."}{" "}
          Guest play is available.
        </p>
      ) : session === undefined ? (
        <p role="status">Checking session…</p>
      ) : !session ? (
        <form
          className="account-form"
          key={register ? "register" : "login"}
          onSubmit={authenticate}
        >
          {incomplete && (
            <p role="status" className={styles.note}>
              Sign-in wasn’t completed. Try again or continue as a guest.
            </p>
          )}
          {google && (
            <>
              <button
                type="button"
                aria-label="Sign in with Google"
                className={styles.google}
                disabled={busy}
                onClick={() => void signInWithGoogle()}
              />
              <div className={styles.divider}>or use email</div>
            </>
          )}
          <label>
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              disabled={busy}
            />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete={register ? "new-password" : "current-password"}
              minLength={register ? 8 : undefined}
              required
              disabled={busy}
            />
          </label>
          <div className="actions">
            <Button type="submit" disabled={busy}>
              {register ? "Create account" : "Sign in"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setRegister(!register);
                setError("");
                setMessage("");
              }}
            >
              {register ? "Already have an account?" : "Create an account"}
            </Button>
          </div>
        </form>
      ) : (
        <>
          {failed ? (
            <div className="actions">
              <p role="alert">Could not verify your account or load your profile.</p>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setLoaded(null);
                  setRetry((n) => n + 1);
                }}
              >
                Retry
              </Button>
            </div>
          ) : !account ? (
            <p role="status">Verifying account…</p>
          ) : account.profile ? (
            <>
              <p role="status">
                Signed in as <strong>{account.profile.username}</strong>.
              </p>
              <AccountLook />
              <MatchHistory key={account.id} client={client} session={session} />
            </>
          ) : (
            <form className="account-form" onSubmit={claim}>
              <h3>Choose a username</h3>
              <label>
                Username
                <input
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={20}
                  required
                  disabled={busy}
                  aria-describedby="username-rules"
                />
              </label>
              <p className="muted" id="username-rules">
                3–20 lowercase letters, digits or underscores; start with a letter.
              </p>
              <Button type="submit" disabled={busy || !validUsername(normalizeUsername(username))}>
                Save username
              </Button>
            </form>
          )}
          <Button type="button" variant="secondary" disabled={busy} onClick={() => void signOut()}>
            Sign out
          </Button>
        </>
      )}
      {message && <p role="status">{message}</p>}
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      <p className="muted">
        Sign in before joining a table to save online results. Practice and guest games stay out of
        your history.
      </p>
    </section>
  );
}

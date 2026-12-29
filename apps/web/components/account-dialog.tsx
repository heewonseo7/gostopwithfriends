"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { AccountPanel } from "./account-panel.tsx";
import { LocalSeat } from "./table-style.tsx";
import { CompanionArt } from "./companion.tsx";
import { isCompanion } from "../lib/companions.ts";
import styles from "./account-panel.module.css";

export function AccountDialog({ className }: { className: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [returning, setReturning] = useState(false);
  const portrait = useContext(LocalSeat)?.portrait;
  function show() {
    setOpen(true);
    ref.current?.showModal();
  }
  useEffect(() => {
    // Supabase exchanges the PKCE code. Only inspect presence for navigation.
    const { searchParams, hash } = new URL(window.location.href);
    const returned =
      searchParams.has("code") ||
      searchParams.has("error") ||
      new URLSearchParams(hash.slice(1)).has("error");
    if (returned || hash === "#account") {
      setReturning(returned);
      show();
    }
  }, []);
  return (
    <>
      <a
        className={className}
        href="#account"
        aria-haspopup="dialog"
        onClick={(event) => {
          event.preventDefault();
          show();
        }}
      >
        Account
      </a>
      <dialog
        id="account"
        ref={ref}
        className={styles.dialog}
        aria-label="Account"
        onClose={() => {
          setOpen(false);
          setReturning(false);
          if (window.location.hash === "#account")
            window.history.replaceState(
              window.history.state,
              "",
              window.location.pathname + window.location.search,
            );
        }}
      >
        <button
          type="button"
          className={styles.close}
          aria-label="Close account"
          onClick={() => ref.current?.close()}
        >
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path
              d="M4 4l12 12M16 4 4 16"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
        </button>
        {open && (
          <>
            {isCompanion(portrait) && (
              <div className={styles.friend}>
                <CompanionArt id={portrait} expression="happy" size="player" />
              </div>
            )}
            <AccountPanel returning={returning} />
          </>
        )}
      </dialog>
    </>
  );
}

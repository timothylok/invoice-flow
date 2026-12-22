"use client";

import { useEffect, useRef, useState } from "react";
import { TURNSTILE_FIELD } from "@/lib/auth/captcha";

type TurnstileApi = {
  render: (
    el: HTMLElement,
    opts: {
      sitekey: string;
      appearance: "interaction-only";
      "response-field": false;
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** True when the site key is configured, i.e. the forms must collect a token before submitting. */
export const captchaEnabled = SITE_KEY !== "";

let loading: Promise<TurnstileApi> | null = null;
function loadTurnstile(): Promise<TurnstileApi> {
  loading ??= new Promise((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile missing")));
    s.onerror = () => {
      loading = null; // allow a retry on the next mount
      reject(new Error("turnstile failed to load"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/**
 * Renders the Turnstile widget plus the hidden field the server action reads.
 * A token is single-use, so `resetKey` (the form state, which changes after every submit)
 * requests a fresh one. `onReady` reports whether a token is currently available (pass a stable function, e.g. a state setter).
 */
export function TurnstileField({ resetKey, onReady }: { resetKey: unknown; onReady: (ready: boolean) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [token, setToken] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled || !box.current) return;
        widget.current = api.render(box.current, {
          sitekey: SITE_KEY,
          appearance: "interaction-only",
          "response-field": false,
          callback: (t) => {
            setToken(t);
            setFailed(false);
            onReady(true);
          },
          "expired-callback": () => {
            setToken("");
            onReady(false);
          },
          "error-callback": () => {
            setToken("");
            setFailed(true);
            onReady(false);
          },
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, [onReady]);

  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    setToken("");
    onReady(false);
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
  }, [resetKey, onReady]);

  return (
    <>
      <input type="hidden" name={TURNSTILE_FIELD} value={token} readOnly />
      <div ref={box} />
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          The security check couldn&apos;t load. Refresh the page and try again.
        </p>
      ) : null}
    </>
  );
}

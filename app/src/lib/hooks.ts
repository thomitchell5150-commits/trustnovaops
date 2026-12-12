import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";

/** Fetches a GET endpoint; re-fetches when `path` changes or when `reload()` is called. Pass null to skip. */
export function useApi<T = any>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState<boolean>(!!path);
  const [tick, setTick] = useState(0);
  const seq = useRef(0);
  useEffect(() => {
    if (!path) { setLoading(false); return; }
    const id = ++seq.current;
    setLoading(true);
    setError(null);
    api.get<T>(path).then((d) => { if (id === seq.current) setData(d); }).catch((e) => { if (id === seq.current) setError(e); }).finally(() => { if (id === seq.current) setLoading(false); });
  }, [path, tick]);
  const reload = useCallback(() => setTick((x) => x + 1), []);
  return { data, error, loading, reload, setData };
}

/** Wraps an async action with pending state + toast feedback. */
export function useAction() {
  const [pending, setPending] = useState(false);
  const run = useCallback(async <R,>(fn: () => Promise<R>, opts: { success?: string | ((r: R) => string); onDone?: (r: R) => void } = {}) => {
    setPending(true);
    try {
      const r = await fn();
      if (opts.success) toast(typeof opts.success === "function" ? opts.success(r) : opts.success, "ok");
      opts.onDone?.(r);
      return r;
    } catch (e: any) {
      toast(e?.message || "Action failed", "error");
      return undefined;
    } finally {
      setPending(false);
    }
  }, []);
  return { pending, run };
}

export function toast(message: string, kind: "ok" | "error" | "info" = "info") {
  window.dispatchEvent(new CustomEvent("tno:toast", { detail: { message, kind } }));
}

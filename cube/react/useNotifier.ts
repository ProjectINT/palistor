"use client";

import { useEffect } from "react";
import type { NotifyFn, ProxyStore } from "../types";

/**
 * Registers a notification function with a store (store.setNotifier on mount
 * and whenever `notifier` changes, setNotifier(null) on unmount). Resolver
 * `onError` callbacks reach it as `ctx.notify`, so config code can raise
 * toasts without importing React. With no notifier, `ctx.notify` is a no-op.
 */
export function useNotifier<TConfig extends Record<string, any>>(
  store: ProxyStore<TConfig>,
  notifier: NotifyFn,
): void {
  useEffect(() => {
    store.setNotifier(notifier);
    return () => {
      store.setNotifier(null);
    };
  }, [store, notifier]);
}

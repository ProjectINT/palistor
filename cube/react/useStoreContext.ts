"use client";

import { useEffect } from "react";
import type { ProxyStore } from "../types";

/**
 * Registers non-reactive context with a store (store.setContext on mount and
 * whenever `ctx` changes). Read by resolvers and callbacks as `store.context`;
 * never part of the form values.
 */
export function useStoreContext<TConfig extends Record<string, any>>(
  store: ProxyStore<TConfig>,
  ctx: Record<string, unknown>,
): void {
  useEffect(() => {
    store.setContext(ctx);
  }, [store, ctx]);
}

/** The React side of the public types: the overloads of `useForm`, the provider's props. */

import type { ReactNode } from "react";
import type { NotifyFn } from "./resolve";
import type {
  ConfigProxy,
  FieldMapping,
  FieldProxyNode,
  FilterProxyNode,
  GroupProxyNode,
  PalistorEntityProxy,
  PalistorList,
  PalistorProxy,
  PalistorRef,
  ProxyStore,
  RawStoreProxyMarker,
  SortProxyNode,
  TranslateFn,
} from "./store";

// ─── useForm ─────────────────────────────────────────────────────────────────

/**
 * An "error" type TypeScript surfaces in diagnostics when a raw `store.proxy`
 * or its subtree is passed into `useForm`. The interface name is deliberately
 * long and descriptive — it appears in the error text and explains the fix.
 *
 * @see {@link RawStoreProxyMarker}
 */
export interface _PALISTOR_ERROR__do_not_pass_store_proxy_subtree_to_useForm__call_useForm_store_first {
  readonly _palistorError:
    "useForm received a raw store.proxy subtree. Use: const form = useForm(store); then drill into form.subtree (a tracking proxy). See useForm-raw-proxy-pitfall.md.";
}

/**
 * Turns T into the error type when T carries {@link RawStoreProxyMarker}.
 * Applied to the subtree overload's parameter to make
 * `useForm(store.proxy.subtree)` a compile-time error.
 */
type ForbidRawStoreProxy<T> = T extends RawStoreProxyMarker
  ? _PALISTOR_ERROR__do_not_pass_store_proxy_subtree_to_useForm__call_useForm_store_first
  : T;

/**
 * `useForm` — connects a component to a store. Dot access to a node's state IS
 * the subscription: the component re-renders only when something it read changes.
 *
 * What it takes, in overload order:
 * - a row reference (`PalistorRef`), a typed list, a row typed by its values
 *   interface (`PalistorProxy<T>`), a group — a node from another `useForm`,
 *   usually a prop. The component gets a tracking scope of its own;
 * - the store;
 * - an entity and a template selector: the row edited through a template group
 *   (bound on mount, unbound on unmount; its resolve runs once per pair);
 * - a **field**, a list's **sort** node (`list.sort`), a list's **filter** node
 *   (`list.filter`) handed down as a prop.
 *
 * The order matters: an argument typed `any` resolves to the first overload,
 * and the leaf overload comes after the group's.
 *
 * Not typed yet: a leaf of a store with a `fieldMapping` (its renamed props
 * are not a `FieldProxyNode`), like a group there when the map renames a prop
 * groups have. Both work at run time.
 *
 * @example
 * ```tsx
 * function TextField({ field }: { field: FieldProxyNode<string> }) {
 *   const f = useForm(field); // its own tracking scope over one field
 *   return <input value={f.value} onChange={(e) => f.onValueChange(e.target.value)} />;
 * }
 *
 * function SortHeader({ sort, column }: { sort: SortProxyNode<ProductKey>; column: ProductKey }) {
 *   const s = useForm(sort); // re-renders when the sort changes, not when a row does
 *   return <button onClick={() => s.toggle(column)}>{column} {s.dirOf(column)}</button>;
 * }
 * ```
 */
export interface UseForm {
  <T extends Record<string, any>>(input: PalistorRef<T>): PalistorEntityProxy<T>;
  <T extends Record<string, any>>(input: PalistorList<T>): PalistorList<T>;
  <T extends Record<string, any> & { id?: any }>(input: PalistorProxy<T>): PalistorEntityProxy<T>;
  <T extends GroupProxyNode>(input: ForbidRawStoreProxy<T>): T;
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  <TConfig extends Record<string, any>, TMapping extends FieldMapping = {}>(
    input: ProxyStore<TConfig, TMapping>,
  ): ConfigProxy<TConfig, TMapping>;
  (entity: object, templateSelector: (store: any) => any): any;
  <T extends FieldProxyNode<any>>(input: ForbidRawStoreProxy<T>): T;
  <K extends string>(input: SortProxyNode<K>): SortProxyNode<K>;
  (input: FilterProxyNode): FilterProxyNode;
}

// ─── <PalistorProvider> ──────────────────────────────────────────────────────

/** Props of `<PalistorProvider>`: what every `usePalistor` store below it starts with. All optional. */
export interface PalistorProviderProps {
  /**
   * Merged into the `context` of every store below (`store.context`); a store's
   * own `context` option wins per key. Compared per key, not by identity: an
   * inline object with the same values is not a change.
   */
  context?: Record<string, unknown>;
  /** The translation function of the stores below that are not given their own. Pass a stable function: a new one retranslates. */
  translator?: TranslateFn;
  /** The notification function (`ctx.notify` in resolver `onError`) of the stores below that are not given their own. */
  notifier?: NotifyFn;
  children?: ReactNode;
}

/**
 * Palistor — reactive form state manager for React.
 *
 * A store is created from a declarative config (`new Palistor({ config })`)
 * and consumed in React through `useForm(store)`, which returns a tracking
 * proxy: components re-render only when a field they actually read changes.
 *
 * @example
 * ```ts
 * // config/orderForm.ts — module level
 * import { Palistor } from "palistor";
 *
 * export const orderStore = new Palistor({
 *   config: {
 *     name:  { value: "", isRequired: true },
 *     email: { value: "", validate: (v) => (!v.includes("@") ? "Invalid email" : undefined) },
 *   },
 * });
 * ```
 *
 * ```tsx
 * // Component — subscribes via useForm
 * import { useForm } from "palistor";
 *
 * const form = useForm(orderStore);
 * return <input value={form.name.value} onChange={(e) => form.name.onValueChange(e.target.value)} />;
 * ```
 */

export * from "./cube/index";

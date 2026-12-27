# Integrations: drafts, translations, notifications, context

Four hooks connect a store to the application. Call each once, in a layout or provider component
that stays mounted while the form is in use.

The translator, the notifier and the context can also be given to the constructor —
`new Palistor({ config, translator, notifier, context })` — and are then in place before the first
render. `useTranslator`, `useNotifier` and `useStoreContext` register theirs in an effect, after it.
When the first HTML must already be translated (a screen rendered on the server), or the store is
created per component instance, read the `palistor-ssr` skill: `usePalistor` and
`<PalistorProvider>` replace these three hooks there.

## Save a draft — `usePersist`

```tsx
import { usePalistor, useForm, usePersist, localStorageDriver } from "palistor";

export function OrderPage({ orderId }: { orderId: string }) {
  const orderStore = usePalistor({ config: { note: { value: "" } } });
  usePersist(orderStore, {
    key: `order-${orderId}`,
    driver: localStorageDriver, // or sessionStorageDriver, or your own PersistDriver
    debounce: 300,              // ms; default 100, 0 = write immediately
    pick: ["note"],
    onError: (error: unknown, phase: "save" | "hydrate") => console.warn("draft", phase, error),
  });
  const { note } = useForm(orderStore);
  return <textarea aria-label="Note" value={note.value} onChange={e => note.onValueChange(e.target.value)} />;
}
```

- On mount the hook reads the stored snapshot and applies it, then saves after every change; on
  unmount it flushes and stops.
- It reconnects when the store, `key` or `driver` changes. A missing draft leaves the current values
  in place. Render `<OrderPage key={orderId} orderId={orderId} />` to isolate orders.
- A successful `submit()` of the root or of any group removes the stored draft.
- The snapshot contains the form values, list membership and wizard navigation.
- `pick` / `omit` filter top-level form values. Only a nonempty `pick` overrides `omit`.
  Flow navigation is saved separately. A saved page window can include context values and
  excluded fields used by its query. To keep the rows without this metadata, set
  `resolve.pagination.persist: false`. Check the serialized draft. See `cube/core/persist.ts`
  (`values`, `withPages`) and `cube/core/pagination.ts` (`serialize`).
- Without a hook: `store.persist.enable(options)` (returns a promise that settles after hydration),
  `flush()`, `clear()`, `disable()`, `hydrate()`, `isEnabled()`.

A custom driver is three methods, sync or async:

```ts
import type { PersistDriver } from "palistor";

export const memoryDriver = (): PersistDriver => {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
};
```

## Translate texts — `useTranslator`

```tsx
import { Palistor, useTranslator } from "palistor";

const orderStore = new Palistor({ config: { email: { value: "" }, cardNumber: { value: "" } } });

export function I18nBridge({ t }: { t: (key: string) => string }) {
  useTranslator(orderStore, t); // pass a stable function: the hook re-registers when it changes
  return null;
}
```

In the config, texts and messages take `t`:

```ts
import { Palistor } from "palistor";
import type { TranslateFn } from "palistor";

export const signupStore = new Palistor({
  config: {
    email: {
      value: "",
      label: (t: TranslateFn) => t("signup.email"),
      placeholder: (t: TranslateFn) => t("signup.emailPlaceholder"),
      validate: (value: string, _values: unknown, t: TranslateFn) =>
        value.includes("@") ? undefined : t("errors.email"),
    },
  },
});
```

Without a registered translator `t` returns its key, which is enough for tests. Switching the
translator re-renders the components whose translated texts changed. The hook registers after the
first render, so that render — and any HTML rendered on the server — shows the keys; the
`translator` constructor option does not have that gap.

A resolver's `onError` gets the same `t` in its second argument, next to `notify` (below).

## Show load errors — `useNotifier`

```tsx
import { useCallback } from "react";
import { Palistor, useNotifier } from "palistor";

const orderStore = new Palistor({ config: { email: { value: "" }, cardNumber: { value: "" } } });

export function NotifyBridge() {
  const notify = useCallback((message: string) => toast.error(message), []);
  useNotifier(orderStore, notify);
  return null;
}
```

The registered function is what a resolver's `onError(error, { notify, t })` receives as `notify`.
You choose its signature; with none registered `notify` does nothing. It is not called for
validation errors or for a failing `onSubmit`. `t` is the store's current translator, so the config
words the message itself, without a hook: `notify(t("errors.loadProfile"))`. The exported
`ResolveErrorContext` type does not list `t` yet: for the forms that compile under `strict` see
"Typing `onError`" in the async resolve reference. Source: `cube/core/resolve.test.ts`
("onError gets the store's translator").

## Give callbacks outside data — `useStoreContext`

For data callbacks need but the form does not own (account id, tenant, permissions):

```tsx
import { Palistor, useStoreContext } from "palistor";

const orderStore = new Palistor({ config: { email: { value: "" }, cardNumber: { value: "" } } });

export function AccountBridge({ accountId }: { accountId: string }) {
  useStoreContext(orderStore, { accountId });
  return null;
}
```

- Read it as `store.context.accountId` in `resolver`, `onSubmit` and other callbacks that receive
  `store`.
- `setContext(patch)` merges into the current context. Outside React call
  `orderStore.setContext({ accountId })`, or pass `context` to `new Palistor({ config, context })`.
- Context keys stay outside `getValues()` and submit payloads. Updating context does not directly
  re-render a component. For paginated lists, check the draft metadata described above.
- A resolver that read a context key re-runs when that key changes. On a form field or group,
  `contextDeps: ["accountId"]` delays loading until the key is set. Paginated lists ignore
  this option. Supply their initial context when creating the store.

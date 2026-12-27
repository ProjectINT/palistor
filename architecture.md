# Palistor — Architecture

How the library works inside, for people who change it. The public API is in the
[README](./README.md); the rules for writing configs are in [skills/](./skills).

Palistor runs on one primitive, the **cube**. Every node of a config — a field, a group, a list, a
row, a flow step — is a `Cube`. Derived state is computed on read, by getters that remember what
they read. There is no dependency graph to build and no recompute pass.

The 0.0.x implementation (`store/`, `react/`) is gone; its last commit is `890d6b4`. In the comments
of `cube/core`, a bare "store" ("as in store") means that implementation.

## Layers

```
React component          form.email.value, <Input {...form.email} />
      │
useForm                  tracking Proxy: which nodes did this component read?      cube/react/useForm.ts
      │
public node              plain object: getters over a cube, own keys = spread       cube/core/node.ts
      │
Cube                     value, flags, errors, submit, reset; subclasses:           cube/core/cube.ts
      │                  ListCube, FlowCube, StepCube, FilterCube, SortCube
      │
Hub                      one per store: batching, notification, subscriptions       cube/core/hub.ts
Registry                 one per store: entity id → row                             cube/core/registry.ts
      │
track.ts, memo.ts        versions and lazy memos                                    cube/core/track.ts
```

The Proxy exists only at the component boundary. Everything below it is plain objects, getters and
memos, so `{...form.email}`, `Object.keys` and `JSON.stringify` need no traps.

## Reactivity

Three small pieces, `cube/core/track.ts` and `cube/core/memo.ts`:

- **Source** — anything with a `version`: a cube, a `Signal` (the translator, a context key, a flow's
  navigation), the registry.
- **Observer** — records every source read while it is current, with the version it saw.
- **Memo** — a cached function result plus the observed versions. It recomputes on read when one of
  them has moved, and passes its sources on to the observer above it.

`track(source)` is called by every getter that reads changeable state. A computed `isVisible` that
reads `values.delivery` therefore depends on the `delivery` leaf and on nothing else, with no `deps`.

Two versions per cube, and the difference matters:

| | Moves | Read by |
|---|---|---|
| `cube.version` | on every mutation of this cube (`bump()`) | memos, observers |
| `cube.stateVersion()` | only when something a subscriber can see has changed | `useForm`, `store.subscribe`, `store.getNodeVersion` |

`stateVersion()` compares the cube's `signature()` (value, flags, texts, `isInvalid`, `dirty`,
`submitting`, …) with the previous one. A field whose computed label was re-evaluated to the same
string does not re-render anything.

## The cycle of a change

Every mutation runs inside `hub.batch(fn)`. Batches nest; the notification comes when the outermost
one returns (`Hub.flush`):

1. `cycle++` — this is `store.getVersion()`.
2. Watched nodes (`store.subscribe(node)`) whose `stateVersion` moved call their listeners.
3. Global listeners run: every `useForm`, and persist.
4. **Gates**: list filters and server sorts decide whether to re-issue their request.
5. Every live resolve compares what its last run read with the current versions and restarts if
   something moved.

A write made by a listener is picked up by the same loop. `hub.construct(fn)` is the silent variant
for the constructor: it changes state and notifies nobody.

`setContext` is not a notification: components do not follow the context, resolvers do, per key.

## Building the tree

`new Palistor(options)` in `cube/palistor.ts`, in this order:

1. Server mode, `fieldMapping`, translator, notifier and context go to the hub first: computed values
   are evaluated during construction and may need them.
2. `FieldMap.normalize(config)` rewrites the config from the author's names to the internal ones. It
   happens once; nothing below the constructor knows a map exists. On the way out, `project()` renames
   the keys of each public node.
3. `formCube(config)` builds the form tree. A node with `value` is a leaf, a node without it is a
   group, an array `[template, options]` is a list, a group with the `defineFlow` marker is a flow.
   Reserved child names throw here.
4. `initialValues` seed the leaves and their baseline.
5. `initialData` is restored as results (see [Restoring values](#restoring-values)).
6. Computed values are evaluated once and become their own baseline.
7. `start()` enters the first step of every flow and starts the eager resolves, unless the store is
   **held**.

The form tree is built eagerly. A row's subtree is built on first access, and all rows share the
template's prototypes, so a list of 1 000 rows is 1 000 light objects.

### Held stores

`hub.held` means "nothing starts by itself": no resolver, no page fetch, no flow entry. A store is held

- in **server mode** (`server: true`, by default when there is no `window`), until `store.start()`;
- when `usePalistor` built it, until the component's first commit. A render that React throws away
  has requested nothing.

What was read or asked to run meanwhile sits in `hub.deferred` and reads as `loading: true`, so the
server's HTML and the client's first render agree. The check is where a run begins
(`ResolveState.start`, `Pager.fetch`, `FlowCube.enterCurrent`), not at the callers.

## The public node

`store.proxy.a.b` is a plain object made once per cube (`cube/core/node.ts`):

- its **own enumerable keys** are the ones a spread passes on (`value`, `label`, `isRequired`, …,
  `onValueChange` for a field);
- the rest of its state (`dirty`, `loading`, `submit`, …) and its children are non-enumerable getters
  on a prototype shared by all nodes of one config object;
- the cube itself is behind the `CUBE` symbol, so members of the class never collide with field names.

The names a node answers itself cannot be child names: `RESERVED_CHILD_NAMES`, and
`RESERVED_TEMPLATE_CHILD_NAMES` inside a list template.

Functions on a node (`onValueChange`, `submit`, `list.add`, …) are created once per cube, so React
sees stable references.

## Write, submit, reset

All three are methods of `Cube`.

**Write** (`node.value = x`, `onValueChange(x)`): `formatter` → unchanged? warn and stop → store the
value → `setter` returns a patch for sibling fields → one notification → `onChange` on the field, then
on every ancestor group. `onChange` is fire-and-forget; an object it returns is applied as a patch.

**`setValues`**: `formatter` per leaf, one notification, no `setter` and no `onChange`. Unknown keys and
lists are skipped.

**Submit**: `submitting` and `revalidate` on → `beforeSubmit` of the leaves, then of the group →
validation of every leaf in the subtree → `onSubmit` → `afterSubmit` → the persisted draft is cleared
(not by a submit of a single field). Hidden fields are validated too; only a hidden flow step is exempt. `rawError` is the error regardless
of `revalidate`; `errorMessage` and `isInvalid` show it only after a submit has set the flag.

A row's submit (`submitEntity`) is a different path: the template's `validate` rules only, and
`onSubmit` receives the row's node, not plain values.

**Reset**: back to the baseline, or to the values passed, which then become the baseline. A reset of
the whole form also returns the lists nested in rows to their loaded rows. Resolves that have a
result keep it. Flows inside the subtree start over.

`dirty` compares with the **baseline**: the config default, `initialValues`, the last resolve result
or the last `reset(values)`.

## Lists and the registry

The registry holds one row per entity id. A list holds ids. The same row in two lists, or in a list
and an editing form, is one row with several **view cubes**: each reads and writes the registry, and
a changed key bumps that key's cube in every view that has built it.

`ListCube` (`cube/core/listCube.ts`):

- `ids` is the membership and `initialIds` its baseline. Arrays are replaced, never mutated, so an
  unchanged array means unchanged `items`.
- `list.dirty` is about membership: the ids differ from the loaded ones, or a list nested in a row is
  dirty the same way (`hub.dirtyNested`). The values of the rows take no part.
- What the list shows is `filter(sort(ids))`. `getById`, `getValues` and `dirty` stay on the full
  membership.

**Per-entity lists** are lists declared inside a template. Their membership (`ListState`) lives in the
hub per (owner id, list config), shared by every view of the owner. The owner owns the rows: deleting
it deletes them.

**`useForm(entity, template)`** opens a row through another group of the config. The view cube is
cached per (entity, template). The template's `resolve` runs once per pair, until `store.invalidate`.

`store.set`, `delete` and `rekey` are hub operations: they update the row, every list, every view and
every resolve state of the entity in one notification.

### Filter and sort

`FilterCube` and `SortCube` are cubes next to a root list, outside the form tree, so `getValues`,
`reset`, `submit` and the resolver's `values` never see them.

- A **client** filter (`where`) is a projection computed on read. A **client** sort is a snapshot of
  the order: it is taken when the sort changes, rows are loaded or `refresh()` is called. An edited
  row stays where it is.
- A **server** filter or sort reaches the resolver as `ctx.filter` / `ctx.sort`. Its key is part of the
  request identity; the gate in step 4 of the cycle re-issues the request when the key has moved.
- In "Apply" mode a manual field keeps a draft next to the applied value; only applied values act on
  the list.

### Pagination

A list with `resolve.pagination` has a `Pager` (`cube/core/pagination.ts`), the largest module. Pages
are the source of truth, and the list's membership is a projection of the current window.

- A **family** is the page cache of one query key: the values the resolver read, plus the filter's and
  the sort's server keys. A changed key starts at the first page.
- A page stores its ids, the ids as fetched (its `dirty` baseline), the server's row count and its
  freshness. Local edits change the ids and never the baseline.
- The executor deduplicates requests per page, drops answers of an outdated generation, and re-runs
  when a value changed in flight.

## Resolve

`ResolveState` (`cube/core/resolve.ts`) is one mechanism for fields, groups and lists. A result becomes
the value, a patch of the children, or the items, and it becomes the baseline.

- **Dependencies are what the run read.** `values` and `store.context` are bound to the run's own
  observer, so a read after an `await` counts too. `deps` and `contextDeps` only add dependencies that
  are known before the first run.
- **Lazy** by default: the first read schedules the run on a microtask, never inside a render.
- **Restarts.** A dependency that moved after the run restarts it. One that moved during the run
  restarts it once it lands. `contextDeps` that are still empty park the resolve until `setContext`.
- **Cycles.** `hub.userEpoch` moves on every change made outside a resolve. Restarts with no such change
  in between are counted, and stop at 20 in a row (10 for a paginated list) with a warning.
- **Rows.** The state of a field resolver inside a template is shared by all views of the row.
- **Suspense.** With `suspense: true`, reading a pending node throws its promise. In server mode without
  data it throws an error that leaves the boundary to the client.

A paginated list's `Pager` implements the same `Resolving` interface, so the hub treats both alike.

## Flows

`defineFlow` marks a group; `FlowCube` adds navigation to it: the active step, the visit stack, the
visited set and the last errors, all behind one `Signal`. Navigation is not a value and never enters a
payload.

Entering a step: `onEnter` → the step's `resolve`, if it has not run → `onReady`. A step's `status` is
derived, never stored. `nextStep()` past the last visible step submits the flow.

## Restoring values

`cube/core/restore.ts` puts a tree in the shape of `getValues()` back into the cubes. It has two callers:

| | Persist hydration | `initialData` |
|---|---|---|
| Meaning | a draft | a result the server already has |
| Field baseline | unchanged, so the form is dirty | the restored values |
| `resolve` of the node | runs as usual | starts as `resolved` |
| Paginated list | its saved window | its first page |

`Persist` (`cube/core/persist.ts`) saves after every cycle, debounced. Flow navigation is stored under
`__flows` and page windows under `__pagination`, both outside `pick` / `omit`.

## React

- **`useForm`** wraps the public node in a Proxy that records the cubes the component read state from
  (`STATE_KEYS`; pagination, sort and navigation names only on their own nodes). `getSnapshot` compares
  the `stateVersion` of those cubes, so a component re-renders for what it read and for nothing else.
  The previous render's reads are kept for one render, because React calls `getSnapshot` before the
  new ones exist.
- **Subtrees.** A child component calls `useForm(props.node)` on a node it was given and gets its own
  tracking scope.
- **`usePalistor`** makes one store per component instance, held until the first commit. It passes the
  values of `<PalistorProvider>` to the constructor, so the server's HTML is already translated, and
  sends later changes in an effect.
- `usePersist`, `useTranslator`, `useNotifier`, `useStoreContext` are effects over store methods, for
  stores made with `new Palistor`.

## Types

The runtime is typed loosely inside (`cube/core/config.ts`). The types users see are written by hand in
`cube/types/` and attached at the entry:

| File | Contents |
|---|---|
| `store.ts` | config, proxies, lists, filter, sort, pagination, field mapping, `ProxyStore` |
| `options.ts` | constructor options, `InitialData`, the `Palistor` instance |
| `resolve.ts`, `persist.ts`, `flow.ts` | the contracts of these features |
| `react.ts` | the overloads of `useForm`, the provider's props |

The class and `useForm` are cast to these types in `cube/index.ts`; the other functions declare them in
their own signatures. A change of behavior therefore needs its type changed by hand.
`cube/contract/surface.test.tsx` checks the list of exports.

The package entry `index.ts` re-exports `cube/index.ts`. The files in `cube/exports/` keep the subpath
imports of 0.0.x (`palistor/store/store`, `palistor/react/useForm`, …) working.

## Tests

| Directory | What it checks |
|---|---|
| `cube/contract/` | public behavior, through the public API only; one directory per slice (A: form, B: resolve, C: lists, D: context, E: filter, F: persist, G: pagination, H: field mapping, I: flows, J: context dependencies and suspense) |
| `cube/core/*.test.*` | the core's own rules |
| `cube/react/`, `cube/ssr/` | render counts, type checks, server render and hydration |
| `cube/bench/` | benchmarks (`npm run bench`) |
| `tests/skills/`, `tests/cli/` | the agent skills and `palistor init` |
| `app-demo/e2e/` | the demo in a real Next.js app (Playwright) |

The contract tests came from 0.0.x: they define what "the same behavior" means. A change that has to
edit one of them changes the public contract and belongs in the README's migration section.

/**
 * The constructor's side of the public types: options, `initialData`, the
 * store instance and the type of the `Palistor` class value.
 */

import type { Registry } from "../core/registry";
import type { InferFlowSteps } from "./flow";
import type { NotifyFn } from "./resolve";
import type {
  ExtractValues,
  FieldMapping,
  PagedResult,
  ProxyStore,
  ProxyStoreOptions,
  TranslateFn,
  TypedListNode,
} from "./store";

// ─── initialData ─────────────────────────────────────────────────────────────

type IsAny<T> = 0 extends 1 & T ? true : false;

/** A list in `initialData`: its rows, or its first page the way a paginated resolver returns it. */
type InitialList<TRow> = TRow[] | PagedResult<TRow>;

/** Rows carry the entity id whether or not the template declares an `id` leaf (the registry keys them by `String(id)`). */
type WithRowId<TRow, TSource> = "id" extends keyof TSource ? TRow : TRow & { id?: string | number };

/** The value type of a leaf config node, exactly as `ExtractValues` (and so `getValues()`) types it. */
type LeafValue<TNode> = ExtractValues<{ leaf: TNode }>["leaf"];

/**
 * A row of a `defineList<TEntity>` list: any subset of the entity's keys. The
 * entity type does not say which of its keys the template declares as nested
 * lists, so a key holding an array of objects accepts both what the entity
 * type says and the list forms (partial rows, a first page).
 */
type InitialRow<TEntity> = WithRowId<{ [K in keyof TEntity]?: InitialRowValue<TEntity[K]> }, TEntity>;

type InitialRowValue<TValue> = TValue extends ReadonlyArray<infer TItem>
  ? TItem extends Record<string, any>
    ? TValue | InitialList<InitialRow<TItem>>
    : TValue
  : TValue;

/** A row of an inline `[template, listConfig?]` list: the template's own `initialData`. */
type InitialTemplateRow<TTemplate> = WithRowId<InitialData<TTemplate>, TTemplate>;

/**
 * One config node → what `initialData` accepts for it. Same case order as
 * `ExtractValues`, plus one case: an inline list written without `as const`
 * is inferred as an array of its template, not as a tuple.
 */
type InitialNode<TNode> = IsAny<TNode> extends true
  ? any
  : [InferFlowSteps<TNode>] extends [never]
    ? TNode extends TypedListNode<infer TEntity>
      ? InitialList<InitialRow<TEntity>>
      : TNode extends readonly [infer TTemplate, ...any[]]
        ? InitialList<InitialTemplateRow<TTemplate>>
        : TNode extends ReadonlyArray<infer TTemplate>
          ? InitialList<InitialTemplateRow<TTemplate>>
          : TNode extends { value: any }
            ? LeafValue<TNode>
            : TNode extends Record<string, any>
              ? InitialData<TNode>
              : never
    : { [Step in InferFlowSteps<TNode>[number] as Step["key"]]?: InitialData<Step["config"]> };

/**
 * The `initialData` constructor option for a config: results the server
 * already has, in the shape of `store.getValues()` with every key optional.
 *
 * - leaf → its value (exactly the value type; a key that is absent is not touched);
 * - group, flow step → the same rule for its children;
 * - list (`defineList` or `[template, listConfig?]`) → an array of rows, or
 *   the first page as a paginated resolver returns it
 *   (`{ items, total?, nextCursor?, hasMore? }`, see {@link PagedResult}).
 *   A row is partial too, and a nested list inside a row follows the same rule.
 *
 * The type does not know whether a list is paginated: both list forms are
 * accepted everywhere. With `config: x as any` it is `Record<string, any>`.
 *
 * @example
 * ```ts
 * const config = { search: { value: "" }, customers: defineList<Customer>({ template, resolve }) };
 * const data: InitialData<typeof config> = { customers: { items: rows, total: 240 } };
 * ```
 */
export type InitialData<TConfig> = IsAny<TConfig> extends true
  ? Record<string, any>
  : { [K in keyof TConfig as K extends keyof ExtractValues<TConfig> ? K : never]?: InitialNode<TConfig[K]> };

// ─── new Palistor(options) ───────────────────────────────────────────────────

/**
 * Options of `new Palistor(options)` and `usePalistor(options)`: the base ones
 * ({@link ProxyStoreOptions}: `config`, `initialValues`, `context`,
 * `fieldMapping`) plus what a server render needs to be in the constructor.
 */
export interface PalistorOptions<
  TConfig extends Record<string, any>,
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  TMapping extends FieldMapping = {},
> extends ProxyStoreOptions<TConfig, TMapping> {
  /**
   * The translation function, applied before the tree is built: function-valued
   * `label` / `placeholder` / `description`, computed flags and `validate` get
   * it from the first render on, with no effect in between.
   * `store.setTranslator` (or `useTranslator`) replaces it later.
   */
  translator?: TranslateFn;
  /**
   * The notification function resolver `onError` callbacks reach as
   * `ctx.notify`. `store.setNotifier` (or `useNotifier`) replaces it later.
   */
  notifier?: NotifyFn;
  /**
   * Server mode: the store starts nothing by itself — no resolver, no page
   * fetch, no flow entry — until `store.start()`; whatever would have started
   * reads `loading: true`. Default: `typeof window === "undefined"`.
   */
  server?: boolean;
  /**
   * Results the server already has, in the shape of `getValues()` (see
   * {@link InitialData}). A node with `resolve` that gets data starts as
   * `resolved`, in the state its resolver's result would have left, and
   * re-runs on its declared `deps` / `contextDeps`, a filter or page-key
   * change, and `reload()`. Constructor only: there is no way to hand request
   * data to a store that outlives the request. `NoInfer`: the config type is
   * inferred from `config`, never from the data.
   */
  initialData?: InitialData<NoInfer<TConfig>>;
}

/**
 * A store instance: the `ProxyStore` surface plus entity maintenance and
 * `start()`. Assignable wherever a `ProxyStore<TConfig, TMapping>` is expected.
 *
 * @example
 * const store = new Palistor({ config: myConfig, initialValues: { … } });
 * store.proxy.email.value = "test@example.com";
 * store.submit();
 */
export interface Palistor<
  TConfig extends Record<string, any>,
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  TMapping extends FieldMapping = {},
> extends ProxyStore<TConfig, TMapping> {
  /** @internal The config object the store was built from. */
  readonly rootConfig: Record<string, any>;
  /** @internal The `fieldMapping` option as passed (internal → external). */
  readonly fieldMapping: FieldMapping;
  /** @internal The entity registry: rows, ownership, template bindings, the resolved cache. */
  readonly entityRegistry: Registry;

  /**
   * Rename an entity: move it from `oldId` to `newId` everywhere it is
   * referenced (lists, cached pages, bindings). No-op when `oldId` does not exist.
   */
  rekey(oldId: string, newId: string): void;

  /**
   * Forget that an entity was resolved through a template, so the next mount of
   * `useForm(entity, template)` runs the resolve again.
   *
   * - `invalidate(id)` — every template of the entity
   * - `invalidate(id, templateNode)` — that pair only
   */
  invalidate(id: string, templateNode?: object): void;

  /**
   * Runs what the store starts by itself: every flow enters its active step,
   * the eager resolves start, and so does every resolve that was read
   * meanwhile. Outside server mode the constructor has already called it; in
   * server mode it is the explicit start (a script or a test in Node).
   * Idempotent.
   */
  start(): void;
}

/** The type of the `Palistor` class value. */
export interface PalistorConstructor {
  new <
    TConfig extends Record<string, any>,
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    const TMapping extends FieldMapping = {},
  >(
    options: PalistorOptions<TConfig, TMapping>,
  ): Palistor<TConfig, TMapping>;
  readonly prototype: Palistor<any, any>;
}

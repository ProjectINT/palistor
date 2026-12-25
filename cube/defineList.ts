import type {
  FilterBlock,
  ListResolveConfig,
  ListResolver,
  PaginationConfig,
  SortBlock,
  TemplateConfig,
  TypedListNode,
} from "./types";

interface DefineListConfig<TEntity extends Record<string, any>> {
  template: TemplateConfig<TEntity>;
  /**
   * Declared filter block. The common case is a plain object, Relay-style
   * (`filter: { search: "", brand: null }` — literal defaults become filter
   * fields whose values reach the resolver via `ctx.filter.params`); a field
   * that declares `where` filters client-side and never issues a request.
   */
  filter?: FilterBlock<TEntity>;
  /**
   * Declared sort block: `true` sorts by any template leaf, or name the
   * sortable fields. Controls are on `list.sort`.
   */
  sort?: SortBlock<TEntity>;
  resolve?: {
    resolver: ListResolver<TEntity>;
    deps?: string[];
    onError?: (error: unknown, ctx: { notify: (msg: string) => void }) => void;
    /**
     * Opt-in pagination with page-level caching: the resolver receives
     * `ctx.page` and may return `{ items, total }`; switching to an
     * already-loaded page never calls the resolver.
     */
    pagination?: PaginationConfig;
    options?: ListResolveConfig["options"];
  };
}

/** A typed list node for a config: `[template, { resolve?, filter?, sort? }?]`, branded with the entity type. */
export function defineList<TEntity extends Record<string, any>>(
  config: DefineListConfig<TEntity>,
): TypedListNode<TEntity> {
  const node: unknown[] = [config.template];
  if (config.resolve || config.filter || config.sort) {
    const listConfig: Record<string, unknown> = {};
    if (config.resolve) listConfig.resolve = config.resolve;
    if (config.filter) listConfig.filter = config.filter;
    if (config.sort) listConfig.sort = config.sort;
    node.push(listConfig);
  }
  return node as unknown as TypedListNode<TEntity>;
}

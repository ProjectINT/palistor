/**
 * What the pagination tests read below the public surface: a list's page cache
 * (`ListCube.pager` — families, pages, status, the current query key), the
 * window's ids, and two internal entry points (a background revalidation of
 * one ordinal, an explicit fetch of one).
 */
import { cubeOf } from "../../core";

export interface Paging {
  /** The page cache (`Pager`); undefined on a plain list. */
  p: any;
  /** The window's ids, without waking the lazy fetch. */
  itemIds(): string[];
  /** Background revalidation of one ordinal. */
  revalidate(ordinal: number): void;
  /** An explicit fetch of one ordinal. */
  fetch(ordinal: number): Promise<unknown>;
}

export function paging(list: any): Paging {
  const cube = cubeOf(list) as any;
  const pager = cube?.pager;
  return {
    p: pager,
    itemIds: () => cube.windowIds(),
    revalidate: (o) => pager.revalidate(o),
    fetch: (o) => pager.fetchPage(o),
  };
}

/** The current family of a paginated list. */
export const familyOf = (p: any) => p.families.get(p.currentQueryKey);

export const ownerOf = (store: any, id: string) => store.entityRegistry.ownerOf(id);

/** The list's own (spread) keys, pinned by the tests. */
export const LIST_SPREAD_KEYS = [
  "items", "length", "loading", "dirty", "error", "resolveStatus",
  "add", "remove", "getById", "setItems", "map", "getValues", "reload",
];

export const PAGINATION_SPREAD_KEYS = [
  "page", "pageSize", "pageCount", "total", "serverTotal", "hasNextPage", "hasPrevPage",
  "isFetching", "isInitialLoading", "isPreviousData", "isStaleFromStorage", "pendingAdds", "scrollAnchor",
  "setPage", "nextPage", "prevPage", "refetch", "invalidate", "prefetch", "setPageSize",
  "discardPendingAdds", "setScrollAnchor",
];

export const INFINITE_SPREAD_KEYS = ["isFetchingNextPage", "loadedPages", "loadMore"];

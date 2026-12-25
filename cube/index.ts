/**
 * The public surface of Palistor: the class, the hooks, the config helpers and
 * every public type. The package root (index.ts) and the subpath entries
 * (cube/exports/) re-export from here.
 *
 * The core (cube/core) runs untyped configs; the public types (cube/types) are
 * laid over it in this file.
 */

import type { FieldMapping, Palistor as PalistorStore, PalistorConstructor, PersistDriver, UseForm } from "./types";
import { Palistor as PalistorClass } from "./palistor";
import { useForm as useFormHook } from "./react/useForm";
import { localStorageDriver as localDriver, sessionStorageDriver as sessionDriver } from "./core";

// ============================================================================
// Store
// ============================================================================

export const Palistor = PalistorClass as unknown as PalistorConstructor;
export type Palistor<
  TConfig extends Record<string, any>,
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  TMapping extends FieldMapping = {},
> = PalistorStore<TConfig, TMapping>;
export type { InitialData, PalistorOptions } from "./types";

// ============================================================================
// Config, node and value types
// ============================================================================

export type {
  FlowProxyNode,
  FlowStepProxy,
  FlowStepsProxy,
  TranslateFn,
  FormConfig,
  MaybeComputed,
  MaybeTranslatable,
  DeepPartialValues,
  FieldTypeMeta,
  ConfigNode,
  FieldProxyNode,
  GroupProxyNode,
  ConfigProxy,
  FieldMapping,
  ApplyFieldMapping,
  ValidateExternalConfig,
  ConfigKeyError,
  ExternalConfig,
  ExternalConfigNode,
  RawStoreProxy,
  RawStoreProxyMarker,
  ExtractValues,
  ProxyStoreOptions,
  ProxyStore,
  Unsubscribe,
  PalistorProxy,
  PalistorRef,
  PalistorList,
  PalistorEntityProxy,
  TypedListNode,
  ListResolveContext,
  ListResolver,
  TemplateConfig,
  InferEntity,
  ListProxyNode,
  FilterBlock,
  FilterFieldConfig,
  FilterProxyNode,
  PaginationConfig,
  PageMode,
  PageRequest,
  PagedResult,
  SortBlock,
  SortDirection,
  SortFieldConfig,
  SortKey,
  SortProxyNode,
  SortRequest,
} from "./types";

// ============================================================================
// Resolve
// ============================================================================

export type { Resolve, NotifyFn, ResolveErrorContext, ResolveStatus } from "./types";

// ============================================================================
// React
// ============================================================================

export const useForm = useFormHook as unknown as UseForm;
export { usePalistor } from "./react/usePalistor";
export { PalistorProvider, usePalistorContext } from "./react/provider";
export type { PalistorProviderProps } from "./types";
export { usePersist } from "./react/usePersist";
export { useTranslator } from "./react/useTranslator";
export { useNotifier } from "./react/useNotifier";
export { useStoreContext } from "./react/useStoreContext";

// ============================================================================
// Persist
// ============================================================================

export const localStorageDriver: PersistDriver = localDriver;
export const sessionStorageDriver: PersistDriver = sessionDriver;
export type { PersistDriver, PersistManager, PersistOptions } from "./types";

// ============================================================================
// Config helpers
// ============================================================================

export { defineList } from "./defineList";
export { defineFlow, defineStep } from "./defineFlow";
export { defineFieldMapping } from "./defineFieldMapping";
export type {
  AnyFlowStep,
  DefineFlowOptions,
  FlowError,
  FlowNode,
  FlowStep,
  FlowValues,
  StepStatus,
} from "./types";

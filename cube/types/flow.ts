/** Flow contracts: steps, the flow node in a config, the options of defineFlow (cube/core/flow.ts runs them). */

import type { ExtractValues, ProxyStore } from "./store";

// ─── Step types ───────────────────────────────────────────────────────────────

/**
 * Flow step status — a computed step-proxy property derived from navigation
 * state (currentStepKey + visited set). Not a leaf node: never appears in
 * values, submit payloads or persisted state.
 *
 * - `null`        — the step has not been visited yet
 * - `"active"`    — the current step
 * - `"completed"` — was active, then left (forward or back)
 */
export type StepStatus = "active" | "completed" | null;

/** Flow validation error — same shape as in SubmitResult. */
export interface FlowError {
  path: string;
  message: string;
}

/**
 * Result of defineStep: the step's group config + its key within the flow.
 * defineFlow expands steps into regular child groups of the flow node.
 */
export interface FlowStep<
  K extends string = string,
  C extends Record<string, any> = Record<string, any>,
> {
  readonly key: K;
  readonly config: C;
}

export type AnyFlowStep = FlowStep<string, Record<string, any>>;

/** Flow values — all steps by key (accumulated state). */
export type FlowValues<S extends readonly AnyFlowStep[]> = {
  [Step in S[number] as Step["key"]]: ExtractValues<Step["config"]>;
};

// ─── FlowNode (brand) ─────────────────────────────────────────────────────────

declare const __flowBrand: unique symbol;

/**
 * A flow node in the config tree: a regular group (steps are child groups by
 * key), branded with the step tuple for proxy type inference.
 */
export type FlowNode<S extends readonly AnyFlowStep[]> = {
  readonly [__flowBrand]: S;
} & {
  [Step in S[number] as Step["key"]]: Step["config"];
};

/** Extract the step tuple from a FlowNode (never when the node is not a flow). */
export type InferFlowSteps<T> = T extends { readonly [__flowBrand]: infer S extends readonly AnyFlowStep[] }
  ? S
  : never;

// ─── defineFlow options ──────────────────────────────────────────────────────

export interface DefineFlowOptions<S extends readonly AnyFlowStep[]> {
  /** Ordered array of steps (defineStep). The order drives nextStep(). */
  steps: S;
  /** Flow-level submit: invoked by the standard submit pipeline over all steps. */
  onSubmit?: (
    values: FlowValues<S>,
    store: ProxyStore<any>,
    parent?: any,
  ) => Promise<unknown> | unknown;
  /** Group-level value transformation before submit. */
  beforeSubmit?: (values: FlowValues<S>) => FlowValues<S> | Promise<FlowValues<S>>;
  /** Post-processing after a successful onSubmit. */
  afterSubmit?: (result: unknown, actions: { reset: () => void }) => void | Promise<void>;
}

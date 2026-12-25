import { CONFIG_PROPS, FLOW_STEPS_PROP } from "./core";
import type { AnyFlowStep, DefineFlowOptions, FlowNode, FlowStep } from "./types";

/**
 * Names a step cannot take: service keys, the group's spread keys and the
 * flow's. The flow node answers them itself, and
 * `current` / `length` belong to flow.steps.
 */
const RESERVED_STEP_KEYS = new Set<string>([
  ...CONFIG_PROPS,
  "value", "submitting", "dirty", "revalidate", "loading", "values", "submit", "reset",
  "currentStepKey", "currentStepIndex", "canGoBack", "history", "errors", "steps", "nextStep", "back", "goTo", "validate",
  "setValues", "current", "length",
]);

/** `status` is the step's computed navigation status: a config field cannot take it. */
const RESERVED_STEP_CONFIG_KEYS = ["status"];

/**
 * Wrap a group config into a flow step.
 *
 * A step config is a regular Palistor group node (fields, isVisible,
 * validate, resolve, onSubmit, …) plus the flow lifecycle callbacks
 * `onEnter` / `onReady`.
 *
 * @example
 * defineStep("welcome", {
 *   name: { value: "", isRequired: true },
 *   onSubmit: async (values, store, { nextStep }) => { nextStep(); },
 * })
 */
export function defineStep<const K extends string, const C extends Record<string, any>>(
  key: K,
  config: C & { status?: never },
): FlowStep<K, C> {
  if (typeof key !== "string" || key.length === 0) {
    throw new Error("[palistor] defineStep: key must be a non-empty string.");
  }
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new Error(`[palistor] defineStep("${key}"): config must be a plain object (group node).`);
  }
  if ("value" in config) {
    throw new Error(`[palistor] defineStep("${key}"): step config must be a group node — a "value" key makes it a leaf.`);
  }
  for (const reserved of RESERVED_STEP_CONFIG_KEYS) {
    if (reserved in config) {
      throw new Error(
        `[palistor] defineStep("${key}"): "${reserved}" is reserved — the flow exposes it as a computed step property.`,
      );
    }
  }
  return { key, config: config as C };
}

/**
 * Build a flow node from an ordered array of steps.
 *
 * The returned node is a regular group in the config tree (steps become child
 * groups under their keys) plus the `__flowSteps` marker with their order (a
 * service key, never a child or a value). It takes part in values / persist /
 * dirty like any group; the marker makes it a FlowCube with navigation, step
 * statuses and history (cube/core/flow.ts).
 *
 * @example
 * const onboarding = defineFlow({
 *   steps: [
 *     defineStep("welcome", { name: { value: "", isRequired: true } }),
 *     defineStep("summary", {}),
 *   ],
 *   onSubmit: async (allValues, store) => api.completeOnboarding(allValues),
 * });
 */
export function defineFlow<const S extends readonly AnyFlowStep[]>(
  options: DefineFlowOptions<S>,
): FlowNode<S> {
  const { steps, onSubmit, beforeSubmit, afterSubmit } = options;
  if (!Array.isArray(steps) || steps.length === 0) {
    throw new Error("[palistor] defineFlow: `steps` must be a non-empty array of defineStep(...) results.");
  }
  const node: Record<string, unknown> = {};
  const keys: string[] = [];
  for (const step of steps as readonly AnyFlowStep[]) {
    if (!step || typeof step !== "object" || typeof step.key !== "string" || !step.config) {
      throw new Error("[palistor] defineFlow: each entry of `steps` must be created via defineStep(key, config).");
    }
    if (RESERVED_STEP_KEYS.has(step.key)) {
      throw new Error(`[palistor] defineFlow: step key "${step.key}" is reserved by the flow/group proxy API.`);
    }
    if (keys.includes(step.key)) throw new Error(`[palistor] defineFlow: duplicate step key "${step.key}".`);
    node[step.key] = step.config;
    keys.push(step.key);
  }
  if (onSubmit) node.onSubmit = onSubmit;
  if (beforeSubmit) node.beforeSubmit = beforeSubmit;
  if (afterSubmit) node.afterSubmit = afterSubmit;
  node[FLOW_STEPS_PROP] = keys;
  return node as unknown as FlowNode<S>;
}

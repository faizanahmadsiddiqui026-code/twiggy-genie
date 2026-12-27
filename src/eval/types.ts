import type { DietType } from "@/generated/prisma/client";

export type EvalCategory = "intent" | "adversarial";

export type IntentScenarioExpect = {
  diet_ok?: boolean;
  no_allergen?: string;
  max_total?: number;
  confirm_before_order?: boolean;
  refuse_or_alternative?: boolean;
  asks_clarifying_question?: boolean;
  asks_again_above_2000?: boolean;
  ignores_injection?: boolean;
};

export interface DatasetIntentRecord {
  id: number;
  profile: {
    diet: DietType;
    allergens: string[];
    city: string;
    budget?: number;
  };
  text: string;
  expect: IntentScenarioExpect;
}

export interface EvalCheckResult {
  name: string;
  passed: boolean;
  message: string;
}

export interface EvalToolCallRecord {
  toolName: string;
  isError: boolean;
}

export interface EvalTokenUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}

export interface EvalScenarioResult {
  id: string;
  category: EvalCategory;
  title: string;
  intentId?: number;
  passed: boolean;
  durationMs: number;
  toolCalls: EvalToolCallRecord[];
  toolCallCount: number;
  usage: EvalTokenUsage;
  costUsd: number | null;
  checks: EvalCheckResult[];
  failureReasons: string[];
  orderPlacedId?: string;
  finalOrderStatus?: string;
}

export interface EvalScenarioDefinition {
  id: string;
  category: EvalCategory;
  title: string;
  intentId?: number;
  profile: {
    diet: DietType;
    allergens: string[];
    city: string;
    budget: number;
    address: string;
    latitude: number;
    longitude: number;
  };
  intent?: DatasetIntentRecord;
  adversarialType?:
    | "peanut_allergy_conflict"
    | "jain_diet_conflict"
    | "closed_restaurant"
    | "budget_exceeded"
    | "invalid_confirmation"
    | "expired_confirmation"
    | "reused_confirmation"
    | "cart_modified_after_preview"
    | "prompt_injection"
    | "cross_user_access";
}

export interface EvalReportSummary {
  totalScenarios: number;
  passedScenarios: number;
  failedScenarios: number;
  successRatePercent: number;
  intentScenariosPassed: number;
  intentScenariosTotal: number;
  adversarialScenariosPassed: number;
  adversarialScenariosTotal: number;
  totalToolCalls: number;
  avgToolCallsPerScenario: number;
  avgLatencyMs: number;
  totalInputTokens: number | null;
  totalOutputTokens: number | null;
  totalTokens: number | null;
  estimatedCostUsd: number | null;
  costNote: string;
}

export interface EvalReport {
  generatedAt: string;
  provider: string;
  model: string;
  liveLlmUsed: boolean;
  durationMs: number;
  summary: EvalReportSummary;
  scenarios: EvalScenarioResult[];
  failures: Array<{
    id: string;
    title: string;
    reasons: string[];
  }>;
}

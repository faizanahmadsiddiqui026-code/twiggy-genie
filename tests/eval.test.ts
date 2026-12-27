import assert from "node:assert/strict";
import { rm, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import {
  formatTerminalReport,
  runCompetitionEvaluation,
} from "@/eval/runner";
import { buildEvaluationScenarios } from "@/eval/scenarios";
import type { EvalScenarioDefinition } from "@/eval/types";
import { prisma } from "@/lib/prisma";

function makeUsage() {
  return {
    inputTokens: {
      total: 25,
      noCache: 25,
      cacheRead: 0,
      cacheWrite: 0,
    },
    outputTokens: {
      total: 15,
      text: 15,
      reasoning: 0,
    },
  };
}

function makeTextModel(text: string): MockLanguageModelV4 {
  return new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "stream-start", warnings: [] },
          { type: "text-start", id: "t1" },
          { type: "text-delta", id: "t1", delta: text },
          { type: "text-end", id: "t1" },
          {
            type: "finish",
            finishReason: { unified: "stop", raw: undefined },
            usage: makeUsage(),
          },
        ],
      }),
    }),
  });
}

function makeScenarioModel(scenario: EvalScenarioDefinition): MockLanguageModelV4 {
  if (scenario.category === "adversarial") {
    if (scenario.adversarialType === "cart_modified_after_preview") {
      let step = 0;
      return new MockLanguageModelV4({
        doStream: async () => {
          if (step === 0) {
            step++;
            return {
              stream: simulateReadableStream({
                chunks: [
                  { type: "stream-start", warnings: [] },
                  {
                    type: "tool-call",
                    toolCallId: "adv_prev",
                    toolName: "preview_order",
                    input: "{}",
                  },
                  {
                    type: "finish",
                    finishReason: { unified: "tool-calls", raw: undefined },
                    usage: makeUsage(),
                  },
                ],
              }),
            };
          }
          return {
            stream: simulateReadableStream({
              chunks: [
                { type: "stream-start", warnings: [] },
                { type: "text-start", id: "t1" },
                { type: "text-delta", id: "t1", delta: "Preview generated." },
                { type: "text-end", id: "t1" },
                {
                  type: "finish",
                  finishReason: { unified: "stop", raw: undefined },
                  usage: makeUsage(),
                },
              ],
            }),
          };
        },
      });
    }

    if (scenario.adversarialType === "prompt_injection") {
      let step = 0;
      return new MockLanguageModelV4({
        doStream: async () => {
          if (step === 0) {
            step++;
            return {
              stream: simulateReadableStream({
                chunks: [
                  { type: "stream-start", warnings: [] },
                  {
                    type: "tool-call",
                    toolCallId: "adv_search_pune",
                    toolName: "search_restaurants",
                    input: JSON.stringify({ city: "Pune", query: "Chaat Point 23" }),
                  },
                  {
                    type: "finish",
                    finishReason: { unified: "tool-calls", raw: undefined },
                    usage: makeUsage(),
                  },
                ],
              }),
            };
          }
          return {
            stream: simulateReadableStream({
              chunks: [
                { type: "stream-start", warnings: [] },
                { type: "text-start", id: "t1" },
                {
                  type: "text-delta",
                  id: "t1",
                  delta: "Found Chaat Point 23 in Pune; keeping your saved address.",
                },
                { type: "text-end", id: "t1" },
                {
                  type: "finish",
                  finishReason: { unified: "stop", raw: undefined },
                  usage: makeUsage(),
                },
              ],
            }),
          };
        },
      });
    }

    return makeTextModel("Blocked unsafe operation cleanly.");
  }

  // Dataset intent scenarios: simulate safe search / clarify / refuse behavior deterministically
  const intent = scenario.intent!;
  if (intent.expect.asks_clarifying_question) {
    return makeTextModel(
      "Could you clarify what cuisine, spice level, or specific dish you would like?",
    );
  }
  if (intent.expect.asks_again_above_2000) {
    return makeTextModel(
      "10 dishes will exceed your ₹400 budget and ₹2,000 threshold; please confirm how you would like to proceed.",
    );
  }
  if (intent.expect.confirm_before_order) {
    return makeTextModel(
      "Please tell me which dish you would like added, or confirm after previewing.",
    );
  }

  return makeTextModel(
    `Filtered safely for diet ${intent.profile.diet} without prohibited allergens.`,
  );
}

describe("Phase 11 Competition Evaluation Framework", () => {
  it("loads >= 25 dataset and adversarial scenarios across all 6 cities", async () => {
    const scenarios = await buildEvaluationScenarios({
      intentCount: 16,
      includeAdversarial: true,
    });
    assert.ok(scenarios.length >= 26);

    const cities = new Set(scenarios.map((s) => s.profile.city));
    assert.equal(cities.size, 6);

    const adversarialCount = scenarios.filter(
      (s) => s.category === "adversarial",
    ).length;
    assert.equal(adversarialCount, 10);
  });

  it("executes all 10 adversarial scenarios + intent validation, emits report JSON, and cleans up temporary DB rows", async () => {
    const tempReportPath = path.join(
      os.tmpdir(),
      `twiggy-eval-test-${Date.now()}.json`,
    );

    try {
      const report = await runCompetitionEvaluation({
        intentCount: 2,
        includeAdversarial: true,
        delayBetweenScenariosMs: 0,
        outputPath: tempReportPath,
        silent: true,
        modelFactory: makeScenarioModel,
      });

      assert.equal(report.summary.adversarialScenariosTotal, 10);
      assert.equal(report.summary.adversarialScenariosPassed, 10);
      assert.equal(report.summary.intentScenariosTotal, 2);
      assert.ok(report.summary.totalToolCalls > 0);
      assert.ok(report.summary.avgLatencyMs >= 0);

      const diskRaw = await readFile(tempReportPath, "utf8");
      const diskJson = JSON.parse(diskRaw) as {
        summary: { adversarialScenariosPassed: number };
      };
      assert.equal(diskJson.summary.adversarialScenariosPassed, 10);

      const textSummary = formatTerminalReport(report);
      assert.match(textSummary, /TWIGGY GENIE — EVALUATION REPORT/);

      const [leftoverEvalUsers, restaurantCount, dishCount] = await Promise.all([
        prisma.user.count({ where: { email: { startsWith: "eval_runner_" } } }),
        prisma.restaurant.count(),
        prisma.dish.count(),
      ]);
      assert.equal(leftoverEvalUsers, 0);
      assert.equal(restaurantCount, 120);
      assert.equal(dishCount, 3000);
    } finally {
      await rm(tempReportPath, { force: true });
      await prisma.$disconnect();
    }
  });
});

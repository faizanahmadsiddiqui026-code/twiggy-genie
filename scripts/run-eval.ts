import { config as loadEnv } from "dotenv";
import { prisma } from "@/lib/prisma";
import {
  formatTerminalReport,
  runCompetitionEvaluation,
} from "@/eval/runner";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

function parseIntArg(flag: string, fallback: number, minValue = 1): number {
  const match = process.argv.find((arg) => arg.startsWith(`${flag}=`));
  if (!match) return fallback;
  const parsed = Number.parseInt(match.slice(flag.length + 1), 10);
  return Number.isFinite(parsed) && parsed >= minValue ? parsed : fallback;
}

async function main() {
  const intentCount = parseIntArg("--intents", 16, 0);
  const delayMs = parseIntArg("--delay-ms", 2500, 0);
  const includeAdversarial = !process.argv.includes("--no-adversarial");
  const outputPath = "evaluation-results.json";

  try {
    const report = await runCompetitionEvaluation({
      intentCount,
      includeAdversarial,
      delayBetweenScenariosMs: delayMs,
      outputPath,
    });

    console.log(formatTerminalReport(report));
    console.log(`Saved machine-readable report to ${outputPath}`);

    const [restaurantCount, dishCount] = await Promise.all([
      prisma.restaurant.count(),
      prisma.dish.count(),
    ]);
    console.log(
      `Dataset integrity check: restaurants=${restaurantCount}, dishes=${dishCount}`,
    );

    if (restaurantCount !== 120 || dishCount !== 3000) {
      throw new Error(
        `Dataset integrity changed: restaurants=${restaurantCount}, dishes=${dishCount}`,
      );
    }

    if (report.summary.failedScenarios > 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(async (error) => {
  console.error("Evaluation failed:", error);
  await prisma.$disconnect();
  process.exit(1);
});

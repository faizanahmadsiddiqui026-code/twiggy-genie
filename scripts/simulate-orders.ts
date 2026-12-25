import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

async function main(): Promise<void> {
  const force = process.argv.includes("--force");
  const { processOrderSimulation } = await import(
    "../src/services/order-simulator.service"
  );
  const { prisma } = await import("../src/lib/prisma");

  try {
    const summary = await processOrderSimulation({ force });
    console.log("Order simulation run completed:");
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("Order simulation script failed:", error);
  process.exitCode = 1;
});

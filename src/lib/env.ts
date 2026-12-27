import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1).optional(),
  DIRECT_URL: z.string().min(1).optional(),
  GROQ_API_KEY: z.string().min(1).optional(),
  GROQ_MODEL: z.string().min(1).default("openai/gpt-oss-20b"),
  AUTH_SECRET: z.string().min(1).optional(),
  APP_URL: z.string().url().default("http://localhost:3000"),
  MCP_SERVER_URL: z.string().url().optional(),
  DELIVERY_AVG_SPEED_KMH: z.coerce.number().positive().max(120).default(24),
  DELIVERY_BUFFER_MINUTES: z.coerce.number().nonnegative().max(120).default(5),
  ORDER_CONFIRMATION_TTL_SECONDS: z.coerce.number().int().positive().max(3600).default(300),
  CRON_SECRET: z.string().min(1).optional(),
  SIMULATOR_DELAY_PLACED_SEC: z.coerce.number().int().positive().max(3600).default(15),
  SIMULATOR_DELAY_ACCEPTED_SEC: z.coerce.number().int().positive().max(3600).default(20),
  SIMULATOR_DELAY_PREPARING_SEC: z.coerce.number().int().positive().max(3600).default(45),
  SIMULATOR_DELAY_OUT_FOR_DELIVERY_SEC: z.coerce.number().int().positive().max(3600).default(60),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Parses and returns validated environment variables for server-side modules.
 */
export function getServerEnv(): ServerEnv {
  return serverEnvSchema.parse({
    DATABASE_URL: process.env.DATABASE_URL || undefined,
    DIRECT_URL: process.env.DIRECT_URL || undefined,
    GROQ_API_KEY: process.env.GROQ_API_KEY || undefined,
    GROQ_MODEL: process.env.GROQ_MODEL || undefined,
    AUTH_SECRET: process.env.AUTH_SECRET || undefined,
    APP_URL: process.env.APP_URL || undefined,
    MCP_SERVER_URL: process.env.MCP_SERVER_URL || undefined,
    DELIVERY_AVG_SPEED_KMH: process.env.DELIVERY_AVG_SPEED_KMH || undefined,
    DELIVERY_BUFFER_MINUTES: process.env.DELIVERY_BUFFER_MINUTES || undefined,
    ORDER_CONFIRMATION_TTL_SECONDS:
      process.env.ORDER_CONFIRMATION_TTL_SECONDS || undefined,
    CRON_SECRET: process.env.CRON_SECRET || undefined,
    SIMULATOR_DELAY_PLACED_SEC:
      process.env.SIMULATOR_DELAY_PLACED_SEC || undefined,
    SIMULATOR_DELAY_ACCEPTED_SEC:
      process.env.SIMULATOR_DELAY_ACCEPTED_SEC || undefined,
    SIMULATOR_DELAY_PREPARING_SEC:
      process.env.SIMULATOR_DELAY_PREPARING_SEC || undefined,
    SIMULATOR_DELAY_OUT_FOR_DELIVERY_SEC:
      process.env.SIMULATOR_DELAY_OUT_FOR_DELIVERY_SEC || undefined,
  });
}

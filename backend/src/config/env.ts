import "dotenv/config";
import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  TRUST_PROXY_HOPS: z.coerce.number().int().nonnegative().default(0),
  API_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  API_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(600),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),

  // Next.js dev server default — must stay in sync with the frontend's actual port.
  CLIENT_URL: z.url().default("http://localhost:3000"),

  ORACLE_HOST: z.string().min(1),
  ORACLE_PORT: z.coerce.number().int().positive(),
  ORACLE_SERVICE: z.string().min(1),
  ORACLE_USER: z.string().min(1),
  ORACLE_PASSWORD: z.string().min(1),

  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().min(1).default("7d"),

   AD_URL: z.string().min(1),
  AD_BIND_FORMAT: z.enum(["upn", "dn"]).default("upn"),
  AD_DOMAIN: z.string().default(""), // required when AD_BIND_FORMAT=upn
  AD_BASE_DN: z.string().default(""), // required when AD_BIND_FORMAT=dn

  AD_MOCK_MODE: z
  .string()
  .default("false")
  .transform((value) => value.toLowerCase() === "true"),
  AD_MOCK_PASSWORD: z.string().default("1452"),

  SEAWEED_FILER_URL: z.url(),
  // Filer calls happen inside a request/response cycle, so they are capped to
  // stop a stalled storage node from holding client connections open.
  SEAWEED_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
  MAX_UPLOAD_SIZE_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(10 * 1024 * 1024),
});

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");

  // Fail before anything else boots — a bad config must never surface mid-request.
  throw new Error(`Invalid environment configuration:\n${details}`);
}

export const env = parsed.data;

export type Env = typeof env;

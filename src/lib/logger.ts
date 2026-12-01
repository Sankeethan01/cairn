import pino from "pino";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: "cairn-kb" },
  redact: ["password", "*.password", "passwordHash", "*.passwordHash", "authorization"],
  timestamp: pino.stdTimeFunctions.isoTime,
});

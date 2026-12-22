import { PrismaClient } from "@prisma/client";

export class DatabaseUnavailableError extends Error {
  constructor(message: string = "DATABASE_URL is not configured") {
    super(message);
    this.name = "DatabaseUnavailableError";
  }
}

const globalForPrisma = globalThis as unknown as { watchroomPrisma?: PrismaClient };

/**
 * Returns the shared Prisma client. Throws DatabaseUnavailableError when no
 * DATABASE_URL is configured so callers can return a clear 503 response.
 */
export function getPrisma(): PrismaClient {
  if (!process.env.DATABASE_URL || process.env.DATABASE_URL.trim().length === 0) {
    throw new DatabaseUnavailableError();
  }
  if (!globalForPrisma.watchroomPrisma) {
    globalForPrisma.watchroomPrisma = new PrismaClient({
      log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    });
  }
  return globalForPrisma.watchroomPrisma;
}

export function isDatabaseUnavailable(error: unknown): boolean {
  if (error instanceof DatabaseUnavailableError) return true;
  if (error instanceof Error) {
    return (
      error.name === "PrismaClientInitializationError" ||
      error.message.includes("Environment variable not found: DATABASE_URL") ||
      error.message.includes("Can't reach database server")
    );
  }
  return false;
}

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { ConfigError } from "@/server/config/env";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** Lazy so that `next build` does not need a database. */
export function db(): PrismaClient {
  if (!globalForPrisma.prisma) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new ConfigError("DATABASE_URL is not set. Copy .env.example to .env.");
    globalForPrisma.prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  }
  return globalForPrisma.prisma;
}

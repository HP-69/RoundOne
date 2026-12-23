import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // Not env(): `prisma generate` runs on install, before a .env exists.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});

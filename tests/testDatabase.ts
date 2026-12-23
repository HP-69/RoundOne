import { userInfo } from "node:os";

/** Always a separate database, so tests can never touch real interviews. */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? `postgresql://${userInfo().username}@localhost:5432/verdict_test`;

if (!/test/.test(new URL(TEST_DATABASE_URL).pathname))
  throw new Error("TEST_DATABASE_URL must point to a database with 'test' in its name");

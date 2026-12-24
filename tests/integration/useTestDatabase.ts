import { TEST_DATABASE_URL } from "../testDatabase";

/** Runs before each test file is loaded, so no test can reach the real database. */
process.env.DATABASE_URL = TEST_DATABASE_URL;

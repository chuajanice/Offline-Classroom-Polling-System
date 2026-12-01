// Must be the FIRST import of a script: it loads apps\admin\.env before the database module reads DATABASE_URL.
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const envPath = resolve(process.cwd(), ".env");
if (existsSync(envPath) && process.loadEnvFile) process.loadEnvFile(envPath);

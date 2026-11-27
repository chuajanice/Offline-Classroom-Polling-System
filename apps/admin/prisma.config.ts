// Prisma CLI configuration for the administrator app. The schema is shared with
// the classroom app (one database, one set of migrations). Migrations are run
// from the repository root, never from here.
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "../../prisma/schema.prisma",
  datasource: {
    url: process.env["DATABASE_URL"],
  },
});

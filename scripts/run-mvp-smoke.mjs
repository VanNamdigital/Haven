import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const cde = process.argv.includes("--cde");
const result = spawnSync(
  process.execPath,
  [
    require.resolve("@playwright/test/cli"),
    "test",
    "--config",
    cde ? "playwright.cde.config.ts" : "playwright.mvp.config.ts",
    ...process.argv.slice(2).filter((arg) => arg !== "--cde"),
  ],
  {
    cwd: fileURLToPath(new URL("../frontend/", import.meta.url)),
    env: {
      ...process.env,
      DMS_MVP_E2E: "1",
      ...(cde ? { DMS_CDE_E2E: "1" } : {}),
    },
    stdio: "inherit",
  },
);
if (result.error) throw result.error;
process.exit(result.status ?? 1);

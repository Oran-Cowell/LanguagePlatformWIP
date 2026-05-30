#!/usr/bin/env node
/**
 * One-off daily translation job (for cron / Cloud Run Jobs).
 * Usage: node scripts/runTranslationJob.js [YYYY-MM-DD] [--takeover]
 */
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const { runDailyTranslationJob } = require("../dailyTranslationJob");

const args = process.argv.slice(2).filter((a) => a !== "--takeover");
const dateKey = args[0] && /^\d{4}-\d{2}-\d{2}$/.test(args[0]) ? args[0] : undefined;
const takeover = process.argv.includes("--takeover");

(async () => {
  const result = await runDailyTranslationJob({ dateKey, takeover });
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
})();

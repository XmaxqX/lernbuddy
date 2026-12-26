// First import of a script: loads the settings before the app's code reads them.
import { existsSync } from "node:fs";

const named = process.argv.find((argument) => argument.startsWith("--env="))?.slice("--env=".length);
const file = named ?? ".env.local";
if (existsSync(file)) process.loadEnvFile(file);
else if (named) {
  console.error(`There is no file "${named}".`);
  process.exit(1);
}

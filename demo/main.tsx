import "@fontsource-variable/hanken-grotesk/index.css";
import "@fontsource-variable/gabarito/index.css";
import "@fontsource/playwrite-de-grund/400.css";
import "./demo.css";

import { createRoot } from "react-dom/client";

import "./server/api";
import { loadEverything, Router } from "./router";
import { fillWithSamples } from "./server/samples";

await fillWithSamples();
const root = document.getElementById("root");
if (root) createRoot(root).render(<Router />);
setTimeout(loadEverything, 1200);
// The real app has a cron job that repeats failed work, such as notes while the AI was overloaded.
setInterval(async () => (await import("@/lib/jobs/queue")).runJobs(), 5_000);

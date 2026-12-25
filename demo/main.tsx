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

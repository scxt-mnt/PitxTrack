import "./lib/safeFetch";
import "./bridge.js";          // defines window.PITX (Supabase device-token backend, unchanged)
import "./index.css";
import { createRoot } from "react-dom/client";
import App from "./App";
import { registerSW } from "./lib/pwa";
registerSW();
createRoot(document.getElementById("root")!).render(<App />);

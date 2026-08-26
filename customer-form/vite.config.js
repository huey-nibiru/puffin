import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { ticketsApiPlugin } from "./server/tickets-api.js";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [react(), tailwindcss(), ticketsApiPlugin(env.DATABASE_URL)],
    server: {
      port: 5173,
      open: true,
    },
  };
});

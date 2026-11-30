import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { isPrivilegedKey } from "./src/lib/supabase-config";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  if (isPrivilegedKey(env.VITE_SUPABASE_PUBLISHABLE_KEY))
    throw new Error(
      "В VITE_SUPABASE_PUBLISHABLE_KEY указан серверный секрет. Сборка остановлена до его попадания в frontend. Используйте publishable key или anon key.",
    );
  return {
    plugins: [react()],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            vendor: ["react", "react-dom", "react-router-dom"],
            charts: ["recharts"],
            markdown: ["react-markdown", "remark-gfm"],
          },
        },
      },
    },
  };
});

import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const host = "127.0.0.1";

export default defineConfig(({ mode }) => mode === "template" ? {
  root: path.resolve(__dirname, "src/scenes/template"),
  publicDir: false,
  server: { host, fs: { allow: [__dirname] } },
  preview: { host },
  build: { outDir: path.resolve(__dirname, "dist-template"), emptyOutDir: true },
  plugins: [
    react(),
    viteSingleFile(),
    {
      name: "independent-template",
      apply: "build",
      generateBundle() {
        for (const id of this.getModuleIds()) {
          const file = path.relative(__dirname, id).split(path.sep).join("/");
          if (/^src\/(scenes\/canigou\/|three\/(World|market|models|village|letters)\.ts|assets\/.*\.webp|index\.css)/.test(file)) {
            this.error(`Dépendance du marché interdite dans la démonstration : ${file}`);
          }
        }
      },
    },
  ],
} : {
  plugins: [react(), tailwindcss(), viteSingleFile()],
  server: { host },
  preview: { host },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});

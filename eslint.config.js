import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  { ignores: ["dist/", "data/", "drizzle/"] },
  js.configs.recommended,
  tseslint.configs.recommended,
);

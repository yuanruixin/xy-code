import { defineConfig } from "tsdown"

const isProduction = process.env.NODE_ENV === "production"

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  target: "node22",
  fixedExtension: false,
  banner: { js: "#!/usr/bin/env node" },
  clean: true,
  sourcemap: !isProduction,
  minify: isProduction,
  define: {
    "process.env.NODE_ENV": JSON.stringify(
      isProduction ? "production" : "development",
    ),
  },
  // deps: isProduction
  //   ? { alwaysBundle: [/.*/], onlyBundle: false }
  //   : { alwaysBundle: [], onlyBundle: false },
})

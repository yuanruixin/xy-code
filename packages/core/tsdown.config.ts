import { defineConfig } from "tsdown"

const isProduction = process.env.NODE_ENV === "production"

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  target: "node22",
  dts: true,
  fixedExtension: false,
  clean: true,
  sourcemap: !isProduction,
  minify: isProduction,
  define: {
    "process.env.NODE_ENV": JSON.stringify(
      isProduction ? "production" : "development",
    ),
  },
})

import type { ToolSet } from "ai"
import { listDir } from "./list-dir.js"
import { readFile } from "./read-file.js"

export { listDir, readFile }

export const toolRegistry: ToolSet = {
  readFile,
  listDir,
}

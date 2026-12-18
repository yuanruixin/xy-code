import { tool, type Tool } from "ai"
import z from "zod"
import fs from "node:fs/promises"

type ReadFileInput = {
  filePath: string
}

export const readFile: Tool<ReadFileInput, string> = tool({
  description: "Read a file from the local filesystem.",
  inputSchema: z.object({
    filePath: z.string().describe("Absolute path to the file"),
  }),
  execute: async ({ filePath }) => {
    return await fs.readFile(filePath, "utf-8")
  },
})

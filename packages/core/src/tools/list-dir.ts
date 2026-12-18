import { tool, type Tool } from "ai"
import path from "node:path"
import z from "zod"
import fs from "node:fs/promises"

type ListDirInput = {
  path: string
  ignore?: string[] | undefined
}

export const listDir: Tool<ListDirInput, string> = tool({
  description:
    "List the contents of a directory. Returns names with type indicators (/ for directories).",
  inputSchema: z.object({
    path: z.string().default("."),
    ignore: z.array(z.string()).optional(),
  }),
  execute: async ({ path: p, ignore = [] }) => {
    const dir = path.resolve(p)
    const entries = await fs.readdir(dir, { withFileTypes: true })
    const ignored = new Set(ignore)
    return entries
      .filter((e) => !ignored.has(e.name))
      .toSorted(
        (a, b) =>
          Number(b.isDirectory()) - Number(a.isDirectory()) ||
          a.name.localeCompare(b.name),
      )
      .map((e) => (e.isDirectory() ? `${e.name}/` : e.name))
      .join("\n")
  },
})

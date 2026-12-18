import * as readline from "node:readline/promises"
import { stdout } from "node:process"
import fs from "node:fs"
import path from "node:path"
import { createDeepSeek } from "@ai-sdk/deepseek"
import { buildSystemPrompt, createAgent, toolRegistry } from "@xy-code/core"

function loadEnvFile(): void {
  let dir = process.cwd()
  while (true) {
    const envPath = path.join(dir, ".env")
    if (fs.existsSync(envPath)) {
      try {
        process.loadEnvFile(envPath)
      } catch {
        // Ignore parse errors
      }
      return
    }
    const parent = path.dirname(dir)
    if (parent === dir) break
    dir = parent
  }
}
loadEnvFile()

const apiKey = process.env.DEEPSEEK_API_KEY
if (!apiKey) {
  throw new Error("DEEPSEEK_API_KEY is not set")
}

const deepSeek = createDeepSeek({ apiKey })

const agent = createAgent({
  model: deepSeek("deepseek-flash"),
  tools: toolRegistry,
  system: buildSystemPrompt(),
  maxTurns: 5,
})

agent.subscribe((event) => {
  switch (event.type) {
    case "message_update": {
      const update = event.assistantMessageEvent
      if (update.type === "text_delta") stdout.write(update.delta)
      break
    }
    case "tool_execution_start":
      console.log(
        `\n[工具调用] ${event.toolName} ${JSON.stringify(event.args)}`,
      )
      break
    case "tool_execution_end":
      console.log(
        event.isError
          ? `[工具失败] ${event.toolName}`
          : `[工具完成] ${event.toolName}`,
      )
      break
    case "message_end":
      if (event.message.role === "assistant" && event.message.errorMessage) {
        console.error("\nError:", event.message.errorMessage)
      }
      break
  }
})

async function main() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  const ask = (q: string) => rl.question(q)

  while (true) {
    const input = (await ask("请输入你的问题\n")).trim()

    if (!input || input === "exit") break

    await agent.prompt(input)
    console.log()
  }

  rl.close()
}

void main()

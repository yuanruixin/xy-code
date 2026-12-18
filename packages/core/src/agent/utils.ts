import type { AssistantMessage, Usage } from "./types.js"

export const now = () => Date.now()

export function emptyUsage(): Usage {
  return { input: 0, output: 0, totalTokens: 0 }
}

export function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function stringifyOutput(output: unknown): string {
  if (typeof output === "string") return output
  try {
    return JSON.stringify(output) ?? String(output)
  } catch {
    return String(output)
  }
}

export function snapshotAssistant(message: AssistantMessage): AssistantMessage {
  return {
    ...message,
    usage: { ...message.usage },
    content: message.content.map((block) => ({ ...block })),
  }
}

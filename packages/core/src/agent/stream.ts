import type { TextStreamPart, ToolSet } from "ai"
import type {
  AssistantMessage,
  AssistantMessageEvent,
  ToolCallContent,
} from "./types.js"
import { snapshotAssistant, toErrorMessage } from "./utils.js"

export type PendingToolResult = {
  toolCallId: string
  toolName: string
  output: unknown
  isError: boolean
}

export type StreamHandlers = {
  onStepStart(): AssistantMessage
  onUpdate(message: AssistantMessage, event: AssistantMessageEvent): void
  onStepEnd(
    assistant: AssistantMessage,
    pendingResults: PendingToolResult[],
    finishReason: string,
    failed: boolean,
  ): void
}

export async function consumeStream<TOOLS extends ToolSet>(
  stream: AsyncIterable<TextStreamPart<TOOLS>>,
  handlers: StreamHandlers,
): Promise<{ failed: boolean }> {
  let assistant: AssistantMessage | undefined
  let textIndex = new Map<string, number>()
  let thinkingIndex = new Map<string, number>()
  let toolIndex = new Map<string, number>()
  let pendingResults: PendingToolResult[] = []
  let finishReason = "stop"
  let stepFailed = false
  let failed = false

  const startStep = () => {
    assistant = handlers.onStepStart()
    textIndex = new Map()
    thinkingIndex = new Map()
    toolIndex = new Map()
    pendingResults = []
    finishReason = "stop"
    stepFailed = false
  }

  const ensureAssistant = (): AssistantMessage => {
    if (!assistant) startStep()
    return assistant!
  }

  const endStep = () => {
    if (!assistant) return
    handlers.onStepEnd(assistant, pendingResults, finishReason, stepFailed)
    assistant = undefined
  }

  const failStep = (error: unknown, aborted: boolean) => {
    if (!assistant || stepFailed) return
    const message = aborted ? "Aborted" : toErrorMessage(error)
    assistant.stopReason = aborted ? "aborted" : "error"
    assistant.errorMessage = message
    handlers.onUpdate(assistant, {
      type: "error",
      reason: aborted ? "aborted" : "error",
      error: snapshotAssistant(assistant),
    })
    stepFailed = true
    failed = true
  }

  const ensureText = (id: string): number => {
    const current = ensureAssistant()
    let index = textIndex.get(id)
    if (index === undefined) {
      index = current.content.length
      current.content.push({ type: "text", text: "" })
      textIndex.set(id, index)
      handlers.onUpdate(current, { type: "text_start", contentIndex: index })
    }
    return index
  }

  const ensureThinking = (id: string): number => {
    const current = ensureAssistant()
    let index = thinkingIndex.get(id)
    if (index === undefined) {
      index = current.content.length
      current.content.push({ type: "thinking", thinking: "" })
      thinkingIndex.set(id, index)
      handlers.onUpdate(current, {
        type: "thinking_start",
        contentIndex: index,
      })
    }
    return index
  }

  const ensureToolCall = (id: string, name: string): number => {
    const current = ensureAssistant()
    let index = toolIndex.get(id)
    if (index === undefined) {
      index = current.content.length
      current.content.push({
        type: "toolCall",
        id,
        name,
        arguments: {},
      })
      toolIndex.set(id, index)
      handlers.onUpdate(current, {
        type: "toolcall_start",
        contentIndex: index,
        id,
        name,
      })
    }
    return index
  }

  try {
    for await (const chunk of stream) {
      switch (chunk.type) {
        case "start-step": {
          startStep()
          break
        }

        case "text-start": {
          ensureText(chunk.id)
          break
        }

        case "text-delta": {
          const contentIndex = ensureText(chunk.id)
          const block = ensureAssistant().content[contentIndex]
          if (block?.type === "text") {
            block.text += chunk.text
            handlers.onUpdate(ensureAssistant(), {
              type: "text_delta",
              contentIndex,
              delta: chunk.text,
            })
          }
          break
        }

        case "text-end": {
          const contentIndex = textIndex.get(chunk.id)
          const current = ensureAssistant()
          if (contentIndex === undefined) break
          const block = current.content[contentIndex]
          if (block?.type === "text") {
            handlers.onUpdate(current, {
              type: "text_end",
              contentIndex,
              content: block.text,
            })
          }
          break
        }

        case "reasoning-start": {
          ensureThinking(chunk.id)
          break
        }

        case "reasoning-delta": {
          const contentIndex = ensureThinking(chunk.id)
          const block = ensureAssistant().content[contentIndex]
          if (block?.type === "thinking") {
            block.thinking += chunk.text
            handlers.onUpdate(ensureAssistant(), {
              type: "thinking_delta",
              contentIndex,
              delta: chunk.text,
            })
          }
          break
        }

        case "reasoning-end": {
          const contentIndex = thinkingIndex.get(chunk.id)
          const current = ensureAssistant()
          if (contentIndex === undefined) break
          const block = current.content[contentIndex]
          if (block?.type === "thinking") {
            handlers.onUpdate(current, {
              type: "thinking_end",
              contentIndex,
              content: block.thinking,
            })
          }
          break
        }

        case "tool-input-start": {
          ensureToolCall(chunk.id, chunk.toolName)
          break
        }

        case "tool-input-delta": {
          const contentIndex = toolIndex.get(chunk.id)
          if (contentIndex === undefined) break
          handlers.onUpdate(ensureAssistant(), {
            type: "toolcall_delta",
            contentIndex,
            delta: chunk.delta,
          })
          break
        }

        case "tool-call": {
          const contentIndex = ensureToolCall(chunk.toolCallId, chunk.toolName)
          const block = ensureAssistant().content[contentIndex]
          if (block?.type === "toolCall") {
            block.arguments = chunk.input
            handlers.onUpdate(ensureAssistant(), {
              type: "toolcall_end",
              contentIndex,
              toolCall: { ...block },
            })
          }
          break
        }

        case "tool-result": {
          pendingResults.push({
            toolCallId: chunk.toolCallId,
            toolName: chunk.toolName,
            output: chunk.output,
            isError: false,
          })
          break
        }

        case "tool-error": {
          pendingResults.push({
            toolCallId: chunk.toolCallId,
            toolName: chunk.toolName,
            output: chunk.error,
            isError: true,
          })
          break
        }

        case "finish-step": {
          finishReason = chunk.finishReason
          if (assistant) {
            assistant.usage = {
              input: chunk.usage.inputTokens ?? 0,
              output: chunk.usage.outputTokens ?? 0,
              totalTokens: chunk.usage.totalTokens ?? 0,
            }
          }
          endStep()
          break
        }

        case "error": {
          failStep(chunk.error, false)
          break
        }

        case "abort": {
          failStep(new Error("Aborted"), true)
          break
        }
      }
    }
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError"
    failStep(error, aborted)
  }

  endStep()

  return { failed }
}

export function findToolCall(
  assistant: AssistantMessage,
  toolCallId: string,
): ToolCallContent | undefined {
  return assistant.content.find(
    (block): block is ToolCallContent =>
      block.type === "toolCall" && block.id === toolCallId,
  )
}

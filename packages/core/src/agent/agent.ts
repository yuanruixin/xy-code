import { stepCountIs, streamText, type ModelMessage, type ToolSet } from "ai"
import { createEmitter } from "./events.js"
import { consumeStream } from "./stream.js"
import type {
  Agent,
  AgentState,
  AssistantMessage,
  CreateAgentOptions,
  ToolResultMessage,
  UserMessage,
} from "./types.js"
import { emptyUsage, now, snapshotAssistant } from "./utils.js"

export function createAgent<TOOLS extends ToolSet = ToolSet>(
  options: CreateAgentOptions<TOOLS>,
): Agent {
  const history: ModelMessage[] = []
  const emitter = createEmitter()

  const state: AgentState = {
    model: options.model,
    tools: options.tools ?? {},
    messages: [],
    isStreaming: false,
    ...(options.system !== undefined ? { system: options.system } : {}),
  }

  async function prompt(input: string): Promise<void> {
    if (state.isStreaming) throw new Error("Agent is already streaming")

    state.isStreaming = true
    delete state.errorMessage
    emitter.emit({ type: "agent_start" })

    try {
      const userMessage: UserMessage = {
        role: "user",
        content: input,
        timestamp: now(),
      }
      state.messages.push(userMessage)
      history.push({ role: "user", content: input })
      emitter.emit({ type: "message_start", message: userMessage })
      emitter.emit({ type: "message_end", message: userMessage })

      const result = streamText({
        model: options.model,
        messages: history,
        stopWhen: stepCountIs(options.maxTurns ?? 10),
        ...(options.abortSignal !== undefined
          ? { abortSignal: options.abortSignal }
          : {}),
        ...(options.system !== undefined ? { system: options.system } : {}),
        ...(options.tools !== undefined ? { tools: options.tools } : {}),
      })

      const { failed } = await consumeStream(result.stream, {
        onStepStart() {
          emitter.emit({ type: "turn_start" })
          const assistant: AssistantMessage = {
            role: "assistant",
            content: [],
            stopReason: "stop",
            usage: emptyUsage(),
            timestamp: now(),
          }
          state.messages.push(assistant)
          emitter.emit({
            type: "message_start",
            message: snapshotAssistant(assistant),
          })
          return assistant
        },
        onUpdate: emitter.emitUpdate,
        onStepEnd(assistant, pendingResults, finishReason, stepFailed) {
          if (
            assistant.stopReason !== "error" &&
            assistant.stopReason !== "aborted"
          ) {
            const hasToolCalls = assistant.content.some(
              (block) => block.type === "toolCall",
            )
            assistant.stopReason = hasToolCalls
              ? "toolUse"
              : finishReason === "length"
                ? "length"
                : "stop"

            emitter.emitUpdate(assistant, {
              type: "done",
              reason: assistant.stopReason,
              message: snapshotAssistant(assistant),
            })
          }

          emitter.emit({
            type: "message_end",
            message: snapshotAssistant(assistant),
          })

          if (assistant.errorMessage) {
            state.errorMessage = assistant.errorMessage
          }

          const toolResults: ToolResultMessage[] = []

          if (!stepFailed && pendingResults.length > 0) {
            for (const pending of pendingResults) {
              toolResults.push(
                emitter.emitToolResult(pending, assistant, state),
              )
            }
          }

          emitter.emit({
            type: "turn_end",
            message: snapshotAssistant(assistant),
            toolResults,
          })
        },
      })

      if (!failed) {
        const responseMessages = await result.responseMessages
        history.push(...responseMessages)
      }
    } finally {
      state.isStreaming = false
      emitter.emit({ type: "agent_end", messages: [...state.messages] })
    }
  }

  return {
    state,
    subscribe: emitter.subscribe,
    prompt,
  }
}

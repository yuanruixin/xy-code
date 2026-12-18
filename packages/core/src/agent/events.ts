import { findToolCall, type PendingToolResult } from "./stream.js"
import type {
  AgentEvent,
  AgentState,
  AssistantMessage,
  AssistantMessageEvent,
  ToolResultMessage,
} from "./types.js"
import {
  now,
  snapshotAssistant,
  stringifyOutput,
  toErrorMessage,
} from "./utils.js"

export type AgentEmitter = {
  emit(event: AgentEvent): void
  subscribe(listener: (event: AgentEvent) => void): () => void
  emitUpdate(message: AssistantMessage, event: AssistantMessageEvent): void
  emitToolResult(
    pending: PendingToolResult,
    assistant: AssistantMessage,
    state: AgentState,
  ): ToolResultMessage
}

export function createEmitter(): AgentEmitter {
  const listeners = new Set<(event: AgentEvent) => void>()

  const emit = (event: AgentEvent) => {
    for (const listener of listeners) listener(event)
  }

  const emitUpdate = (
    message: AssistantMessage,
    event: AssistantMessageEvent,
  ) => {
    emit({
      type: "message_update",
      message: snapshotAssistant(message),
      assistantMessageEvent: event,
    })
  }

  const emitToolResult = (
    pending: PendingToolResult,
    assistant: AssistantMessage,
    state: AgentState,
  ): ToolResultMessage => {
    const callBlock = findToolCall(assistant, pending.toolCallId)
    const args = callBlock?.arguments

    emit({
      type: "tool_execution_start",
      toolCallId: pending.toolCallId,
      toolName: pending.toolName,
      args,
    })

    const text = pending.isError
      ? toErrorMessage(pending.output)
      : stringifyOutput(pending.output)

    const resultMessage: ToolResultMessage = {
      role: "toolResult",
      toolCallId: pending.toolCallId,
      toolName: pending.toolName,
      content: [{ type: "text", text }],
      isError: pending.isError,
      timestamp: now(),
    }

    state.messages.push(resultMessage)
    emit({ type: "message_start", message: resultMessage })
    emit({ type: "message_end", message: resultMessage })

    emit({
      type: "tool_execution_end",
      toolCallId: pending.toolCallId,
      toolName: pending.toolName,
      result: pending.output,
      isError: pending.isError,
    })

    return resultMessage
  }

  return {
    emit,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    emitUpdate,
    emitToolResult,
  }
}

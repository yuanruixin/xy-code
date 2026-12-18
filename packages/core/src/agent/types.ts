import type { LanguageModel, ToolSet } from "ai"

export type TextContent = {
  type: "text"
  text: string
}

export type ThinkingContent = {
  type: "thinking"
  thinking: string
}

export type ToolCallContent = {
  type: "toolCall"
  id: string
  name: string
  arguments: unknown
}

export type AssistantContent = TextContent | ThinkingContent | ToolCallContent

export type Usage = {
  input: number
  output: number
  totalTokens: number
}

export type UserMessage = {
  role: "user"
  content: string
  timestamp: number
}

export type AssistantMessage = {
  role: "assistant"
  content: AssistantContent[]
  stopReason: "stop" | "length" | "toolUse" | "error" | "aborted"
  errorMessage?: string
  usage: Usage
  timestamp: number
}

export type ToolResultMessage = {
  role: "toolResult"
  toolCallId: string
  toolName: string
  content: TextContent[]
  isError: boolean
  timestamp: number
}

export type AgentMessage = UserMessage | AssistantMessage | ToolResultMessage

export type AssistantMessageEvent =
  | { type: "text_start"; contentIndex: number }
  | { type: "text_delta"; contentIndex: number; delta: string }
  | { type: "text_end"; contentIndex: number; content: string }
  | { type: "thinking_start"; contentIndex: number }
  | { type: "thinking_delta"; contentIndex: number; delta: string }
  | { type: "thinking_end"; contentIndex: number; content: string }
  | { type: "toolcall_start"; contentIndex: number; id: string; name: string }
  | { type: "toolcall_delta"; contentIndex: number; delta: string }
  | { type: "toolcall_end"; contentIndex: number; toolCall: ToolCallContent }
  | {
      type: "done"
      reason: "stop" | "length" | "toolUse"
      message: AssistantMessage
    }
  | {
      type: "error"
      reason: "error" | "aborted"
      error: AssistantMessage
    }

export type AgentEvent =
  | { type: "agent_start" }
  | { type: "agent_end"; messages: AgentMessage[] }
  | { type: "turn_start" }
  | {
      type: "turn_end"
      message: AgentMessage
      toolResults: ToolResultMessage[]
    }
  | { type: "message_start"; message: AgentMessage }
  | {
      type: "message_update"
      message: AssistantMessage
      assistantMessageEvent: AssistantMessageEvent
    }
  | { type: "message_end"; message: AgentMessage }
  | {
      type: "tool_execution_start"
      toolCallId: string
      toolName: string
      args: unknown
    }
  | {
      type: "tool_execution_update"
      toolCallId: string
      toolName: string
      args: unknown
      partialResult: unknown
    }
  | {
      type: "tool_execution_end"
      toolCallId: string
      toolName: string
      result: unknown
      isError: boolean
    }

export type CreateAgentOptions<TOOLS extends ToolSet> = {
  model: LanguageModel
  tools?: TOOLS
  system?: string
  maxTurns?: number
  abortSignal?: AbortSignal
}

export type AgentState = {
  model: LanguageModel
  tools: ToolSet
  system?: string
  messages: AgentMessage[]
  isStreaming: boolean
  errorMessage?: string
}

export type Agent = {
  readonly state: AgentState
  subscribe(listener: (event: AgentEvent) => void): () => void
  prompt(input: string): Promise<void>
}

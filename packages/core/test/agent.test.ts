import { describe, expect, it } from "vitest"
import { simulateReadableStream, tool } from "ai"
import { MockLanguageModelV4 } from "ai/test"
import z from "zod"
import {
  createAgent,
  type AgentEvent,
  type AssistantMessage,
  type ToolResultMessage,
} from "../src/index.js"

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 2, text: 2, reasoning: 0 },
}

describe("createAgent", () => {
  it("streams text updates and records messages", async () => {
    const model = new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: [
            { type: "stream-start", warnings: [] },
            { type: "text-start", id: "t1" },
            { type: "text-delta", id: "t1", delta: "Hello" },
            { type: "text-delta", id: "t1", delta: " world" },
            { type: "text-end", id: "t1" },
            {
              type: "finish",
              usage,
              finishReason: { unified: "stop", raw: "stop" },
            },
          ],
        }),
      }),
    })

    const agent = createAgent({ model })
    const events: AgentEvent[] = []
    agent.subscribe((event) => events.push(event))

    await agent.prompt("hi")

    expect(agent.state.messages.map((m) => m.role)).toEqual([
      "user",
      "assistant",
    ])

    const assistant = agent.state.messages[1] as AssistantMessage
    expect(assistant.stopReason).toBe("stop")
    expect(assistant.content).toEqual([{ type: "text", text: "Hello world" }])

    const deltas = events
      .filter((event) => event.type === "message_update")
      .map((event) => event.assistantMessageEvent)
      .filter((update) => update.type === "text_delta")
      .map((update) => update.delta)
    expect(deltas.join("")).toBe("Hello world")
    expect(events.some((event) => event.type === "agent_start")).toBe(true)
    expect(events.some((event) => event.type === "agent_end")).toBe(true)
  })

  it("runs tools, appends tool results and loops to the next turn", async () => {
    const echo = tool({
      description: "echo input",
      inputSchema: z.object({ text: z.string() }),
      execute: async ({ text }) => text.toUpperCase(),
    })

    const model = new MockLanguageModelV4({
      doStream: [
        {
          stream: simulateReadableStream({
            chunks: [
              { type: "stream-start", warnings: [] },
              {
                type: "tool-call",
                toolCallId: "call_1",
                toolName: "echo",
                input: JSON.stringify({ text: "x" }),
              },
              {
                type: "finish",
                usage,
                finishReason: { unified: "tool-calls", raw: "tool_calls" },
              },
            ],
          }),
        },
        {
          stream: simulateReadableStream({
            chunks: [
              { type: "stream-start", warnings: [] },
              { type: "text-start", id: "t1" },
              { type: "text-delta", id: "t1", delta: "done" },
              { type: "text-end", id: "t1" },
              {
                type: "finish",
                usage,
                finishReason: { unified: "stop", raw: "stop" },
              },
            ],
          }),
        },
      ],
    })

    const agent = createAgent({ model, tools: { echo } })
    const events: AgentEvent[] = []
    agent.subscribe((event) => events.push(event))

    await agent.prompt("run")

    expect(agent.state.messages.map((m) => m.role)).toEqual([
      "user",
      "assistant",
      "toolResult",
      "assistant",
    ])

    const first = agent.state.messages[1] as AssistantMessage
    expect(first.stopReason).toBe("toolUse")
    expect(first.content).toEqual([
      {
        type: "toolCall",
        id: "call_1",
        name: "echo",
        arguments: { text: "x" },
      },
    ])

    const result = agent.state.messages[2] as ToolResultMessage
    expect(result.toolCallId).toBe("call_1")
    expect(result.isError).toBe(false)
    expect(result.content).toEqual([{ type: "text", text: "X" }])

    const final = agent.state.messages[3] as AssistantMessage
    expect(final.stopReason).toBe("stop")
    expect(final.content).toEqual([{ type: "text", text: "done" }])

    const toolStart = events.find(
      (event) => event.type === "tool_execution_start",
    )
    const toolEnd = events.find((event) => event.type === "tool_execution_end")
    expect(toolStart).toBeDefined()
    expect(toolEnd).toBeDefined()
    if (toolEnd?.type === "tool_execution_end") {
      expect(toolEnd.isError).toBe(false)
      expect(toolEnd.result).toBe("X")
    }
  })
})

import type OpenAI from 'openai';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { runReActAgent } from '@/lib/agent/react';
import type { AgentTool } from '@/lib/agent/tools';

function createFakeClient(responses: unknown[]) {
  const mockCreate = vi.fn();
  for (const res of responses) {
    mockCreate.mockResolvedValueOnce(res);
  }
  const client = {
    chat: { completions: { create: mockCreate } },
  } as unknown as OpenAI;
  return { client, mockCreate };
}

describe('runReActAgent', () => {
  it('应该在单步并发执行多个工具、触发 onStep、累计 token 并产出最终回答', async () => {
    const toolA: AgentTool = {
      name: 'get_a',
      description: 'A',
      inputSchema: z.object({ key: z.string() }),
      execute: vi.fn().mockResolvedValue({ value: 'alpha' }),
    };
    const toolB: AgentTool = {
      name: 'get_b',
      description: 'B',
      inputSchema: z.object({ key: z.string() }),
      execute: vi.fn().mockRejectedValue(new Error('文件不存在')),
    };

    const { client, mockCreate } = createFakeClient([
      {
        choices: [
          {
            message: {
              role: 'assistant',
              content: '我先同时查一下 A 和 B',
              tool_calls: [
                {
                  id: 'call_1',
                  type: 'function',
                  function: { name: 'get_a', arguments: '{"key":"1"}' },
                },
                {
                  id: 'call_2',
                  type: 'function',
                  function: { name: 'get_b', arguments: '{"key":"2"}' },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
      },
      {
        choices: [
          {
            message: {
              role: 'assistant',
              content: 'A 的值是 alpha，B 查询失败。',
            },
          },
        ],
        usage: { prompt_tokens: 150, completion_tokens: 30, total_tokens: 180 },
      },
    ]);

    const onStep = vi.fn();
    const result = await runReActAgent({
      userInput: '帮我查 A 和 B',
      tools: [toolA, toolB],
      client,
      model: 'test-model',
      onStep,
    });

    expect(result.finishReason).toBe('completed');
    expect(result.answer).toBe('A 的值是 alpha，B 查询失败。');
    expect(result.steps).toHaveLength(1);
    expect(result.steps[0].toolCalls).toHaveLength(2);
    expect(result.steps[0].toolCalls[0].result).toEqual({
      ok: true,
      data: { value: 'alpha' },
    });
    expect(result.steps[0].toolCalls[1].result.ok).toBe(false);
    expect(onStep).toHaveBeenCalledTimes(1);
    expect(result.usage).toEqual({
      promptTokens: 250,
      completionTokens: 50,
      totalTokens: 300,
    });
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });

  it('超过 maxSteps 仍持续调工具时应该安全熔断', async () => {
    const loopTool: AgentTool = {
      name: 'ping',
      description: 'ping',
      inputSchema: z.object({}),
      execute: vi.fn().mockResolvedValue({ pong: true }),
    };

    const toolCallResponse = {
      choices: [
        {
          message: {
            role: 'assistant',
            content: null,
            tool_calls: [
              {
                id: 'call_loop',
                type: 'function',
                function: { name: 'ping', arguments: '{}' },
              },
            ],
          },
        },
      ],
    };

    const { client, mockCreate } = createFakeClient([
      toolCallResponse,
      toolCallResponse,
    ]);

    const result = await runReActAgent({
      userInput: '一直 ping',
      tools: [loopTool],
      maxSteps: 2,
      client,
      model: 'test-model',
    });

    expect(result.finishReason).toBe('max_steps');
    expect(result.steps).toHaveLength(2);
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });
});

import type OpenAI from 'openai';
import { describe, expect, it, vi } from 'vitest';
import { chatOnce } from '@/lib/llm';

describe('chatOnce', () => {
  it('应该正确传递参数并解析文本与 token 用量', async () => {
    const mockCreate = vi.fn().mockResolvedValue({
      model: 'deepseek-chat',
      choices: [{ message: { content: '你好，我是 RepoPilot！' } }],
      usage: {
        prompt_tokens: 12,
        completion_tokens: 8,
        total_tokens: 20,
      },
    });

    const fakeClient = {
      chat: { completions: { create: mockCreate } },
    } as unknown as OpenAI;

    const messages = [{ role: 'user' as const, content: '你是谁？' }];
    const reply = await chatOnce({
      messages,
      model: 'deepseek-chat',
      client: fakeClient,
    });

    expect(mockCreate).toHaveBeenCalledWith({
      model: 'deepseek-chat',
      messages,
    });
    expect(reply).toEqual({
      content: '你好，我是 RepoPilot！',
      model: 'deepseek-chat',
      usage: {
        promptTokens: 12,
        completionTokens: 8,
        totalTokens: 20,
      },
    });
  });

  it('当模型返回空内容时应该抛出错误', async () => {
    const mockCreate = vi.fn().mockResolvedValue({
      model: 'deepseek-chat',
      choices: [{ message: { content: null } }],
    });

    const fakeClient = {
      chat: { completions: { create: mockCreate } },
    } as unknown as OpenAI;

    await expect(
      chatOnce({
        messages: [{ role: 'user', content: '你是谁？' }],
        model: 'deepseek-chat',
        client: fakeClient,
      }),
    ).rejects.toThrow(/未返回有效文本内容/);
  });
});

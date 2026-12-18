import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  type AgentTool,
  createDefaultGithubTools,
  executeToolCall,
  toOpenAITools,
} from '@/lib/agent/tools';

describe('agent tools registry', () => {
  it('toOpenAITools 应该生成合法 JSON Schema，去掉 $schema 且不把带默认值字段设为必填', () => {
    const openAITools = toOpenAITools(createDefaultGithubTools());

    expect(openAITools.map((t) => t.function.name)).toEqual([
      'get_repo_info',
      'list_repo_issues',
      'read_repo_file',
    ]);

    const listIssuesTool = openAITools.find(
      (t) => t.function.name === 'list_repo_issues',
    );
    const params = listIssuesTool?.function.parameters as Record<
      string,
      unknown
    >;
    expect(params.$schema).toBe(undefined);
    expect(params.required).toEqual(['owner', 'repo']);
  });

  it('executeToolCall 应该拦截未知工具、非法 JSON、参数缺失及工具内部报错，且永不抛异常', async () => {
    const echoTool: AgentTool = {
      name: 'echo',
      description: '测试工具',
      inputSchema: z.object({ text: z.string().min(1) }),
      execute: vi.fn().mockImplementation(async (input) => {
        const { text } = input as { text: string };
        if (text === 'boom') throw new Error('内部故障');
        return { echoed: text };
      }),
    };

    const okRes = await executeToolCall([echoTool], {
      name: 'echo',
      rawArguments: '{"text":"hi"}',
    });
    expect(okRes).toEqual({ ok: true, data: { echoed: 'hi' } });

    const missingRes = await executeToolCall([echoTool], {
      name: 'missing',
      rawArguments: '{}',
    });
    expect(missingRes).toEqual({
      ok: false,
      error: expect.stringMatching(/未知工具/),
    });
    const badjsonRes = await executeToolCall([echoTool], {
      name: 'echo',
      rawArguments: '{bad json',
    });
    expect(badjsonRes).toEqual({
      ok: false,
      error: expect.stringMatching(/合法JSON/),
    });
    const invalidargsRes = await executeToolCall([echoTool], {
      name: 'echo',
      rawArguments: '{}',
    });
    expect(invalidargsRes).toEqual({
      ok: false,
      error: expect.stringMatching(/参数校验失败/),
    });
    const execerrorRes = await executeToolCall([echoTool], {
      name: 'echo',
      rawArguments: '{"text":"boom"}',
    });
    expect(execerrorRes).toEqual({
      ok: false,
      error: expect.stringMatching(/内部故障/),
    });
  });
});

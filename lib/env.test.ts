import { describe, expect, it } from 'vitest';
import { parseEnv } from '@/lib/env';

describe('parseEnv', () => {
  it('应该传入完整解析合法的环境变量', () => {
    const env = parseEnv({
      LLM_API_KEY: 'sk-test',
      LLM_BASE_URL: 'https://api.teamorouter.cn/v1',
      LLM_MODEL: 'deepseek-chat',
    });

    expect(env).toEqual({
      LLM_API_KEY: 'sk-test',
      LLM_BASE_URL: 'https://api.teamorouter.cn/v1',
      LLM_MODEL: 'deepseek-chat',
    });
  });

  it('缺少可选配置时应该使用默认值', () => {
    const env = parseEnv({
      LLM_API_KEY: 'sk-test',
    });

    expect(env.LLM_BASE_URL).toEqual('https://api.openai.com/v1');
    expect(env.LLM_MODEL).toEqual('gpt-4o-mini');
  });

  it('缺少 LLM_API_KEY 时应该抛出异常', () => {
    expect(() => parseEnv({})).toThrow(/LLM_API_KEY/);
  });

  it('LLM_BASE_URL 格式不对时应该抛出异常', () => {
    expect(() =>
      parseEnv({ LLM_API_KEY: 'sk-test', LLM_BASE_URL: 'not-a-url' }),
    ).toThrow(/LLM_BASE_URL/);
  });
});

import { describe, expect, it } from 'vitest';
import { getHealthStatus } from '@/lib/health';

describe('getHealthStatus', () => {
  it('应该返回 ok 状态和 repopilot 服务名', () => {
    const result = getHealthStatus();
    expect(result.status).toBe('ok');
    expect(result.service).toBe('repopilot');
  });

  it('应该返回合法的 ISO 时间戳', () => {
    const result = getHealthStatus();
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
    expect(new Date(result.timestamp).toISOString()).toBe(result.timestamp);
  });
});

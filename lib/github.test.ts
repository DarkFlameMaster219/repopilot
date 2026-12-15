import { describe, expect, it, vi } from 'vitest';
import { getRepoInfo, listRepoIssues, readRepoFile } from '@/lib/github';

function createMockFetch(status: number, body: unknown, statusText = 'OK') {
  return vi.fn<typeof fetch>().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      statusText,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

describe('github read-only tools', () => {
  it('getRepoInfo 应该带上正确请求头并映射仓库字段', async () => {
    const mockFetch = createMockFetch(200, {
      full_name: 'DarkFlameMaster219/repopilot',
      description: 'AI GitHub Agent',
      default_branch: 'main',
      stargazers_count: 42,
      open_issues_count: 3,
      language: 'TypeScript',
      updated_at: '2026-12-01T00:00:00Z',
      html_url: 'https://github.com/DarkFlameMaster219/repopilot',
    });

    const info = await getRepoInfo(
      { owner: 'DarkFlameMaster219', repo: 'repopilot' },
      { token: 'ghp_demo', fetchImpl: mockFetch },
    );

    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.github.com/repos/DarkFlameMaster219/repopilot',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer ghp_demo',
          'User-Agent': 'RepoPilot-Agent',
        }),
      }),
    );
    expect(info).toEqual({
      fullName: 'DarkFlameMaster219/repopilot',
      description: 'AI GitHub Agent',
      defaultBranch: 'main',
      stars: 42,
      openIssuesCount: 3,
      language: 'TypeScript',
      updatedAt: '2026-12-01T00:00:00Z',
      htmlUrl: 'https://github.com/DarkFlameMaster219/repopilot',
    });
  });

  it('listRepoIssues 应该正确区分普通 Issue 与 PR，并兜底缺失的 author', async () => {
    const mockFetch = createMockFetch(200, [
      {
        number: 10,
        title: 'feat: github tools',
        state: 'open',
        user: { login: 'alice' },
        comments: 2,
        updated_at: '2026-12-02T00:00:00Z',
        html_url: 'https://github.com/a/b/issues/10',
      },
      {
        number: 11,
        title: 'fix: typo',
        state: 'open',
        user: null,
        pull_request: { url: 'https://api.github.com/repos/a/b/pulls/11' },
        comments: 0,
        updated_at: '2026-12-02T01:00:00Z',
        html_url: 'https://github.com/a/b/pull/11',
      },
    ]);

    const issues = await listRepoIssues(
      { owner: 'a', repo: 'b' },
      { fetchImpl: mockFetch },
    );

    expect(issues.length).toEqual(2);
    expect(issues[0].isPullRequest).toBe(false);
    expect(issues[0].author).toBe('alice');
    expect(issues[1].isPullRequest).toBe(true);
    expect(issues[1].author).toBe('unknown');
  });

  it('readRepoFile 应该正确解码 Base64 且保留路径斜杠', async () => {
    const encoded = Buffer.from('hello repopilot\n', 'utf8').toString('base64');
    const mockFetch = createMockFetch(200, {
      type: 'file',
      path: 'app/page.tsx',
      sha: 'abc123',
      size: 16,
      encoding: 'base64',
      content: encoded,
    });

    const file = await readRepoFile(
      { owner: 'a', repo: 'b', path: '/app/page.tsx', ref: 'main' },
      { fetchImpl: mockFetch },
    );

    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.github.com/repos/a/b/contents/app/page.tsx?ref=main',
      expect.any(Object),
    );
    expect(file.content).toEqual('hello repopilot\n');
    expect(file.truncated).toEqual(false);
  });

  it('readRepoFile 遇到超长文件应截断，遇到目录应报错', async () => {
    const longText = 'a'.repeat(13000);
    const mockLongFetch = createMockFetch(200, {
      type: 'file',
      path: 'big.txt',
      sha: 'def456',
      size: 13000,
      encoding: 'base64',
      content: Buffer.from(longText, 'utf8').toString('base64'),
    });

    const longFile = await readRepoFile(
      { owner: 'a', repo: 'b', path: 'big.txt' },
      { fetchImpl: mockLongFetch },
    );

    expect(longFile.truncated).toBe(true);
    expect(longFile.content.length).toBe(12000);
    const mockDirFetch = createMockFetch(200, [
      { type: 'file', name: 'health.ts' },
    ]);

    await expect(
      readRepoFile(
        { owner: 'a', repo: 'b', path: 'lib' },
        { fetchImpl: mockDirFetch },
      ),
    ).rejects.toThrow(/不是普通文件/);
  });

  it('当 GitHub 返回 404 时应该抛出包含状态码的错误', async () => {
    const mockFetch = createMockFetch(
      404,
      { message: 'Not Found' },
      'Not Found',
    );

    await expect(
      getRepoInfo({ owner: 'a', repo: 'b' }, { fetchImpl: mockFetch }),
    ).rejects.toThrow(/404/);
  });
});

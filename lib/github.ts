import { z } from 'zod';
import { getGithubToken } from '@/lib/env';

const GITHUB_API_BASE = 'https://api.github.com';
const MAX_FILE_CHARS = 12000;

export type GithubRequestOptions = {
  token?: string;
  fetchImpl?: typeof fetch;
};

const repoBaseSchema = z.object({
  owner: z.string().trim().min(1, 'owner 不能为空'),
  repo: z.string().trim().min(1, 'repo 不能为空'),
});

const listIssuesInputSchema = repoBaseSchema.extend({
  state: z.enum(['open', 'closed', 'all']).default('open'),
  limit: z.number().int().min(1).max(30).default(10),
});

const readFileInputSchema = repoBaseSchema.extend({
  path: z.string().trim().min(1, 'path 不能为空'),
  ref: z.string().trim().min(1).optional(),
});

export type RepoInfo = {
  fullName: string;
  description: string | null;
  defaultBranch: string;
  stars: number;
  openIssuesCount: number;
  language: string | null;
  updatedAt: string;
  htmlUrl: string;
};

export type RepoIssueSummary = {
  number: number;
  title: string;
  state: string;
  author: string;
  isPullRequest: boolean;
  comments: number;
  updatedAt: string;
  htmlUrl: string;
};

export type RepoFileContent = {
  path: string;
  sha: string;
  size: number;
  content: string;
  truncated: boolean;
};

async function githubFetchJson<T>(
  apiPath: string,
  options: GithubRequestOptions = {},
): Promise<T> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const token = options.token ?? getGithubToken();

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'RepoPilot-Agent',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetchImpl(`${GITHUB_API_BASE}${apiPath}`, { headers });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(
      `GitHub API 请求失败 (${res.status} ${res.statusText}):${detail}`,
    );
  }
  return (await res.json()) as T;
}

export async function getRepoInfo(
  input: z.input<typeof repoBaseSchema>,
  options?: GithubRequestOptions,
): Promise<RepoInfo> {
  const { owner, repo } = repoBaseSchema.parse(input);
  const path = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  const rawInfo = await githubFetchJson<{
    full_name: string;
    description: string | null;
    default_branch: string;
    stargazers_count: number;
    open_issues_count: number;
    language: string | null;
    updated_at: string;
    html_url: string;
  }>(path, options);
  return {
    fullName: rawInfo.full_name,
    description: rawInfo.description,
    defaultBranch: rawInfo.default_branch,
    stars: rawInfo.stargazers_count,
    openIssuesCount: rawInfo.open_issues_count,
    language: rawInfo.language,
    updatedAt: rawInfo.updated_at,
    htmlUrl: rawInfo.html_url,
  };
}

export async function listRepoIssues(
  input: z.input<typeof listIssuesInputSchema>,
  options?: GithubRequestOptions,
): Promise<RepoIssueSummary[]> {
  const { owner, repo, state, limit } = listIssuesInputSchema.parse(input);
  const path = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?state=${state}&per_page=${limit}`;

  const items = await githubFetchJson<
    Array<{
      number: number;
      title: string;
      state: string;
      user: { login: string } | null;
      pull_request?: unknown;
      comments: number;
      updated_at: string;
      html_url: string;
    }>
  >(path, options);

  return items.map((item) => ({
    number: item.number,
    title: item.title,
    state: item.state,
    author: item.user?.login ?? 'unknown',
    isPullRequest: Boolean(item.pull_request),
    comments: item.comments,
    updatedAt: item.updated_at,
    htmlUrl: item.html_url,
  }));
}

export async function readRepoFile(
  input: z.input<typeof readFileInputSchema>,
  options?: GithubRequestOptions,
): Promise<RepoFileContent> {
  const { owner, repo, path, ref } = readFileInputSchema.parse(input);
  const cleanPath = path.replace(/^\/+/, '');
  const encodedPath = cleanPath
    .split('/')
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/');
  const query = ref ? `?ref=${encodeURIComponent(ref)}` : '';
  const apiPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}${query}`;

  const data = await githubFetchJson<
    | {
        type?: string;
        path: string;
        sha: string;
        size: number;
        content?: string;
        encoding?: string;
      }
    | unknown[]
  >(apiPath, options);
  if (Array.isArray(data) || data.type !== 'file') {
    throw new Error(`路径 "${cleanPath}" 不是普通文件（可能是目录）`);
  }
  if (typeof data.content !== 'string' || data.encoding !== 'base64') {
    throw new Error(`文件 "${cleanPath}" 不支持读取（非 base64 文本内容）`);
  }
  const decoded = Buffer.from(data.content, 'base64').toString('utf-8');
  const truncated = decoded.length > MAX_FILE_CHARS;
  const content = truncated ? decoded.slice(0, MAX_FILE_CHARS) : decoded;
  return {
    path: data.path,
    sha: data.sha,
    size: data.size,
    content,
    truncated,
  };
}

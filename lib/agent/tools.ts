import type OpenAI from 'openai';
import { z } from 'zod';
import {
  type GithubRequestOptions,
  getRepoInfo,
  listRepoIssues,
  readRepoFile,
} from '@/lib/github';

export type ToolExecutionResult =
  { ok: true; data: unknown } | { ok: false; error: string };

export type AgentTool = {
  name: string;
  description: string;
  inputSchema: z.ZodType;
  execute: (input: unknown, options?: GithubRequestOptions) => Promise<unknown>;
};

function createTool<TSchema extends z.ZodType>(config: {
  name: string;
  description: string;
  inputSchema: TSchema;
  execute: (
    input: z.infer<TSchema>,
    options?: GithubRequestOptions,
  ) => Promise<unknown>;
}): AgentTool {
  return {
    name: config.name,
    description: config.description,
    inputSchema: config.inputSchema,
    execute: (rawInput, options) => {
      const parsed = config.inputSchema.parse(rawInput);
      return config.execute(parsed, options);
    },
  };
}

const repoOwnerSchema = z.object({
  owner: z
    .string()
    .trim()
    .min(1)
    .describe('GitHub 仓库拥有者（用户名或组织名）'),
  repo: z.string().trim().min(1).describe('GitHub 仓库名称'),
});

export function createDefaultGithubTools(): AgentTool[] {
  return [
    createTool({
      name: 'get_repo_info',
      description:
        '获取 GitHub 仓库的基本信息（简介、默认分支、Star 数、主语言等）',
      inputSchema: repoOwnerSchema,
      execute: (input, options) => getRepoInfo(input, options),
    }),
    createTool({
      name: 'list_repo_issues',
      description: '列出 GitHub 仓库的 Issue 和 PR 摘要列表',
      inputSchema: repoOwnerSchema.extend({
        state: z
          .enum(['open', 'closed', 'all'])
          .default('open')
          .describe('Issue 状态：open、closed 或 all'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(30)
          .default(10)
          .describe('返回数量上限（1-30）'),
      }),
      execute: (input, options) => listRepoIssues(input, options),
    }),
    createTool({
      name: 'read_repo_file',
      description: '读取 GitHub 仓库中指定路径的文本文件内容（超长自动截断）',
      inputSchema: repoOwnerSchema.extend({
        path: z
          .string()
          .trim()
          .min(1)
          .describe('文件在仓库中的相对路径，例如 README.md 或 package.json'),
        ref: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe('可选的分支名、Tag 或 Commit SHA'),
      }),
      execute: (input, options) => readRepoFile(input, options),
    }),
  ];
}

export function toOpenAITools(
  tools: AgentTool[],
): OpenAI.Chat.Completions.ChatCompletionFunctionTool[] {
  return tools.map((tool) => {
    const parameters = {
      ...z.toJSONSchema(tool.inputSchema, { io: 'input' }),
    } as Record<string, unknown>;
    delete parameters.$schema;

    return {
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description,
        parameters,
      },
    };
  });
}

export async function executeToolCall(
  tools: AgentTool[],
  call: { name: string; rawArguments: string },
  options?: GithubRequestOptions,
): Promise<ToolExecutionResult> {
  const tool = tools.find((t) => t.name === call.name);
  if (!tool) {
    return { ok: false, error: `未知工具: ${call.name}` };
  }
  let parsedJSON: unknown;
  try {
    parsedJSON = JSON.parse(call.rawArguments || '{}');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `工具参数不是合法JSON: ${message}` };
  }
  const validated = tool.inputSchema.safeParse(parsedJSON);
  if (!validated.success) {
    const details = validated.error.issues
      .map((issue) => {
        return `${issue.path.join('.') || 'input'}: ${issue.message}`;
      })
      .join('; ');
    return { ok: false, error: `工具参数校验失败: ${details}` };
  }
  try {
    const data = await tool.execute(validated.data, options);
    return { ok: true, data };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `执行失败：${message}` };
  }
}

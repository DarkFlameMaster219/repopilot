import { z } from 'zod';

const githubTokenSchema = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || undefined);

const envSchema = z.object({
  LLM_API_KEY: z.string().trim().min(1, 'LLM_API_KEY 不能为空'),
  LLM_BASE_URL: z
    .string()
    .trim()
    .url('请输入URL的正确格式')
    .default('https://api.openai.com/v1'),
  LLM_MODEL: z
    .string()
    .trim()
    .min(1, 'LLM_MODEL 不能为空')
    .default('gpt-4o-mini'),
  GITHUB_TOKEN: githubTokenSchema,
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(
  rawEnv: Record<string, string | undefined> = process.env,
): AppEnv {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}:${issue.message}`)
      .join('\n');
    throw new Error(`环境变量校验失败:\n${details}`);
  }
  return result.data;
}

export function getGithubToken(
  rawEnv: Record<string, string | undefined> = process.env,
): string | undefined {
  return githubTokenSchema.parse(rawEnv.GITHUB_TOKEN);
}

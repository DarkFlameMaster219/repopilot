import OpenAI from 'openai';
import { type AppEnv, parseEnv } from '@/lib/env';

export type ChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export type ChatReply = {
  content: string;
  model: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
};

export function createLlmClient(env: AppEnv = parseEnv()): OpenAI {
  return new OpenAI({ apiKey: env.LLM_API_KEY, baseURL: env.LLM_BASE_URL });
}

export async function chatOnce(options: {
  messages: ChatMessage[];
  model?: string;
  client?: OpenAI;
  env?: AppEnv;
}): Promise<ChatReply> {
  const env =
    options.env ?? (options.client && options.model ? undefined : parseEnv());
  const client = options.client ?? createLlmClient(env);
  const model = options.model ?? env?.LLM_MODEL ?? 'gpt-4o-mini';

  // TODO 2: 调用 await client.chat.completions.create({ model, messages: options.messages })
  const response = await client.chat.completions.create({
    model,
    messages: options.messages,
  });
  // TODO 3: 取出 response.choices[0]?.message?.content
  //         如果为空（!content），throw new Error('LLM 未返回有效文本内容')
  const content = response.choices[0]?.message?.content;
  if (!content) {
    throw new Error('LLM 未返回有效文本内容');
  }
  // TODO 4: 构造并返回 ChatReply 对象：
  //         - content
  //         - model: response.model || model
  //         - usage: 如果 response.usage 存在，把 prompt_tokens / completion_tokens / total_tokens
  //                  转成 promptTokens / completionTokens / totalTokens；否则为 undefined
  return {
    content,
    model: response.model || model,
    usage: response.usage
      ? {
          promptTokens: response.usage.prompt_tokens,
          completionTokens: response.usage.completion_tokens,
          totalTokens: response.usage.total_tokens,
        }
      : undefined,
  };
}

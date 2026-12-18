import type OpenAI from 'openai';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import {
  type AgentTool,
  type ToolExecutionResult,
  createDefaultGithubTools,
  executeToolCall,
  toOpenAITools,
} from '@/lib/agent/tools';
import { type AppEnv, parseEnv } from '@/lib/env';
import type { GithubRequestOptions } from '@/lib/github';
import { type ChatMessage, createLlmClient } from '@/lib/llm';

export const DEFAULT_SYSTEM_PROMPT = [
  '你是 RepoPilot，一个严谨的 GitHub 仓库分析与研发协作 Agent。',
  '当用户询问某个 GitHub 仓库的信息、文件源码或 Issue/PR 时，优先调用工具获取真实数据，不要凭空编造。',
  '如果工具返回错误（例如路径不存在），请根据错误信息尝试调整参数或如实说明情况。',
  '最后请用清晰、简洁的中文给出有依据的结论。',
].join('\n');

export type ToolCallTrace = {
  id: string;
  name: string;
  rawArguments: string;
  result: ToolExecutionResult;
  durationMs: number;
};

export type AgentStep = {
  step: number;
  thought: string | null;
  toolCalls: ToolCallTrace[];
};

export type AgentUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
};

export type ReActAgentResult = {
  answer: string;
  steps: AgentStep[];
  usage: AgentUsage;
  finishReason: 'completed' | 'max_steps';
};

export type RunReActAgentOptions = {
  userInput: string;
  history?: ChatMessage[];
  systemPrompt?: string;
  tools?: AgentTool[];
  maxSteps?: number;
  client?: OpenAI;
  model?: string;
  env?: AppEnv;
  githubOptions?: GithubRequestOptions;
  onStep?: (step: AgentStep) => void;
};

export async function runReActAgent(
  options: RunReActAgentOptions,
): Promise<ReActAgentResult> {
  const env =
    options.env ?? (options.client && options.model ? undefined : parseEnv());
  const client = options.client ?? createLlmClient(env);
  const model = options.model ?? env?.LLM_MODEL ?? 'gpt-4o-mini';
  const tools = options.tools ?? createDefaultGithubTools();
  const openAITools = toOpenAITools(tools);
  const maxSteps = options.maxSteps ?? 6;

  const messages: ChatCompletionMessageParam[] = [
    { role: 'system', content: options.systemPrompt ?? DEFAULT_SYSTEM_PROMPT },
    ...(options.history ?? []),
    { role: 'user', content: options.userInput },
  ];

  const steps: AgentStep[] = [];
  const usage: AgentUsage = {
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
  };

  for (let step = 1; step <= maxSteps; step++) {
    const response = await client.chat.completions.create({
      model,
      messages,
      tools: openAITools.length > 0 ? openAITools : undefined,
      tool_choice: openAITools.length > 0 ? 'auto' : undefined,
    });
    if (response.usage) {
      usage.promptTokens += response.usage.prompt_tokens;
      usage.completionTokens += response.usage.completion_tokens;
      usage.totalTokens += response.usage.total_tokens;
    }
    const message = response.choices[0]?.message;
    if (!message) {
      throw new Error('LLM 未返回有效消息');
    }
    const toolCalls = message.tool_calls ?? [];
    if (toolCalls.length === 0) {
      const answer = message.content?.trim();
      if (!answer) {
        throw new Error('LLM 未返回有效最终回答');
      }
      return {
        answer,
        steps,
        usage,
        finishReason: 'completed',
      };
    }
    messages.push({
      role: 'assistant',
      content: message.content ?? null,
      tool_calls: toolCalls,
    });
    const stepTraces: ToolCallTrace[] = [];
    for (const toolCall of toolCalls) {
      const startedAt = Date.now();
      if (toolCall.type !== 'function') {
        const result: ToolExecutionResult = {
          ok: false,
          error: `不支持的工具调用类型：${toolCall.type}`,
        };
        messages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify(result),
        });
        continue;
      } else {
        const result = await executeToolCall(
          tools,
          {
            name: toolCall.function.name,
            rawArguments: toolCall.function.arguments,
          },
          options.githubOptions,
        );
        const durationMs = Date.now() - startedAt;
        stepTraces.push({
          id: toolCall.id,
          name: toolCall.function.name,
          rawArguments: toolCall.function.arguments,
          result: result,
          durationMs: durationMs,
        });
        messages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify(result),
        });
      }
    }
    const currentStep: AgentStep = {
      step,
      thought: message.content ?? null,
      toolCalls: stepTraces,
    };
    steps.push(currentStep);
    options.onStep?.(currentStep);
  }
  return {
    answer: `已达到最大推理步数上限（${maxSteps} 步），未能完成最终回答，请尝试缩小问题范围后重试。`,
    steps,
    usage,
    finishReason: 'max_steps',
  };
}

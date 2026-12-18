import { stdin as input, stdout as output } from 'node:process';
import readline from 'node:readline/promises';
import { type AgentStep, runReActAgent } from '@/lib/agent/react';
import { parseEnv } from '@/lib/env';
import { type ChatMessage, createLlmClient } from '@/lib/llm';

function printStep(step: AgentStep) {
  if (step.thought) {
    console.log(`\n[Step ${step.step} 思考] ${step.thought}`);
  }
  for (const tc of step.toolCalls) {
    const status = tc.result.ok ? '成功' : `失败: ${tc.result.error}`;
    console.log(
      `[Step ${step.step} 工具] ${tc.name}(${tc.rawArguments}) -> ${status} (${tc.durationMs}ms)`,
    );
  }
}

async function main() {
  const env = parseEnv();
  const client = createLlmClient(env);
  const history: ChatMessage[] = [];

  const rl = readline.createInterface({ input, output });
  console.log(
    `RepoPilot Agent CLI 已启动（模型: ${env.LLM_MODEL}），输入 exit 退出。`,
  );

  try {
    while (true) {
      const userInput = (await rl.question('\n你: ')).trim();
      if (!userInput) continue;
      if (userInput === 'exit' || userInput === 'quit') break;

      try {
        const result = await runReActAgent({
          userInput,
          history,
          client,
          model: env.LLM_MODEL,
          env,
          onStep: printStep,
        });
        console.log(`\nRepoPilot:\n${result.answer}`);
        console.log(
          `\n[完成状态: ${result.finishReason} | 工具步数: ${result.steps.length} | 累计消耗: ${result.usage.totalTokens} tokens]`,
        );
        history.push({ role: 'user', content: userInput });
        history.push({ role: 'assistant', content: result.answer });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`\n[Agent 执行失败] ${message}`);
      }
    }
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

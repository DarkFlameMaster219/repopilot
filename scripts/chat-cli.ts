import { stdin as input, stdout as output } from 'node:process';
import readline from 'node:readline/promises';
import { parseEnv } from '@/lib/env';
import { type ChatMessage, chatOnce, createLlmClient } from '@/lib/llm';

async function main() {
  const env = parseEnv();
  const client = createLlmClient(env);

  const messages: ChatMessage[] = [
    {
      role: 'system',
      content:
        '你是 RepoPilot，一个严谨、简洁的智能 GitHub 仓库分析与研发协作助手。',
    },
  ];

  const rl = readline.createInterface({ input, output });
  console.log(
    `RepoPilot CLI 已启动（模型: ${env.LLM_MODEL}），输入 exit 退出。`,
  );

  try {
    while (true) {
      const userInput = (await rl.question('\n你: ')).trim();
      if (!userInput) continue;
      if (userInput === 'exit' || userInput === 'quit') break;

      messages.push({ role: 'user', content: userInput });

      try {
        const reply = await chatOnce({
          messages,
          client,
          model: env.LLM_MODEL,
        });
        console.log(`\nRepoPilot: ${reply.content}`);
        if (reply.usage) {
          console.log(`\n[本次消耗了${reply.usage.totalTokens}词元]`);
        }

        messages.push({ role: 'assistant', content: reply.content });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`\n[请求失败] ${message}`);

        messages.pop();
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

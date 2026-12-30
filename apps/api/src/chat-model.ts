import { BedrockRuntimeClient, type ContentBlock, type Message } from '@aws-sdk/client-bedrock-runtime';
import { converse, leakedCall, visibleText } from '@onlytools/ai-chat/server';
import type { ChatBlock, ChatMessage, ChatModel, ChatRequest } from './ports.ts';

// Any Bedrock model that supports tools in Converse fits here; ASSISTANT_MODEL switches it without
// a code change, so nothing below may rely on one vendor's options.
export const DEFAULT_ASSISTANT_MODEL = 'deepseek.v3.2';

// The SDK's own name for "any JSON value".
type Json = NonNullable<ContentBlock.ToolUseMember['toolUse']['input']>;

const toBedrock = (m: ChatMessage): Message => ({
  role: m.role,
  content: m.content.map((b): ContentBlock => {
    if (b.type === 'text') return { text: b.text };
    if (b.type === 'call')
      return { toolUse: { toolUseId: b.id, name: b.name, input: b.input as Json } };
    return {
      toolResult: {
        toolUseId: b.id,
        content: [{ text: b.text }],
        // Some vendors reject the status field, so it is only sent when it says something.
        ...(b.isError ? { status: 'error' as const } : {}),
      },
    };
  }),
});

/** Keeps text and tool calls; reasoning blocks some models put first are dropped. */
export function fromBedrock(content: readonly ContentBlock[]): ChatBlock[] {
  return content.flatMap((b): ChatBlock[] => {
    if (b.toolUse?.toolUseId && b.toolUse.name)
      return [{ type: 'call', id: b.toolUse.toolUseId, name: b.toolUse.name, input: b.toolUse.input }];
    if (b.text === undefined) return [];
    const text = visibleText(b.text);
    return text ? [{ type: 'text', text }] : [];
  });
}

export class BedrockChatModel implements ChatModel {
  private readonly client: BedrockRuntimeClient;
  private readonly model: string;

  constructor(model = DEFAULT_ASSISTANT_MODEL, client?: BedrockRuntimeClient) {
    this.model = model;
    this.client = client ?? new BedrockRuntimeClient({ maxAttempts: 3 });
  }

  async reply(request: ChatRequest): Promise<ChatBlock[]> {
    let content = await this.converse(request);
    // The call ended up in the text only, so nothing would be recorded while the text may say it was.
    if (leakedCall(content)) {
      content = await this.converse(request);
      if (leakedCall(content)) throw new Error('the model wrote a tool call as text');
    }
    return fromBedrock(content);
  }

  private async converse({ system, messages, tools, maxTokens, signal, onText }: ChatRequest): Promise<ContentBlock[]> {
    const { content, usage } = await converse(
      this.client,
      {
        modelId: this.model,
        system: [{ text: system }],
        messages: messages.map(toBedrock),
        inferenceConfig: { maxTokens, temperature: 0.3 },
        ...(tools.length > 0
          ? {
              toolConfig: {
                tools: tools.map((t) => ({
                  toolSpec: { name: t.name, description: t.description, inputSchema: { json: t.schema as Json } },
                })),
              },
            }
          : {}),
      },
      { signal, ...(onText ? { onText } : {}) },
    );
    console.log('assistant tokens', JSON.stringify({ model: this.model, in: usage?.inputTokens, out: usage?.outputTokens }));
    return content;
  }
}

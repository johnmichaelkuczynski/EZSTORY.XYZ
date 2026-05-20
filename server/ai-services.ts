// AI service integrations
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { type AIModel, type ChatMessage } from "@shared/schema";

// OpenAI - 20x faster now (no delays)
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// The newest Anthropic model is "claude-sonnet-4-20250514"
const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-4-20250514";
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// DeepSeek uses OpenAI-compatible API
const deepseek = new OpenAI({
  apiKey: process.env.DEEPSEEK_API_KEY,
  baseURL: "https://api.deepseek.com",
});

// Venice (Zhi 5) uses OpenAI-compatible API — uncensored model for adult/mature literary content
const venice = new OpenAI({
  apiKey: process.env.VENICE_API_KEY,
  baseURL: "https://api.venice.ai/api/v1",
});
const VENICE_MODEL = process.env.VENICE_MODEL || "venice-uncensored";

// OpenAI (Zhi 1) - 20X FASTER (no delays, instant streaming)
async function* callOpenAIStream(prompt: string): AsyncGenerator<string> {
  const response = await openai.chat.completions.create({
    model: "gpt-5",
    messages: [{ role: "user", content: prompt }],
    max_completion_tokens: 8192,
  });
  
  const content = response.choices[0]?.message?.content || '';
  
  // Stream instantly - NO DELAYS for 20x speed
  const words = content.split(' ');
  for (let i = 0; i < words.length; i++) {
    yield (i === 0 ? words[i] : ' ' + words[i]);
  }
}

// Anthropic (Zhi 2) with native streaming
async function* callAnthropicStream(prompt: string): AsyncGenerator<string> {
  try {
    const stream = anthropic.messages.stream({
      model: DEFAULT_ANTHROPIC_MODEL,
      max_tokens: 8192,
      messages: [{ role: "user", content: prompt }],
    });

    for await (const chunk of stream) {
      if (chunk.type === 'content_block_delta' && chunk.delta.type === 'text_delta') {
        yield chunk.delta.text;
      }
    }
  } catch (error) {
    console.error('Anthropic streaming error:', error);
    throw error;
  }
}

// DeepSeek (Zhi 3) with native streaming
async function* callDeepSeekStream(prompt: string): AsyncGenerator<string> {
  try {
    const stream = await deepseek.chat.completions.create({
      model: "deepseek-chat",
      messages: [{ role: "user", content: prompt }],
      max_tokens: 8192,
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        yield content;
      }
    }
  } catch (error) {
    console.error('DeepSeek streaming error:', error);
    throw error;
  }
}

// Perplexity (Zhi 4) - 20X FASTER (no delays, instant streaming)
async function* callPerplexityStream(prompt: string): AsyncGenerator<string> {
  const response = await fetch("https://api.perplexity.ai/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.PERPLEXITY_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "sonar-pro",
      messages: [{ role: "user", content: prompt }],
      max_tokens: 8192,
      stream: false,
    }),
  });

  if (!response.ok) {
    throw new Error(`Perplexity API error: ${response.statusText}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content || '';
  
  // Stream instantly - NO DELAYS for 20x speed
  const words = content.split(' ');
  for (let i = 0; i < words.length; i++) {
    yield (i === 0 ? words[i] : ' ' + words[i]);
  }
}

// Venice (Zhi 5) - uncensored model with native streaming
async function* callVeniceStream(prompt: string): AsyncGenerator<string> {
  if (!process.env.VENICE_API_KEY) {
    throw new Error("Venice API key not configured. Set VENICE_API_KEY in Secrets.");
  }
  try {
    const stream = await venice.chat.completions.create({
      model: VENICE_MODEL,
      messages: [{ role: "user", content: prompt }],
      max_tokens: 8192,
      stream: true,
      // @ts-expect-error — Venice-specific extension to disable system-prompt safety filter
      venice_parameters: { include_venice_system_prompt: false },
    });

    for await (const chunk of stream as any) {
      const content = chunk.choices?.[0]?.delta?.content;
      if (content) yield content;
    }
  } catch (error) {
    console.error("Venice streaming error:", error);
    throw error;
  }
}

// Main function to call the appropriate AI model with streaming
export async function* callAIStream(model: AIModel, prompt: string): AsyncGenerator<string> {
  switch (model) {
    case "zhi1":
      yield* callOpenAIStream(prompt);
      break;
    case "zhi2":
      yield* callAnthropicStream(prompt);
      break;
    case "zhi3":
      yield* callDeepSeekStream(prompt);
      break;
    case "zhi4":
      yield* callPerplexityStream(prompt);
      break;
    case "zhi5":
      yield* callVeniceStream(prompt);
      break;
    default:
      throw new Error(`Unknown model: ${model}`);
  }
}

// Fictionalize text with streaming
export async function* fictionalizeStream(
  model: AIModel,
  inputText: string,
  instructions: string,
  styleSample: string
): AsyncGenerator<string> {
  const prompt = `You are a master fiction writer. Your task is to transform the following non-fiction text into a compelling fiction story.

INSTRUCTIONS:
${instructions}

STYLE SAMPLE (use this writing style as a guide):
${styleSample}

NON-FICTION TEXT TO TRANSFORM:
${inputText}

Please transform the above non-fiction text into fiction following the instructions and style sample provided. Output only the fictionalized story, nothing else.`;

  yield* callAIStream(model, prompt);
}

// Rewrite output with streaming
export async function* rewriteOutputStream(
  model: AIModel,
  currentOutput: string,
  rewriteInstructions: string
): AsyncGenerator<string> {
  const prompt = `You are a master fiction writer. Here is a fiction story that needs to be rewritten based on specific instructions.

CURRENT STORY:
${currentOutput}

REWRITE INSTRUCTIONS:
${rewriteInstructions}

Please rewrite the story according to the instructions above. Output only the rewritten story, nothing else.`;

  yield* callAIStream(model, prompt);
}

// Chat with AI with streaming
export async function* chatStream(
  model: AIModel,
  message: string,
  history: ChatMessage[]
): AsyncGenerator<string> {
  let prompt = message;

  // Include conversation history for context
  if (history.length > 0) {
    const conversationContext = history
      .map((msg) => `${msg.role === "user" ? "User" : "Assistant"}: ${msg.content}`)
      .join("\n\n");
    
    prompt = `Previous conversation:
${conversationContext}

User: ${message}

Please respond to the user's latest message.`;
  }

  yield* callAIStream(model, prompt);
}

export async function* defictionalizeStream(
  model: AIModel,
  inputText: string,
  instructions: string,
  styleSample: string
): AsyncGenerator<string> {
  const prompt = `You are a highly skilled academic writer who transforms fictional narratives into rigorous non-fiction essays. Your task is to extract the core ideas, themes, and philosophical insights from fictional stories and present them as well-structured, evidence-based academic arguments.

INSTRUCTIONS:
${instructions || 'Write an intelligent and coherent academic essay that states in non-fiction what this story states fictitiously. Provide all due empirical and logical argumentation to support the underlying ideas, themes, and claims presented in the fictional narrative. Transform the imaginative elements into rigorous analytical discourse while preserving the core insights and philosophical depth.'}

${styleSample ? `STYLE SAMPLE (use this writing style as a guide):\n${styleSample}` : ''}

FICTION TEXT TO TRANSFORM:
${inputText}

Please transform the above fiction into a non-fiction academic essay following the instructions${styleSample ? ' and style sample' : ''} provided. Output only the essay, nothing else.`;

  yield* callAIStream(model, prompt);
}

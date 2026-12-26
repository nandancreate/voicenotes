import { QuizResponseSchema, type QuizQuestion } from '@voicenotes/shared';

export class AiNotConfiguredError extends Error {
  constructor() {
    super('AI is not configured');
    this.name = 'AiNotConfiguredError';
  }
}

export class AiUpstreamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiUpstreamError';
  }
}

interface ChatCompletionChunk {
  choices?: Array<{ message?: { content?: unknown } }> | undefined;
}

async function chatCompletion(system: string, user: string): Promise<string> {
  const apiKey = process.env.AI_API_KEY;
  const model = process.env.AI_MODEL;
  if (!apiKey || !model) {
    throw new AiNotConfiguredError();
  }
  const baseUrl = (
    process.env.AI_BASE_URL ?? 'https://api.openai.com/v1'
  ).replace(/\/$/, '');

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });
  } catch {
    throw new AiUpstreamError('AI provider could not be reached');
  }

  if (!res.ok) {
    throw new AiUpstreamError(`AI provider returned ${res.status}`);
  }

  const text = await res.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new AiUpstreamError('AI provider returned invalid JSON');
  }
  const content = (parsed as ChatCompletionChunk).choices?.[0]?.message
    ?.content;
  if (typeof content !== 'string' || content.trim() === '') {
    throw new AiUpstreamError('AI provider returned an empty response');
  }
  return content;
}

const CLEANUP_SYSTEM_PROMPT = [
  'You turn a messy lecture transcript into a clean study note.',
  'Rules:',
  '- Use ONLY facts, terms and numbers present in the transcript. Never add new facts.',
  '- Keep the note in the same language as the transcript, and keep technical terms and numbers exactly.',
  '- Remove filler words, false starts, repeated phrases and clearly off-topic chatter.',
  '- Apply spoken self-corrections ("Monday, no, Tuesday" becomes "Tuesday"; "four, no, five" becomes "five").',
  '- Add punctuation, headings and bullet points where they help.',
  '- If you are unsure whether something matters to the lecture, keep it.',
  '- Return only the cleaned note text, with no explanation.',
].join('\n');

export async function cleanupNoteText(body: string): Promise<string> {
  const cleaned = await chatCompletion(CLEANUP_SYSTEM_PROMPT, body);
  return cleaned.trim();
}

const QUIZ_SYSTEM_PROMPT = [
  'You write short quiz questions from a student note.',
  'Rules:',
  '- Use ONLY content present in the note. Never use outside knowledge.',
  '- Write 3 to 5 questions. Every answer must be directly stated in the note.',
  '- Return JSON only, exactly in this shape: {"questions":[{"question":"...","answer":"..."}]}',
].join('\n');

export async function quizQuestionText(body: string): Promise<QuizQuestion[]> {
  const raw = await chatCompletion(QUIZ_SYSTEM_PROMPT, body);
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new AiUpstreamError('AI provider returned malformed quiz JSON');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1)) as unknown;
  } catch {
    throw new AiUpstreamError('AI provider returned malformed quiz JSON');
  }
  const validated = QuizResponseSchema.safeParse(parsed);
  if (!validated.success) {
    throw new AiUpstreamError('AI provider returned malformed quiz JSON');
  }
  return validated.data.questions
    .slice(0, 5)
    .map((q) => ({ question: q.question.trim(), answer: q.answer.trim() }))
    .filter((q) => q.question !== '' && q.answer !== '');
}

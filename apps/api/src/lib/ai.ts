import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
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

function aiTimeoutMs(): number {
  const parsed = Number(process.env.AI_TIMEOUT_MS ?? 25_000);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 25_000;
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
  const defaultBaseUrl =
    model.includes('gemini') ||
    apiKey.startsWith('AIza') ||
    apiKey.startsWith('AQ.')
      ? 'https://generativelanguage.googleapis.com/v1beta/openai'
      : 'https://api.openai.com/v1';
  const baseUrl = (process.env.AI_BASE_URL ?? defaultBaseUrl).replace(
    /\/$/,
    '',
  );

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      signal: AbortSignal.timeout(aiTimeoutMs()),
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

export type CleanupMode = 'outline' | 'concise' | 'qa';

const BASE_CLEANUP_RULES = [
  '- Use ONLY facts, terms and numbers present in the transcript. Never add new facts.',
  '- Keep the note in the same language as the transcript, and keep technical terms and numbers exactly.',
  '- Remove filler words, false starts, repeated phrases and clearly off-topic chatter.',
  '- Apply spoken self-corrections ("Monday, no, Tuesday" becomes "Tuesday"; "four, no, five" becomes "five").',
  '- Convert spoken punctuation words when used as punctuation (e.g. "comma" -> ",", "full stop"/"period" -> ".").',
  '- Add proper punctuation and fix obvious dictation run-on sentences without changing the meaning.',
  '- If you are unsure whether something matters to the lecture, keep it.',
  '- Return only the cleaned note text, with no preamble or explanation.',
];

function promptForCleanupMode(mode: CleanupMode): string {
  if (mode === 'concise') {
    return [
      'You turn a messy lecture transcript into a concise, well-punctuated summary paragraph (1 to 3 sentences).',
      'Rules:',
      ...BASE_CLEANUP_RULES,
    ].join('\n');
  }
  if (mode === 'qa') {
    return [
      'You turn a lecture transcript into short study Q&A flashcards using "Q: ..." and "A: ..." lines.',
      'Rules:',
      ...BASE_CLEANUP_RULES,
      '- Format each item as:\nQ: <question>\nA: <answer>',
    ].join('\n');
  }
  return [
    'You turn a messy lecture transcript into a clean structured study note with headings and bullet points.',
    'Rules:',
    ...BASE_CLEANUP_RULES,
    '- Use short markdown headings (## Heading) and bullet points (- point) where helpful.',
  ].join('\n');
}

export async function cleanupNoteText(
  body: string,
  mode: CleanupMode = 'outline',
): Promise<string> {
  const cleaned = await chatCompletion(promptForCleanupMode(mode), body);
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

function wrapPcm16AsWav(pcm: Buffer, sampleRate = 24000): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * 2;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

interface GeminiTtsResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        inlineData?: { mimeType?: string; data?: string };
      }>;
    };
  }>;
}

export interface SynthesizedSpeech {
  audio: Buffer;
  contentType: 'audio/wav' | 'audio/mpeg';
}

const EDGE_NEURAL_VOICES: Record<string, string> = {
  'en-IN': 'en-IN-NeerjaNeural',
  'en-US': 'en-US-AvaNeural',
  'hi-IN': 'hi-IN-SwaraNeural',
  'kn-IN': 'kn-IN-SapnaNeural',
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function synthesizeWithEdgeNeural(
  text: string,
  lang?: string,
): Promise<SynthesizedSpeech> {
  const voice = EDGE_NEURAL_VOICES[lang ?? 'en-IN'] ?? 'en-IN-NeerjaNeural';
  const tts = new MsEdgeTTS();
  const timeoutMs = aiTimeoutMs();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const synthesize = async (): Promise<SynthesizedSpeech> => {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(escapeXml(text));
    const chunks: Buffer[] = [];
    for await (const chunk of audioStream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const audio = Buffer.concat(chunks);
    if (audio.length === 0) {
      throw new AiUpstreamError('Neural TTS returned no audio');
    }
    return { audio, contentType: 'audio/mpeg' };
  };

  try {
    return await Promise.race([
      synthesize(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new AiUpstreamError('Neural TTS timed out'));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function synthesizeNoteSpeech(
  text: string,
  lang?: string,
): Promise<SynthesizedSpeech> {
  const apiKey = process.env.AI_API_KEY;
  const isGemini = Boolean(
    apiKey &&
      (apiKey.startsWith('AIza') ||
        apiKey.startsWith('AQ.') ||
        process.env.AI_MODEL?.includes('gemini')),
  );
  if (apiKey && isGemini) {
    const ttsModel =
      process.env.AI_TTS_MODEL ?? 'gemini-2.5-flash-preview-tts';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      ttsModel,
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    let promptText = text;
    let voiceName = 'Kore';
    if (lang === 'kn-IN') {
      promptText = `Read the following text aloud naturally in Kannada (India) with clear native Kannada pronunciation:\n\n${text}`;
      voiceName = 'Aoede';
    } else if (lang === 'hi-IN') {
      promptText = `Read the following text aloud naturally in Hindi (India) with clear pronunciation:\n\n${text}`;
    } else if (lang === 'en-IN') {
      promptText = `Read the following text aloud naturally in Indian English:\n\n${text}`;
    }

    try {
      const res = await fetch(url, {
        method: 'POST',
        signal: AbortSignal.timeout(aiTimeoutMs()),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        }),
      });

      if (res.ok) {
        const parsed = (await res.json()) as GeminiTtsResponse;
        const inline = parsed.candidates?.[0]?.content?.parts?.[0]?.inlineData;
        if (inline?.data) {
          const raw = Buffer.from(inline.data, 'base64');
          if (inline.mimeType?.includes('wav')) {
            return { audio: raw, contentType: 'audio/wav' };
          }
          const rateMatch = inline.mimeType?.match(/rate=(\d+)/);
          const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
          return {
            audio: wrapPcm16AsWav(raw, sampleRate),
            contentType: 'audio/wav',
          };
        }
      }
    } catch {
      // Fall through to Edge Neural TTS.
    }
  }

  return synthesizeWithEdgeNeural(text, lang);
}

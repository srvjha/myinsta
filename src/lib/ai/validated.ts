import 'server-only';
import { z } from 'zod';
import { extractJson, generate, type GenerateOptions } from './provider';

/**
 * Generate, validate, and retry with the failure fed back.
 *
 * Every schema-shaped call had the same bug: a prompt that names an enum
 * field without listing its values gets an invented value back, and the whole
 * call is thrown away. Feeding the validation error to the model fixes it on
 * the second attempt almost every time — the model is not being stubborn, it
 * simply never knew what the legal values were.
 *
 * Caption generation goes through here so the fix cannot be forgotten.
 */
export class GenerationError extends Error {
  /** A message worth showing a person, rather than a zod dump. */
  readonly humanMessage: string;

  constructor(humanMessage: string, technical: string) {
    super(technical);
    this.name = 'GenerationError';
    this.humanMessage = humanMessage;
  }
}

const MAX_ATTEMPTS = 3;

/** Turns a zod failure into an instruction the model can act on. */
function describeIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 8)
    .map((issue) => {
      const path = issue.path.join('.') || '(root)';
      if (issue.code === 'invalid_value' && 'values' in issue) {
        const values = (issue as { values?: unknown[] }).values ?? [];
        return `- "${path}" must be exactly one of: ${values.join(', ')}`;
      }
      if (issue.code === 'invalid_type') {
        return `- "${path}" has the wrong type: ${issue.message}`;
      }
      return `- "${path}": ${issue.message}`;
    })
    .join('\n');
}

/** A short, plain sentence for the UI. */
function humanise(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return 'The model returned something unexpected.';
  const field = first.path.join('.') || 'a field';

  if (first.code === 'invalid_value' && 'values' in first) {
    const values = (first as { values?: unknown[] }).values ?? [];
    return `The model returned an invalid value for "${field}". It must be one of: ${values.join(', ')}.`;
  }
  return `The model returned an invalid "${field}": ${first.message}`;
}

export async function generateValidated<T>(
  schema: z.ZodType<T>,
  buildPrompt: (retryNote: string | null) => string,
  opts: GenerateOptions = {},
): Promise<{ data: T; model: string; attempts: number }> {
  let retryNote: string | null = null;
  let lastError: z.ZodError | Error | null = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const result = await generate(buildPrompt(retryNote), { ...opts, json: true });

    try {
      return { data: schema.parse(extractJson(result.text)), model: result.model, attempts: attempt };
    } catch (e) {
      if (e instanceof z.ZodError) {
        lastError = e;
        retryNote =
          'Your previous response failed validation. Fix exactly these and return the whole ' +
          `object again:\n${describeIssues(e)}`;
        continue;
      }
      // Not JSON at all — worth one retry saying so.
      lastError = e instanceof Error ? e : new Error(String(e));
      retryNote = `Your previous response was not valid JSON (${lastError.message.slice(0, 160)}). Return a single JSON object and nothing else.`;
    }
  }

  const human =
    lastError instanceof z.ZodError
      ? humanise(lastError)
      : 'The model did not return usable JSON after three attempts.';

  throw new GenerationError(human, lastError?.message ?? 'unknown generation failure');
}

import 'server-only';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

/**
 * Local ffprobe, used to read an uploaded reel's dimensions and duration.
 * Needs a real binary, so uploads only work on a long-running server.
 */
export const MEDIA_ROOT = path.join(process.cwd(), '.media');

export class FfmpegMissingError extends Error {
  constructor() {
    super(
      'ffprobe is required to read uploaded reels. Install ffmpeg (`brew install ffmpeg`, `apt install ffmpeg`).',
    );
    this.name = 'FfmpegMissingError';
  }
}

export async function jobDir(jobId: string) {
  const dir = path.join(MEDIA_ROOT, jobId);
  await mkdir(dir, { recursive: true });
  return dir;
}

export type RunResult = { code: number; stdout: string; stderr: string };

export function run(
  bin: 'ffmpeg' | 'ffprobe',
  args: string[],
  onProgress?: (line: string) => void,
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    // spawn without a shell: argv is passed directly, so a filter graph
    // containing quotes or commas needs no escaping and cannot be injected.
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      stderr += text;
      // ffmpeg writes progress to stderr; keep only the tail.
      if (stderr.length > 64_000) stderr = stderr.slice(-32_000);
      onProgress?.(text);
    });

    child.on('error', (err) => {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') reject(new FfmpegMissingError());
      else reject(err);
    });
    child.on('close', (code) => resolve({ code: code ?? -1, stdout, stderr }));
  });
}

export type VideoMeta = {
  width: number;
  height: number;
  fps: number;
  durationSeconds: number;
  videoCodec: string | null;
  audioCodec: string | null;
  bitrate: number | null;
  hasAudio: boolean;
};

export async function probe(filePath: string): Promise<VideoMeta> {
  const { code, stdout, stderr } = await run('ffprobe', [
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    filePath,
  ]);
  if (code !== 0) throw new Error(`ffprobe failed: ${stderr.slice(0, 300)}`);

  const data = JSON.parse(stdout) as {
    streams?: {
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      avg_frame_rate?: string;
      r_frame_rate?: string;
    }[];
    format?: { duration?: string; bit_rate?: string };
  };

  const video = data.streams?.find((s) => s.codec_type === 'video');
  const audio = data.streams?.find((s) => s.codec_type === 'audio');
  if (!video) throw new Error('That file has no video stream.');

  const parseFps = (value: string | undefined) => {
    if (!value) return 30;
    const [num, den] = value.split('/').map(Number);
    if (!num || !den) return 30;
    return num / den;
  };

  return {
    width: video.width ?? 0,
    height: video.height ?? 0,
    fps: Number(parseFps(video.avg_frame_rate ?? video.r_frame_rate).toFixed(3)),
    durationSeconds: Number(data.format?.duration ?? 0),
    videoCodec: video.codec_name ?? null,
    audioCodec: audio?.codec_name ?? null,
    bitrate: data.format?.bit_rate ? Number(data.format.bit_rate) : null,
    hasAudio: Boolean(audio),
  };
}

export async function ensureFfmpeg(): Promise<void> {
  const { code } = await run('ffprobe', ['-version']);
  if (code !== 0) throw new FfmpegMissingError();
}

/**
 * Normalises a cover image to a JPEG no wider than 1080 px.
 *
 * Instagram's Reels cover must be a JPEG it can fetch; a PNG is re-encoded
 * here (any transparency lands on black) so the URL handed to Meta is always
 * the format it documents.
 */
export async function toCoverJpeg(source: string, target: string) {
  const { code, stderr } = await run('ffmpeg', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    source,
    '-frames:v',
    '1',
    '-vf',
    "scale='min(1080,iw)':-2",
    '-q:v',
    '2',
    target,
  ]);
  if (code !== 0) throw new Error(`Could not read that image: ${stderr.slice(-300)}`);
}

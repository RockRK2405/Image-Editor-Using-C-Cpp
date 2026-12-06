/**
 * Runs the native C++ engine (the `chromalab` CLI) from Node.
 *
 * Binary lookup order:
 *   1. $CHROMALAB_BIN
 *   2. engine/build/chromalab           - `npm run build:native` (local development, any OS)
 *   3. bin/chromalab-linux-x64           - static Linux build deployed with the Vercel functions
 */
import { spawn } from 'node:child_process';
import { access, chmod, copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOTS = [...new Set([path.resolve(HERE, '..'), process.cwd()])];

const TIMEOUT_MS = 25_000;
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

export class EngineError extends Error {
  constructor(
    message: string,
    /** true when the request itself was bad (invalid spec, not a PNG, ...). */
    readonly userError = false,
  ) {
    super(message);
  }
}

export interface ProcessMeta {
  width: number;
  height: number;
  steps: number;
  decodeMs: number;
  processMs: number;
  encodeMs: number;
}

interface RunResult {
  code: number | null;
  stdout: Buffer;
  stderr: string;
}

function run(binary: string, args: string[], input?: Uint8Array): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const chunks: Buffer[] = [];
    let size = 0;
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), TIMEOUT_MS);

    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_OUTPUT_BYTES) {
        child.kill('SIGKILL');
        return;
      }
      chunks.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 64 * 1024) stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout: Buffer.concat(chunks), stderr });
    });
    // The process may exit early (e.g. invalid spec) and close stdin: ignore EPIPE.
    child.stdin.on('error', () => {});
    child.stdin.end(input ? Buffer.from(input.buffer, input.byteOffset, input.byteLength) : undefined);
  });
}

async function exists(file: string, mode = constants.F_OK): Promise<boolean> {
  try {
    await access(file, mode);
    return true;
  } catch {
    return false;
  }
}

function candidates(): string[] {
  const list: string[] = [];
  if (process.env.CHROMALAB_BIN) list.push(process.env.CHROMALAB_BIN);
  for (const root of ROOTS) list.push(path.join(root, 'engine', 'build', 'chromalab'));
  if (process.platform === 'linux' && process.arch === 'x64') {
    for (const root of ROOTS) list.push(path.join(root, 'bin', 'chromalab-linux-x64'));
  }
  return list;
}

let binaryPromise: Promise<string> | null = null;

async function findBinary(): Promise<string> {
  for (const candidate of candidates()) {
    if (!(await exists(candidate))) continue;
    let binary = candidate;
    if (!(await exists(binary, constants.X_OK))) {
      // Deployment bundles can lose the executable bit: run a copy from /tmp.
      binary = path.join(os.tmpdir(), `chromalab-${process.pid}`);
      await copyFile(candidate, binary);
      await chmod(binary, 0o755);
    }
    try {
      const { code } = await run(binary, ['version']);
      if (code === 0) return binary;
    } catch {
      // wrong architecture / not executable: try the next candidate
    }
  }
  throw new EngineError(
    'The native C++ engine was not found. Build it with `npm run build:native` ' +
      '(or `make -C engine`) and restart the dev server.',
  );
}

/** Absolute path of a working engine binary (resolved once, then cached). */
export function engineBinary(): Promise<string> {
  binaryPromise ??= findBinary().catch((err) => {
    binaryPromise = null; // retry on the next request
    throw err;
  });
  return binaryPromise;
}

let manifestPromise: Promise<string> | null = null;

/** The filter manifest JSON produced by the C++ registry. */
export function engineManifest(): Promise<string> {
  manifestPromise ??= (async () => {
    const result = await run(await engineBinary(), ['manifest']);
    if (result.code !== 0) throw new EngineError(`engine manifest failed: ${result.stderr.trim()}`);
    return result.stdout.toString('utf8').trim();
  })().catch((err) => {
    manifestPromise = null;
    throw err;
  });
  return manifestPromise;
}

export async function engineVersion(): Promise<string> {
  const result = await run(await engineBinary(), ['version']);
  return result.stdout.toString('utf8').trim();
}

export async function defaultStencil(): Promise<string | null> {
  for (const root of ROOTS) {
    const file = path.join(root, 'bin', 'default-stencil.png');
    if (await exists(file)) return file;
  }
  return null;
}

/** Runs a pipeline spec on a PNG and returns the resulting PNG. */
export async function processPng(
  png: Uint8Array,
  spec: string,
  options: { scale?: number; stencil?: Uint8Array | null } = {},
): Promise<{ png: Buffer; meta: ProcessMeta }> {
  const binary = await engineBinary();
  const args = ['process', '-', '-', '--ops', spec, '--meta'];
  if (options.scale !== undefined) args.push('--scale', String(options.scale));

  let tempDir: string | null = null;
  try {
    if (/(^|;)\s*watermark\b/.test(spec)) {
      let stencilPath = await defaultStencil();
      if (options.stencil) {
        tempDir = await mkdtemp(path.join(os.tmpdir(), 'chromalab-'));
        stencilPath = path.join(tempDir, 'stencil.png');
        await writeFile(stencilPath, options.stencil);
      }
      if (stencilPath) args.push('--stencil', stencilPath);
    }

    const result = await run(binary, args, png);
    const lines = result.stderr.split('\n');
    const metaLine = lines.find((line) => line.startsWith('@meta '));
    if (result.code !== 0 || !metaLine) {
      const message = lines.find((line) => line.startsWith('error: '))?.slice(7);
      if (message) throw new EngineError(message, true);
      throw new EngineError(`engine exited with code ${result.code}`);
    }
    return { png: result.stdout, meta: JSON.parse(metaLine.slice(6)) as ProcessMeta };
  } finally {
    if (tempDir) await rm(tempDir, { recursive: true, force: true });
  }
}

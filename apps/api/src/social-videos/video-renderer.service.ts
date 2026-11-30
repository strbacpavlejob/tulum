import { ChildProcess, fork } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import type { RenderJob, RenderOutput, WorkerMessage } from './render-worker';

/*
 * Runs render-worker in a child process, one render at a time, and kills it
 * when it runs over. Getting ready (Chrome's download on the first render
 * after a deploy, then the bundle) has a budget of its own: on Railway the
 * download took 9.5 minutes and used up the render's whole timeout. Once the
 * worker says the render started, the job's timeout applies: the worker stops
 * itself then, the process gets SIGTERM 15 s later (Remotion then closes
 * Chrome and FFmpeg) and SIGKILL 15 s after that. While it runs, the memory
 * of the worker and everything it started is sampled, for the logs.
 */

/** Where bundles, cached assets and renders live on this machine. */
export const VIDEO_CACHE_DIR = path.join(os.tmpdir(), 'tulum-social-videos');

/** How long Chrome's download and the bundle may take before the render. */
export const RENDER_PREPARE_TIMEOUT_MS = 30 * 60_000;

const KILL_GRACE_MS = 15_000;
const MEMORY_SAMPLE_MS = 1_000;

export interface RenderResult extends RenderOutput {
  /** The worker, Chrome and FFmpeg together at their highest; null off Linux. */
  peakMemoryMb: number | null;
}

export type RenderProgress = (
  stage: 'browser' | 'bundle' | 'render',
  progress: number,
) => void;

/** The render ran over its time and was stopped. */
export class RenderTimeoutError extends Error {}

@Injectable()
export class VideoRendererService {
  private readonly logger = new Logger(VideoRendererService.name);
  private running: Promise<unknown> = Promise.resolve();

  /* Starts the worker process; the specs replace it. */
  private forkWorker: () => ChildProcess = forkWorker;

  /** Renders a job; a second call waits for the first to finish. */
  render(
    job: Omit<RenderJob, 'cacheDir'>,
    onProgress?: RenderProgress,
  ): Promise<RenderResult> {
    const next = this.running.then(() =>
      this.runWorker({ ...job, cacheDir: VIDEO_CACHE_DIR }, onProgress),
    );
    this.running = next.catch(() => undefined);
    return next;
  }

  private runWorker(
    job: RenderJob,
    onProgress?: RenderProgress,
  ): Promise<RenderResult> {
    return new Promise<RenderResult>((resolve, reject) => {
      const worker = this.forkWorker();
      const memory = new MemorySampler(worker.pid);
      let settled = false;
      let killed = false;
      let terminate: NodeJS.Timeout | undefined;
      let kill: NodeJS.Timeout | undefined;
      const finish = (error: Error | null, output?: RenderOutput) => {
        if (settled) return;
        settled = true;
        clearTimeout(terminate);
        clearTimeout(kill);
        memory.stop();
        if (!killed && worker.exitCode === null && worker.signalCode === null) {
          worker.kill('SIGTERM');
        }
        if (error || !output) reject(error ?? new Error('No render output'));
        else resolve({ ...output, peakMemoryMb: memory.peakMb });
      };

      // Stops the worker when the phase it is in runs over its budget.
      const arm = (phase: 'prepare' | 'render', budgetMs: number) => {
        clearTimeout(terminate);
        clearTimeout(kill);
        terminate = setTimeout(() => {
          this.logger.warn(
            `social-videos.render-killed ${JSON.stringify({ phase, signal: 'SIGTERM', afterMs: budgetMs + KILL_GRACE_MS })}`,
          );
          worker.kill('SIGTERM');
        }, budgetMs + KILL_GRACE_MS);
        kill = setTimeout(
          () => {
            killed = true;
            worker.kill('SIGKILL');
            finish(
              new RenderTimeoutError(
                phase === 'prepare'
                  ? `Getting Chrome and the bundle ready ran over ${Math.round(budgetMs / 60_000)} min and was killed`
                  : `The render ran over ${Math.round(budgetMs / 1000)} s and was killed`,
              ),
            );
          },
          budgetMs + 2 * KILL_GRACE_MS,
        );
      };
      arm('prepare', RENDER_PREPARE_TIMEOUT_MS);

      worker.on('message', (message: WorkerMessage) => {
        if (message.type === 'progress') {
          onProgress?.(message.stage, message.progress);
        } else if (message.type === 'started') {
          arm('render', job.timeoutMs);
        } else if (message.type === 'done') {
          finish(null, message.output);
        } else {
          finish(
            /cancel/i.test(message.error)
              ? new RenderTimeoutError(
                  `The render ran over ${Math.round(job.timeoutMs / 1000)} s: ${message.error}`,
                )
              : new Error(message.error),
          );
        }
      });
      worker.on('error', (error) => finish(error));
      worker.on('exit', (code, signal) =>
        finish(
          new Error(
            `The render worker stopped (${signal ?? `exit code ${code}`}) before it finished`,
          ),
        ),
      );
      worker.send(job);
    });
  }
}

/* The compiled worker beside this file; under ts-node, the .ts one. */
function forkWorker(): ChildProcess {
  const compiled = path.join(__dirname, 'render-worker.js');
  if (existsSync(compiled)) {
    return fork(compiled, [], {
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
  }
  return fork(path.join(__dirname, 'render-worker.ts'), [], {
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    execArgv: ['-r', 'ts-node/register/transpile-only'],
  });
}

/* The resident memory of a process and its descendants, read from /proc. */
class MemorySampler {
  peakMb: number | null = null;
  private readonly timer: NodeJS.Timeout | null;

  constructor(private readonly pid: number | undefined) {
    this.timer =
      pid !== undefined && process.platform === 'linux'
        ? setInterval(() => void this.sample(), MEMORY_SAMPLE_MS)
        : null;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async sample(): Promise<void> {
    if (this.pid === undefined) return;
    try {
      const kb = await treeRssKb(this.pid);
      const mb = Math.round(kb / 1024);
      this.peakMb = Math.max(this.peakMb ?? 0, mb);
    } catch {
      // The process may have exited between reads.
    }
  }
}

async function treeRssKb(pid: number): Promise<number> {
  let total = await rssKb(pid);
  for (const child of await children(pid)) {
    total += await treeRssKb(child);
  }
  return total;
}

async function rssKb(pid: number): Promise<number> {
  const status = await readFile(`/proc/${pid}/status`, 'utf8').catch(() => '');
  const match = /VmRSS:\s+(\d+)/.exec(status);
  return match ? Number(match[1]) : 0;
}

async function children(pid: number): Promise<number[]> {
  const tasks = await readdir(`/proc/${pid}/task`).catch(() => [] as string[]);
  const pids: number[] = [];
  for (const task of tasks) {
    const list = await readFile(
      `/proc/${pid}/task/${task}/children`,
      'utf8',
    ).catch(() => '');
    pids.push(...list.split(/\s+/).filter(Boolean).map(Number));
  }
  return pids;
}

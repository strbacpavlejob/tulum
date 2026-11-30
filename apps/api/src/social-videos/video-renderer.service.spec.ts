/**
 * How VideoRendererService runs the render worker: one render at a time,
 * its answers, and a render that runs over its time (getting Chrome and the
 * bundle ready has a budget of its own). The worker is a fake process, so
 * nothing is rendered.
 */
import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import type { RenderJob, RenderOutput, WorkerMessage } from './render-worker';
import {
  RENDER_PREPARE_TIMEOUT_MS,
  RenderTimeoutError,
  VideoRendererService,
} from './video-renderer.service';

class FakeWorker extends EventEmitter {
  pid = undefined;
  exitCode: number | null = null;
  signalCode: string | null = null;
  jobs: RenderJob[] = [];
  signals: string[] = [];

  send(job: RenderJob) {
    this.jobs.push(job);
    return true;
  }

  kill(signal: string) {
    this.signals.push(signal);
    return true;
  }

  answer(message: WorkerMessage) {
    this.emit('message', message);
  }
}

const OUTPUT: RenderOutput = {
  videoPath: '/tmp/v.mp4',
  coverPath: '/tmp/c.jpg',
  videoBytes: 7_000_000,
  durationSeconds: 18.5,
  bundled: false,
  bundleMs: 2,
  renderMs: 90_000,
  workerMaxRssMb: 700,
};

const JOB = {
  files: [],
  temporary: [],
  props: {} as RenderJob['props'],
  videoPath: '/tmp/v.mp4',
  coverPath: '/tmp/c.jpg',
  coverFrame: 48,
  concurrency: 1,
  timeoutMs: 60_000,
  licenseKey: null,
  production: true,
  gl: null,
  parallelEncoding: false,
};

function rendererWith(workers: FakeWorker[]) {
  const renderer = new VideoRendererService();
  let next = 0;
  Object.assign(renderer, { forkWorker: () => workers[next++] });
  return renderer;
}

/* Lets the promise chain between renders move on. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('VideoRendererService', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('sends the job with the cache folder and resolves with what the worker made', async () => {
    const worker = new FakeWorker();
    const renderer = rendererWith([worker]);
    const progress: [string, number][] = [];

    const result = renderer.render(JOB, (stage, value) =>
      progress.push([stage, value]),
    );
    await settle();
    worker.answer({ type: 'progress', stage: 'render', progress: 0.5 });
    worker.answer({ type: 'done', output: OUTPUT });

    await expect(result).resolves.toMatchObject({
      ...OUTPUT,
      peakMemoryMb: null,
    });
    expect(worker.jobs[0]).toMatchObject({
      ...JOB,
      cacheDir: expect.any(String),
    });
    expect(progress).toEqual([['render', 0.5]]);
  });

  it('rejects with the error the worker reports', async () => {
    const worker = new FakeWorker();
    const result = rendererWith([worker]).render(JOB);
    await settle();

    worker.answer({ type: 'error', error: 'Failed to launch the browser' });

    await expect(result).rejects.toThrow('Failed to launch the browser');
  });

  it('calls a render the worker stopped at its timeout a timeout', async () => {
    const worker = new FakeWorker();
    const result = rendererWith([worker]).render(JOB);
    await settle();

    worker.answer({ type: 'error', error: 'renderMedia() got cancelled' });

    await expect(result).rejects.toBeInstanceOf(RenderTimeoutError);
  });

  it('rejects when the worker dies before answering', async () => {
    const worker = new FakeWorker();
    const result = rendererWith([worker]).render(JOB);
    await settle();

    worker.emit('exit', null, 'SIGKILL');

    await expect(result).rejects.toThrow('stopped (SIGKILL)');
  });

  it('terminates, then kills, a worker that stops answering', async () => {
    jest.useFakeTimers();
    const worker = new FakeWorker();
    const result = rendererWith([worker]).render(JOB);
    const rejected = expect(result).rejects.toBeInstanceOf(RenderTimeoutError);
    await jest.advanceTimersByTimeAsync(0);
    worker.answer({ type: 'started' });

    await jest.advanceTimersByTimeAsync(JOB.timeoutMs + 15_000);
    expect(worker.signals).toEqual(['SIGTERM']);

    await jest.advanceTimersByTimeAsync(15_000);
    expect(worker.signals).toEqual(['SIGTERM', 'SIGKILL']);
    await rejected;
  });

  it("doesn't count Chrome's download against the render's timeout", async () => {
    jest.useFakeTimers();
    const worker = new FakeWorker();
    const result = rendererWith([worker]).render(JOB);
    await jest.advanceTimersByTimeAsync(0);

    // On Railway the first render after a deploy spent 9.5 minutes here.
    worker.answer({ type: 'progress', stage: 'browser', progress: 0.5 });
    await jest.advanceTimersByTimeAsync(10 * 60_000);
    worker.answer({ type: 'started' });
    await jest.advanceTimersByTimeAsync(JOB.timeoutMs - 1_000);
    expect(worker.signals).toEqual([]);

    worker.answer({ type: 'done', output: OUTPUT });
    await expect(result).resolves.toMatchObject({
      videoBytes: OUTPUT.videoBytes,
    });
  });

  it('kills a worker that never gets Chrome and the bundle ready', async () => {
    jest.useFakeTimers();
    const worker = new FakeWorker();
    const result = rendererWith([worker]).render(JOB);
    const rejected = expect(result).rejects.toThrow('ran over 30 min');
    await jest.advanceTimersByTimeAsync(0);

    await jest.advanceTimersByTimeAsync(RENDER_PREPARE_TIMEOUT_MS + 15_000);
    expect(worker.signals).toEqual(['SIGTERM']);

    await jest.advanceTimersByTimeAsync(15_000);
    expect(worker.signals).toEqual(['SIGTERM', 'SIGKILL']);
    await rejected;
  });

  it('runs one render at a time', async () => {
    const first = new FakeWorker();
    const second = new FakeWorker();
    const renderer = rendererWith([first, second]);

    const one = renderer.render(JOB);
    const two = renderer.render(JOB);
    await settle();
    expect(first.jobs).toHaveLength(1);
    expect(second.jobs).toHaveLength(0);

    first.answer({ type: 'error', error: 'boom' });
    await expect(one).rejects.toThrow('boom');
    await settle();
    expect(second.jobs).toHaveLength(1);

    second.answer({ type: 'done', output: OUTPUT });
    await expect(two).resolves.toMatchObject({ videoBytes: OUTPUT.videoBytes });
  });
});

import { InterruptedError } from "@brain-bbqs/utils";
import { combineDigests, type FilePart } from "@brain-bbqs/ember-client";
import { DIGEST_BYTES, type ChecksumCache } from "./checksum-cache";
// Built into the page, as workers can start long after it was opened. A newer version of the page may have
// replaced its files by then, and a worker without its script never answers.
import HashWorker from "../workers/hash.worker?worker&inline";

export type HashWorkerRequest =
  { type: "hash-part"; requestId: number; file: File; part: FilePart } | { type: "cancel"; requestId: number };

export type HashWorkerResponse =
  | { type: "progress"; requestId: number; bytesDone: number }
  | { type: "done"; requestId: number; digest: Uint8Array }
  | { type: "error"; requestId: number; message: string }
  | { type: "cancelled"; requestId: number };

/** How much of the file is hashed. `wasRead` is false for a step that read nothing: parts whose
 *  digests were saved earlier are credited, or taken back when the file turned out to have changed. */
export type HashProgress = (fraction: number, wasRead: boolean) => void;

export interface HashPool {
  hash(
    file: File,
    parts: FilePart[],
    onProgress: HashProgress,
    signal?: AbortSignal,
    cacheKey?: string,
    /** Called once, when the file's turn comes: a worker is about to get the first part of it. */
    onStart?: () => void,
  ): Promise<string>;
}

/** A file being hashed: its claimed/finished part bookkeeping plus the promise's settle hooks. */
interface HashJobState {
  file: File;
  parts: FilePart[];
  /** Parts still needing a worker — all of `parts` on a cache miss, only the misses on a partial
   * hit, or the single verification part on a full hit. Null while the cache is still asked. */
  queue: FilePart[] | null;
  nextQueued: number;
  partDigests: Uint8Array;
  partsDone: number;
  bytesDone: number;
  cacheKey?: string;
  /** Set when every part came from the cache: the one part being re-hashed to confirm the record
   * still matches the file's content, and the cached digest it must reproduce. */
  verify?: { part: FilePart; expected: Uint8Array };
  onProgress: HashProgress;
  /** Unset once it was called. */
  onStart?: () => void;
  settled: boolean;
  resolve: (etag: string) => void;
  reject: (err: unknown) => void;
  removeAbortListener: () => void;
}

interface InFlightPart {
  job: HashJobState;
  part: FilePart;
  worker: Worker;
  /** Bytes already credited to the job from this part's progress messages. */
  lastBytes: number;
}

function spawn(onResponse: (worker: Worker, msg: HashWorkerResponse) => void): Worker {
  const worker = new HashWorker();
  worker.addEventListener("message", (e: MessageEvent<HashWorkerResponse>) => onResponse(worker, e.data));
  return worker;
}

function digestsEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * A fixed-size pool of stateless part-hashing workers shared by every file being hashed. Parts
 * are independent (the etag is md5-of-part-md5s), so a single large file's parts fan out across
 * the whole pool instead of serializing on one worker. Files are hashed one after another in the
 * order they were added: the next one gets a worker once every part of those before it has one. So
 * the first file is done, and can be uploaded, long before the last one is read. Worker count is
 * bounded by the pool size in all cases; workers are spawned lazily and reused indefinitely.
 *
 * With a cache, each job first loads any part digests persisted for the same
 * path+name+size+mtime and only queues the misses, and completed digests are written back
 * through so an interrupted hash resumes where it left off. That identity is a heuristic (the
 * browser exposes nothing stronger), so one part of a fully cached file is re-hashed and compared
 * first, and on mismatch the record is discarded and the whole file hashed normally. That spares
 * many a changed file an upload in vain, but says nothing about its other parts: it is uploadBlob
 * that keeps a file from being linked to older content.
 */
export function createHashPool(size: number, cache?: ChecksumCache): HashPool {
  const workers: Worker[] = [];
  const idle: Worker[] = [];
  const inFlight = new Map<number, InFlightPart>();
  // Unsettled jobs, in insertion order.
  const jobs: HashJobState[] = [];
  let nextRequestId = 0;

  function takeWorker(): Worker | null {
    const existing = idle.pop();
    if (existing) return existing;
    if (workers.length < size) {
      const worker = spawn(onResponse);
      workers.push(worker);
      return worker;
    }
    return null;
  }

  /** Hands queued parts to idle (or newly spawned) workers until one of the two runs out. A file that
   * is still looked up in the cache holds up those behind it, or they would start and then wait for it. */
  function pump(): void {
    for (;;) {
      const job = jobs.find((j) => !j.queue || j.nextQueued < j.queue.length);
      if (!job?.queue) return;
      const worker = takeWorker();
      if (!worker) return;
      job.onStart?.();
      job.onStart = undefined;
      const part = job.queue[job.nextQueued++];
      const requestId = nextRequestId++;
      inFlight.set(requestId, { job, part, worker, lastBytes: 0 });
      worker.postMessage({ type: "hash-part", requestId, file: job.file, part } satisfies HashWorkerRequest);
    }
  }

  function settle(job: HashJobState, error: unknown): void {
    job.settled = true;
    // Drop the job and its unclaimed parts.
    const index = jobs.indexOf(job);
    if (index !== -1) jobs.splice(index, 1);
    job.removeAbortListener();
    // Persist finished parts even on cancel/error, so the next attempt resumes from them.
    if (cache && job.cacheKey) void cache.flush(job.cacheKey);
    if (error === null) job.resolve(combineDigests(job.partDigests, job.parts.length));
    else job.reject(error);
    // Interrupt the job's other in-flight parts so their workers free up promptly; each worker
    // acks with "cancelled" (or a harmless late "done") and rejoins the idle set via onResponse.
    for (const [requestId, entry] of inFlight) {
      if (entry.job === job) {
        entry.worker.postMessage({ type: "cancel", requestId } satisfies HashWorkerRequest);
      }
    }
  }

  /** Applies a cached lookup to a job and queues its parts: cached ones count as already done, and
   * a fully cached file queues one verification part instead of zero. */
  function startJob(job: HashJobState, cached: { digests: Uint8Array; present: boolean[] } | null): void {
    if (job.settled) {
      pump(); // aborted while the cache lookup was in flight, which held up the files behind it
      return;
    }
    if (cached) {
      const missing: FilePart[] = [];
      for (let i = 0; i < job.parts.length; i++) {
        if (cached.present[i]) {
          job.partDigests.set(cached.digests.subarray(i * DIGEST_BYTES, (i + 1) * DIGEST_BYTES), i * DIGEST_BYTES);
          job.partsDone++;
          job.bytesDone += job.parts[i].size;
        } else {
          missing.push(job.parts[i]);
        }
      }
      if (missing.length === 0) {
        // Full hit: pull one part back out and re-hash it as the verification probe.
        const v = Math.floor(Math.random() * job.parts.length);
        const part = job.parts[v];
        job.verify = { part, expected: job.partDigests.slice(v * DIGEST_BYTES, (v + 1) * DIGEST_BYTES) };
        job.partsDone--;
        job.bytesDone -= part.size;
        job.queue = [part];
      } else {
        job.queue = missing;
      }
      if (job.bytesDone > 0) job.onProgress(job.bytesDone / job.file.size, false);
    } else {
      job.queue = job.parts;
    }
    pump();
  }

  function onResponse(worker: Worker, msg: HashWorkerResponse): void {
    const entry = inFlight.get(msg.requestId);
    if (!entry) return;
    const { job, part } = entry;
    if (msg.type === "progress") {
      if (job.settled) return;
      job.bytesDone += msg.bytesDone - entry.lastBytes;
      entry.lastBytes = msg.bytesDone;
      job.onProgress(job.bytesDone / job.file.size, true);
      return;
    }
    inFlight.delete(msg.requestId);
    if (!job.settled) {
      if (msg.type === "done") {
        onPartDone(job, part, entry.lastBytes, msg.digest);
      } else if (msg.type === "error") {
        settle(job, new Error(msg.message));
      }
      // "cancelled" for an unsettled job cannot happen (cancels are only sent on settle).
    }
    idle.push(worker);
    pump();
  }

  function onPartDone(job: HashJobState, part: FilePart, lastBytes: number, digest: Uint8Array): void {
    if (job.verify && part === job.verify.part && !digestsEqual(digest, job.verify.expected)) {
      // Stale cache hit (same path+name+size+mtime, different content). Drop the record and
      // hash the whole file from scratch, keeping the one freshly hashed part.
      job.verify = undefined;
      if (cache && job.cacheKey) {
        void cache.discard(job.cacheKey);
        cache.putPart(job.cacheKey, job.parts, part.number, digest);
      }
      job.partDigests.fill(0);
      job.partDigests.set(digest, (part.number - 1) * DIGEST_BYTES);
      job.partsDone = 1;
      job.bytesDone = part.size;
      job.queue = job.parts.filter((p) => p !== part);
      job.nextQueued = 0;
      job.onProgress(job.bytesDone / job.file.size, false);
      if (job.partsDone === job.parts.length) settle(job, null); // single-part file: fresh digest is complete
      return;
    }
    job.verify = undefined;
    job.partDigests.set(digest, (part.number - 1) * DIGEST_BYTES);
    if (cache && job.cacheKey) cache.putPart(job.cacheKey, job.parts, part.number, digest);
    job.bytesDone += part.size - lastBytes;
    job.onProgress(job.bytesDone / job.file.size, true);
    job.partsDone++;
    if (job.partsDone === job.parts.length) settle(job, null);
  }

  return {
    hash(file, parts, onProgress, signal, cacheKey, onStart) {
      return new Promise<string>((resolve, reject) => {
        if (signal?.aborted) {
          reject(new InterruptedError());
          return;
        }
        const job: HashJobState = {
          file,
          parts,
          queue: null,
          nextQueued: 0,
          partDigests: new Uint8Array(parts.length * DIGEST_BYTES),
          partsDone: 0,
          bytesDone: 0,
          cacheKey: cache ? cacheKey : undefined,
          onProgress,
          onStart,
          settled: false,
          resolve,
          reject,
          removeAbortListener: () => {},
        };
        if (signal) {
          const onAbort = () => settle(job, new InterruptedError());
          job.removeAbortListener = () => signal.removeEventListener("abort", onAbort);
          signal.addEventListener("abort", onAbort, { once: true });
        }
        // Before the cache answers, so that the files keep their order however long that takes.
        jobs.push(job);
        if (cache && cacheKey) {
          cache.get(cacheKey, parts).then(
            (cached) => startJob(job, cached),
            () => startJob(job, null),
          );
        } else {
          startJob(job, null);
        }
      });
    },
  };
}

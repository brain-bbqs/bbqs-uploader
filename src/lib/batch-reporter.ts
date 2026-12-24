// Decides when a running "Upload" batch sends its transfer report (see transfer-report.ts), so an
// upload that never reaches its end still leaves a usable one behind. All times below are when a
// report is started, not when it lands: it waits for a free connection behind the parts of the files
// already being uploaded, which can take many minutes for large files on a slow uplink.

/** The first report goes out this long after the batch starts... */
export const FIRST_REPORT_MS = 60_000;
/** ...and the next ones this far apart, unless nothing has changed since the last one sent. */
export const REPORT_INTERVAL_MS = 5 * 60_000;
/** Files tend to fail together, so a failure waits this long for the others to join its report... */
export const ERROR_REPORT_DELAY_MS = 1_000;
/** ...and later failures wait until the last report a failure asked for is this old. */
export const ERROR_REPORT_GAP_MS = 30_000;

export interface BatchReporterOptions<Report> {
  /** Any text that changes whenever the batch gets somewhere, and stays the same while it does not. */
  progress: () => string;
  /** The report as of now. */
  build: () => Report;
  /** Resolves to whether the report was sent, as opposed to skipped. */
  send: (report: Report) => Promise<boolean>;
}

export interface BatchReporter {
  /** Asks for a report soon, because a file ended in "error". */
  fileErrored(): void;
  /**
   * Builds the last report right away and sends it once any report still on its way has settled, so
   * this one is what stays. Nothing is sent after it.
   */
  finish(): Promise<void>;
}

/**
 * Starts reporting on a batch. At most one report is on its way at a time, and a report that fails
 * to send only leaves a console warning: the next occasion tries again.
 */
export function startBatchReporter<Report>({ progress, build, send }: BatchReporterOptions<Report>): BatchReporter {
  let sentProgress: string | null = null;
  let sending: Promise<void> | null = null;
  let asked = false;
  let finished = false;
  let errorWaiting = false;
  let errorTimer: ReturnType<typeof setTimeout> | undefined;
  let intervalTimer = setTimeout(onInterval, FIRST_REPORT_MS);

  async function trySend(report: Report): Promise<boolean> {
    try {
      return await send(report);
    } catch (e) {
      console.warn("Failed to upload transfer report:", e);
      return false;
    }
  }

  async function sendChanges(): Promise<void> {
    while (asked && !finished) {
      asked = false;
      const current = progress();
      if (current !== sentProgress && (await trySend(build()))) sentProgress = current;
    }
  }

  // Everything that asks while a report is on its way shares the one follow-up.
  function requestReport(): void {
    asked = true;
    sending ??= sendChanges().finally(() => {
      sending = null;
    });
  }

  function onInterval(): void {
    intervalTimer = setTimeout(onInterval, REPORT_INTERVAL_MS);
    requestReport();
  }

  function onErrorTimer(): void {
    errorTimer = undefined;
    if (!errorWaiting) return;
    errorWaiting = false;
    errorTimer = setTimeout(onErrorTimer, ERROR_REPORT_GAP_MS);
    requestReport();
  }

  return {
    fileErrored() {
      if (finished) return;
      errorWaiting = true;
      errorTimer ??= setTimeout(onErrorTimer, ERROR_REPORT_DELAY_MS);
    },
    async finish() {
      finished = true;
      clearTimeout(intervalTimer);
      clearTimeout(errorTimer);
      // Built before the wait: by the time it is over, a Reset has cleared what this reads and the
      // next batch may be filling it again.
      const last = build();
      await sending;
      await trySend(last);
    },
  };
}

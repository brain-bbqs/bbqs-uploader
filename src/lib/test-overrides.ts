import type { IncomingDandiset } from "@brain-bbqs/ember-client";
import type { SlowTransfer, TransferSide } from "./slow-transfer";

/** What the page's address makes up, to look at a state of the page that would otherwise take an account, a
 *  certain dataset or an upload of hours. Each one needs "test" next to it, as in "?test&signed_out".
 *  docs/README.md describes them, with links to try them. */
interface TestOverrides {
  /** "signed_out": everything shows as for a signed-out visitor. */
  signedOut: boolean;
  /** "num_datasets=2": this many fake datasets in place of the user's own, signed in or not. With
   *  "embargoed=false" they are of the kind that the page refuses to upload to. */
  datasets: IncomingDandiset[] | null;
  /** "human_subjects": those fake datasets hold human-subjects data. */
  humanSubjects: boolean;
  /** "remote_listing=8": this many files count as already uploaded. They are the first ones of the chosen
   *  folder, by path: the very first with another size, the second one long ago. Without a folder they are fake
   *  ones to browse. */
  remoteListingCount: number | null;
  /** "mock_upload=25": this many fake files to upload, with simulated timers for the scan and the transfer. */
  mockUploadCount: number | null;
  /** "freeze_scan": a scan starts and never gets any further, until it is cancelled. Snapshots rely on it,
   *  because a real scan of a tiny file is over within milliseconds. */
  freezeScan: boolean;

  // The ones below are for the fake files of "mock_upload" and do nothing without them.

  /** "slow_transfer": the hint about a slow upload, with a made-up speed. It blames the connection, and with
   *  "=unclear" it leaves the cause open. With "=drive" it is the hint about a slow scan. */
  slowTransfer: SlowTransfer | null;
  /** The phase that is slowed down so much that it takes hours, and its speed. "slow_transfer" does that, and
   *  "long_upload", which shows only the note about the time left. */
  paced: { side: TransferSide; bytesPerSec: number } | null;
  /** "stalled_upload": nothing is sent, and the page says so at once. */
  stalledUpload: boolean;
  /** "failed_files": this many files fail, the first ones to be sent, for the message at the end. */
  mockFailures: number;
}

const MB = 1024 * 1024;

/** Reads the overrides from the query of an address, such as `window.location.search`. */
export function readTestOverrides(search: string): TestOverrides {
  const params = new URLSearchParams(search);
  const has = (name: string): boolean => params.has("test") && params.has(name);
  /** The whole number given for `name`, 0 if it is something else, or null without `name`. */
  const numberOf = (name: string): number | null => (has(name) ? Math.floor(Number(params.get(name)) || 0) : null);

  const datasetCount = numberOf("num_datasets");
  const remoteListingCount = numberOf("remote_listing");
  const mockUploadCount = numberOf("mock_upload");
  const slowTransfer = has("slow_transfer") ? slowTransferBy(params.get("slow_transfer")) : null;
  return {
    signedOut: has("signed_out"),
    datasets: datasetCount === null ? null : fakeDatasets(datasetCount, params.get("embargoed") !== "false"),
    humanSubjects: has("human_subjects"),
    remoteListingCount: remoteListingCount !== null && remoteListingCount >= 0 ? remoteListingCount : null,
    mockUploadCount: mockUploadCount !== null && mockUploadCount > 0 ? mockUploadCount : null,
    freezeScan: has("freeze_scan"),
    slowTransfer,
    paced: slowTransfer ?? (has("long_upload") ? { side: "network", bytesPerSec: 15 * MB } : null),
    stalledUpload: has("stalled_upload"),
    mockFailures: has("failed_files") ? 2 : 0,
  };
}

function fakeDatasets(count: number, embargoed: boolean): IncomingDandiset[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => ({
    // Negative (e.g. "-000001"), so that a fake dataset is never mistaken for a real one.
    identifier: `-${String(i + 1).padStart(6, "0")}`,
    title: `Incoming: Test dataset ${i + 1}`,
    embargoed,
  }));
}

function slowTransferBy(cause: string | null): SlowTransfer {
  if (cause === "drive") return { side: "drive", bytesPerSec: 30 * MB, driveRuledOut: false };
  return { side: "network", bytesPerSec: 4 * MB, driveRuledOut: cause !== "unclear" };
}

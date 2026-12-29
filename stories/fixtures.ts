// Deterministic fake data shared by the file-selection stories. Unlike src/lib/mock-upload.ts's
// random generator, everything here is fixed so stories render identically on every visit (and
// in visual snapshots).
import type { DroppedFile } from "../src/lib/file-tree";
import { createMockFile } from "../src/lib/mock-upload";
import type { RemoteFile } from "../src/lib/remote-listing";

const KB = 1024;
const MB = 1024 * KB;
const GB = 1024 * MB;

/** Name of the base folder the user is imagined to have picked. */
export const FIXTURE_FOLDER_NAME = "smith-lab-foraging-2025";

// [relativeDir (inside the picked folder), filename, size]
const LOCAL_SPEC: [string, string, number][] = [
  ["", "dataset_description.json", 2 * KB],
  ["", "notes.txt", 14 * KB],
  ["sub-01/ses-20250110/videos", "camera-top.mp4", 48 * GB],
  ["sub-01/ses-20250110/videos", "camera-side.mp4", 45 * GB],
  ["sub-01/ses-20250110/audio", "mic-array.wav", 3 * GB + 200 * MB],
  ["sub-01/ses-20250110", "events.csv", 240 * KB],
  ["sub-01/ses-20250117/videos", "camera-top.mp4", 52 * GB],
  ["sub-01/ses-20250117/videos", "camera-side.mp4", 49 * GB],
  ["sub-01/ses-20250117/audio", "mic-array.wav", 3 * GB + 412 * MB],
  ["sub-01/ses-20250117", "events.csv", 198 * KB],
  ["sub-02/ses-20250112/videos", "camera-top.mp4", 51 * GB],
  ["sub-02/ses-20250112/videos", "camera-side.mp4", 47 * GB],
  ["sub-02/ses-20250112", "events.csv", 233 * KB],
  ["scratch", "preview-render.tmp", 900 * MB],
  ["scratch", "align-debug.log", 4 * MB],
];

/** The contents of the picked base folder, as the dropzone would hand them over. */
export function localFolderFixture(): DroppedFile[] {
  return LOCAL_SPEC.map(([relativeDir, name, size]) => ({
    file: createMockFile(name, size),
    relativeDir,
  }));
}

/**
 * What the archive already holds under sourcedata/raw/, keyed by full archive path (the shape
 * src/lib/remote-listing.ts returns): the first sub-01 session plus the top-level metadata file,
 * with one file (camera-side.mp4) whose size no longer matches the local copy so the "Changed"
 * state has something to show, and one (events.csv) uploaded long ago for "Newer date".
 */
export function remoteListingFixture(): Map<string, RemoteFile> {
  return new Map([
    ["sourcedata/raw/dataset_description.json", { size: 2 * KB }],
    ["sourcedata/raw/sub-01/ses-20250110/videos/camera-top.mp4", { size: 48 * GB }],
    ["sourcedata/raw/sub-01/ses-20250110/videos/camera-side.mp4", { size: 44 * GB }],
    ["sourcedata/raw/sub-01/ses-20250110/audio/mic-array.wav", { size: 3 * GB + 200 * MB }],
    ["sourcedata/raw/sub-01/ses-20250110/events.csv", { size: 240 * KB, created: "1970-01-01" }],
  ]);
}

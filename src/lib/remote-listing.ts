import { nextPagePath, type ArchiveConfig } from "@brain-bbqs/ember-client";
import { sessionFetch } from "./session";

/** The folder in a dataset that every upload lands in. */
export const REMOTE_DIR = "sourcedata/raw";
/** What the archive path of every upload starts with. The listing below is scoped to it, so the diff
 *  only ever considers this uploader's own corner of the dataset. */
export const REMOTE_PREFIX = `${REMOTE_DIR}/`;
/** The folder in it that holds this app's own machine-written reports (see transfer-report.ts). */
export const TRANSFER_REPORT_DIR = ".transfer";

// Follows the same pagination shape as findExistingAsset in upload-pipeline.ts, but sized for a full
// listing rather than a single-path lookup.
const LISTING_PAGE_SIZE = 1000;
const LISTING_MAX_PAGES = 50;

interface ListedAsset {
  path?: string;
  size?: number;
  created?: string;
}

/** A file on the archive. */
export interface RemoteFile {
  size: number;
  /** When it was uploaded last: each upload is a new entry there. */
  created?: string;
}

/**
 * Lists every asset already uploaded under sourcedata/raw/ in the dataset's draft version, as a
 * map by full archive path ("sourcedata/raw/…"). This app's own transfer reports are left out, since
 * they are not files the user uploaded. The `path` query parameter is a prefix filter on the assets
 * endpoint. Throws on network/API failure — callers surface that as a "couldn't check" state rather
 * than mistaking it for an empty dataset.
 */
export async function listRemoteFiles(cfg: ArchiveConfig): Promise<Map<string, RemoteFile>> {
  const listing = new Map<string, RemoteFile>();
  const reportPrefix = `${REMOTE_PREFIX}${TRANSFER_REPORT_DIR}/`;
  let url: string | null =
    `/dandisets/${cfg.dandisetId}/versions/draft/assets/` +
    `?path=${encodeURIComponent(REMOTE_PREFIX)}&metadata=false&order=path&page_size=${LISTING_PAGE_SIZE}`;
  for (let pages = 0; url && pages < LISTING_MAX_PAGES; pages++) {
    const page: { results?: ListedAsset[]; next?: string | null } = await sessionFetch(cfg, url);
    for (const asset of page.results ?? []) {
      if (typeof asset.path === "string" && typeof asset.size === "number" && !asset.path.startsWith(reportPrefix)) {
        listing.set(asset.path, { size: asset.size, created: asset.created });
      }
    }
    url = nextPagePath(cfg, page.next);
  }
  return listing;
}

// Folder names under sourcedata/raw/ that hold machinery rather than dataset content: this app's
// own machine-written transfer reports (see transfer-report.ts) and the clip-extractor tool's
// outputs. The read-only "Load from EMBER" browse hides both, at any depth, so what it shows is
// the material someone would actually recognize as their upload.
const HIDDEN_BROWSE_DIRS = new Set([TRANSFER_REPORT_DIR, "clip-extractor"]);

/**
 * Whether a directory path relative to sourcedata/raw/ (e.g. "sub-01/videos", or "" for the root)
 * sits inside one of the hidden machinery folders.
 */
export function isHiddenBrowseDir(relativeDir: string): boolean {
  return relativeDir.split("/").some((segment) => HIDDEN_BROWSE_DIRS.has(segment));
}

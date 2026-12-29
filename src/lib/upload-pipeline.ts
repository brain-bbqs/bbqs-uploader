import { runQueue, throwIfInterrupted } from "@brain-bbqs/utils";
import {
  ApiError,
  nextPagePath,
  type Asset,
  type CompletedPart,
  type FilePart,
  type UploadInitResponse,
} from "@brain-bbqs/ember-client";
import { sessionFetch, type SessionConfig } from "./session";
import { uploadPartWithRetry } from "./s3-upload";

const PARALLEL_PARTS = 3;
// The lookup of a single path, which finds it on the first page unless many assets share its start.
const LOOKUP_PAGE_SIZE = 100;
const LOOKUP_MAX_PAGES = 20;

/** What the archive has at a path. `blob` is the id of its content. */
type ExistingAsset = Asset & { blob?: string };

/** The hash behind an etag. It may have used parts that an earlier one had saved, and a file can change without
 *  a new size or date. */
export interface HashSource {
  /** Gives the etag of what the file holds now. Reads it again, unless the hash has just read all of it. */
  readInFull: (signal?: AbortSignal) => Promise<string>;
  /** Drops what is saved of the file. */
  forget: () => void;
}

/** Returns the id of the file's content on the archive. */
export async function uploadBlob(
  cfg: SessionConfig,
  file: File,
  etag: string,
  parts: FilePart[],
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
  hash?: HashSource,
): Promise<string> {
  // Initialize; a 409 means an identical blob already exists server-side, and the catch below
  // reuses it without re-transferring any bytes. The 409 is expected and fully handled, but it
  // still shows up in the DevTools console ("POST .../uploads/initialize/ 409 (Conflict)"):
  // browsers log every >=400 response at the network layer, and pages have no way to suppress
  // that (whatwg/fetch#1815, closed as not-planned). Don't try to quiet it with a
  // /blobs/digest/ pre-check; that was tried and reverted, since it just moves the logged 4xx
  // to a 404 on every genuinely NEW upload (the common case) and is racy besides, which is why
  // dandi-cli dropped the same pre-check (dandi/dandi-cli#494). A server-side fix is tracked
  // upstream (dandi/dandi-archive#1813). See docs/README.md, "Expected console noise".
  let init: UploadInitResponse;
  try {
    init = await sessionFetch<UploadInitResponse>(cfg, "/uploads/initialize/", {
      method: "POST",
      json: {
        contentSize: file.size,
        digest: { algorithm: "dandi:dandi-etag", value: etag },
        dandiset: cfg.dandisetId,
      },
    });
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      // The archive checks what it receives, but here it receives nothing. So the page has to make sure that
      // the file still has the content that it gets linked to.
      hash?.forget();
      const current = (await hash?.readInFull(signal)) ?? etag;
      if (current !== etag) return uploadBlob(cfg, file, current, parts, onProgress, signal);
      // The server names the existing blob in the 409's Location header, but that header is
      // not CORS-exposed to cross-origin JS, so look the blob up by digest instead.
      const blob = await findBlob(cfg, etag);
      // Nothing was sent, so a file cancelled up to here must not count as sent.
      throwIfInterrupted(signal);
      onProgress(1);
      return blob.blob_id;
    }
    throw e;
  }

  const uploadId = init.upload_id;
  const serverParts = init.parts;
  if (serverParts.length !== parts.length) {
    throw new Error(`Server planned ${serverParts.length} parts but this client computed ${parts.length} — aborting.`);
  }

  // Upload parts with a small worker pool.
  const partBytes = new Array<number>(serverParts.length).fill(0);
  const results = new Array<CompletedPart>(serverParts.length);
  const reportProgress = () => {
    const sent = partBytes.reduce((a, b) => a + b, 0);
    onProgress(Math.min(sent / file.size, 0.999));
  };
  // From here on it takes its time for the bytes and not for the requests.
  reportProgress();
  await runQueue(serverParts, PARALLEL_PARTS, async (sp, i) => {
    const local = parts.at(sp.part_number - 1);
    if (!local || local.size !== sp.size) {
      throw new Error(`Part ${sp.part_number} size mismatch between client and server.`);
    }
    const blobSlice = file.slice(local.offset, local.offset + local.size);
    const serverEtag = await uploadPartWithRetry(
      sp.upload_url,
      blobSlice,
      (loaded) => {
        partBytes[i] = loaded;
        reportProgress();
      },
      signal,
    );
    partBytes[i] = local.size;
    reportProgress();
    results[i] = { part_number: sp.part_number, size: sp.size, etag: serverEtag };
  });

  // Finish the multipart upload on S3, then let the API validate the etag.
  const completion = await sessionFetch<{ complete_url: string; body: string }>(cfg, `/uploads/${uploadId}/complete/`, {
    method: "POST",
    json: { parts: results },
  });
  const s3Resp = await fetch(completion.complete_url, {
    method: "POST",
    body: completion.body,
  });
  const s3Text = await s3Resp.text();
  if (!s3Resp.ok || /<Error>/.test(s3Text)) {
    throw new Error(`S3 rejected the CompleteMultipartUpload request: ${s3Text.slice(0, 300)}`);
  }

  // What is saved of the file is for going on after an interruption. From here on the archive has this content,
  // or it received something else because the file has changed.
  hash?.forget();
  const validated = sessionFetch<{ blob_id: string }>(cfg, `/uploads/${uploadId}/validate/`, { method: "POST" });
  // An identical file that was uploaded at the same time may have been faster. The archive has checked the
  // content of this one, too, before it says so.
  const blob = await validated.catch((e: unknown) => {
    if (e instanceof ApiError && e.status === 409) return findBlob(cfg, etag);
    throw e;
  });
  onProgress(1);
  return blob.blob_id;
}

function findBlob(cfg: SessionConfig, etag: string): Promise<{ blob_id: string }> {
  return sessionFetch(cfg, "/blobs/digest/", { method: "POST", json: { algorithm: "dandi:dandi-etag", value: etag } });
}

export async function findExistingAsset(cfg: SessionConfig, path: string): Promise<ExistingAsset | null> {
  let url: string | null =
    `/dandisets/${cfg.dandisetId}/versions/draft/assets/` +
    `?path=${encodeURIComponent(path)}&metadata=false&page_size=${LOOKUP_PAGE_SIZE}`;
  for (let pages = 0; url && pages < LOOKUP_MAX_PAGES; pages++) {
    const page: { results?: ExistingAsset[]; next?: string | null } = await sessionFetch(cfg, url);
    const hit = page.results?.find((asset) => asset.path === path);
    if (hit) return hit;
    url = nextPagePath(cfg, page.next);
  }
  return null;
}

export async function createOrReplaceAsset(
  cfg: SessionConfig,
  path: string,
  blobId: string,
  existingAssetId: string | null,
  encodingFormat?: string,
): Promise<Asset> {
  const metadata: { path: string; dateModified: string; encodingFormat?: string } = {
    path,
    // Makes every upload differ from the last one. If nothing did, the archive would keep its entry with the old
    // date, and a file with a newer date but the same content would be read in full after every comparison.
    dateModified: new Date().toISOString(),
  };
  if (encodingFormat) metadata.encodingFormat = encodingFormat;
  const payload = { blob_id: blobId, metadata };
  if (existingAssetId) {
    return sessionFetch<Asset>(cfg, `/dandisets/${cfg.dandisetId}/versions/draft/assets/${existingAssetId}/`, {
      method: "PUT",
      json: payload,
    });
  }
  return sessionFetch<Asset>(cfg, `/dandisets/${cfg.dandisetId}/versions/draft/assets/`, {
    method: "POST",
    json: payload,
  });
}

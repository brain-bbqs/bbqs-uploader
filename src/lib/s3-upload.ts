import { errorMessage, InterruptedError, isInterruption, throwIfInterrupted } from "@brain-bbqs/utils";

function uploadPartToS3(
  url: string,
  blob: Blob,
  onProgress: (loaded: number) => void,
  signal?: AbortSignal,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const etag = (xhr.getResponseHeader("ETag") || "").replace(/"/g, "");
        if (!etag) {
          reject(
            new Error(
              "S3 accepted the part but the ETag response header is not readable. " +
                "The storage bucket's CORS configuration must expose the ETag header " +
                "for browser-based uploads to work.",
            ),
          );
          return;
        }
        resolve(etag);
      } else {
        reject(new Error(`S3 part upload failed with HTTP ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error("Network error during S3 part upload (possibly a CORS rejection)."));
    // The browser can end a request as well, for example when someone presses Stop while leaving the page.
    // That is a failure like any other, and no cancel.
    xhr.onabort = () =>
      reject(signal?.aborted ? new InterruptedError() : new Error("The browser ended the S3 part upload."));
    if (signal) {
      signal.addEventListener("abort", () => xhr.abort(), { once: true });
    }
    xhr.send(blob);
  });
}

export async function uploadPartWithRetry(
  url: string,
  blob: Blob,
  onProgress: (loaded: number) => void,
  signal?: AbortSignal,
  attempts = 3,
): Promise<string> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    throwIfInterrupted(signal);
    try {
      return await uploadPartToS3(url, blob, onProgress, signal);
    } catch (e) {
      lastErr = e;
      if (isInterruption(e) || /ETag response header/.test(errorMessage(e))) throw e;
      onProgress(0);
      await new Promise((r) => setTimeout(r, 1500 * 2 ** i));
    }
  }
  throw lastErr;
}

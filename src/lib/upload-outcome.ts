/** How the upload of a file can end. The transfer report states it, so its schema lists the same. */
export const UPLOAD_OUTCOMES = ["blocked", "cancelled", "error", "replaced", "done"] as const;

export type UploadOutcome = (typeof UPLOAD_OUTCOMES)[number];

import type { FriendlyMessages } from "@brain-bbqs/ember-client";

/** This app's wording for the archive failures a person can act on, passed to `friendlyError`. */
export const UPLOADER_MESSAGES: Required<FriendlyMessages> = {
  401: "Authentication failed: please sign in again.",
  403: "Permission denied: your account cannot edit this dandiset.",
  404: "Not found: check the dandiset ID (and that a draft version exists).",
};

export const UNREADABLE_FILE_MESSAGE =
  "This file can't be read. It may have been changed, moved or deleted since you chose it, or its drive may be " +
  "disconnected. Choose the folder again to upload it.";

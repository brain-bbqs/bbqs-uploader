import { humanSize } from "@brain-bbqs/utils";
import emberLogoUrl from "../assets/ember-logo.png";
import { plural } from "../lib/plural";
import type { UploaderElements } from "./elements";

/** What the banner above the file list says about the dataset's files on EMBER: while they are listed
 *  ("checking"), next to a staged folder ("checked"), without one ("browse"), or that they could not be
 *  listed ("failed"). `hasNewer` is whether any file of the folder has a newer date. */
export type RemoteBannerState =
  | { kind: "checking" }
  | { kind: "checked"; files: number; bytes: number; hasNewer?: boolean }
  | { kind: "browse"; files: number; bytes: number }
  | { kind: "failed" };

type RemoteBannerElements = Pick<
  UploaderElements,
  "remoteBanner" | "remoteBannerIcon" | "remoteBannerTitle" | "remoteBannerBody" | "remoteRecheckBtn"
>;

function showEmberLogo(icon: HTMLSpanElement): void {
  icon.className = "remote-banner-icon-logo";
  const img = document.createElement("img");
  img.src = emberLogoUrl;
  img.alt = "";
  img.className = "remote-banner-logo";
  icon.replaceChildren(img);
}

/** Shows the banner in this state, or hides it for null. */
export function renderRemoteBanner(els: RemoteBannerElements, state: RemoteBannerState | null): void {
  els.remoteBanner.hidden = state === null;
  if (!state) return;
  els.remoteBanner.classList.toggle("checked", state.kind === "checked" || state.kind === "browse");
  els.remoteBanner.classList.toggle("failed", state.kind === "failed");
  els.remoteRecheckBtn.hidden = state.kind === "checking";
  if (state.kind === "checking") {
    els.remoteBannerIcon.className = "remote-banner-spinner";
    els.remoteBannerIcon.textContent = "";
    els.remoteBannerTitle.textContent = "Checking EMBER…";
    els.remoteBannerBody.textContent = "Listing what is already in this dataset.";
  } else if (state.kind === "failed") {
    els.remoteBannerIcon.className = "";
    els.remoteBannerIcon.textContent = "⚠️";
    els.remoteBannerTitle.textContent = "Couldn't check what's already on EMBER";
    els.remoteBannerBody.textContent = "Everything below is treated as new; re-check to try again.";
  } else if (state.files === 0) {
    showEmberLogo(els.remoteBannerIcon);
    els.remoteBannerTitle.textContent = "Nothing uploaded yet";
    if (state.kind === "browse") {
      els.remoteBannerBody.textContent =
        "This dataset is currently empty; pick a base folder to start an initial upload.";
    } else {
      els.remoteBannerBody.textContent = "This dataset is currently empty.";
    }
  } else if (state.kind === "browse") {
    showEmberLogo(els.remoteBannerIcon);
    els.remoteBannerTitle.textContent = `On EMBER: ${state.files} ${plural(state.files, "file")} (${humanSize(state.bytes)})`;
    els.remoteBannerBody.textContent =
      "Currently uploaded content; choose the matching base folder to submit new uploads.";
  } else {
    showEmberLogo(els.remoteBannerIcon);
    els.remoteBannerTitle.textContent = `Already on EMBER: ${state.files} ${plural(state.files, "file")} (${humanSize(state.bytes)})`;
    els.remoteBannerBody.textContent = "Existing files are deselected below; re-select to replace the previous upload.";
    if (state.hasNewer) {
      els.remoteBannerBody.textContent +=
        " Files with a newer date stay selected, as they may differ. They are read in full, but only uploaded if" +
        " they differ. You can deselect files that were only copied or opened, not edited.";
    }
  }
}

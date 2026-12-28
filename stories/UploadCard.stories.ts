// The whole redesigned upload card: picked-folder summary row, "already on EMBER" banner,
// include/exclude tree with ignore patterns, and an Upload button carrying the live selection.
// Fully interactive, against the deterministic fixture dataset and archive listing.
import { humanSize } from "@brain-bbqs/utils";
import { renderUploadButton } from "../src/ui/selectionView";
import { FIXTURE_FOLDER_NAME, localFolderFixture, remoteListingFixture } from "./fixtures";
import { buildRemoteBanner, buildSelectionTree } from "./selectionCard";
import { pageElement, partsOf, withCard, withTheme } from "./utils";

function buildUploadCard(): HTMLElement {
  const wrapper = document.createElement("div");

  const entries = localFolderFixture();
  const totalBytes = entries.reduce((sum, e) => sum + e.file.size, 0);
  const listing = remoteListingFixture();

  // Card 1: the picked base folder, standing in for the dropzone once a folder is chosen.
  const folderCard = document.createElement("section");
  folderCard.className = "card";
  const folderRow = pageElement("folder-summary");
  folderRow.hidden = false;
  folderRow.querySelector(".folder-summary-name")!.textContent = FIXTURE_FOLDER_NAME;
  folderRow.querySelector(".folder-summary-stats")!.textContent = `${entries.length} files, ${humanSize(totalBytes)}`;
  folderCard.appendChild(folderRow);
  wrapper.appendChild(folderCard);

  // Card 2: everything file-selection, spawned below the folder card.
  const filesCard = document.createElement("section");
  filesCard.className = "card";

  let listingBytes = 0;
  for (const { size } of listing.values()) listingBytes += size;
  filesCard.appendChild(
    buildRemoteBanner({ kind: "checked", files: listing.size, bytes: listingBytes, hasNewer: true }),
  );

  const uploadBar = pageElement("upload-bar");
  uploadBar.hidden = false;
  const uploadBtn = partsOf(uploadBar)<HTMLButtonElement>("upload-all-btn");

  filesCard.appendChild(
    buildSelectionTree({
      entries,
      patterns: ["*.tmp", "*.log"],
      remote: listing,
      onSummary: (s) => renderUploadButton(uploadBtn, s),
    }),
  );
  filesCard.appendChild(uploadBar);
  wrapper.appendChild(filesCard);
  return withCard(wrapper);
}

export default {
  title: "Components/Upload card",
};

export const FullFlowLight = {
  name: "Full flow (light)",
  render: () => withTheme("light", buildUploadCard),
};

export const FullFlowDark = {
  name: "Full flow (dark)",
  render: () => withTheme("dark", buildUploadCard),
};

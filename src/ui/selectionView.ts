import { humanSize } from "@brain-bbqs/utils";
import { plural } from "../lib/plural";
import type { DirAggregate, SelectionFile, SelectionSummary } from "../lib/selection";
import type { FileRow } from "./fileRow";
import type { DirRowEls } from "./fileTree";

/**
 * Reflects one file's selection state onto its row: checkbox, dimming, and the badge/status pair
 * describing how it compares to the archive, if there is anything to compare it with. Consumed rows
 * are left alone: from the moment a file joins an upload batch, the scanning/uploading pipeline owns
 * its badge and status.
 */
export function applyRowAppearance(row: FileRow, f: SelectionFile, hasRemote: boolean): void {
  if (!row.checkbox) return;
  if (f.consumed) {
    row.checkbox.disabled = true;
    row.el.classList.remove("deselected", "ignored");
    return;
  }
  if (f.ignoredBy !== null) {
    row.el.classList.add("deselected", "ignored");
    row.checkbox.checked = false;
    row.checkbox.disabled = true;
    row.checkbox.title = `Excluded by ignore pattern "${f.ignoredBy}"`;
    row.setBadge("Ignored", "mute");
    row.setStatus("");
    return;
  }
  row.checkbox.disabled = false;
  row.checkbox.title = "";
  row.checkbox.checked = f.checked;
  row.el.classList.toggle("deselected", !f.checked);
  row.el.classList.remove("ignored");
  if (f.remote === "uploaded") {
    row.setBadge("Uploaded", "ok");
    row.setStatus(f.checked ? "will replace" : "already on EMBER", f.checked ? "warn" : "");
  } else if (f.remote === "changed") {
    row.setBadge("Changed", "warn");
    row.setStatus(f.checked ? "will replace" : "differs on EMBER", f.checked ? "warn" : "");
  } else if (f.remote === "newer") {
    row.setBadge("Newer date", "warn");
    row.setStatus(f.checked ? "will replace if different" : "may differ on EMBER", f.checked ? "warn" : "");
  } else if (hasRemote) {
    row.setBadge("New", "upload");
    row.setStatus("");
  } else {
    row.hideBadge();
    row.setStatus("");
  }
}

/** Brings the folder rows in step with the files below them: the tri-state checkbox and the size. */
export function renderDirRows(dirs: Map<string, DirRowEls>, aggregates: Map<string, DirAggregate>): void {
  for (const [dirPath, dir] of dirs) {
    const agg = aggregates.get(dirPath);
    if (!agg) continue;
    dir.checkbox.checked = agg.selectable > 0 && agg.selected === agg.selectable;
    dir.checkbox.indeterminate = agg.selected > 0 && agg.selected < agg.selectable;
    dir.checkbox.disabled = agg.selectable === 0;
    dir.sizeEl.textContent =
      agg.selectable === 0
        ? humanSize(agg.allBytes)
        : agg.selected === agg.selectable
          ? humanSize(agg.selectableBytes)
          : `${humanSize(agg.selectedBytes)} of ${humanSize(agg.selectableBytes)}`;
  }
}

/** Collapses the folders that the archive already holds in full, and returns them: there is nothing left to
 *  decide about those. */
export function collapseUploadedDirs(dirs: Map<string, DirRowEls>, aggregates: Map<string, DirAggregate>): DirRowEls[] {
  const collapsed: DirRowEls[] = [];
  for (const [dirPath, dir] of dirs) {
    const agg = aggregates.get(dirPath);
    if (!agg || agg.files === 0 || agg.uploaded < agg.files) continue;
    dir.setExpanded(false);
    collapsed.push(dir);
  }
  return collapsed;
}

/** For example "3 of 4 files selected, 48 B of 64 B". */
export function renderSelectionSummary(container: HTMLElement, s: SelectionSummary): void {
  const filesStrong = document.createElement("strong");
  filesStrong.textContent = `${s.selectedFiles} of ${s.totalFiles} ${plural(s.totalFiles, "file")}`;
  const bytesStrong = document.createElement("strong");
  bytesStrong.textContent = humanSize(s.selectedBytes);
  container.replaceChildren(filesStrong, " selected, ", bytesStrong, ` of ${humanSize(s.totalBytes)}`);
}

/** The Upload button carries the live count, and hides with nothing selected. */
export function renderUploadButton(button: HTMLButtonElement, s: SelectionSummary): void {
  button.hidden = s.selectedFiles === 0;
  button.textContent = `Upload ${s.selectedFiles} ${plural(s.selectedFiles, "file")} (${humanSize(s.selectedBytes)})`;
}

/** Shows a chip for each ignore pattern, with a button to stop ignoring it. */
export function renderIgnoreChips(
  container: HTMLElement,
  patterns: string[],
  onRemove: (pattern: string) => void,
): void {
  container.replaceChildren(
    ...patterns.map((pattern) => {
      const chip = document.createElement("span");
      chip.className = "ignore-chip";
      const text = document.createElement("span");
      text.textContent = pattern;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "✕";
      remove.setAttribute("aria-label", `Stop ignoring ${pattern}`);
      remove.addEventListener("click", () => onRemove(pattern));
      chip.append(text, remove);
      return chip;
    }),
  );
}

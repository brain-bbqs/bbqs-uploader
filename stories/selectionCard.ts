// The page's cards around a staged folder, for stories: the markup of index.html with the selection model
// (src/lib/selection.ts) and the functions that draw it (src/ui). Only the wiring between them is the
// stories' own. The page has it in src/main.ts, which cannot be imported without booting the whole page.
import { createSelectionModel, type SelectionSummary } from "../src/lib/selection";
import { renderFileTree, type DirRowEls } from "../src/ui/fileTree";
import type { FileRow } from "../src/ui/fileRow";
import { queueFileRow } from "../src/ui/processFile";
import { renderRemoteBanner, type RemoteBannerState } from "../src/ui/remoteBanner";
import {
  applyRowAppearance,
  collapseUploadedDirs,
  renderDirRows,
  renderIgnoreChips,
  renderSelectionSummary,
} from "../src/ui/selectionView";
import type { DroppedFile } from "../src/lib/file-tree";
import type { RemoteFile } from "../src/lib/remote-listing";
import { pageElement, partsOf } from "./utils";

export interface SelectionCardOptions {
  entries: DroppedFile[];
  /** Starting ignore patterns, e.g. ["*.tmp", "*.log"]. */
  patterns?: string[];
  /** Archive listing keyed by full path ("sourcedata/raw/…"); omit for a no-diff tree. */
  remote?: Map<string, RemoteFile>;
  /** Called after every selection change (and once on build), e.g. to drive an Upload button. */
  onSummary?: (summary: SelectionSummary) => void;
}

/** Builds the toolbar + chip editor + checkbox tree for a staged folder. */
export function buildSelectionTree(opts: SelectionCardOptions): HTMLElement {
  const selection = createSelectionModel();
  const rowByFile = new Map<File, FileRow>();
  let dirs = new Map<string, DirRowEls>();

  const bar = pageElement<HTMLDivElement>("selection-bar");
  bar.hidden = false;
  const list = pageElement<HTMLUListElement>("file-list");
  const root = document.createElement("div");
  root.append(bar, list);
  const part = partsOf(bar);

  function refresh(): void {
    for (const f of selection.files()) applyRowAppearance(rowByFile.get(f.file)!, f, selection.hasRemote());
    renderDirRows(dirs, selection.dirAggregates());
    renderSelectionSummary(part("selection-summary"), selection.summary());
    renderIgnoreChips(part("ignore-chips"), selection.patterns(), (pattern) => {
      setPatterns(selection.patterns().filter((p) => p !== pattern));
    });
    opts.onSummary?.(selection.summary());
  }

  function setPatterns(patterns: string[]): void {
    selection.setPatterns(patterns);
    refresh();
  }

  function setSubtreeChecked(dirPath: string, checked: boolean): void {
    selection.setSubtreeChecked(dirPath, checked);
    refresh();
  }

  part("select-all-btn").addEventListener("click", () => setSubtreeChecked("", true));
  part("select-none-btn").addEventListener("click", () => setSubtreeChecked("", false));
  const patternInput = part<HTMLInputElement>("ignore-pattern-input");
  const addPattern = (): void => {
    const value = patternInput.value.trim();
    if (!value || selection.patterns().includes(value)) return;
    patternInput.value = "";
    setPatterns([...selection.patterns(), value]);
  };
  part("ignore-pattern-add").addEventListener("click", addPattern);
  patternInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") addPattern();
  });

  // The tree render is async only for very large batches (it yields between chunks); fixture-
  // sized batches complete before the story is painted.
  void (async () => {
    const tree = await renderFileTree(list, opts.entries, setSubtreeChecked);
    dirs = tree.dirs;
    for (const { file, relativeDir } of opts.entries) {
      const { row, path } = queueFileRow(tree.targets.get(file)!, file, relativeDir, true);
      rowByFile.set(file, row);
      selection.add(file, relativeDir, path);
      row.checkbox!.addEventListener("change", () => {
        selection.setChecked(file, row.checkbox!.checked);
        refresh();
      });
    }
    selection.setPatterns(opts.patterns ?? []);
    if (opts.remote) {
      selection.applyRemote(opts.remote);
      collapseUploadedDirs(dirs, selection.dirAggregates());
    }
    refresh();
  })();

  return root;
}

/** The page's banner about what is already on EMBER, in a given state. */
export function buildRemoteBanner(state: RemoteBannerState): HTMLElement {
  const remoteBanner = pageElement<HTMLDivElement>("remote-banner");
  const part = partsOf(remoteBanner);
  renderRemoteBanner(
    {
      remoteBanner,
      remoteBannerIcon: part("remote-banner-icon"),
      remoteBannerTitle: part("remote-banner-title"),
      remoteBannerBody: part("remote-banner-body"),
      remoteRecheckBtn: part("remote-recheck-btn"),
    },
    state,
  );
  return remoteBanner;
}

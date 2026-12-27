// Isolated stories for the "?test&mock_upload=N" live test injection documented in
// docs/README.md -- a snapshot of the scanning/uploading UI mid-flight against a nested batch of
// fake files, in both color themes. Paste e.g. "?test&mock_upload=25" into the running app's
// address bar to see the real (animated) thing, or "?test&mock_upload=25&slow_transfer" for the
// variant with the slow-transfer hint.
import { humanSize } from "@brain-bbqs/utils";
import { buildTree, sumSize, type DroppedFile, type TreeNode } from "../../src/lib/fileTree";
import { generateMockDroppedFiles } from "../../src/lib/mockUpload";
import { slowTransferMessage, type SlowTransfer } from "../../src/lib/slow-transfer";
import { createFileRow, type FileRow } from "../../src/ui/fileRow";
import { localFolderFixture } from "../fixtures";
import { withCard, withTheme } from "../utils";

// A trimmed-down, synchronous stand-in for src/ui/fileTree.ts's renderFileTree() -- unneeded here
// since a story only ever renders a handful of rows, not a large chunked-yield batch.
function renderNode(node: TreeNode, container: HTMLUListElement, rows: FileRow[]): void {
  for (const entry of node.files) {
    const path = [entry.relativePath, entry.file.name].filter(Boolean).join("/");
    rows.push(createFileRow(container, entry.file, `mock-file-${rows.length}`, path));
  }
  for (const child of node.dirs.values()) {
    const size = sumSize(child);
    const li = document.createElement("li");
    li.className = "dir-item";
    li.innerHTML = `
      <button type="button" class="dir-toggle" aria-expanded="true">
        <span class="dir-chevron" aria-hidden="true">▸</span>
        <span class="dir-name"></span>
        <span class="dir-size">${humanSize(size)}</span>
      </button>
      <ul class="dir-children"></ul>
    `;
    li.querySelector(".dir-name")!.textContent = `${child.name}/`;
    container.appendChild(li);
    renderNode(child, li.querySelector<HTMLUListElement>(".dir-children")!, rows);
  }
}

function progressPhaseMarkup(opts: {
  kind: "scan" | "upload";
  label: string;
  pct: number;
  doneLabel: string;
  done: string;
  total: string;
  rate: string;
  eta: string;
  filesDone: number;
  filesTotal: number;
  hint?: string;
}): string {
  return `
    <div class="progress-phase progress-phase--${opts.kind}">
      <div class="progress-phase-head">
        <span class="progress-phase-dot" aria-hidden="true"></span>
        <span class="progress-phase-label">${opts.label}</span>
        <span class="progress-phase-pct">${opts.pct}%</span>
      </div>
      <div class="progress-summary-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${opts.pct}">
        <div style="width: ${opts.pct}%"></div>
      </div>
      <div class="progress-chips">
        <div class="progress-chip">
          <span class="progress-chip-label">${opts.doneLabel}</span>
          <span class="progress-chip-value">${opts.done}<span class="progress-chip-sub"> of ${opts.total}</span></span>
        </div>
        <div class="progress-chip">
          <span class="progress-chip-label">Speed</span>
          <span class="progress-chip-value">${opts.rate}</span>
        </div>
        <div class="progress-chip">
          <span class="progress-chip-label">Time left</span>
          <span class="progress-chip-value">${opts.eta}</span>
        </div>
        <div class="progress-chip">
          <span class="progress-chip-label">Files</span>
          <span class="progress-chip-value">${opts.filesDone}<span class="progress-chip-sub"> of ${opts.filesTotal}</span></span>
        </div>
      </div>
      ${opts.hint ?? ""}
    </div>
  `;
}

function longUploadNoteMarkup(timeLeft: string): string {
  return `
    <div class="long-upload-note">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.2 2" /></svg>
      <div>
        <strong>${timeLeft}</strong>
        <span>Keep this tab open and your computer awake.</span>
      </div>
    </div>
  `;
}

/** What sets the stories apart: six files, and how their upload is going. */
interface UploadState {
  entries: DroppedFile[];
  rate: string;
  eta: string;
  hint?: string;
  /** What the note above the bars says is left. */
  timeLeft?: string;
}

function midTransfer(): UploadState {
  return { entries: generateMockDroppedFiles(6), rate: "180 MB/s", eta: "~46 seconds" };
}

// On fixed files, because the time left is worked out for their sizes.
function slowTransfer(): UploadState {
  const slow: SlowTransfer = { side: "network", bytesPerSec: 4 * 1024 * 1024, driveRuledOut: true };
  return {
    entries: localFolderFixture().slice(2, 8),
    rate: `${humanSize(slow.bytesPerSec)}/s`,
    eta: "~8 hours 8 minutes",
    timeLeft: "About 8 hours left",
    hint: `
      <div class="slow-transfer-hint">
        <span>${slowTransferMessage(slow)}</span>
        <button type="button" class="mini-btn">See tips</button>
      </div>
    `,
  };
}

function buildMockUploadPanel({ entries, rate, eta, hint, timeLeft }: UploadState): HTMLElement {
  const wrap = document.createElement("section");
  wrap.className = "card";

  const totalSize = entries.reduce((sum, e) => sum + e.file.size, 0);

  wrap.innerHTML = `
    <div class="progress-summary">
      ${timeLeft ? longUploadNoteMarkup(timeLeft) : ""}
      ${progressPhaseMarkup({
        kind: "scan",
        label: "Scanning",
        pct: 100,
        doneLabel: "Scanned",
        done: humanSize(totalSize),
        total: humanSize(totalSize),
        rate: "—",
        eta: "done",
        filesDone: 6,
        filesTotal: 6,
      })}
      ${progressPhaseMarkup({
        kind: "upload",
        label: "Uploading",
        pct: 42,
        doneLabel: "Uploaded",
        done: humanSize(totalSize * 0.42),
        total: humanSize(totalSize),
        rate,
        eta,
        filesDone: 2,
        filesTotal: 6,
        hint,
      })}
      <div class="progress-summary-footer">
        <span>2 done</span>
        <span></span>
        <span></span>
      </div>
    </div>
    <ul id="file-list"></ul>
  `;

  const fileList = wrap.querySelector<HTMLUListElement>("#file-list")!;
  const rows: FileRow[] = [];
  renderNode(buildTree(entries), fileList, rows);

  // A believable spread of per-row states for a batch caught mid-transfer: a couple finished, a
  // couple uploading, one still scanning, one still queued -- left alone in its default state.
  rows[0]?.setBadge("Done", "ok");
  rows[0]?.setProgress(1, true);
  rows[1]?.setBadge("Done", "ok");
  rows[1]?.setProgress(1, true);
  rows[2]?.setBadge("Uploading", "upload");
  rows[2]?.setStatus("64%");
  rows[2]?.setProgress(0.64);
  rows[3]?.setBadge("Uploading", "upload");
  rows[3]?.setStatus("21%");
  rows[3]?.setProgress(0.21);
  // Not next to the hint, which rules out the drive only once every scan is over.
  if (!hint) {
    rows[4]?.setBadge("Scanning", "scan");
    rows[4]?.setProgress(0.8);
  }

  return withCard(wrap);
}

// The mock files are drawn with Math.random, so it runs from a fixed seed while a story renders:
// otherwise every visual snapshot would show a different batch.
function withSeededRandom(story: () => HTMLElement): HTMLElement {
  const original = Math.random;
  let state = 1;
  Math.random = () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
  try {
    return story();
  } finally {
    Math.random = original;
  }
}

export default {
  title: "Injections/Mock upload",
  decorators: [withSeededRandom],
};

export const MidTransferLight = {
  name: "Mid-transfer (light)",
  render: () => withTheme("light", () => buildMockUploadPanel(midTransfer())),
};

export const MidTransferDark = {
  name: "Mid-transfer (dark)",
  render: () => withTheme("dark", () => buildMockUploadPanel(midTransfer())),
};

export const SlowTransferLight = {
  name: "Slow transfer hint (light)",
  render: () => withTheme("light", () => buildMockUploadPanel(slowTransfer())),
};

export const SlowTransferDark = {
  name: "Slow transfer hint (dark)",
  render: () => withTheme("dark", () => buildMockUploadPanel(slowTransfer())),
};

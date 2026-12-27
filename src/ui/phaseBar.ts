import { humanSize } from "@brain-bbqs/utils";

/** The parts of a progress bar, "Scanning" or "Uploading", that change. */
export interface PhaseBarElements {
  fill: HTMLElement;
  pct: HTMLElement;
  done: HTMLElement;
  rate: HTMLElement;
  eta: HTMLElement;
  files: HTMLElement;
}

export interface PhaseBarState {
  doneBytes: number;
  totalBytes: number;
  doneFiles: number;
  totalFiles: number;
  bytesPerSec: number;
  /** For example "~8 minutes" or "done". */
  timeLeft: string;
}

// Chip values pair a primary figure with a quieter suffix ("1.4 GB" + "of 3.4 GB"), composed
// from text nodes rather than markup strings.
function setChipValue(el: HTMLElement, main: string, sub: string): void {
  const subSpan = document.createElement("span");
  subSpan.className = "progress-chip-sub";
  subSpan.textContent = ` ${sub}`;
  el.replaceChildren(document.createTextNode(main), subSpan);
}

export function renderPhaseBar(els: PhaseBarElements, s: PhaseBarState): void {
  const pct = s.totalBytes > 0 ? Math.min(100, Math.round((s.doneBytes / s.totalBytes) * 100)) : 0;
  els.fill.style.width = `${pct}%`;
  els.fill.parentElement?.setAttribute("aria-valuenow", String(pct));
  els.pct.textContent = `${pct}%`;
  setChipValue(els.done, humanSize(s.doneBytes), `of ${humanSize(s.totalBytes)}`);
  els.rate.textContent = s.bytesPerSec > 0 ? `${humanSize(s.bytesPerSec)}/s` : "—";
  els.eta.textContent = s.timeLeft;
  setChipValue(els.files, String(s.doneFiles), `of ${s.totalFiles}`);
}

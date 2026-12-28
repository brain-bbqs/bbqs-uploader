// @vitest-environment jsdom
// What the banner says in each state is covered by the main.* suites, in which the page goes through them.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { getElements } from "../../src/ui/elements";
import { renderRemoteBanner, type RemoteBannerState } from "../../src/ui/remoteBanner";

const STATES: RemoteBannerState[] = [
  { kind: "checking" },
  { kind: "failed" },
  { kind: "checked", files: 2, bytes: 2 },
  { kind: "checked", files: 2, bytes: 2, hasNewer: true },
  { kind: "checked", files: 0, bytes: 0 },
  { kind: "browse", files: 2, bytes: 2 },
  { kind: "browse", files: 0, bytes: 0 },
];

/** The page's banner after it went through these states. */
function bannerAfter(...states: RemoteBannerState[]): string {
  document.documentElement.innerHTML = readFileSync("index.html", "utf8");
  const els = getElements();
  for (const state of states) renderRemoteBanner(els, state);
  return els.remoteBanner.outerHTML;
}

it("keeps nothing of a former state", () => {
  for (const former of STATES) {
    for (const state of STATES) expect(bannerAfter(former, state)).toBe(bannerAfter(state));
  }
});

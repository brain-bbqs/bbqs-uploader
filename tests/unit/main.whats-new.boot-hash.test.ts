// @vitest-environment jsdom
// Boots src/main.ts at #changelog: covers the modal's auto-open on load and the backdrop-click
// dismissal. Separate file from main.whats-new.test.ts because each boot configuration needs its
// own module registry.
import "fake-indexeddb/auto";
import { beforeAll, describe, expect, it } from "vitest";
import { bootMain, el } from "./helpers/mainHarness";

function modal(): HTMLDialogElement {
  return el<HTMLDialogElement>("whats-new-modal");
}

beforeAll(async () => {
  await bootMain("#changelog");
});

describe("boot at #changelog", () => {
  it("auto-opens the What's New modal and keeps the fragment", () => {
    expect(modal().open).toBe(true);
    expect(window.location.hash).toBe("#changelog");
  });

  it("clicks inside the modal body do not dismiss it", () => {
    el("whats-new-content").click();
    expect(modal().open).toBe(true);
  });

  it("a backdrop click closes the modal and strips the fragment", () => {
    // The <dialog> itself is the click target only when the backdrop is hit.
    modal().click();
    expect(modal().open).toBe(false);
    expect(window.location.hash).toBe("");
  });
});

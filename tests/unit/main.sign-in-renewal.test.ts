// @vitest-environment jsdom
// Boots src/main.ts signed in and uploads a real (non-mock) batch that takes longer than the access
// token lasts, against a fake archive that, like the real one, refuses an old token as soon as a new
// one is issued. Only the scan and the sending of a file's parts are fakes. When exactly the sign-in
// is renewed is covered by session.test.ts.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { OAuthTokenSet, StoredArchiveSettings } from "@brain-bbqs/ember-client";
import { bootMain, el, fakeFolderFile, flushMicrotasks, pickFolder, selectOnly } from "./helpers/mainHarness";
import { createHashPool } from "../../src/lib/etag-worker";
import { uploadPartWithRetry } from "../../src/lib/s3-upload";
import { STORAGE_KEY } from "../../src/lib/settings";

vi.mock("../../src/lib/etag-worker");
vi.mock("../../src/lib/s3-upload");

// Before the modules load, as the sign-in client keeps the clock that it finds then.
vi.hoisted(() => vi.useFakeTimers({ toFake: ["Date"] }));

const HOUR = 3600_000;
const LIFETIME = 10 * HOUR;

let valid = "at-1";
let validUntil = Date.now() + LIFETIME;
let issued = 1;
/** The archive's answers to requests that carried a token, as "METHOD path token". */
let accepted: string[] = [];
let refused: string[] = [];
let sendParts: (() => void)[] = [];
let isContentKnown = false;

function answer(method: string, path: string, query: URLSearchParams): unknown {
  const asked = query.get("path");
  if (asked?.endsWith("replaced.bin")) return { results: [{ asset_id: "old", path: asked }], next: null };
  if (path === "/dandisets/000123/versions/draft/assets/" && method === "POST") return { asset_id: "a", path: "p" };
  if (path === "/uploads/initialize/") {
    return { upload_id: "u", parts: [{ part_number: 1, size: 10, upload_url: "https://s3.example.org/part" }] };
  }
  if (path === "/blobs/digest/") return { blob_id: "b" };
  if (path === "/uploads/u/complete/") return { complete_url: "https://s3.example.org/complete", body: "<xml/>" };
  if (path === "/uploads/u/validate/") return { blob_id: "b" };
  return { results: [], next: null };
}

function renewSignIn(body: string): Response {
  if (new URLSearchParams(body).get("refresh_token") !== `rt-${issued}`) {
    return Response.json({ error: "invalid_grant" }, { status: 400 });
  }
  issued++;
  valid = `at-${issued}`;
  validUntil = Date.now() + LIFETIME;
  return Response.json({ access_token: valid, refresh_token: `rt-${issued}`, expires_in: LIFETIME / 1000 });
}

async function fakeFetch(input: string, { method = "GET", headers, body }: RequestInit = {}): Promise<Response> {
  const url = new URL(input);
  if (url.pathname.endsWith("/oauth/token/")) return renewSignIn(body as string);
  if (url.hostname === "s3.example.org") return new Response("");
  const token = new Headers(headers).get("Authorization")?.replace("Bearer ", "");
  const path = url.pathname.replace(/^\/api/, "");
  if (!token) return Response.json({});
  const isValid = token === valid && Date.now() < validUntil;
  (isValid ? accepted : refused).push(`${method} ${path} ${token}`);
  if (isValid && isContentKnown && path === "/uploads/initialize/") return Response.json({}, { status: 409 });
  return Response.json(isValid ? answer(method, path, url.searchParams) : {}, {
    status: isValid ? 200 : 401,
  });
}

/** Uploads just these files of the staged folder. */
function startUpload(...names: string[]): void {
  accepted = [];
  refused = [];
  sendParts = [];
  selectOnly(...names);
  el("upload-all-btn").click();
}

/** Lets the files go on, once each of them has got as far as sending its only part. */
async function finishSending(files: number): Promise<void> {
  await vi.waitFor(() => expect(sendParts).toHaveLength(files));
  for (const send of sendParts) send();
}

const partsReached = (files: number) => vi.waitFor(() => expect(sendParts).toHaveLength(files));

/** Another tab changes what is stored. */
function storeElsewhere(madeUp?: OAuthTokenSet): void {
  const newValue = JSON.stringify({ dandisetId: "000123", oauth: madeUp });
  localStorage.setItem(STORAGE_KEY, newValue);
  announceStored(newValue);
}

function announceStored(newValue: string): void {
  window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY, newValue }));
}

const signIn = () => (JSON.parse(localStorage.getItem(STORAGE_KEY)!) as StoredArchiveSettings).oauth;

beforeAll(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
  Object.defineProperty(navigator, "hardwareConcurrency", { value: 2, configurable: true });
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      dandisetId: "000123",
      oauth: { accessToken: "at-1", refreshToken: "rt-1", expiresAt: Date.now() + LIFETIME },
    }),
  );
  vi.mocked(createHashPool).mockReturnValue({ hash: () => Promise.resolve(`${"0".repeat(32)}-1`) });
  // Every part waits until the test lets it through.
  vi.mocked(uploadPartWithRetry).mockImplementation(
    () => new Promise((resolve) => sendParts.push(() => resolve("part-etag"))),
  );
  // The picker's list stands in for the archive's.
  await bootMain("?test&num_datasets=1");
  const select = el<HTMLSelectElement>("dandiset-id");
  await vi.waitFor(() => expect(select.options.length).toBeGreaterThan(0));
  select.replaceChildren(new Option("Incoming: Real set", "000123", true, true));
  const names = ["first.bin", "second.bin", "replaced.bin", "known.bin"];
  pickFolder(names.map((name) => fakeFolderFile(name, `base/${name}`, 10)));
  await vi.waitFor(() => expect(el("upload-all-btn").textContent).toContain("Upload 4 files"));
});

afterAll(() => {
  vi.useRealTimers();
});

it("finishes the files of a batch that takes longer than the sign-in lasts", async () => {
  startUpload("first.bin", "second.bin");
  await partsReached(2);
  vi.setSystemTime(Date.now() + LIFETIME + HOUR);
  await finishSending(2);
  await vi.waitFor(() => expect(el("progress-footer-left").textContent).toBe("2 done"));
  expect(refused).toEqual([]);
  expect(accepted).toContain("POST /uploads/u/complete/ at-2");
  expect(signIn()).toMatchObject({ accessToken: "at-2", refreshToken: "rt-2" });
});

it("replaces a file with the renewed sign-in", async () => {
  startUpload("replaced.bin");
  await partsReached(1);
  vi.setSystemTime(Date.now() + LIFETIME + HOUR);
  await finishSending(1);
  await vi.waitFor(() => expect(el("progress-footer-mid").textContent).toBe("1 replaced"));
  expect(accepted).toContain("PUT /dandisets/000123/versions/draft/assets/old/ at-3");
  expect(refused).toEqual([]);
});

it("tries again with a new sign-in when the old one ends before its time", async () => {
  isContentKnown = true;
  validUntil = 0;
  startUpload("known.bin");
  await vi.waitFor(() => expect(el("progress-footer-left").textContent).toBe("3 done"));
  expect(refused.at(-1)).toContain("at-3");
  expect(accepted).toContain("POST /blobs/digest/ at-4");
  isContentKnown = false;
});

it("keeps the sign-in that another tab renewed when a dataset is picked", async () => {
  const renewed = { accessToken: "at-5", refreshToken: "rt-5", expiresAt: Date.now() + LIFETIME };
  storeElsewhere(renewed);
  el("dandiset-id").dispatchEvent(new Event("change"));
  await flushMicrotasks();
  expect(signIn()).toEqual(renewed);
});

it("stays signed in when the news of an earlier sign-out arrives late", () => {
  storeElsewhere({ accessToken: "at-4", refreshToken: "rt-4", expiresAt: Date.now() + LIFETIME });
  announceStored(JSON.stringify({ dandisetId: "000123" }));
  expect(el("oauth-signed-in").hidden).toBe(false);
  expect(signIn()?.accessToken).toBe("at-4");
});

it("does not start an upload that was reset while the sign-in was being renewed", async () => {
  pickFolder([fakeFolderFile("reset.bin", "base/reset.bin", 10)]);
  await vi.waitFor(() => expect(el("upload-all-btn").textContent).toContain("Upload 1 file"));
  await flushMicrotasks();
  sendParts = [];
  vi.setSystemTime(Date.now() + LIFETIME + HOUR);
  el("upload-all-btn").click();
  el("reset-all-btn").click();
  // Another folder is chosen meanwhile, which nobody has asked to upload.
  pickFolder([fakeFolderFile("other.bin", "other/other.bin", 10)]);
  await vi.waitFor(() => expect(signIn()?.accessToken).toBe("at-5"));
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(sendParts).toHaveLength(0);
  expect(el("upload-all-btn").textContent).toContain("Upload 1 file");
  el("reset-all-btn").click();
});

it("ends the uploads when another tab signs out, also if someone else signs in there", async () => {
  pickFolder([fakeFolderFile("last.bin", "base/last.bin", 10)]);
  await vi.waitFor(() => expect(el("upload-all-btn").textContent).toContain("Upload 1 file"));
  startUpload("last.bin");
  await partsReached(1);
  storeElsewhere();
  expect(el("oauth-signed-in").hidden).toBe(true);
  storeElsewhere({ accessToken: "someone-else", refreshToken: "rt-else", expiresAt: Date.now() + 2 * LIFETIME });
  accepted = [];
  await finishSending(1);
  await vi.waitFor(() => expect(el("progress-footer-left").textContent).toBe("1 error"));
  expect(el("file-list").textContent).toContain("Authentication failed: please sign in again.");
  expect(accepted).toEqual([]);
  expect(refused).toEqual([]);
  const revoked = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/oauth/revoke_token/"));
  expect(revoked.map(([, init]) => new URLSearchParams(init?.body as string).get("token"))).toEqual(["rt-5"]);
});

// @vitest-environment jsdom
// Boots src/main.ts signed in and uploads a real (non-mock) batch that takes longer than the access
// token lasts, against a fake archive that, like the real one, refuses an old token as soon as a new
// one is issued. Only the scan and the sending of a file's parts are fakes. When exactly the sign-in
// is renewed is covered by session.test.ts.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { StoredArchiveSettings } from "@brain-bbqs/ember-client";
import { bootMain, el, fakeFolderFile, flushMicrotasks, pickFolder } from "./helpers/mainHarness";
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

function answer(method: string, path: string): unknown {
  if (path === "/dandisets/000123/versions/draft/assets/" && method === "POST") return { asset_id: "a", path: "p" };
  if (path === "/uploads/initialize/") {
    return { upload_id: "u", parts: [{ part_number: 1, size: 10, upload_url: "https://s3.example.org/part" }] };
  }
  if (path === "/uploads/u/complete/") return { complete_url: "https://s3.example.org/complete", body: "<xml/>" };
  if (path === "/uploads/u/validate/") return { blob_id: "b" };
  return { results: [], next: null };
}

async function fakeFetch(input: string | URL | Request, init: RequestInit = {}): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.pathname.endsWith("/oauth/token/")) {
    const used = new URLSearchParams(init.body as string).get("refresh_token");
    if (used !== `rt-${issued}`) return Response.json({ error: "invalid_grant" }, { status: 400 });
    issued++;
    valid = `at-${issued}`;
    validUntil = Date.now() + LIFETIME;
    return Response.json({ access_token: valid, refresh_token: `rt-${issued}`, expires_in: LIFETIME / 1000 });
  }
  if (url.hostname === "s3.example.org") return new Response("");
  const token = new Headers(init.headers).get("Authorization")?.replace("Bearer ", "");
  const path = url.pathname.replace(/^\/api/, "");
  if (!token) return Response.json({});
  const isValid = token === valid && Date.now() < validUntil;
  (isValid ? accepted : refused).push(`${init.method ?? "GET"} ${path} ${token}`);
  return Response.json(isValid ? answer(init.method ?? "GET", path) : {}, {
    status: isValid ? 200 : 401,
  });
}

async function startUpload(...names: string[]): Promise<void> {
  accepted = [];
  refused = [];
  sendParts = [];
  pickFolder(names.map((name) => fakeFolderFile(name, `base/${name}`, 10)));
  await vi.waitFor(() => expect(el("upload-all-btn").textContent).toContain(`Upload ${names.length} file`));
  el("upload-all-btn").click();
  await vi.waitFor(() => expect(sendParts).toHaveLength(names.length));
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
});

afterAll(() => {
  vi.useRealTimers();
});

it("finishes the files of a batch that takes longer than the sign-in lasts", async () => {
  await startUpload("first.bin", "second.bin");
  vi.setSystemTime(Date.now() + LIFETIME + HOUR);
  sendParts[0]();
  sendParts[1]();
  await vi.waitFor(() => expect(el("progress-footer-left").textContent).toBe("2 done"));
  expect(refused).toEqual([]);
  expect(accepted).toContain("POST /uploads/u/complete/ at-2");
  expect(signIn()).toMatchObject({ accessToken: "at-2", refreshToken: "rt-2" });
});

it("asks to sign in again for a file that is finished after a sign-out", async () => {
  await startUpload("third.bin");
  el("oauth-signout-btn").click();
  await flushMicrotasks();
  sendParts[0]();
  await vi.waitFor(() => expect(el("progress-footer-left").textContent).toBe("2 done, 1 error"));
  expect(el("file-list").textContent).toContain("Authentication failed: please sign in again.");
  expect(signIn()).toBeUndefined();
  expect(issued).toBe(2);
});

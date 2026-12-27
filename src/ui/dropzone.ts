import { bindDropzone, showDropzoneReject } from "@brain-bbqs/ui";
import type { UploaderElements } from "./elements";
import type { DroppedFile } from "../lib/fileTree";

const IGNORED_NAMES = new Set([
  ".git",
  ".datalad",
  ".git-annex",
  ".noannex",
  // Device-specific / OS-generated files and folders that shouldn't be uploaded.
  ".DS_Store",
  "Thumbs.db",
  "desktop.ini",
  ".Spotlight-V100",
  ".Trashes",
  ".fseventsd",
  ".TemporaryItems",
  ".apdisk",
  ".VolumeIcon.icns",
  ".com.apple.timemachine.donotpresent",
  ".AppleDouble",
  ".AppleDB",
  "$RECYCLE.BIN",
  "System Volume Information",
  // Python cache/tooling artifacts, common among the project's many Python-using uploaders.
  "__pycache__",
  ".pytest_cache",
  ".mypy_cache",
  ".ruff_cache",
  ".ipynb_checkpoints",
]);
const IGNORED_NAME_PATTERNS = [/^\._/, /^\.Trash-/, /\.pyc$/, /\.pyo$/];

function isIgnoredName(name: string): boolean {
  return IGNORED_NAMES.has(name) || IGNORED_NAME_PATTERNS.some((pattern) => pattern.test(name));
}

interface FileSystemEntryLike {
  name: string;
  isFile: boolean;
  isDirectory: boolean;
}

interface FileSystemFileEntryLike extends FileSystemEntryLike {
  isFile: true;
  file(success: (file: File) => void, error?: (err: unknown) => void): void;
}

interface FileSystemDirectoryReaderLike {
  readEntries(success: (entries: FileSystemEntryLike[]) => void, error?: (err: unknown) => void): void;
}

interface FileSystemDirectoryEntryLike extends FileSystemEntryLike {
  isDirectory: true;
  createReader(): FileSystemDirectoryReaderLike;
}

/** A base folder accepted by the dropzone: its name plus every (non-ignored) file inside it. */
export interface AcceptedFolder {
  folderName: string;
  entries: DroppedFile[];
}

// A blank line (\n\n) renders as <br><br>; see showDropzoneReject. Splitting the "what went wrong" and
// "what to do instead" halves onto their own lines keeps the fix visible at a glance.
const REJECT_LOOSE_FILES =
  "Individual files can't be uploaded on their own.\n\nDrop the folder that contains them instead.";
const REJECT_UNSUPPORTED_DROP = "This browser can't read dropped folders; use the browse button instead.";
const REJECT_EMPTY_FOLDER = "That folder contains no uploadable files.";
const REJECT_UNREADABLE_FOLDER =
  "That folder couldn't be read.\n\nCheck that you can open everything in it, then drop it again.";

function readAllEntries(reader: FileSystemDirectoryReaderLike): Promise<FileSystemEntryLike[]> {
  return new Promise((resolve, reject) => {
    const all: FileSystemEntryLike[] = [];
    const readBatch = () => {
      reader.readEntries((entries) => {
        if (!entries.length) {
          resolve(all);
          return;
        }
        all.push(...entries);
        readBatch();
      }, reject);
    };
    readBatch();
  });
}

async function walkEntry(
  entry: FileSystemEntryLike,
  relativeDir: string,
  out: DroppedFile[],
  isWanted: () => boolean,
): Promise<void> {
  if (!isWanted() || isIgnoredName(entry.name)) return;
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntryLike).file(resolve, reject));
    out.push({ file, relativePath: relativeDir });
  } else if (entry.isDirectory) {
    const dirEntry = entry as FileSystemDirectoryEntryLike;
    const children = await readAllEntries(dirEntry.createReader());
    const nextDir = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
    for (const child of children) {
      await walkEntry(child, nextDir, out, isWanted);
    }
  }
}

/**
 * Finds the single base folder a drop carries, or null when it holds no folder at all (loose files
 * only, or a browser without webkitGetAsEntry). Anything dropped alongside the folder is ignored.
 */
function findDroppedFolder(dataTransfer: DataTransfer): FileSystemDirectoryEntryLike | null {
  const entries = Array.from(dataTransfer.items)
    // The DOM types declare webkitGetAsEntry unconditionally, but older browsers genuinely
    // lack it, and without it a drop can't be told apart from loose files — so it's rejected.
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    .map((item) => (item.kind === "file" ? (item.webkitGetAsEntry?.() as FileSystemEntryLike | null) : null))
    .filter((e): e is FileSystemEntryLike => !!e);
  const folder = entries.find((e) => e.isDirectory) as FileSystemDirectoryEntryLike | undefined;
  return folder && !isIgnoredName(folder.name) ? folder : null;
}

/**
 * Reads a dropped folder. Its own name is the first segment of every returned relativePath, as its
 * contents land under sourcedata/raw/<folderName>/. Stops early, with only a part of it, once
 * `isWanted` says no: reading on would slow down the folder that has replaced it.
 */
async function readFolder(folder: FileSystemDirectoryEntryLike, isWanted: () => boolean): Promise<AcceptedFolder> {
  const out: DroppedFile[] = [];
  for (const child of await readAllEntries(folder.createReader())) {
    await walkEntry(child, folder.name, out, isWanted);
  }
  return { folderName: folder.name, entries: out };
}

/**
 * Resolves a webkitdirectory picker's FileList to the picked base folder. webkitRelativePath
 * carries the folder structure as "base/sub/clip.mp4"; the base segment names the folder and is
 * kept as the first segment of every relativePath, matching the drag-and-drop path above.
 */
function folderFromFileList(fileList: FileList): AcceptedFolder {
  const entries: DroppedFile[] = [];
  let folderName = "";
  for (const file of Array.from(fileList)) {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || "";
    const segments = rel.split("/").filter(Boolean);
    if (!folderName && segments.length > 1) folderName = segments[0];
    const dirSegments = segments.slice(0, -1);
    if (isIgnoredName(file.name) || dirSegments.some((s) => isIgnoredName(s))) continue;
    entries.push({ file, relativePath: dirSegments.join("/") });
  }
  return { folderName, entries };
}

export function initDropzone(els: UploaderElements, onFolder: (folder: AcceptedFolder) => void): void {
  // showDropzoneReject builds the <br><br> gaps as real elements and the prose as text nodes, so
  // no part of a message is ever parsed as markup (see SECURITY.md).
  const showReject = (message: string): void => showDropzoneReject(els.dropzoneReject, message);

  function accept(folder: AcceptedFolder): void {
    if (!folder.entries.length) {
      showReject(REJECT_EMPTY_FOLDER);
      return;
    }
    els.dropzoneReject.hidden = true;
    onFolder(folder);
  }

  // Reading a large dropped folder takes a while, with the dropzone still in place. Another folder
  // dropped or picked in that time replaces it, whichever of the two is read first.
  let folderSeq = 0;

  // The dropzone accepts exactly one thing, a folder, so clicking anywhere on it opens the folder
  // picker; the binding also installs the page-level guard against a drop that misses the zone.
  bindDropzone(els.dropzone, {
    input: els.folderInput,
    browseButton: els.browseFolderBtn,
    onPick: (files) => {
      folderSeq++;
      accept(folderFromFileList(files));
    },
    onDrop: (dataTransfer) => {
      const dropped = findDroppedFolder(dataTransfer);
      if (dropped) {
        const seq = ++folderSeq;
        const isLatest = () => seq === folderSeq;
        els.dropzoneReject.hidden = true; // or a message about an earlier drop would seem to be about this one
        readFolder(dropped, isLatest).then(
          (folder) => {
            if (isLatest()) accept(folder);
          },
          (e: unknown) => {
            console.warn("Could not read the dropped folder:", e);
            if (isLatest()) showReject(REJECT_UNREADABLE_FOLDER);
          },
        );
      } else if (dataTransfer.items.length > 0 || dataTransfer.files.length > 0) {
        const hasEntrySupport = Array.from(dataTransfer.items).some(
          (item) => typeof item.webkitGetAsEntry === "function",
        );
        showReject(hasEntrySupport ? REJECT_LOOSE_FILES : REJECT_UNSUPPORTED_DROP);
      }
    },
  });
}

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

let counter = 0;

/** Whether the file content is exactly this content */
const sameContent = (current: Buffer, content: Uint8Array | string) =>
  typeof content === 'string' ? current.toString('utf8') === content : current.equals(content);

/** Whether the file already holds exactly this content */
const hasContent = (path: string, content: Uint8Array | string): boolean => {
  try {
    return sameContent(readFileSync(path), content);
  } catch {
    return false;
  }
};

/** A name next to the file for its new content, unique in this process */
const temporaryName = (path: string) => `${path}.${process.pid}.${counter++}.tmp`;

/**
 * What a rename gives on Windows while another process has the target open: the editor reading the theme json it was
 * just told about, the antivirus reading a file just written. The lock is gone a moment later.
 */
const LOCKED_CODES = new Set(['EACCES', 'EBUSY', 'EPERM']);

/** The first wait before a refused rename is tried again, in ms: each next one is twice as long */
const FIRST_RETRY_DELAY = 10;
/** How many times {@link writeFileAtomicAsync} tries a refused rename again: 10 + 20 + … + 640 ms = 1.27 s of waiting */
const RENAME_RETRIES = 7;
/**
 * How many times {@link writeFileAtomic} does: 10 + 20 + 40 + 80 ms = 150 ms. It waits on the thread of the extension
 * host, which every extension shares, so it gives up long before the asynchronous one.
 */
const RENAME_RETRIES_SYNC = 4;

/** The wait before the try after this one (the first try is 0) */
const retryDelay = (attempt: number) => FIRST_RETRY_DELAY * 2 ** attempt;

/**
 * Whether a refused rename is worth another try. The same codes come from a file or folder that cannot be written at
 * all (a read-only install): that one is refused every time, and its error is thrown after the last try.
 */
const isLocked = (error: unknown, attempt: number, retries: number) =>
  attempt < retries && LOCKED_CODES.has((error as NodeJS.ErrnoException | undefined)?.code ?? '');

/** Keep the thread waiting: only for the few short waits of {@link writeFileAtomic} */
const sleepSync = (milliseconds: number) => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
};

const renameSyncOverLocked = (from: string, to: string) => {
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(from, to);
      return;
    } catch (error) {
      if (!isLocked(error, attempt, RENAME_RETRIES_SYNC)) throw error;
      sleepSync(retryDelay(attempt));
    }
  }
};

const renameOverLocked = async (from: string, to: string) => {
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      if (!isLocked(error, attempt, RENAME_RETRIES)) throw error;
      await sleep(retryDelay(attempt));
    }
  }
};

/**
 * Write a file through a temporary sibling and a rename, so a reader never sees a half-written file.
 * Several editor windows regenerate the theme at the same time, and the editor reads the theme json while it is
 * being written: a plain write can expose a truncated or interleaved file ("End of file expected", #67).
 *
 * A file that already holds the content is left alone: the theme has thousands of icons, and writing them all again
 * blocks the extension host for seconds on Windows, where reading them back is about ten times faster (fork #28).
 * The icons themselves are written with {@link writeFileAtomicAsync}, which blocks nothing.
 *
 * A rename refused because the target is open elsewhere is tried again for a moment ({@link RENAME_RETRIES_SYNC});
 * any other error, and a target still locked after that, is thrown.
 * @returns whether the file was written
 */
export const writeFileAtomic = (path: string, content: Uint8Array | string): boolean => {
  if (hasContent(path, content)) return false;

  mkdirSync(dirname(path), { recursive: true });
  const temporary = temporaryName(path);

  try {
    writeFileSync(temporary, content, 'utf8');
    renameSyncOverLocked(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
  return true;
};

/**
 * {@link writeFileAtomic} without blocking the extension host while the file system works: the reads and writes of
 * thousands of icons kept every other extension waiting for tens of seconds on Windows. It waits longer for a locked
 * target ({@link RENAME_RETRIES}), as waiting keeps nobody else from running.
 * @returns whether the file was written
 */
export const writeFileAtomicAsync = async (path: string, content: Uint8Array | string): Promise<boolean> => {
  try {
    if (sameContent(await readFile(path), content)) return false;
  } catch {
    // no file yet
  }

  await mkdir(dirname(path), { recursive: true });
  const temporary = temporaryName(path);

  try {
    await writeFile(temporary, content, 'utf8');
    await renameOverLocked(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  return true;
};

export { RENAME_RETRIES, RENAME_RETRIES_SYNC, retryDelay };

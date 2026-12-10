import { strict as assert } from 'node:assert';
import fs, { closeSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import fsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RENAME_RETRIES, RENAME_RETRIES_SYNC, retryDelay, writeFileAtomic, writeFileAtomicAsync } from 'src/helpers/fsUtils';
import { isPermissionError } from 'src/helpers/readOnly';

type Rename = (from: string, to: string) => void;

/**
 * Keep the file open for a moment, as VS Code or the antivirus reading it does: on Windows a rename over it is refused
 * with EPERM meanwhile. Gives back what closes it at once.
 */
const holdOpen = (path: string, milliseconds: number) => {
  const reader = openSync(path, 'r');
  let open = true;
  const close = () => {
    if (!open) return;
    open = false;
    closeSync(reader);
  };
  const timer = setTimeout(close, milliseconds);
  return () => {
    clearTimeout(timer);
    close();
  };
};

/** How long the writes wait in all before they give up, in ms */
const waited = (retries: number) => Array.from({ length: retries }, (_, attempt) => retryDelay(attempt)).reduce((sum, delay) => sum + delay, 0);

/** The error of a rename the file system refuses */
const refusal = (code: string) => Object.assign(new Error(`${code}: operation not permitted, rename`), { code });

describe('writeFileAtomic over a file that is held open', () => {
  let directory: string;
  let target: string;
  /** how many times the file system was asked to rename */
  let renames: number;
  const renameSync = fs.renameSync;
  const rename = fsPromises.rename;

  /** The file system refuses the first renames, as Windows does while another process has the target open */
  const refuse = (times: number, code = 'EPERM') => {
    const refused = () => {
      if (renames++ < times) throw refusal(code);
    };
    Object.assign(fs, {
      renameSync: (from: string, to: string) => {
        refused();
        (renameSync as Rename)(from, to);
      },
    });
    Object.assign(fsPromises, {
      rename: async (from: string, to: string) => {
        refused();
        await rename(from, to);
      },
    });
  };
  const files = () => readdirSync(directory);

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'afi-locked-'));
    target = join(directory, 'theme.json');
    writeFileSync(target, 'old');
    renames = 0;
  });
  afterEach(() => {
    Object.assign(fs, { renameSync });
    Object.assign(fsPromises, { rename });
    rmSync(directory, { force: true, recursive: true });
  });

  for (const code of ['EPERM', 'EACCES', 'EBUSY']) {
    it(`writes the file once a short lock is gone (${code})`, async () => {
      refuse(3, code);
      assert.equal(await writeFileAtomicAsync(target, 'new'), true);
      assert.equal(readFileSync(target, 'utf8'), 'new');
      assert.equal(renames, 4);

      renames = 0;
      assert.equal(writeFileAtomic(target, 'newer'), true);
      assert.equal(readFileSync(target, 'utf8'), 'newer');
      assert.equal(renames, 4);
      assert.deepEqual(files(), ['theme.json'], 'no temporary file left');
    });
  }

  it('writes over a file that a reader closes a moment later', async () => {
    // a real handle: on Windows the rename over an open file is refused with EPERM, elsewhere it works at once
    const release = holdOpen(target, 50);
    try {
      assert.equal(await writeFileAtomicAsync(target, 'new'), true);
    } finally {
      release();
    }
    assert.equal(readFileSync(target, 'utf8'), 'new');
    assert.deepEqual(files(), ['theme.json']);
  });

  it('gives up on a lock that stays, with the error of the file system', async () => {
    refuse(Number.POSITIVE_INFINITY);
    await assert.rejects(writeFileAtomicAsync(target, 'new'), (error: NodeJS.ErrnoException) => error.code === 'EPERM' && isPermissionError(error));
    assert.equal(renames, RENAME_RETRIES + 1);

    renames = 0;
    assert.throws(() => writeFileAtomic(target, 'new'), (error: NodeJS.ErrnoException) => error.code === 'EPERM' && isPermissionError(error));
    assert.equal(renames, RENAME_RETRIES_SYNC + 1);
    assert.equal(readFileSync(target, 'utf8'), 'old');
    assert.deepEqual(files(), ['theme.json'], 'no temporary file left');
  });

  it('waits a bounded time, and a short one where it keeps the extension host waiting', () => {
    assert.equal(waited(RENAME_RETRIES_SYNC), 150);
    assert.equal(waited(RENAME_RETRIES), 1270);

    refuse(Number.POSITIVE_INFINITY);
    const started = performance.now();
    assert.throws(() => writeFileAtomic(target, 'new'));
    const blocked = performance.now() - started;
    assert.ok(blocked >= 140, `waited between the tries: ${blocked} ms`);
    assert.ok(blocked < 1000, `blocked the thread for ${blocked} ms`);
  });

  it('does not try again after another error', async () => {
    refuse(1, 'EXDEV');
    await assert.rejects(writeFileAtomicAsync(target, 'new'), (error: NodeJS.ErrnoException) => error.code === 'EXDEV');
    assert.equal(renames, 1);

    renames = 0;
    assert.throws(() => writeFileAtomic(target, 'new'), (error: NodeJS.ErrnoException) => error.code === 'EXDEV');
    assert.equal(renames, 1);
    assert.equal(readFileSync(target, 'utf8'), 'old');
    assert.deepEqual(files(), ['theme.json'], 'no temporary file left');
  });
});

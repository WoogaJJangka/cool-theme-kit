/**
 * The part of jsdom the tests use (test/mocks/mixerPage.ts). `@types/jsdom` brings the types of parse5, which do not
 * resolve with the module resolution of this project (`tsc --noEmit` would report them).
 */
declare module 'jsdom' {
  import type { Context } from 'node:vm';

  export type DOMWindow = Window & typeof globalThis;

  export class JSDOM {
    constructor(html?: string, options?: { pretendToBeVisual?: boolean; runScripts?: 'dangerously' | 'outside-only'; url?: string });

    readonly window: DOMWindow;

    /** The context of the page, to run a script in it (needs `runScripts`) */
    getInternalVMContext(): Context;
  }
}

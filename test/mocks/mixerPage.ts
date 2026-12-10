/**
 * The page of the theme mixer (media/themeMixer.js, a script without a build) loaded in a DOM (jsdom), as the webview of
 * VS Code loads it: `acquireVsCodeApi` gives the messages to the test, and the test plays the extension (`receive`) and
 * the user (`click`, `type`…). The timers of the page are driven by the test (`tick`), so nothing waits.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { JSDOM } from 'jsdom';

import type { DOMWindow } from 'jsdom';

const root = join(__dirname, '..', '..');
const PAGE_SCRIPT = join(root, 'media', 'themeMixer.js');

/** What the page keeps with `vscode.setState` */
/** What the page keeps with `setState`; `tab` is what the versions with tabs kept instead of `page` */
export type SavedPageState = {
  draft?: Record<string, unknown>;
  page?: string;
  places?: Record<string, 'above' | 'below'>;
  scroll?: number;
  tab?: string;
};

export type PageMessage = { type: string } & Record<string, unknown>;

/** The settings of the page of the file icons, at their defaults */
export const iconLookSettings = (): Record<string, boolean | number | string> => ({
  folderColor: '#90a4ae',
  folderTheme: 'specific',
  iconStyle: 'glass',
  monochrome: false,
  monochromeColor: '#90a4ae',
  opacity: 1,
  roleMarks: true,
  saturation: 1,
});

/** The state the extension sends (src/panels/ThemeMixerPanel.ts `state`), with one theme of each kind to mix */
export const mixerState = () => ({
  active: true,
  associations: {
    files: [] as Array<{ key: string; state: string; value: string }>,
    folders: [] as Array<{ key: string; state: string; value: string }>,
    icons: { files: ['markdown', 'python', 'pythonTest', 'typeScript'], folders: ['database', 'src', 'tests'] },
    languageIds: ['python', 'typescript'],
    languages: [] as Array<{ key: string; state: string; value: string }>,
  },
  byName: [] as Array<{ key: string; theme: string }>,
  colorActive: true,
  colors: {
    accent: '',
    accentDefault: '#3574f0',
    accentPresets: [
      { color: '#3574f0', id: 'blue', name: 'Blue' },
      { color: '#57965c', id: 'green', name: 'Green' },
    ],
    accentTargetChoices: [
      { id: 'controls', label: 'accentTargetControls' },
      { id: 'tabs', label: 'accentTargetTabs' },
      { id: 'folders', label: 'accentTargetFolders' },
    ],
    accentTargets: [] as string[],
    byKey: [] as Array<{ key: string; theme: string }>,
    layers: [] as Array<Record<string, unknown>>,
    preview: [] as Array<Record<string, unknown>>,
    previewColors: [] as string[],
    themes: [
      { id: 'Dark Modern', kind: 'dark', label: 'Dark Modern' },
      { id: 'Monokai', kind: 'dark', label: 'Monokai' },
      { id: 'Light Modern', kind: 'light', label: 'Light Modern' },
    ],
  },
  columns: [] as Array<{ id: string; installed: boolean; label: string }>,
  fonts: [] as Array<{ family: string; src: string; style: string; weight: string }>,
  fontsActive: false,
  iconLook: {
    accentFolders: false,
    defaults: iconLookSettings(),
    light: false,
    settings: iconLookSettings(),
  },
  layers: [] as Array<Record<string, unknown>>,
  notices: { showFontMessage: true, showReloadMessage: true, showUpdateMessage: false, showWelcomeMessage: true } as Record<string, boolean>,
  own: { id: 'cool-theme-kit-icons', label: 'Cool Icons' },
  product: {
    byName: [] as Array<{ key: string; theme: string }>,
    columns: [{ glyphs: {} as Record<string, unknown>, id: 'base', label: 'Cool Islands Icons' }],
    icons: [] as string[],
    layers: [] as Array<Record<string, unknown>>,
    themes: [
      { id: 'cool-material-product-icons', label: 'Cool Material Icons' },
      { id: 'fluent-icons', label: 'Fluent Icons' },
    ],
  },
  productActive: true,
  reload: { colors: false, product: false },
  rows: [] as Array<Record<string, unknown>>,
  samples: ['a.ts', 'src/'],
  strings: {} as Record<string, string>,
  themes: [
    { id: 'material-icon-theme', label: 'Material Icon Theme' },
    { id: 'vs-seti', label: 'Seti' },
    { id: 'vscode-icons', label: 'VSCode Icons' },
  ],
  undo: false,
});

export type MixerState = ReturnType<typeof mixerState>;

/** A layer of the page of the file icons, as the extension lists it */
export const iconLayer = (theme: string, files: string, folders: string, label = theme) => ({ files, folders, installed: true, label, theme });

export class MixerPage {
  readonly dom: JSDOM;
  readonly window: DOMWindow;
  /** every message the page sent to the extension, oldest first */
  readonly messages: PageMessage[] = [];
  /** what the page kept with `setState`: a page loaded again gets it back */
  saved: SavedPageState | undefined;
  /** where the page was scrolled to with `scrollTo` */
  scrolledTo: number | undefined;
  /** what the page gave to the last drag (`dataTransfer.setData`), by type */
  dragData: Record<string, string> = {};

  private now = 0;
  private nextTimer = 1;
  private readonly timers = new Map<number, { at: number; run: () => void }>();

  /** @param saved the state a page loaded again finds (its page, scroll position and the places of the layers turned off) */
  constructor(saved?: SavedPageState) {
    this.saved = saved;
    this.dom = new JSDOM('<!DOCTYPE html><html><head></head><body><main id="app"></main></body></html>', {
      runScripts: 'outside-only',
      // the origin of a webview: the page only takes the messages of its own origin
      url: 'https://webview.test/',
    });
    this.window = this.dom.window;

    const page = this.window as unknown as Record<string, unknown>;
    page.acquireVsCodeApi = () => ({
      getState: () => this.saved,
      postMessage: (message: PageMessage) => this.messages.push(structuredClone(message)),
      setState: (state: SavedPageState) => {
        this.saved = structuredClone(state);
      },
    });
    page.setTimeout = (run: () => void, delay = 0) => {
      const id = this.nextTimer++;
      this.timers.set(id, { at: this.now + delay, run });
      return id;
    };
    page.clearTimeout = (id: number) => this.timers.delete(id);
    page.requestAnimationFrame = (run: (time: number) => void) => (page.setTimeout as (run: () => void, delay: number) => number)(() => run(this.now), 16);
    page.scrollTo = (_x: number, y: number) => {
      this.scrolledTo = y;
    };

    // the file name gives the coverage of the script to c8, like any other source
    new Script(readFileSync(PAGE_SCRIPT, 'utf8'), { filename: PAGE_SCRIPT }).runInContext(this.dom.getInternalVMContext());
  }

  get document(): Document {
    return this.window.document;
  }

  get app(): HTMLElement {
    return this.document.querySelector('#app') as HTMLElement;
  }

  get pending(): boolean {
    return this.document.body.classList.contains('pending');
  }

  /** The messages of one type, oldest first */
  sent(type: string): PageMessage[] {
    return this.messages.filter((message) => message.type === type);
  }

  /** The last message of a type */
  last(type: string): PageMessage | undefined {
    return this.sent(type).at(-1);
  }

  /** A message of the extension (or of another origin, which the page must not take) */
  receive(message: unknown, origin: string = this.window.origin) {
    this.window.dispatchEvent(new this.window.MessageEvent('message', { data: structuredClone(message), origin }));
  }

  /** The state of the extension: the page draws itself from it */
  show(state: unknown) {
    this.receive({ state, type: 'state' });
  }

  /** Let the time of the page pass: the timers due run in their order */
  tick(milliseconds: number) {
    const end = this.now + milliseconds;
    for (;;) {
      const due = [...this.timers.entries()].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!due) break;
      this.timers.delete(due[0]);
      this.now = Math.max(this.now, due[1].at);
      due[1].run();
    }
    this.now = end;
  }

  all<T extends Element = HTMLElement>(selector: string, within: ParentNode = this.app): T[] {
    return Array.from(within.querySelectorAll<T>(selector));
  }

  one<T extends Element = HTMLElement>(selector: string, within: ParentNode = this.app): T {
    const found = within.querySelector<T>(selector);
    if (!found) throw new Error(`No element for ${selector}`);
    return found;
  }

  /** The section with the given title (the titles are the keys of the strings when the state has no strings) */
  section(title: string): HTMLElement {
    const section = this.all('section').find((item) => item.querySelector('h2')?.textContent === title);
    if (!section) throw new Error(`No section ${title}`);
    return section;
  }

  /** The button with the given text or title */
  button(text: string, within: ParentNode = this.app): HTMLButtonElement {
    const button = this.all<HTMLButtonElement>('button', within).find((item) => item.textContent === text || item.title === text);
    if (!button) throw new Error(`No button ${text}`);
    return button;
  }

  click(element: Element) {
    element.dispatchEvent(new this.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  }

  /** The user types in a field (`input`), and leaves it or presses Enter when `commit` is set (`change`) */
  type(field: HTMLInputElement | HTMLTextAreaElement, value: string, commit = false) {
    field.value = value;
    field.dispatchEvent(new this.window.Event('input', { bubbles: true }));
    if (commit) field.dispatchEvent(new this.window.Event('change', { bubbles: true }));
  }

  /** The user chooses an option of a list */
  choose(select: HTMLSelectElement, value: string) {
    select.value = value;
    select.dispatchEvent(new this.window.Event('change', { bubbles: true }));
  }

  /** The user ticks or unticks a box */
  setChecked(box: HTMLInputElement, checked: boolean) {
    box.checked = checked;
    box.dispatchEvent(new this.window.Event('change', { bubbles: true }));
  }

  key(element: Element, key: string) {
    element.dispatchEvent(new this.window.KeyboardEvent('keydown', { bubbles: true, key }));
  }

  /**
   * The user drags a row and drops it on another one, on its upper or lower half. The DOM of the tests has no layout:
   * every row is given a box of 20 pixels from 100.
   */
  drag(from: Element, to: Element, half: 'lower' | 'upper') {
    const mouse = (type: string, clientY = 0) => new this.window.MouseEvent(type, { bubbles: true, cancelable: true, clientY });
    // the DOM of the tests has no DragEvent: the event of the start carries what the page gives to the drag
    const start = mouse('dragstart');
    this.dragData = {};
    Object.defineProperty(start, 'dataTransfer', { value: { effectAllowed: 'none', setData: (type: string, data: string) => { this.dragData[type] = data; } } });
    (to as HTMLElement).getBoundingClientRect = () => ({ bottom: 120, height: 20, left: 0, right: 100, top: 100, width: 100, x: 0, y: 100, toJSON: () => ({}) });
    const y = half === 'upper' ? 104 : 116;
    from.dispatchEvent(start);
    to.dispatchEvent(mouse('dragover', y));
    const marked = to.classList.contains(half === 'upper' ? 'drop-before' : 'drop-after');
    to.dispatchEvent(mouse('drop', y));
    from.dispatchEvent(mouse('dragend'));
    return marked;
  }

  close() {
    this.window.close();
  }
}

import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import i18next from 'i18next';
import { EXTENSION_KEY, ICON_THEME_ID, JSON_FILE_NAME } from 'src/helpers/constants';
import { isJetBrainsFont, JETBRAINS_FONT_SETTINGS } from 'src/helpers/fonts';
import { normalizeByName, normalizeLayers, parseNameKey, pinnedTheme, serializeLayers } from 'src/helpers/themeLayers';
import { ThemePreview } from 'src/helpers/themePreview';
import { getExtensionPath, getLanguageLookup, isOwnIconTheme, listIconThemes } from 'src/helpers/vscodeUtils';
import { getDefaultConfig } from 'src/icons/configUtils';
import { colorMixerState } from 'src/panels/colorMixerState';
import { associationKey, associationRows, associationSetting, associationValue, bundledIcons, drawIcons, isAssociationKind, withAssociation } from 'src/panels/associations';
import { ICON_LOOK_KEYS, iconLookPreview, normalizeIconDraft } from 'src/panels/iconLookPreview';
import { productMixerState } from 'src/panels/productMixerState';
import { ISLANDS_PRODUCT_THEME_ID } from 'src/productIcons/islandsProductTheme';
import { ProductIconGenerator } from 'src/productIcons/ProductIconGenerator';
import { normalizeProductByName, normalizeProductLayers, serializeProductLayers } from 'src/productIcons/productIconLayers';
import { accentPreviewService } from 'src/services/AccentPreviewService';
import { colorThemeService, listColorThemes } from 'src/services/ColorThemeService';
import { configService } from 'src/services/ConfigService';
import { listProductThemes, productIconService } from 'src/services/ProductIconService';
import { logger } from 'src/services/LoggingService';
import { PRESET_UNDO_KEY } from 'src/services/PresetService';
import { isReloadWaiting, reloadWindow } from 'src/services/reloadNotice';
import { normalizeAccent, normalizeAccentTargets } from 'src/themes/accent';
import { normalizeColorLayers, parseColorKey, serializeColorLayers } from 'src/themes/colorLayers';
import { ColorThemeGenerator, kindOf } from 'src/themes/ColorThemeGenerator';
import { COLOR_THEMES, THEMES_FOLDER } from 'src/themes/colorThemes';
import { ColorThemeKind, commands, ConfigurationTarget, FileType, Uri, ViewColumn, window, workspace } from 'vscode';

import type { AtomConfig, LayerMode } from 'src/@types/config';
import type { PreviewFont, PreviewIcon } from 'src/helpers/themePreview';
import type { InstalledIconTheme } from 'src/helpers/vscodeUtils';
import type { AssociationKind } from 'src/panels/associations';
import type { IconLook, IconLookKey, IconLookPreview } from 'src/panels/iconLookPreview';
import type { Disposable, ExtensionContext, MessageItem, Webview, WebviewPanel } from 'vscode';

const VIEW_TYPE = `${EXTENSION_KEY}.themeMixer`;
/** The name of this file icon theme in the pickers */
const OWN_LABEL = 'Cool Icons';
const SAMPLES_KEY = 'themeMixer.samples';
const MAX_SAMPLES = 80;
const MODES = new Set<unknown>(['fill', 'off', 'override']);

/** The names shown when the user has not chosen any: common files of several languages, and folders */
const DEFAULT_SAMPLES = [
  'package.json',
  'README.md',
  'index.html',
  'styles.scss',
  'App.vue',
  'Button.tsx',
  'utils.spec.ts',
  'tsconfig.json',
  'main.go',
  'app.py',
  'Cargo.toml',
  'build.gradle',
  'Dockerfile',
  '.gitignore',
  '.env',
  'data.csv',
  'src/',
  'test/',
  'docs/',
  '.github/',
  'node_modules/',
];

/** The commands the page runs with its buttons, with the arguments each one takes */
const RUNNABLE = new Map<string, ReadonlySet<unknown> | undefined>([
  ['choosePreset', undefined],
  ['copyDiagnostics', undefined],
  ['removeJetBrainsFonts', undefined],
  ['restoreDefaultConfig', undefined],
  ['undoPreset', undefined],
  ['useJetBrainsFonts', undefined],
  ['useTheme', new Set(['dark', 'icons', 'light', 'product'])],
]);

/** The notices the general page turns on and off */
const NOTICES = ['showWelcomeMessage', 'showUpdateMessage', 'showReloadMessage', 'showFontMessage'] as const;
type Notice = (typeof NOTICES)[number];

/** The settings of VS Code the overview shows: a change redraws the page (the ones of this extension regenerate the theme) */
const SHOWN_SETTINGS = ['workbench.colorTheme', 'workbench.iconTheme', 'workbench.productIconTheme', 'editor.fontFamily', 'markdown.preview.fontFamily'];

/** An icon as the webview draws it */
type ViewIcon =
  | { character: string; color?: string; font: string; kind: 'glyph'; size: string }
  | { currentColor?: boolean; kind: 'image'; src: string };

/** Messages of the webview */
type ViewMessage =
  | { accent: unknown; type: 'accentColor' | 'accentPreview' }
  | { argument?: unknown; command: unknown; type: 'run' }
  | { byKey: unknown; type: 'colorByKey' }
  | { byName: unknown; type: 'byName' }
  | { byName: unknown; type: 'productByName' }
  | { draft: unknown; id: unknown; type: 'iconPreview' }
  | { icons: unknown; id: unknown; type: 'icons' }
  | { id: unknown; type: 'chooseSvg' }
  | { key: unknown; kind: unknown; previous?: unknown; type: 'association'; value: unknown }
  | { key: unknown; on: unknown; type: 'notice' }
  | { layers: unknown; type: 'colorLayers' | 'layers' | 'productLayers' }
  | { samples: unknown; type: 'samples' }
  | { settings: unknown; type: 'iconLook' }
  | { targets: unknown; type: 'accentTargets' }
  | { type: 'defaultSamples' | 'ready' | 'reload' | 'workspaceSamples' };

/** The most icons drawn for one request of the page: a page of choices */
const MAX_DRAWN_ICONS = 120;

const TRANSLATED = [
  'accent',
  'accentHex',
  'accentHint',
  'accentReset',
  'accentTargetControls',
  'accentTargetFolders',
  'accentTargetTabs',
  'accentTargets',
  'add',
  'addLayer',
  'applyAuto',
  'applyBoth',
  'applyDark',
  'applyLight',
  'applyTo',
  'applying',
  'cardColors',
  'cardFonts',
  'cardIcons',
  'cardProduct',
  'copyDiagnostics',
  'copyDiagnosticsHint',
  'fontsHint',
  'groupColors',
  'groupIcons',
  'inUse',
  'keywordsAccent',
  'keywordsColors',
  'keywordsGeneral',
  'keywordsIcons',
  'keywordsOverview',
  'keywordsProduct',
  'kit',
  'kitHint',
  'maintenance',
  'navigation',
  'noResults',
  'notices',
  'noticeFont',
  'noticeReload',
  'noticeUpdate',
  'noticeWelcome',
  'notInUse',
  'open',
  'pageAccent',
  'pageColors',
  'pageGeneral',
  'pageIcons',
  'pageOverview',
  'pageProduct',
  'removeFonts',
  'restoreDefaults',
  'restoreDefaultsHint',
  'search',
  'undoPreset',
  'useDark',
  'useFonts',
  'useLight',
  'useTheme',
  'base',
  'baseBadge',
  'baseTitle',
  'byName',
  'byNameHint',
  'colorByKey',
  'colorByKeyHint',
  'colorInactive',
  'colorLayers',
  'colorLayersHint',
  'colorPreview',
  'colorPreviewHint',
  'dark',
  'defaultSamples',
  'dragRow',
  'keyPlaceholder',
  'light',
  'noColorByKey',
  'noColorLayers',
  'noColorThemes',
  'noProductByName',
  'noProductLayers',
  'noProductThemes',
  'productByName',
  'productByNameHint',
  'productInactive',
  'productKeyPlaceholder',
  'productLayers',
  'productLayersHint',
  'productPreview',
  'productPreviewHint',
  'vscodeIcon',
  'syntax',
  'ui',
  'files',
  'folders',
  'inactive',
  'layers',
  'layersHint',
  'modeFill',
  'modeOff',
  'modeOverride',
  'moveDown',
  'moveUp',
  'name',
  'namePlaceholder',
  'noByName',
  'noLayers',
  'noThemes',
  'notInstalled',
  'pin',
  'preview',
  'presets',
  'presetsHint',
  'presetsTitle',
  'reloadNeeded',
  'reloadWindow',
  'previewHint',
  'remove',
  'result',
  'samples',
  'samplesHint',
  'title',
  'unpin',
  'updateSamples',
  'use',
  'workspaceSamples',
  'afterApply',
  'apply',
  'defaultValue',
  'discard',
  'draftChanged',
  'draftNone',
  'effects',
  'effectsHint',
  'folderColor',
  'folderColorAccent',
  'folderTheme',
  'folderThemeClassic',
  'folderThemeNone',
  'folderThemeSpecific',
  'iconStyle',
  'iconStyleHint',
  'keywordsFiles',
  'lookPreviewHint',
  'monochrome',
  'monochromeColor',
  'now',
  'opacity',
  'pageFiles',
  'roleMarks',
  'roleMarksHint',
  'roleMarksLabel',
  'saturation',
  'styleFlat',
  'styleFlatHint',
  'styleGlass',
  'styleGlassHint',
  'styleGlossy',
  'styleGlossyHint',
  'styleTile',
  'styleTileHint',
  'keywordsNames',
  'kindFiles',
  'kindFolders',
  'kindLanguages',
  'namesAdd',
  'namesCancel',
  'namesChange',
  'namesChosen',
  'namesEdit',
  'namesHint',
  'namesKeyFiles',
  'namesKeyFolders',
  'namesKeyLanguages',
  'namesKind',
  'namesMissing',
  'namesNoIcon',
  'namesNoMatch',
  'namesNone',
  'namesSave',
  'namesSearchIcon',
  'namesSvg',
  'namesSvgHint',
  'namesUnknown',
  'pageNames',
] as const;

/** The pages of the settings window: the mixers keep the ids of the tabs they were (`openThemeMixer` takes them) */
export const SETTINGS_PAGES = ['overview', 'general', 'accent', 'colors', 'files', 'names', 'icons', 'product'] as const;
export type SettingsPage = (typeof SETTINGS_PAGES)[number];
export const isSettingsPage = (value: unknown): value is SettingsPage => (SETTINGS_PAGES as readonly unknown[]).includes(value);

/** Names given by the webview or stored: trimmed, non-empty, each once, at most MAX_SAMPLES */
export const cleanSamples = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  const names = value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean);
  return [...new Set(names)].slice(0, MAX_SAMPLES);
};

/**
 * The settings window of the kit: an overview of its parts, the accent color, the mixers of the file icons
 * (`iconThemeLayers`, `iconThemeByName`), color themes and product icons with a preview of the result, and the general
 * settings. The settings are written like any other setting: the theme is regenerated, then the page is refreshed.
 */
export class ThemeMixerPanel {
  private static current: ThemeMixerPanel | undefined;

  private readonly disposables: Disposable[] = [];
  private refreshTimer: NodeJS.Timeout | undefined;
  private roots = '';
  /** The page the window opens on, sent once the page is ready */
  private page: SettingsPage = 'overview';
  /** Whether `page` was asked for and not yet delivered: a page loaded again after being hidden keeps the page it had */
  private pagePending = true;

  private constructor(
    private readonly panel: WebviewPanel,
    private readonly context: ExtensionContext,
  ) {
    this.panel.webview.html = this.html(this.panel.webview);
    this.disposables.push(
      this.panel.onDidDispose(() => this.dispose()),
      this.panel.webview.onDidReceiveMessage((message: ViewMessage) => this.receive(message)),
      window.onDidChangeActiveColorTheme(() => ThemeMixerPanel.refresh()),
      workspace.onDidChangeConfiguration((event) => {
        if (SHOWN_SETTINGS.some((setting) => event.affectsConfiguration(setting))) ThemeMixerPanel.refresh();
      }),
    );
  }

  /** Open the window on a page, or show it on that page when it is already open */
  static show(context: ExtensionContext, page: SettingsPage) {
    if (ThemeMixerPanel.current) {
      const current = ThemeMixerPanel.current;
      current.page = page;
      // a hidden page gets nothing now: it is loaded again when revealed and asks with `ready`
      const loaded = current.panel.visible;
      current.panel.reveal();
      current.pagePending = !loaded;
      if (loaded) current.postPage();
      return;
    }
    const panel = window.createWebviewPanel(VIEW_TYPE, i18next.t('themeMixer.title'), ViewColumn.Active, {
      enableScripts: true,
      localResourceRoots: ThemeMixerPanel.resourceRoots(),
      // A hidden page is dropped by VS Code and loaded again when shown (it asks for its state with `ready`, and keeps its
      // page and scroll position with `setState`): keeping it costs the memory of a page for as long as the editor is open
      retainContextWhenHidden: false,
    });
    ThemeMixerPanel.current = new ThemeMixerPanel(panel, context);
    ThemeMixerPanel.current.page = page;
  }

  /** Redraw the open page, after the theme was regenerated or the installed themes changed */
  static refresh() {
    const current = ThemeMixerPanel.current;
    if (!current) return;

    clearTimeout(current.refreshTimer);
    // A hidden page does not receive messages: it asks for its state with `ready` when shown again
    current.refreshTimer = setTimeout(() => {
      if (current.panel.visible) current.post();
    }, 150);
  }

  /** The folders the page may load icons and fonts from: this extension and the extensions of the other themes */
  private static resourceRoots(): Uri[] {
    const paths = new Set([
      getExtensionPath(),
      ...listIconThemes().map((theme) => theme.extensionPath),
      ...listProductThemes().map((theme) => theme.extensionPath),
    ]);
    return [...paths].filter(Boolean).map((path) => Uri.file(path));
  }

  private dispose() {
    ThemeMixerPanel.current = undefined;
    // the page closed while the color picker was dragged: the colors go back
    if (accentPreviewService.isPending) accentPreviewService.cancel().then(undefined, (error: unknown) => logger.error(String(error)));
    clearTimeout(this.refreshTimer);
    for (const disposable of this.disposables) disposable.dispose();
  }

  /** The names of the preview: the user's, or the default ones */
  private samples(): string[] {
    const stored = cleanSamples(this.context.globalState.get<unknown>(SAMPLES_KEY));
    return stored.length > 0 ? stored : DEFAULT_SAMPLES;
  }

  private async setSamples(samples: string[] | undefined) {
    await this.context.globalState.update(SAMPLES_KEY, samples);
    this.post();
  }

  private async receive(message: ViewMessage) {
    try {
      switch (message?.type) {
        case 'ready': {
          if (this.pagePending) {
            this.pagePending = false;
            this.postPage();
          }
          this.post();
          break;
        }
        case 'layers': {
          this.writeLayers(message.layers);
          break;
        }
        case 'byName': {
          this.writeByName(message.byName);
          break;
        }
        case 'colorLayers': {
          const layers = normalizeColorLayers(Array.isArray(message.layers) ? message.layers : []);
          configService.setConfigValueWhereDefined('colorThemeLayers', serializeColorLayers(layers), ConfigurationTarget.Global);
          break;
        }
        case 'productLayers': {
          const layers = normalizeProductLayers(Array.isArray(message.layers) ? message.layers : []);
          configService.setConfigValueWhereDefined('productIconThemeLayers', serializeProductLayers(layers), ConfigurationTarget.Global);
          break;
        }
        case 'productByName': {
          const byName: Record<string, string> = {};
          for (const entry of (Array.isArray(message.byName) ? message.byName : []) as Array<Record<string, unknown> | undefined>) {
            const key = typeof entry?.key === 'string' ? entry.key.trim() : '';
            const theme = typeof entry?.theme === 'string' ? entry.theme.trim() : '';
            if (key && theme) byName[key] = theme;
          }
          const valid = normalizeProductByName(byName).map((entry) => [entry.key, entry.theme]);
          configService.setConfigValueWhereDefined('productIconByName', valid.length > 0 ? Object.fromEntries(valid) : undefined, ConfigurationTarget.Global);
          break;
        }
        case 'iconPreview': {
          await this.postIconPreview(message.draft, message.id);
          break;
        }
        case 'association': {
          this.writeAssociation(message.kind, message.key, message.value, message.previous);
          break;
        }
        case 'icons': {
          await this.postIcons(message.icons, message.id);
          break;
        }
        case 'chooseSvg': {
          await this.chooseSvg(message.id);
          break;
        }
        case 'iconLook': {
          this.writeIconLook(message.settings);
          break;
        }
        case 'run': {
          await this.run(message.command, message.argument);
          break;
        }
        case 'notice': {
          if ((NOTICES as readonly unknown[]).includes(message.key) && typeof message.on === 'boolean') configService[message.key as Notice] = message.on;
          break;
        }
        case 'reload': {
          await reloadWindow();
          break;
        }
        case 'accentPreview': {
          // shown at once in the workbench, while the color picker is dragged
          const accent = normalizeAccent(message.accent);
          if (accent) await accentPreviewService.show(accent);
          break;
        }
        case 'accentColor': {
          // a color picker only gives #rrggbb; anything else (or the Islands blue) clears the setting
          await accentPreviewService.accept(normalizeAccent(message.accent));
          break;
        }
        case 'accentTargets': {
          const targets = normalizeAccentTargets(message.targets);
          configService.setConfigValueWhereDefined('accentTargets', targets.length > 0 ? targets : undefined, ConfigurationTarget.Global);
          break;
        }
        case 'colorByKey': {
          const byKey: Record<string, string> = {};
          for (const entry of (Array.isArray(message.byKey) ? message.byKey : []) as Array<Record<string, unknown> | undefined>) {
            const key = typeof entry?.key === 'string' ? entry.key.trim() : '';
            const theme = typeof entry?.theme === 'string' ? entry.theme.trim() : '';
            if (key && theme && parseColorKey(key)) byKey[key] = theme;
          }
          const empty = Object.keys(byKey).length === 0;
          configService.setConfigValueWhereDefined('colorThemeByKey', empty ? undefined : byKey, ConfigurationTarget.Global);
          break;
        }
        case 'samples': {
          await this.setSamples(cleanSamples(message.samples));
          break;
        }
        case 'defaultSamples': {
          await this.setSamples(undefined);
          break;
        }
        case 'workspaceSamples': {
          await this.setSamples(await this.workspaceSamples());
          break;
        }
        default: {
          break;
        }
      }
    } catch (error) {
      logger.error(`Theme mixer: ${String(error)}`);
    }
  }

  /** Run a command of the extension for a button of the page: only the ones it has, with the arguments they take */
  private async run(command: unknown, argument: unknown) {
    if (typeof command !== 'string' || !RUNNABLE.has(command)) return;
    const allowed = RUNNABLE.get(command);
    if (allowed && !allowed.has(argument)) return;
    if (command === 'restoreDefaultConfig') {
      // every setting of the kit goes back to its default: asked first, as nothing undoes it
      const restore: MessageItem = { title: i18next.t('themeMixer.restoreDefaults') };
      const answer = await window.showWarningMessage(i18next.t('themeMixer.restoreDefaultsQuestion'), { modal: true }, restore);
      if (answer !== restore) return;
    }
    await (allowed ? commands.executeCommand(`${EXTENSION_KEY}.${command}`, argument) : commands.executeCommand(`${EXTENSION_KEY}.${command}`));
  }

  /** The page of the names: the rows of each setting, the bundled icons, and the language ids of the installed extensions */
  private associationsState() {
    const icons = bundledIcons(join(getExtensionPath(), 'iconGenerator'));
    const lookup = getLanguageLookup();
    return {
      files: associationRows('files', configService.filesAssociations, icons),
      folders: associationRows('folders', configService.foldersAssociations, icons),
      icons,
      languageIds: [...new Set([...Object.values(lookup.extensions), ...Object.values(lookup.fileNames)])].sort((a, b) => a.localeCompare(b, 'en')),
      languages: associationRows('languages', configService.languagesAssociations, icons),
    };
  }

  /** The settings of the page of the file icons as they are now (the folder color of the setting, not of the accent) */
  private static iconLook(): IconLook {
    return {
      folderColor: configService.folderColor,
      folderTheme: configService.folderTheme,
      iconStyle: configService.iconStyle,
      monochrome: configService.monochrome,
      monochromeColor: configService.monochromeColor,
      opacity: configService.opacity,
      roleMarks: configService.roleMarks,
      saturation: configService.saturation,
    };
  }

  /** The draft of the page of the file icons applied: the settings it changes, each where it is set (else the workspace) */
  private writeIconLook(value: unknown) {
    const current = ThemeMixerPanel.iconLook();
    for (const [key, setting] of Object.entries(normalizeIconDraft(value)) as Array<[IconLookKey, unknown]>) {
      if (setting !== current[key]) configService.setConfigValueWhereDefined(key, setting, ConfigurationTarget.Workspace);
    }
  }

  /**
   * Draw the icons of the page of the file icons for a draft, and send them with the id the page gave: the page shows
   * the answer to its last request only
   */
  private async postIconPreview(draft: unknown, id: unknown) {
    const settings: Partial<AtomConfig> = configService.getIconSettings();
    const changes = normalizeIconDraft(draft);
    // the accent paints the folders: the folder color of the draft is not what they get
    if (configService.accentTargets.includes('folders')) delete changes.folderColor;
    const extensionPath = getExtensionPath();
    const light = [ColorThemeKind.Light, ColorThemeKind.HighContrastLight].includes(window.activeColorTheme.kind);
    let preview: IconLookPreview | null = null;
    try {
      preview = await iconLookPreview(settings, changes, {
        extensionPath,
        languages: getLanguageLookup(),
        light,
        paths: { dist: join(extensionPath, 'dist'), iconGenerator: join(extensionPath, 'iconGenerator') },
      });
    } catch (error) {
      logger.error(`Theme mixer: preview of the icons: ${String(error)}`);
    }
    this.panel.webview.postMessage({ id, preview, type: 'iconPreview' }).then(undefined, (error: unknown) => logger.error(String(error)));
  }

  /**
   * A name given an icon (`value` a bundled icon or an svg file), or none (`value` null), in the setting of its kind,
   * where that setting is set. A value that is not an icon is not written.
   */
  private writeAssociation(kind: unknown, key: unknown, value: unknown, previous: unknown) {
    if (!isAssociationKind(kind)) return;
    const name = associationKey(key);
    if (!name) return;
    const icon = value === null ? undefined : associationValue(kind, value, bundledIcons(join(getExtensionPath(), 'iconGenerator')));
    if (value !== null && !icon) return;

    const setting = associationSetting(kind);
    const next = withAssociation(kind, configService[setting], name, icon, typeof previous === 'string' ? previous : undefined);
    configService.setConfigValueWhereDefined(setting, Object.keys(next).length > 0 ? next : undefined, ConfigurationTarget.Workspace);
  }

  /** Draw icons the page asks for (the rows and the choices of its editor of names) with the settings as they are */
  private async postIcons(value: unknown, id: unknown) {
    const requests = (Array.isArray(value) ? value : [])
      .slice(0, MAX_DRAWN_ICONS)
      .filter((item): item is { kind: AssociationKind; value: string } =>
        Boolean(item) && isAssociationKind((item as { kind?: unknown }).kind) && typeof (item as { value?: unknown }).value === 'string');
    const extensionPath = getExtensionPath();
    let icons: Record<string, string | null> = {};
    try {
      icons = await drawIcons(configService.getIconSettings(), requests, {
        light: [ColorThemeKind.Light, ColorThemeKind.HighContrastLight].includes(window.activeColorTheme.kind),
        paths: { dist: join(extensionPath, 'dist'), iconGenerator: join(extensionPath, 'iconGenerator') },
      });
    } catch (error) {
      logger.error(`Theme mixer: icons of the names: ${String(error)}`);
    }
    this.panel.webview.postMessage({ icons, id, type: 'icons' }).then(undefined, (error: unknown) => logger.error(String(error)));
  }

  /** The user picks an svg file for a name: its path goes back to the page, which writes it with the name */
  private async chooseSvg(id: unknown) {
    const picked = await window.showOpenDialog({ canSelectFiles: true, canSelectFolders: false, canSelectMany: false, filters: { SVG: ['svg'] } });
    const path = picked?.[0]?.fsPath;
    if (path) this.panel.webview.postMessage({ id, path, type: 'chosenSvg' }).then(undefined, (error: unknown) => logger.error(String(error)));
  }

  /** The layers as the page lists them, in their order, written to the setting */
  private writeLayers(value: unknown) {
    const layers = Array.isArray(value)
      ? normalizeLayers(value.map((item: Record<string, unknown> | undefined) => ({
        files: MODES.has(item?.files) ? (item?.files as LayerMode) : 'fill',
        folders: MODES.has(item?.folders) ? (item?.folders as LayerMode) : 'fill',
        theme: item?.theme,
      })))
      : [];
    configService.setConfigValueWhereDefined('iconThemeLayers', serializeLayers(layers), ConfigurationTarget.Global);
  }

  /** The names of the page and their theme written to the setting; no name removes it */
  private writeByName(value: unknown) {
    const entries = Array.isArray(value) ? value : [];
    const byName: Record<string, string> = {};
    for (const entry of entries as Array<Record<string, unknown> | undefined>) {
      const key = typeof entry?.key === 'string' ? entry.key.trim() : '';
      const theme = typeof entry?.theme === 'string' ? entry.theme.trim() : '';
      if (key && theme && parseNameKey(key)) byName[key] = theme;
    }
    const empty = Object.keys(byName).length === 0;
    configService.setConfigValueWhereDefined('iconThemeByName', empty ? undefined : byName, ConfigurationTarget.Workspace);
  }

  /** The files and folders at the top of the first workspace folder, folders first */
  private async workspaceSamples(): Promise<string[] | undefined> {
    const folder = workspace.workspaceFolders?.[0];
    if (!folder) return undefined;

    const entries = await workspace.fs.readDirectory(folder.uri);
    const folders = entries.filter(([, type]) => type & FileType.Directory).map(([name]) => `${name}/`);
    const files = entries.filter(([, type]) => !(type & FileType.Directory)).map(([name]) => name);
    const compare = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' });
    return cleanSamples([...folders.sort(compare), ...files.sort(compare)]);
  }

  private postPage() {
    this.panel.webview.postMessage({ page: this.page, type: 'page' }).then(undefined, (error: unknown) => logger.error(String(error)));
  }

  /** Send the whole state of the page */
  private post() {
    const webview = this.panel.webview;
    const themes = listIconThemes();

    const roots = ThemeMixerPanel.resourceRoots();
    const rootsKey = roots.map((root) => root.fsPath).join('\n');
    if (this.roots && rootsKey !== this.roots) {
      // a theme was installed: the page may load its icons only after the roots are updated (this reloads the page)
      webview.options = { ...webview.options, localResourceRoots: roots };
    }
    this.roots = rootsKey;

    const state = this.state(webview, themes);
    webview.postMessage({ state, type: 'state' }).then(undefined, (error: unknown) => logger.error(String(error)));
  }

  private state(webview: Webview, themes: InstalledIconTheme[]) {
    const label = (id: string) => themes.find((theme) => theme.id === id)?.label ?? id;
    const installed = (id: string) => themes.some((theme) => theme.id === id);

    const layers = normalizeLayers(configService.iconThemeLayers);
    const byNameSetting = configService.iconThemeByName ?? {};
    const byName = Object.entries(byNameSetting)
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
      .map(([key, theme]) => ({ key, theme }));
    // a name pinned to this theme has no column: the result column shows its icon
    const usedByName = normalizeByName(byNameSetting).map((entry) => entry.theme).filter((id) => id !== ICON_THEME_ID);

    // the themes in use first, then the other installed ones
    const columnIds = [...new Set([...layers.map((layer) => layer.theme), ...usedByName, ...themes.map((theme) => theme.id)])];
    const columns = columnIds.map((id) => ({ id, installed: installed(id), label: label(id) }));

    const languages = getLanguageLookup();
    const light = [ColorThemeKind.Light, ColorThemeKind.HighContrastLight].includes(window.activeColorTheme.kind);
    const extensionPath = getExtensionPath();
    const result = new ThemePreview({ extensionPath, id: ICON_THEME_ID, path: join(extensionPath, 'dist', JSON_FILE_NAME) }, languages);
    const previews = new Map(
      themes.filter((theme) => columnIds.includes(theme.id)).map((theme) => [theme.id, new ThemePreview(theme, languages)]),
    );

    const fonts = new Map<string, PreviewFont>();
    const view = (icon: PreviewIcon | undefined): ViewIcon | null => {
      if (!icon) return null;
      if (icon.kind === 'image') {
        const source = webview.asWebviewUri(Uri.file(icon.path)).toString();
        return icon.currentColor ? { currentColor: true, kind: 'image', src: source } : { kind: 'image', src: source };
      }

      fonts.set(icon.font.key, icon.font);
      return { character: icon.character, ...(icon.color ? { color: icon.color } : {}), font: icon.font.key, kind: 'glyph', size: icon.size };
    };

    const rows = this.samples().map((name) => ({
      icons: Object.fromEntries(columnIds.map((id) => [id, view(previews.get(id)?.icon(name, light))])),
      name,
      pinned: pinnedTheme(byName, name),
      result: view(result.icon(name, light)),
    }));

    const selectedColorTheme = workspace.getConfiguration('workbench').get<string>('colorTheme') ?? '';
    // the selected Cool Islands theme, else the one of the kind of the selected color theme
    const islands = COLOR_THEMES.find((info) => info.label === selectedColorTheme);
    const colorKind = islands ? kindOf(islands) : (light ? 'light' : 'dark');
    const colors = colorMixerState({
      accent: normalizeAccent(configService.accentColor),
      accentTargets: configService.accentTargets,
      byKey: configService.colorThemeByKey,
      generator: new ColorThemeGenerator({ dist: join(extensionPath, 'dist'), themes: join(extensionPath, THEMES_FOLDER) }),
      installed: listColorThemes(),
      kind: colorKind,
      labels: { base: i18next.t('themeMixer.base'), result: i18next.t('themeMixer.result') },
      layers: configService.colorThemeLayers,
      mix: colorThemeService.mix(),
    });

    const product = productMixerState({
      byName: configService.productIconByName,
      distPath: join(extensionPath, 'dist'),
      generator: new ProductIconGenerator({ dist: join(extensionPath, 'dist'), productIcons: join(extensionPath, 'productIcons') }),
      installed: listProductThemes(),
      labels: { base: 'Cool Islands Icons', result: i18next.t('themeMixer.result') },
      layers: configService.productIconThemeLayers,
      mix: productIconService.mix(),
    });
    for (const font of product.fonts) fonts.set(font.key, font);

    return {
      active: isOwnIconTheme(configService.iconTheme),
      // the names given an icon, the bundled icons they can get, and the language ids known
      associations: this.associationsState(),
      byName,
      colorActive: COLOR_THEMES.some((info) => info.label === selectedColorTheme),
      colors,
      columns,
      fonts: [...fonts.values()].map((font) => ({
        family: `afi-${font.key}`,
        src: font.sources.map((source) => `url("${webview.asWebviewUri(Uri.file(source.path)).toString()}") format("${source.format}")`).join(', '),
        style: font.style,
        weight: font.weight,
      })),
      // the JetBrains fonts are in use when the user settings have the font lists this extension writes
      fontsActive: JETBRAINS_FONT_SETTINGS.every(({ key, section, value }) => isJetBrainsFont(workspace.getConfiguration(section).inspect<string>(key)?.globalValue, value)),
      // the settings of the page of the file icons, their defaults, and whether the accent paints the folders instead
      iconLook: {
        accentFolders: configService.accentTargets.includes('folders'),
        defaults: Object.fromEntries(ICON_LOOK_KEYS.map((key) => [key, getDefaultConfig()[key]])),
        // the preview draws the light variants: a new preview is asked for when the color theme changes kind
        light,
        settings: ThemeMixerPanel.iconLook(),
      },
      layers: layers.map((layer) => ({ ...layer, installed: installed(layer.theme), label: label(layer.theme) })),
      notices: Object.fromEntries(NOTICES.map((key) => [key, configService[key]])),
      // a name can be given back the icon of this theme (iconThemeByName), not this theme added as a layer
      own: { id: ICON_THEME_ID, label: OWN_LABEL },
      product: { ...product, fonts: undefined },
      productActive: workspace.getConfiguration('workbench').get<string>('productIconTheme') === ISLANDS_PRODUCT_THEME_ID,
      // the color and product icon themes were rewritten while selected: shown after a reload of the window
      reload: { colors: isReloadWaiting('colors'), product: isReloadWaiting('product') },
      rows,
      samples: this.samples(),
      strings: Object.fromEntries(TRANSLATED.map((key) => [key, i18next.t(`themeMixer.${key}`)])),
      themes: themes.map((theme) => ({ id: theme.id, label: theme.label })),
      // a theme combination can be undone (PresetService keeps what it replaced)
      undo: this.context.globalState.get<unknown>(PRESET_UNDO_KEY) !== undefined,
    };
  }

  private html(webview: Webview): string {
    const nonce = randomBytes(16).toString('base64');
    const media = (file: string) => webview.asWebviewUri(Uri.file(join(getExtensionPath(), 'media', file))).toString();
    const source = webview.cspSource;
    return `<!DOCTYPE html>
<html lang="${i18next.language || 'en'}">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${source} data:; font-src ${source}; style-src ${source} 'unsafe-inline'; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${media('themeMixer.css')}">
  <title>${i18next.t('themeMixer.title')}</title>
</head>
<body>
  <main id="app"></main>
  <script nonce="${nonce}" src="${media('themeMixer.js')}"></script>
</body>
</html>`;
  }
}

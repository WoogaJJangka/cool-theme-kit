/**
 * Writes `out/jetbrains-icons/` (not in git): the file icon themes the JetBrains plugin (`cool-theme-kit-jetbrains`,
 * `gradlew syncIcons`) takes from Cool Theme Kit besides `dist/`, for the settings it offers as VS Code does
 * (`docs/SAME_SCREEN.md`).
 *
 * - `<style>/` for each icon style (`glass/`, `glossy/`, `tile/`, `flat/`): the theme drawn with that `iconStyle` and the default
 *   settings otherwise, mixed with the other installed themes of `iconThemeLayers` as VS Code does by default (the
 *   names Cool Icons has no icon for get the one of Material Icon Theme). The names point to the same icons in every
 *   style, only the drawing of each icon changes: the plugin takes its mapping from `glass/` and the svg of each style.
 *   `licenses/<theme id>.txt`: the license of each theme mixed in, shipped with its icons.
 * - `no-role-marks/`: the theme with `roleMarks: false` (its json alone), and `role-names.json`, the names with a role.
 *   A file association can change the icon under the mark of a role name (`"*.py": "rust"` makes `main.py` the Rust
 *   icon with the mark of its role) unless the name has an icon of its own: the plugin reads which names have one in
 *   the theme without the marks.
 * - `associations.json`: sample `filesAssociations`, `foldersAssociations` and `languagesAssociations`, and the icon
 *   VS Code shows for sample names with them (the theme generated with them, matched as VS Code matches a file icon
 *   theme). The plugin applies the same settings to its own mapping and is tested against these icons.
 *
 * - `filters.json`: sample icons as VS Code draws them with `folderColor`, `monochrome`, `opacity` and `saturation`, in
 *   each style; the plugin draws the same from the icons of the default settings.
 * - `packs/` and `packs.json`: `activeIconPacks`. Each name some pack changes depends on a few packs; `set-<n>/` are
 *   the themes of every choice of them (json alone), from which the plugin gives a name its icon for any choice of all
 *   packs. `samples` are themes of other choices, to check that; `all-<style>/` and `none-<style>/` are every pack and
 *   no pack in each style, with their icons (those of any choice of packs). See `exportPacks`.
 *
 * - `languages.json`: the language VS Code gives each file name and extension in that profile (the languages its
 *   extensions declare): a file the IDE has no language for gets the icon of the language VS Code gives it.
 * - `vscode-profile.txt`: the VS Code profile the layers were read for (`VSCODE_PROFILE`, empty for the default profile).
 *   A profile has its own extensions and turns some off: Copilot Chat, which declares `.copilotmd` a Markdown file, is
 *   off in the profiles of this computer (`chat.disableAIFeatures`), so VS Code there leaves Material's icon for it in
 *   the theme. The plugin checks it reads the profile it is set to (`vscodeProfile` of its `gradle.properties`).
 *
 * Usage: VSCODE_PROFILE=<profile name> bun run export:jetbrains-icons (before `gradlew syncIcons` in the plugin)
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { IconPack, IconStyle } from 'src/@types/config';
import { PYTHON_FILE } from 'src/helpers/constants';
import { normalizeLayers } from 'src/helpers/themeLayers';
import { normalizeName } from 'src/helpers/utils';
import { getDefaultConfig } from 'src/icons/configUtils';
import { IconThemeGenerator } from 'src/icons/generators/IconThemeGenerator';
import { ROLE_NAMES } from 'src/icons/roles';

import type { AtomConfig } from 'src/@types/config';
import type { LanguageLookup, LayerTheme } from 'src/helpers/themeLayers';
import type { ThemeLayers } from 'src/icons/generators/IconThemeGenerator';

const root = join(__dirname, '..', '..', '..');
const OUTPUT = join(root, 'out', 'jetbrains-icons');
const JSON_FILE = 'a-file-icon-vscode-icon-theme.json';

/** The settings the plugin is tested with: a new extension, an extension and names that have an icon, role names */
const ASSOCIATIONS: Pick<AtomConfig, 'filesAssociations' | 'foldersAssociations' | 'languagesAssociations'> = {
  filesAssociations: {
    '**.bar.baz': 'rust',
    '*.foo': 'TypeScript',
    '*.py': 'rust',
    'Dockerfile.dev': 'docker',
    'README.md': 'json',
    'settings.py': 'yaml',
    'unknown.txt': 'no-such-icon',
  },
  foldersAssociations: {
    Datasets: 'python',
    mystuff: 'docs',
    src: 'tests',
    weird: 'no-such-folder',
  },
  languagesAssociations: {
    jsonc: 'yaml',
    python: 'docker',
  },
};

const FILE_NAMES = [
  'a.py', 'main.py', '__init__.py', 'conftest.py', 'settings.py', 'setup.py', 'manage.py', 'x.foo', 'x.bar.baz',
  'y.baz', 'Dockerfile.dev', 'Dockerfile', 'README.md', 'readme.MD', 'notes.md', 'unknown.txt', 'other.txt', 'app.py',
  '__main__.py', 'settings.ts', 'main.go',
];
const LANGUAGES = ['python', 'jsonc', 'json', 'rust'];
const FOLDER_NAMES = ['src', '.src', '_src', 'datasets', 'Datasets', 'mystuff', '.mystuff', 'weird', 'docs', 'other'];

type Section = Partial<Record<'file' | 'folder' | 'folderExpanded' | 'rootFolder' | 'rootFolderExpanded', string>> & Partial<Record<'fileExtensions' | 'fileNames' | 'folderNames' | 'folderNamesExpanded' | 'languageIds', Record<string, string>>>;
type Theme = Section & { iconDefinitions: Record<string, { iconPath: string }>; light?: Section };

/** The strings of a value of a package.json */
const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);

/**
 * The other icon themes `iconThemeLayers` mixes with this theme by default (Material Icon Theme fills the names Cool
 * Icons has no icon for), as VS Code finds them: the theme in the installed extension, and the languages the installed
 * extensions and VS Code itself declare (`findLayerThemes`, `getLanguageLookup`). Read from this computer's VS Code
 * (`VSCODE_EXTENSIONS` and `VSCODE_BUILTIN_EXTENSIONS` override the folders); none when the theme is not installed.
 */
/** The folder of the user data of VS Code (`settings.json`, the profiles) */
const VSCODE_USER =
  process.env.VSCODE_USER ??
  (process.platform === 'win32'
    ? join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'Code', 'User')
    : (process.platform === 'darwin'
      ? join(homedir(), 'Library', 'Application Support', 'Code', 'User')
      : join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'Code', 'User')));

/** The VS Code profile to read the extensions of: its name in the Profiles editor (`VSCODE_PROFILE`), or the default */
const PROFILE_NAME = process.env.VSCODE_PROFILE?.trim() ?? '';

type Profile = {
  /** The extension folders the profile has installed, or undefined for all of them (the default profile) */
  extensions?: string[];
  /** The ids (`publisher.name`, lower case) of the extensions the profile turns off, built-in ones too */
  disabled: Set<string>;
};

/** The extensions a profile turns off: `extensionsIdentifiers/disabled` of its global state */
const disabledIn = (folder: string): Set<string> => {
  const file = join(folder, 'globalStorage', 'state.vscdb');
  if (!existsSync(file)) return new Set();
  const database = new DatabaseSync(file, { readOnly: true });
  try {
    const row = database.prepare("SELECT value FROM ItemTable WHERE key = 'extensionsIdentifiers/disabled'").get() as { value?: string } | undefined;
    const ids = row?.value ? (JSON.parse(row.value) as Array<{ id?: unknown }>) : [];
    return new Set(ids.map(({ id }) => (typeof id === 'string' ? id.toLowerCase() : '')).filter(Boolean));
  } finally {
    database.close();
  }
};

/**
 * The extensions of the profile `PROFILE_NAME`, as VS Code loads them in its windows: a profile that does not share the
 * extensions of the default one lists its own (`profiles/<folder>/extensions.json`), and each profile turns some off.
 */
const findProfile = (): Profile => {
  if (!PROFILE_NAME) return { disabled: disabledIn(VSCODE_USER) };
  const storage = JSON.parse(readFileSync(join(VSCODE_USER, 'globalStorage', 'storage.json'), 'utf8')) as {
    userDataProfiles?: Array<{ location?: string; name?: string; useDefaultFlags?: Record<string, boolean> }>;
  };
  const profile = storage.userDataProfiles?.find(({ location, name }) => name === PROFILE_NAME || location === PROFILE_NAME);
  if (!profile?.location) {
    const names = (storage.userDataProfiles ?? []).map(({ name }) => name).join(', ');
    throw new Error(`no VS Code profile ${PROFILE_NAME} (VSCODE_PROFILE): the profiles are ${names}`);
  }
  const folder = join(VSCODE_USER, 'profiles', profile.location);
  const disabled = disabledIn(profile.useDefaultFlags?.globalState ? VSCODE_USER : folder);
  if (profile.useDefaultFlags?.extensions) return { disabled };
  const installed = JSON.parse(readFileSync(join(folder, 'extensions.json'), 'utf8')) as Array<{ location?: { fsPath?: string; path?: string } }>;
  const extensions = installed
    .map(({ location }) => location?.fsPath ?? (location?.path ? decodeURIComponent(location.path.replace(/^\/([a-zA-Z]:)/, '$1')) : undefined))
    .filter((path): path is string => path !== undefined);
  return { disabled, extensions };
};

/** The layers of the default settings, and the languages a window of the profile knows (whether or not it has layers) */
const findLayers = (): { layers?: ThemeLayers; languages: LanguageLookup } => {
  const userExtensions = process.env.VSCODE_EXTENSIONS ?? join(homedir(), '.vscode', 'extensions');
  const builtinRoot = join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Microsoft VS Code');
  const builtinExtensions = process.env.VSCODE_BUILTIN_EXTENSIONS ?? [join(builtinRoot, 'resources', 'app', 'extensions'),
    ...(existsSync(builtinRoot) ? readdirSync(builtinRoot).map((folder) => join(builtinRoot, folder, 'resources', 'app', 'extensions')) : [])]
    .find((folder) => existsSync(folder));
  const folders = (parent: string | undefined) => (parent && existsSync(parent) ? readdirSync(parent).map((name) => join(parent, name)) : []);
  const packageOf = (folder: string) => {
    try {
      return JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as {
        contributes?: { iconThemes?: Array<{ id?: string; path?: string }>; languages?: Array<{ extensions?: unknown; filenames?: unknown; id?: unknown }> };
        version?: string;
      };
    } catch {
      return;
    }
  };
  const profile = findProfile();
  const extensionId = (folder: string) => {
    const manifest = packageOf(folder) as { name?: string; publisher?: string } | undefined;
    return `${manifest?.publisher ?? ''}.${manifest?.name ?? ''}`.toLowerCase();
  };
  // what a window of the profile loads: its extensions, without those it turns off
  const extensions = [...folders(builtinExtensions), ...(profile.extensions ?? folders(userExtensions))].filter(
    (folder) => !profile.disabled.has(extensionId(folder)),
  );

  const themes: LayerTheme[] = [];
  for (const { theme: id } of normalizeLayers(getDefaultConfig().iconThemeLayers)) {
    for (const folder of extensions) {
      const manifest = packageOf(folder);
      const theme = manifest?.contributes?.iconThemes?.find((candidate) => candidate.id === id);
      if (!theme?.path || themes.some((found) => found.id === id)) continue;
      themes.push({ extensionPath: folder, id, path: join(folder, theme.path), stamp: `${manifest?.version ?? ''}` });
    }
  }
  const languages: LanguageLookup = { extensions: {}, fileNames: {} };
  for (const folder of extensions) {
    for (const language of packageOf(folder)?.contributes?.languages ?? []) {
      if (typeof language?.id !== 'string') continue;
      for (const name of strings(language.extensions)) languages.extensions[name.replace(/^\./, '').toLowerCase()] = language.id;
      for (const name of strings(language.filenames)) languages.fileNames[name.toLowerCase()] = language.id;
    }
  }
  if (themes.length === 0) {
    console.warn(`no theme of iconThemeLayers installed in ${userExtensions}: the themes are written without layers`);
    return { languages };
  }
  console.log(`layers: ${themes.map((theme) => `${theme.id} ${theme.stamp}`).join(', ')}, VS Code profile ${PROFILE_NAME || '(default)'}`);
  return { languages, layers: { languages, themes } };
};

const { languages: LANGUAGE_LOOKUP, layers: LAYERS } = findLayers();

/** A theme of the settings, written to `out/jetbrains-icons/<name>/`; `layers`: mixed with the other themes as by default */
const generate = async (name: string, config: Partial<AtomConfig>, layers?: ThemeLayers) => {
  const distribution = join(OUTPUT, name);
  await new IconThemeGenerator(config, { dist: distribution, iconGenerator: join(root, 'iconGenerator') }, layers).createJsonTheme();
  return JSON.parse(readFileSync(join(distribution, JSON_FILE), 'utf8')) as Theme;
};

/** `<dir>/<stem>` of an icon, without the hash of the filter settings */
const iconOf = (theme: Theme, id: string | undefined) => {
  if (!id) return null;
  const path = theme.iconDefinitions[id]?.iconPath;
  return path ? path.split('/').slice(-2).join('/').replace(/~-?\d+(?=\.svg$)/, '').replace(/\.svg$/, '') : `missing:${id}`;
};

/** The icon id VS Code gives a file of a section: its name, its extensions from the longest, its language, the default */
const fileId = (theme: Theme, section: Section | undefined, name: string, language?: string) => {
  const pick = (key: 'fileExtensions' | 'fileNames' | 'languageIds', value: string) => section?.[key]?.[value] ?? (section === theme ? undefined : theme[key]?.[value]);
  const lower = normalizeName(name);
  const byName = pick('fileNames', lower);
  if (byName) return byName;
  for (let dot = lower.indexOf('.'); dot !== -1; dot = lower.indexOf('.', dot + 1)) {
    const byExtension = pick('fileExtensions', lower.slice(dot + 1));
    if (byExtension) return byExtension;
  }
  const byLanguage = language === undefined ? undefined : pick('languageIds', language);
  return byLanguage ?? section?.file ?? theme.file;
};

const folderId = (theme: Theme, section: Section | undefined, name: string, expanded: boolean) => {
  const key = expanded ? 'folderNamesExpanded' : 'folderNames';
  const lower = normalizeName(name);
  return section?.[key]?.[lower] ?? theme[key]?.[lower] ?? (expanded ? (section?.folderExpanded ?? theme.folderExpanded) : (section?.folder ?? theme.folder));
};

const both = (theme: Theme, id: (section: Section | undefined) => string | undefined) => ({
  dark: iconOf(theme, id(theme)),
  light: iconOf(theme, id(theme.light)),
});

/**
 * The filters of the icons (`folderColor`, `monochrome`, `opacity`, `saturation`): the icons VS Code draws with each, and
 * with all of them, in each style. The plugin draws the same from the icons of the default settings.
 */
const FILTER_CASES: Array<{ name: string; settings: Partial<AtomConfig> }> = [
  { name: 'folderColor', settings: { folderColor: '#e06c75' } },
  { name: 'monochrome', settings: { monochrome: true, monochromeColor: '#e5c07b' } },
  { name: 'opacity', settings: { opacity: 0.6 } },
  { name: 'saturation', settings: { saturation: 0.4 } },
  { name: 'all', settings: { folderColor: '#61afef', monochrome: true, monochromeColor: '#98c379', opacity: 0.75, saturation: 0.3 } },
];

/** Icons of each kind: a glyph, a logo, a role mark, an icon in the folder color, plain and named folders, dark variants */
const FILTER_ICONS = [
  'files/file', 'files/python', 'files/pycharm-python', 'files/pycharm-python_dark', 'files/role-run-pycharm-python',
  'files/role-run-pycharm-python_dark', 'files/js', 'files/typeScript', 'files/docker', 'files/readme', 'files/readme_dark',
  'files/alexignore', 'files/gitignore', 'folders/folder', 'foldersOpen/folder', 'folders/folder-root', 'folders/src',
  'foldersOpen/src', 'folders/tests', 'folders/claude', 'folders/python',
];

/** `<group>/<name>` -> content of the icons of a generated theme, the hash of the filter settings taken out of the names */
const readIcons = (folder: string, names: string[]) => {
  const icons: Record<string, string> = {};
  for (const group of ['files', 'folders', 'foldersOpen']) {
    for (const file of readdirSync(join(folder, group))) {
      const name = `${group}/${file.replace(/~-?\d+(?=\.svg$)/, '').replace(/\.svg$/, '')}`;
      if (names.includes(name)) icons[name] = readFileSync(join(folder, group, file), 'utf8');
    }
  }
  return icons;
};

const run = async () => {
  rmSync(OUTPUT, { force: true, recursive: true });
  mkdirSync(OUTPUT, { recursive: true });

  // every style, glass too, with the layers: what VS Code shows with the default settings, and the license of each layer
  for (const theme of LAYERS?.themes ?? []) {
    const license = readdirSync(theme.extensionPath).find((file) => /^licen[cs]e(\.(md|txt))?$/i.test(file));
    if (!license) throw new Error(`no license file in ${theme.extensionPath}`);
    mkdirSync(join(OUTPUT, 'licenses'), { recursive: true });
    writeFileSync(join(OUTPUT, 'licenses', `${theme.id}.txt`), readFileSync(join(theme.extensionPath, license)));
  }
  for (const iconStyle of Object.values(IconStyle)) await generate(iconStyle, { iconStyle }, LAYERS);

  // the json is enough: the svgs are those of the default theme
  await generate('no-role-marks', { roleMarks: false });
  for (const group of ['files', 'folders', 'foldersOpen']) rmSync(join(OUTPUT, 'no-role-marks', group), { force: true, recursive: true });
  const roleNames = ROLE_NAMES.flatMap(({ fileNames, role }) => fileNames.map((name) => ({ name: normalizeName(name), role })));
  writeFileSync(join(OUTPUT, 'vscode-profile.txt'), `${PROFILE_NAME}\n`);
  // the language VS Code gives a file name, for the files the IDE knows no language of (`.compute` is HLSL)
  writeFileSync(join(OUTPUT, 'languages.json'), `${JSON.stringify(LANGUAGE_LOOKUP, undefined, 2)}\n`);
  writeFileSync(join(OUTPUT, 'role-names.json'), `${JSON.stringify(roleNames, undefined, 2)}\n`);

  const theme = await generate('associations', ASSOCIATIONS);
  const files = [
    ...FILE_NAMES.map((name) => ({ name, ...both(theme, (section) => fileId(theme, section, name)) })),
    ...LANGUAGES.map((language) => ({ language, name: 'zz-no-such-name', ...both(theme, (section) => fileId(theme, section, 'zz-no-such-name', language)) })),
  ];
  const folders = FOLDER_NAMES.map((name) => ({
    closed: both(theme, (section) => folderId(theme, section, name, false)),
    name,
    open: both(theme, (section) => folderId(theme, section, name, true)),
  }));
  writeFileSync(join(OUTPUT, 'associations.json'), `${JSON.stringify({ files, folders, settings: ASSOCIATIONS }, undefined, 2)}\n`);
  rmSync(join(OUTPUT, 'associations'), { force: true, recursive: true });

  const filters = [];
  for (const iconStyle of Object.values(IconStyle)) {
    for (const { name, settings } of FILTER_CASES) {
      const folder = `filters-${iconStyle}-${name}`;
      await generate(folder, { ...settings, iconStyle });
      filters.push({ icons: readIcons(join(OUTPUT, folder), FILTER_ICONS), name, settings, style: iconStyle });
      rmSync(join(OUTPUT, folder), { force: true, recursive: true });
    }
  }
  writeFileSync(join(OUTPUT, 'filters.json'), `${JSON.stringify(filters, undefined, 2)}\n`);

  await exportPacks();

  console.log(`wrote ${OUTPUT}`);
};

const PACKS = Object.values(IconPack).filter((pack) => pack !== IconPack.None);
const NAME_KINDS = ['fileNames', 'fileExtensions', 'languageIds', 'folderNames', 'folderNamesExpanded'] as const;
const DEFAULT_KINDS = ['file', 'folder', 'folderExpanded', 'rootFolder', 'rootFolderExpanded'] as const;

/**
 * `<kind>\t<name>` -> `<dark icon> <light icon>` of a theme: its names in NFC and lower case, the last one of a name
 * winning as in VS Code, and `default\t<kind>` for its default icons
 */
const namesOf = (theme: Theme) => {
  const names = new Map<string, string>();
  for (const kind of NAME_KINDS) {
    for (const [name, id] of Object.entries(theme[kind] ?? {})) {
      names.set(`${kind}\t${normalizeName(name)}`, `${iconOf(theme, id)} ${iconOf(theme, theme.light?.[kind]?.[name] ?? id)}`);
    }
  }
  for (const kind of DEFAULT_KINDS) {
    names.set(`default\t${kind.toLowerCase()}`, `${iconOf(theme, theme[kind])} ${iconOf(theme, theme.light?.[kind] ?? theme[kind])}`);
  }
  return names;
};

/** The packs in the order of VS Code, as the key of a choice of packs */
const setOf = (packs: Iterable<IconPack>) => PACKS.filter((pack) => [...packs].includes(pack));

/** Whether a `<kind>\t<name>` is the name or extension of a Python file */
const isPython = (key: string) => /^file(Names|Extensions)\t/.test(key) && PYTHON_FILE.test(key.split('\t')[1]);

/** Every subset of a few packs */
const subsets = (packs: IconPack[]): IconPack[][] =>
  packs.reduce<IconPack[][]>((found, pack) => [...found, ...found.map((subset) => [...subset, pack])], [[]]);

/**
 * `activeIconPacks`. The icon of a name depends on the few packs that give it one (`redux` and `ngrx` both give
 * `action.js` its icon: switching either off alone changes nothing) or change the icon others give (`pycharm` gives
 * the Python files of any pack the PyCharm icon). The themes of every choice of those packs give the icon for any
 * choice of all packs: `packs/set-<n>/` (json alone, the packs of each in `packs.json` `sets`). Which packs a name
 * depends on is found from the theme with no pack, with each pack alone, and with the pairs of packs that may meet
 * (they give icons to the same names, or one is `pycharm` and the other gives Python files an icon):
 * `packs.json` `names` gives them for every name some pack changes.
 *
 * `samples`: themes of other choices of packs, to check that (the plugin tests); `all-<style>/` and `none-<style>/`:
 * every pack and no pack in each style, with their icons, which are those of any choice of packs.
 */
const exportPacks = async () => {
  const defaultPacks = getDefaultConfig().activeIconPacks;
  const sets: Array<{ folder: string; packs: IconPack[] }> = [];
  const themes = new Map<string, Map<string, string>>();
  const themeOf = async (packs: IconPack[]) => {
    const key = setOf(packs).join(',');
    const found = themes.get(key);
    if (found) return found;
    const folder = `set-${sets.length}`;
    const names = namesOf(await generate(join('packs', folder), { activeIconPacks: setOf(packs) }, LAYERS));
    for (const group of ['files', 'folders', 'foldersOpen', 'layers']) rmSync(join(OUTPUT, 'packs', folder, group), { force: true, recursive: true });
    sets.push({ folder, packs: setOf(packs) });
    themes.set(key, names);
    return names;
  };

  // the names each pack changes alone
  const none = await themeOf([]);
  const touched = new Map<IconPack, Set<string>>();
  for (const pack of PACKS) {
    const alone = await themeOf([pack]);
    touched.set(pack, new Set([...new Set([...none.keys(), ...alone.keys()])].filter((key) => none.get(key) !== alone.get(key))));
  }

  // the packs of each name: those that change it alone, and those that change it with another pack
  const depends = new Map<string, Set<IconPack>>();
  const dependsOn = (key: string, ...packs: IconPack[]) => {
    const found = depends.get(key) ?? new Set<IconPack>();
    for (const pack of packs) found.add(pack);
    depends.set(key, found);
  };
  for (const [pack, keys] of touched) for (const key of keys) dependsOn(key, pack);
  for (const [index, first] of PACKS.entries()) {
    for (const second of PACKS.slice(index + 1)) {
      const firstKeys = touched.get(first) ?? new Set();
      const secondKeys = touched.get(second) ?? new Set();
      const meet = [...firstKeys].some((key) => secondKeys.has(key))
        || (first === IconPack.PyCharm && [...secondKeys].some((key) => isPython(key)))
        || (second === IconPack.PyCharm && [...firstKeys].some((key) => isPython(key)));
      if (!meet) continue;
      const both = await themeOf([first, second]);
      for (const key of new Set([...none.keys(), ...both.keys()])) {
        // what the two give when only the packs that change the name alone count
        const alone = firstKeys.has(key) ? themes.get(first) : (secondKeys.has(key) ? themes.get(second) : none);
        if (!(firstKeys.has(key) && secondKeys.has(key)) && both.get(key) !== alone?.get(key)) dependsOn(key, first, second);
      }
    }
  }

  // every choice of the packs of each name
  for (const packs of new Set([...depends.values()].map((found) => setOf(found).join(',')))) {
    for (const subset of subsets(packs.split(',') as IconPack[])) await themeOf(subset);
  }

  // other choices to check against: the default ones, and some made up by a fixed sequence
  let seed = 7;
  const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
  const samples: Array<{ folder: string; packs: IconPack[] }> = [];
  for (const choice of [defaultPacks, ...Array.from({ length: 8 }, () => PACKS.filter(() => random() < 0.5))]) {
    await themeOf(choice);
    const set = sets.find((found) => found.packs.join(',') === setOf(choice).join(','));
    if (set) samples.push(set);
  }

  for (const iconStyle of Object.values(IconStyle)) {
    await generate(join('packs', `all-${iconStyle}`), { activeIconPacks: PACKS, iconStyle }, LAYERS);
    await generate(join('packs', `none-${iconStyle}`), { activeIconPacks: [], iconStyle }, LAYERS);
  }
  const names = Object.fromEntries([...depends].sort(([a], [b]) => a.localeCompare(b)).map(([key, packs]) => [key, setOf(packs)]));
  writeFileSync(join(OUTPUT, 'packs.json'), `${JSON.stringify({ default: defaultPacks, names, packs: PACKS, samples, sets }, undefined, 2)}\n`);
  console.log(`packs: ${depends.size} names depend on ${sets.length} choices of packs`);
};

// ts-node runs it as CommonJS, without top-level await
// eslint-disable-next-line unicorn/prefer-top-level-await
run().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});

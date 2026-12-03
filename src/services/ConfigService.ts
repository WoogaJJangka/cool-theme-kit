import i18next from 'i18next';
import { EXTENSION_KEY, ICON_THEME_ID, ICON_THEME_KEY } from 'src/helpers/constants';
import { ArrowTheme, FolderTheme, ICON_SETTING_KEYS, IconStyle } from 'src/@types/config';
import { booleanValue, numberInRange, oneOf, recordValue, stringList, stringValue } from 'src/helpers/settingValues';
import { isDeepEqual } from 'src/helpers/utils';
import { isOwnIconTheme } from 'src/helpers/vscodeUtils';
import { getDefaultConfig } from 'src/icons/configUtils';
import { DEFAULT_ACCENT, normalizeAccent, normalizeAccentTargets } from 'src/themes/accent';
import { logger } from 'src/services/LoggingService';
import { notificationsService } from 'src/services/NotificationsService';
import { ConfigurationTarget, window, workspace } from 'vscode';

import type { ProductConfiguration } from 'src/models/ProductConfiguration';
import type { WorkspaceConfiguration } from 'vscode';
import type { IconConfiguration } from 'src/models/IconConfiguration';
import type { AtomConfig, IconPack, IconSettings, IconThemeLayer } from 'src/@types/config';
import type { IconAssociations } from 'src/@types/associations';
import type { AccentTarget } from 'src/themes/accent';
import type { ColorThemeLayer } from 'src/themes/colorLayers';
import type { ProductIconLayer } from 'src/productIcons/productIconLayers';

/** Theme files generated before associations were stored have no value for them */
const EMPTY_DEFAULTS: Partial<IconSettings> = {
  filesAssociations: {},
  foldersAssociations: {},
  hideFileIcons: false,
  // the icons were flat before the glass style
  iconStyle: IconStyle.Flat,
  iconThemeByName: {},
  iconThemeLayers: [],
  languagesAssociations: {},
  monochrome: false,
  monochromeColor: getDefaultConfig().monochromeColor,
  // no file had a mark before the setting
  roleMarks: false,
};

export class ConfigService implements AtomConfig {
  // region ------------------------ Atom Config -----------------------
  get showFontMessage(): boolean {
    return booleanValue(this.getConfigValue<unknown>('showFontMessage'), getDefaultConfig().showFontMessage);
  }

  set showFontMessage(v: boolean) {
    this.setConfigValue('showFontMessage', v, ConfigurationTarget.Global);
  }

  get showReloadMessage(): boolean {
    return booleanValue(this.getConfigValue<unknown>('showReloadMessage'), getDefaultConfig().showReloadMessage);
  }

  set showReloadMessage(v: boolean) {
    this.setConfigValue('showReloadMessage', v, ConfigurationTarget.Global);
  }

  get showUpdateMessage(): boolean {
    return booleanValue(this.getConfigValue<unknown>('showUpdateMessage'), getDefaultConfig().showUpdateMessage);
  }

  set showUpdateMessage(v: boolean) {
    this.setConfigValue('showUpdateMessage', v, ConfigurationTarget.Global);
  }

  get showWelcomeMessage(): boolean {
    return booleanValue(this.getConfigValue<unknown>('showWelcomeMessage'), getDefaultConfig().showWelcomeMessage);
  }

  set showWelcomeMessage(v: boolean) {
    this.setConfigValue('showWelcomeMessage', v, ConfigurationTarget.Global);
  }

  get arrowTheme(): ArrowTheme {
    return oneOf(this.getConfigValue<unknown>('arrowTheme'), Object.values(ArrowTheme), getDefaultConfig().arrowTheme);
  }

  set arrowTheme(v: ArrowTheme) {
    this.setConfigValue('arrowTheme', v, ConfigurationTarget.Workspace);
  }

  get folderTheme(): FolderTheme {
    return oneOf(this.getConfigValue<unknown>('folderTheme'), Object.values(FolderTheme), getDefaultConfig().folderTheme);
  }

  set folderTheme(v: FolderTheme) {
    this.setConfigValue('folderTheme', v, ConfigurationTarget.Workspace);
  }

  get opacity(): number {
    return numberInRange(this.getConfigValue<unknown>('opacity'), getDefaultConfig().opacity, 0, 1);
  }

  set opacity(v: number) {
    this.setConfigValue('opacity', v, ConfigurationTarget.Workspace);
  }

  get saturation(): number {
    return numberInRange(this.getConfigValue<unknown>('saturation'), getDefaultConfig().saturation, 0, 1);
  }

  set saturation(v: number) {
    this.setConfigValue('saturation', v, ConfigurationTarget.Workspace);
  }

  get activeIconPacks(): IconPack[] {
    return stringList<IconPack>(this.getConfigValue<unknown>('activeIconPacks'), getDefaultConfig().activeIconPacks);
  }

  set activeIconPacks(v: IconPack[]) {
    this.setConfigValue('activeIconPacks', v, ConfigurationTarget.Workspace);
  }

  get iconThemeLayers(): IconThemeLayer[] {
    const value = this.getConfigValue<IconThemeLayer[]>('iconThemeLayers');
    return Array.isArray(value) ? value : getDefaultConfig().iconThemeLayers;
  }

  set iconThemeLayers(v: IconThemeLayer[]) {
    this.setConfigValue('iconThemeLayers', v, ConfigurationTarget.Global);
  }

  get accentColor(): string | undefined {
    return this.getConfigValue<string>('accentColor');
  }

  set accentColor(v: string | undefined) {
    this.setConfigValue('accentColor', v, ConfigurationTarget.Global);
  }

  get accentTargets(): AccentTarget[] {
    return normalizeAccentTargets(this.getConfigValue<unknown>('accentTargets'));
  }

  set accentTargets(v: AccentTarget[]) {
    this.setConfigValue('accentTargets', v, ConfigurationTarget.Global);
  }

  /**
   * The color of the folder icons: the accent (the Islands blue without one) when `accentTargets` has `folders`, else
   * `folderColor`. The icon settings carry it as their `folderColor`, so the icons are generated again, with a new
   * hash, when the accent or the targets change.
   */
  get effectiveFolderColor(): string {
    if (!this.accentTargets.includes('folders')) return this.folderColor;
    return normalizeAccent(this.accentColor) ?? DEFAULT_ACCENT;
  }

  get colorThemeLayers(): ColorThemeLayer[] {
    const value = this.getConfigValue<ColorThemeLayer[]>('colorThemeLayers');
    return Array.isArray(value) ? value : getDefaultConfig().colorThemeLayers;
  }

  set colorThemeLayers(v: ColorThemeLayer[]) {
    this.setConfigValue('colorThemeLayers', v, ConfigurationTarget.Global);
  }

  get colorThemeByKey(): Record<string, string> | undefined {
    return recordValue<string>(this.getConfigValue<unknown>('colorThemeByKey'));
  }

  set colorThemeByKey(v) {
    this.setConfigValue('colorThemeByKey', v, ConfigurationTarget.Global);
  }

  get productIconThemeLayers(): ProductIconLayer[] {
    const value = this.getConfigValue<ProductIconLayer[]>('productIconThemeLayers');
    return Array.isArray(value) ? value : getDefaultConfig().productIconThemeLayers;
  }

  set productIconThemeLayers(v: ProductIconLayer[]) {
    this.setConfigValue('productIconThemeLayers', v, ConfigurationTarget.Global);
  }

  get productIconByName(): Record<string, string> | undefined {
    return recordValue<string>(this.getConfigValue<unknown>('productIconByName'));
  }

  set productIconByName(v) {
    this.setConfigValue('productIconByName', v, ConfigurationTarget.Global);
  }

  get iconThemeByName(): Record<string, string> | undefined {
    return recordValue<string>(this.getConfigValue<unknown>('iconThemeByName'));
  }

  set iconThemeByName(v) {
    this.setConfigValue('iconThemeByName', v, ConfigurationTarget.Workspace);
  }

  get foldersAssociations(): IconAssociations | undefined {
    return recordValue<string>(this.getConfigValue<unknown>('foldersAssociations'));
  }

  set foldersAssociations(v) {
    this.setConfigValue('foldersAssociations', v, ConfigurationTarget.Workspace);
  }

  get languagesAssociations(): IconAssociations | undefined {
    return recordValue<string>(this.getConfigValue<unknown>('languagesAssociations'));
  }

  set languagesAssociations(v) {
    this.setConfigValue('languagesAssociations', v, ConfigurationTarget.Workspace);
  }

  get filesAssociations(): IconAssociations | undefined {
    return recordValue<string>(this.getConfigValue<unknown>('filesAssociations'));
  }

  set filesAssociations(v) {
    this.setConfigValue('filesAssociations', v, ConfigurationTarget.Workspace);
  }

  get folderColor(): string {
    return stringValue(this.getConfigValue<unknown>('folderColor'), getDefaultConfig().folderColor);
  }

  set folderColor(v: string) {
    this.setConfigValue('folderColor', v, ConfigurationTarget.Workspace);
  }

  get hideFileIcons(): boolean {
    return booleanValue(this.getConfigValue<unknown>('hideFileIcons'), getDefaultConfig().hideFileIcons);
  }

  set hideFileIcons(v: boolean) {
    this.setConfigValue('hideFileIcons', v, ConfigurationTarget.Workspace);
  }

  get iconStyle(): IconStyle {
    return oneOf(this.getConfigValue<unknown>('iconStyle'), Object.values(IconStyle), getDefaultConfig().iconStyle);
  }

  set iconStyle(v: IconStyle) {
    this.setConfigValue('iconStyle', v, ConfigurationTarget.Workspace);
  }

  get monochrome(): boolean {
    return booleanValue(this.getConfigValue<unknown>('monochrome'), getDefaultConfig().monochrome);
  }

  set monochrome(v: boolean) {
    this.setConfigValue('monochrome', v, ConfigurationTarget.Workspace);
  }

  get monochromeColor(): string {
    return stringValue(this.getConfigValue<unknown>('monochromeColor'), getDefaultConfig().monochromeColor);
  }

  set monochromeColor(v: string) {
    this.setConfigValue('monochromeColor', v, ConfigurationTarget.Workspace);
  }

  get roleMarks(): boolean {
    return booleanValue(this.getConfigValue<unknown>('roleMarks'), getDefaultConfig().roleMarks);
  }

  set roleMarks(v: boolean) {
    this.setConfigValue('roleMarks', v, ConfigurationTarget.Workspace);
  }

  // endregion

  // region --------------------- Icon Theme Config ----------------------
  get iconTheme(): string {
    return this.getConfig().get<string>(ICON_THEME_KEY) ?? '';
  }

  set iconTheme(v: string) {
    this.getConfig().update(ICON_THEME_KEY, v, ConfigurationTarget.Global);

    // local workspace
    if (this.getConfig().inspect(ICON_THEME_KEY)?.workspaceValue) {
      this.getConfig().update(ICON_THEME_KEY, v, ConfigurationTarget.Workspace);
    }

    notificationsService.showMessage(i18next.t('activated'));
  }

  // endregion

  /**
   * Checks if the plugin is already activated, globally or not
   * @returns {boolean}
   * @private
   */
  public isAlreadyActivated(): boolean {
    return this.isActivated();
  }

  /**
   * Activate the plugin icons by settings the icon workbench
   */
  public activateIcons(): void {
    this.iconTheme = ICON_THEME_ID;
  }

  /**
   * The value the settings give to a key of the configuration, undefined when none does: the getters then use the
   * defaults of this extension (configUtils), not the default VS Code registered. With the original Atom Material Icons
   * installed, VS Code registers its schema of the same keys first and keeps its defaults (`activeIconPacks`).
   */
  public getConfigValue<T>(key: keyof AtomConfig): T | undefined {
    const config = this.getPluginConfig();
    const inspected = config.inspect<T>(key);
    if (!inspected) return config.get<T>(key);
    return inspected.workspaceFolderValue ?? inspected.workspaceValue ?? inspected.globalValue;
  }

  /**
   * Set a value from the configuration
   * @param {keyof AtomConfig} key the key to set
   * @param value the value to set
   * @param scope a scope, that can be either global, workspace or folder based
   * @private
   */
  public setConfigValue(
    key: keyof AtomConfig,
    value: unknown,
    scope: ConfigurationTarget = ConfigurationTarget.WorkspaceFolder,
  ): void {
    // Without an opened folder there is no workspace settings file: writing there rejects
    // and the command silently does nothing (#73). Fall back to the user settings.
    const target = scope !== ConfigurationTarget.Global && !workspace.workspaceFolders?.length
      ? ConfigurationTarget.Global
      : scope;

    this.getPluginConfig().update(key, value, target).then(undefined, (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`Failed to update ${key}: ${message}`);
      window.showErrorMessage(`Cool Theme Kit: ${message}`);
    });
  }

  /**
   * Set a value in the settings that already define it: the workspace settings when they do, else the user settings,
   * else the given scope. Writing another scope would leave the existing value shadowing the new one.
   */
  public setConfigValueWhereDefined(key: keyof AtomConfig, value: unknown, scope: ConfigurationTarget) {
    const inspected = this.getPluginConfig().inspect(key);
    let target = scope;
    if (inspected?.workspaceValue !== undefined) target = ConfigurationTarget.Workspace;
    else if (inspected?.globalValue !== undefined) target = ConfigurationTarget.Global;
    this.setConfigValue(key, value, target);
  }

  /**
   * Snapshot of every setting that affects the file icon theme.
   * The full snapshot (not only the changed keys) must be given to the generator,
   * otherwise unchanged settings fall back to their defaults.
   */
  public getIconSettings(): IconSettings {
    return {
      activeIconPacks: [...this.activeIconPacks],
      filesAssociations: this.filesAssociations ?? {},
      folderColor: this.effectiveFolderColor,
      folderTheme: this.folderTheme,
      foldersAssociations: this.foldersAssociations ?? {},
      hideFileIcons: this.hideFileIcons,
      iconStyle: this.iconStyle,
      iconThemeByName: this.iconThemeByName ?? {},
      iconThemeLayers: this.iconThemeLayers,
      languagesAssociations: this.languagesAssociations ?? {},
      monochrome: this.monochrome,
      monochromeColor: this.monochromeColor,
      opacity: this.opacity,
      roleMarks: this.roleMarks,
      saturation: this.saturation,
    };
  }

  /**
   * Returns the icon settings if they differ from the ones the current theme file was generated with,
   * or undefined when the theme is up to date.
   */
  public getIconConfigChanges(config: Pick<IconConfiguration, 'atomConfig'>): IconSettings | undefined {
    const current = this.getIconSettings();
    const previous = config.atomConfig ?? {};

    const changed = ICON_SETTING_KEYS.some((key) => !isDeepEqual(current[key], previous[key] ?? EMPTY_DEFAULTS[key]));
    return changed ? current : undefined;
  }

  public getProductConfigChanges(config: Pick<ProductConfiguration, 'atomConfig'>) {
    const changes: Partial<AtomConfig> = {};

    if (this.arrowTheme !== config.atomConfig?.arrowTheme) {
      changes.arrowTheme = this.arrowTheme;
    }

    return changes;
  }

  public resetConfig() {
    const defaultConfig = getDefaultConfig();
    this.accentColor = undefined;
    this.accentTargets = defaultConfig.accentTargets;
    this.activeIconPacks = defaultConfig.activeIconPacks;
    this.arrowTheme = defaultConfig.arrowTheme;
    this.colorThemeLayers = defaultConfig.colorThemeLayers;
    this.colorThemeByKey = undefined;
    this.folderColor = defaultConfig.folderColor;
    this.folderTheme = defaultConfig.folderTheme;
    this.hideFileIcons = defaultConfig.hideFileIcons;
    this.iconStyle = defaultConfig.iconStyle;
    this.iconThemeLayers = defaultConfig.iconThemeLayers;
    this.monochrome = defaultConfig.monochrome;
    this.monochromeColor = defaultConfig.monochromeColor;
    this.opacity = defaultConfig.opacity;
    this.productIconThemeLayers = defaultConfig.productIconThemeLayers;
    this.productIconByName = undefined;
    this.roleMarks = defaultConfig.roleMarks;
    this.saturation = defaultConfig.saturation;
    this.showFontMessage = defaultConfig.showFontMessage;
    this.showReloadMessage = defaultConfig.showReloadMessage;
    // off by default: the update notice only shows for those who turn it on
    this.showUpdateMessage = defaultConfig.showUpdateMessage;
    this.showWelcomeMessage = defaultConfig.showWelcomeMessage;

    this.filesAssociations = undefined;
    this.foldersAssociations = undefined;
    this.iconThemeByName = undefined;
    this.languagesAssociations = undefined;
  }

  /**
   * Checks if the file icon theme VS Code shows is this one (not the original Atom Material Icons, which has the
   * earlier id of this theme)
   * @returns {boolean}
   * @private
   */
  private isActivated(): boolean {
    return isOwnIconTheme(this.iconTheme);
  }

  /**
   * Return the plugin configuration
   * @returns {WorkspaceConfiguration} the configuration section
   * @private
   */
  private getPluginConfig(): WorkspaceConfiguration {
    return this.getConfig(EXTENSION_KEY);
  }

  /**
   * Return a configuration section
   * @param {string} section the configuration section
   * @returns {WorkspaceConfiguration}
   */
  private getConfig(section?: string): WorkspaceConfiguration {
    return workspace.getConfiguration(section);
  }
}

export const configService = new ConfigService();

import { RELATIVE_DIST_FILES_FOLDER_PATH } from 'src/helpers/constants';
import { getFileConfigHash } from 'src/icons/configUtils';

import type { IconConfiguration } from 'src/models/IconConfiguration';
import type { AtomConfig } from 'src/@types/config';

export abstract class AbstractJsonGenerator {
  /** Bundled file icon names by their lower case name */
  private fileIconNames = new Map<string, string>();
  /** Bundled folder icon names (all lower case) */
  private folderIconNames = new Set<string>();

  protected constructor(protected readonly atomConfig: AtomConfig, protected readonly iconConfig: IconConfiguration) {}

  /** Names (without `.svg`) of the bundled file icons, used to resolve the icon names typed in the settings */
  public setFileIconNames(names: Iterable<string>) {
    this.fileIconNames = new Map([...names].map((name) => [name.toLowerCase(), name]));
  }

  /** Names (without `.svg`) of the bundled folder icons, to tell a name typed in the settings from a typo */
  public setFolderIconNames(names: Iterable<string>) {
    this.folderIconNames = new Set([...names].map((name) => name.toLowerCase()));
  }

  /**
   * The real name of a bundled file icon typed in any case (`githubactions` -> `githubActions`).
   * Svg names are case-sensitive on Linux, so a lower-cased name would point to a missing file there.
   */
  protected resolveFileIconName(value: string): string {
    return this.fileIconNames.get(value.toLowerCase()) ?? value.toLowerCase();
  }

  /** Whether a file icon is one of the bundled ones (with its `_dark` when it has one), not an svg of the user */
  protected isBundledFileIcon(name: string): boolean {
    return this.fileIconNames.has(name.toLowerCase());
  }

  /**
   * Whether an icon name typed in the settings can be used: a name no bundled icon has (a typo) would point the theme
   * to a missing file, and VS Code would show no icon at all instead of the one the name had before. Without the list
   * of the bundled icons (a generator used on its own) every name is taken as it is.
   */
  protected isKnownFileIcon(name: string): boolean {
    return this.fileIconNames.size === 0 || this.isBundledFileIcon(name);
  }

  /** The same for a folder icon name */
  protected isKnownFolderIcon(name: string): boolean {
    return this.folderIconNames.size === 0 || this.folderIconNames.has(name.toLowerCase());
  }

  /**
   * Define the icon `<name><suffix>` from the processed svg of the files folder
   * (the hash changes when color, opacity, saturation or monochrome are customized)
   */
  protected addFileIconDefinition(name: string, suffix = ''): void {
    if (!this.iconConfig.iconDefinitions) return;

    this.iconConfig.iconDefinitions[`${name}${suffix}`] = {
      iconPath: `${RELATIVE_DIST_FILES_FOLDER_PATH}/${name}${suffix}${getFileConfigHash(this.atomConfig)}.svg`,
    };
  }
}

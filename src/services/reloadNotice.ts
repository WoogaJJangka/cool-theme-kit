import i18next from 'i18next';
import { configService } from 'src/services/ConfigService';
import { commands, window } from 'vscode';

/** The themes VS Code reads again only on a reload of the window */
type ReloadKind = 'colors' | 'product';

/** A reload notice is open: one at a time while the settings are being edited */
let asking = false;

/**
 * The themes rewritten while selected since this window was loaded. The notice hides itself in the notification center
 * after a while, so the theme mixer shows its own button as long as one is waiting.
 */
const waiting = new Set<ReloadKind>();

/** Whether a theme of this kind was rewritten while selected, and the window not reloaded since */
const isReloadWaiting = (kind: ReloadKind): boolean => waiting.has(kind);

const reloadWindow = () => commands.executeCommand('workbench.action.reloadWindow');

/**
 * Offer to reload the window, which VS Code needs to read a color or product icon theme again
 * (`showReloadMessage` turns the notice off; the theme mixer still shows its button)
 */
const offerReload = (message: string, kind: ReloadKind): void => {
  waiting.add(kind);
  if (asking || !configService.showReloadMessage) return;
  asking = true;
  const reload = { title: i18next.t('colors.reloadWindow') };
  window.showInformationMessage(message, reload).then((action) => {
    asking = false;
    if (action === reload) reloadWindow();
  });
};

export { isReloadWaiting, offerReload, reloadWindow };
export type { ReloadKind };

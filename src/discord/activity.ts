import type { DiscordSDK } from '@discord/embedded-app-sdk';
import { IN_DISCORD, isExternalLink } from './launch';

/**
 * Connects to the Discord client when running as an Activity. Does nothing (and
 * never downloads the SDK) on the normal website. The editor does not depend on
 * the connection, so a failure here is logged and the app carries on.
 */
export async function startDiscordActivity(): Promise<void> {
  if (!IN_DISCORD) return;

  const clientId = import.meta.env.VITE_DISCORD_CLIENT_ID?.trim();
  if (!clientId) {
    console.error('Rhymer’s Notepad: VITE_DISCORD_CLIENT_ID is not set, so Discord cannot connect.');
    return;
  }

  try {
    const { DiscordSDK } = await import('@discord/embedded-app-sdk');
    // By default the SDK forwards every console message to Discord. Keep ours local.
    const sdk = new DiscordSDK(clientId, { disableConsoleLogOverride: true });
    await sdk.ready();
    openLinksThroughDiscord(sdk);
  } catch (err) {
    console.error('Rhymer’s Notepad: could not connect to Discord', err);
  }
}

/** The sandbox blocks new tabs, so Discord has to open outside links for us. */
function openLinksThroughDiscord(sdk: DiscordSDK): void {
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    const link = event.target.closest('a');
    if (!link || !isExternalLink(link.href, window.location.origin)) return;
    event.preventDefault();
    sdk.commands.openExternalLink({ url: link.href }).catch((err) => {
      console.warn('Rhymer’s Notepad: Discord did not open the link', err);
    });
  });
}

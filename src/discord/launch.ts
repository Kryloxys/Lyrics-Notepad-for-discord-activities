/**
 * Discord opens an Activity in an iframe and adds these query parameters. The
 * Embedded App SDK throws without them, so they double as our "are we inside
 * Discord?" check. Outside Discord the app is an ordinary website.
 */
export function isDiscordLaunch(search: string): boolean {
  const params = new URLSearchParams(search);
  return ['frame_id', 'instance_id', 'platform'].every((key) => Boolean(params.get(key)));
}

/** Read once at startup, before anything can rewrite the address. */
export const IN_DISCORD = isDiscordLaunch(globalThis.location?.search ?? '');

/** Whether a link leaves the app and so has to be opened by the Discord client. */
export function isExternalLink(href: string, appOrigin: string): boolean {
  try {
    const url = new URL(href);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.origin !== appOrigin;
  } catch {
    return false;
  }
}

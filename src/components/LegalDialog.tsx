import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { IN_DISCORD } from '../discord/launch';
import notices from '../legal/third-party-notices.txt?raw';
import {
  CONTACT_URL,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_PAGES,
  SOURCE_URL,
  getTipUrl,
  type LegalPage,
} from '../legal/config';

interface LegalDialogProps {
  page: LegalPage | null;
  onChangePage: (page: LegalPage) => void;
  onClose: () => void;
}

function H({ children }: { children: ReactNode }) {
  return (
    <h3 className="mt-5 mb-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
      {children}
    </h3>
  );
}

function P({ children }: { children: ReactNode }) {
  return <p className="mb-2 leading-relaxed">{children}</p>;
}

function UL({ children }: { children: ReactNode }) {
  return <ul className="mb-2 ml-4 list-disc space-y-1 leading-relaxed">{children}</ul>;
}

function A({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-amber-700 dark:text-amber-400 underline underline-offset-2"
    >
      {children}
    </a>
  );
}

function Privacy() {
  return (
    <>
      <P>
        Rhymer’s Notepad is a lyric-writing tool that runs in your browser. This policy
        explains what happens to your data. Effective {LEGAL_EFFECTIVE_DATE}.
      </P>

      <H>The short version</H>
      <UL>
        <li>There are no accounts, no analytics, no advertising and no tracking cookies.</li>
        <li>
          Your lyrics stay on your device unless you turn on Drive sync or join a
          shared pad.
        </li>
        <li>
          If you join a shared pad in Discord, what is written there is passed to the
          other people on it. Rhymer’s Notepad does not store it.
        </li>
        <li>
          If you turn on Google Drive sync, your saved writings are stored in
          your own Google Drive, not on our servers.
        </li>
      </UL>

      <H>What is stored on your device</H>
      <P>
        Rhymer’s Notepad keeps your current lyrics, saved writings, highlights, theme and
        sync settings in your browser’s local storage, and keeps the app files
        and the rhyme dictionary in the browser’s cache so it works offline. This
        stays on your device until you clear your browser data. Beat files you
        import for BPM and key detection are analysed in your browser and are
        never uploaded.
      </P>

      <H>Shared pad in Discord (optional)</H>
      <P>
        If you choose “Join shared pad”, the lyrics on that pad, your cursor position
        and the guest name you use are sent through Discord and our relay provider,{' '}
        <A href="https://supabase.com/privacy">Supabase</A>, to the other people on it.
        They are not written to a Rhymer’s Notepad database, and the pad is gone once
        everyone leaves, except for copies people save. Anyone in the Activity can
        join, and so could someone who has its session ID, so do not use it for
        secrets. The lyrics on your own pad are not sent.
      </P>

      <H>Google Drive sync (optional)</H>
      <P>
        If you choose “Connect Google Drive”, Rhymer’s Notepad asks Google for access to
        the <strong>app data folder</strong> only (the{' '}
        <code>drive.appdata</code> scope). That is a hidden area of your Drive
        that only Rhymer’s Notepad can use; Rhymer’s Notepad cannot see or change your other Drive
        files.
      </P>
      <UL>
        <li>
          Your saved writings are copied to one file, <code>cadence-library.json</code>,
          in that folder, and read back on your other devices. Data goes
          directly between your browser and Google; it does not pass through any
          Rhymer’s Notepad server.
        </li>
        <li>
          Google’s access token is kept only for the current browser session
          (about an hour) and is not saved to local storage.
        </li>
        <li>
          Deleted writings leave behind only an anonymous id and a timestamp, so
          the deletion can reach your other devices.
        </li>
        <li>
          “Disconnect” stops syncing and revokes the token. The file stays in
          your Drive until you remove it: in your Google Account, open
          Security → Third-party apps with account access → Rhymer’s Notepad → Delete
          hidden app data.
        </li>
      </UL>
      <P>
        Rhymer’s Notepad’s use of information received from Google APIs adheres to the{' '}
        <A href="https://developers.google.com/terms/api-services-user-data-policy">
          Google API Services User Data Policy
        </A>
        , including the Limited Use requirements. Data from Google is used only
        to provide sync, is never sold, never used for advertising, and never
        read by people.
      </P>

      <H>Third parties that can see your connection</H>
      <UL>
        <li>
          <strong>Discord.</strong> If you open Rhymer’s Notepad as a Discord Activity,
          it loads through Discord’s servers, and Discord knows you are using it
          (see <A href="https://discord.com/privacy">Discord’s privacy policy</A>).
          Rhymer’s Notepad does not ask Discord for your profile or messages. Lyrics
          pass through Discord only if you join a shared pad. Google Drive sync is
          off inside Discord.
        </li>
        <li>
          <strong>Google sign-in script.</strong> Where Drive sync is enabled,
          Google’s sign-in library is loaded from accounts.google.com when the
          app opens, even if you never connect. This does not happen inside Discord.
        </li>
        <li>
          <strong>Cloudflare</strong> hosts the app and, like any web host,
          may log requests such as your IP address (see{' '}
          <A href="https://www.cloudflare.com/privacypolicy/">Cloudflare’s privacy policy</A>
          ).
        </li>
        <li>
          <strong>Supabase</strong> relays the shared pad while you are on it, and is not
          contacted otherwise.
        </li>
        <li>
          <strong>Tip jar.</strong> If you choose to leave a tip, you go to an
          external payment page that has its own privacy policy. Rhymer’s Notepad does not
          see your payment details.
        </li>
      </UL>

      <H>Your choices</H>
      <P>
        You can export or delete any saved writing, clear all Rhymer’s Notepad data by
        clearing your browser’s site data, disconnect Drive sync at any time, and
        remove the Drive file as described above.
      </P>

      <H>Children</H>
      <P>Rhymer’s Notepad is not directed at children under 13 and does not knowingly collect their data.</P>

      <H>Changes and contact</H>
      <P>
        If this policy changes, the date above will change. Questions or
        requests: <A href={CONTACT_URL}>open an issue on GitHub</A>. The source
        code is public at <A href={SOURCE_URL}>github.com/Kryloxys/Lyrics-Notepad-for-discord-activities</A>{' '}
        so you can check these statements.
      </P>
    </>
  );
}

function Terms() {
  const tipUrl = getTipUrl();
  return (
    <>
      <P>
        These terms apply to your use of Rhymer’s Notepad, a free lyric-writing web app.
        By using it you agree to them. Effective {LEGAL_EFFECTIVE_DATE}.
      </P>

      <H>Your writing is yours</H>
      <P>
        You own everything you write. Rhymer’s Notepad claims no rights to your lyrics,
        highlights or files, and does not use them for anything other than
        showing them back to you (and syncing them to your own Google Drive if
        you turn that on).
      </P>

      <H>Use it responsibly</H>
      <P>
        Don’t use Rhymer’s Notepad to break the law, to attack or overload the service, or
        to try to access other people’s data. You are responsible for any Google
        account you connect.
      </P>

      <H>Back up what matters</H>
      <P>
        Your writings live in your browser and, if enabled, your Google Drive.
        Clearing browser data, switching browsers or a sync problem can lose
        them. Use the export buttons to keep your own copies of anything
        important. Rhyme results come from a dictionary and estimates and may be
        wrong; they are a writing aid, not an authority.
      </P>

      <H>No warranty</H>
      <P>
        Rhymer’s Notepad is provided “as is” and “as available”, without warranties of any
        kind, including fitness for a particular purpose and uninterrupted or
        error-free operation. It may change or stop at any time.
      </P>

      <H>Limit of liability</H>
      <P>
        To the fullest extent permitted by law, the people who make Rhymer’s Notepad are
        not liable for lost data, lost profits or any indirect or consequential
        damages arising from your use of it. Nothing here limits rights you have
        under law that cannot be waived.
      </P>

      <H>Tips</H>
      <P>
        {tipUrl ? 'Tips' : 'If a tip jar is offered, tips'} are voluntary gifts to
        support development. They don’t buy features, support or any promise of
        future updates, and are handled by the payment provider under its own
        terms.
      </P>

      <H>Open source and third-party software</H>
      <P>
        Rhymer’s Notepad’s source is public at <A href={SOURCE_URL}>GitHub</A>. It includes
        third-party software and data under their own licences; see the Licences
        tab.
      </P>

      <H>Changes and contact</H>
      <P>
        We may update these terms; continuing to use Rhymer’s Notepad means you accept the
        updated version. Questions: <A href={CONTACT_URL}>open an issue on GitHub</A>.
      </P>
    </>
  );
}

function Licences() {
  return (
    <>
      <P>
        Rhymer’s Notepad’s rhyme detection is built on the{' '}
        <A href="https://github.com/cmusphinx/cmudict">
          Carnegie Mellon University Pronouncing Dictionary
        </A>
        . It is free to use, including commercially, provided its copyright
        notice and disclaimer are kept with it. They are reproduced below,
        together with the notices for the other software Rhymer’s Notepad includes.
        {!IN_DISCORD && (
          <>
            {' '}
            The same text is available as{' '}
            <a
              className="text-amber-700 dark:text-amber-400 underline underline-offset-2"
              href={`${import.meta.env.BASE_URL}third-party-notices.txt`}
              target="_blank"
              rel="noopener noreferrer"
            >
              third-party-notices.txt
            </a>
            .
          </>
        )}
      </P>
      <pre
        className="mt-3 p-3 rounded-lg bg-slate-100 dark:bg-[#0B0D11] border border-slate-200 dark:border-[#1E2430] text-[11px] leading-relaxed whitespace-pre-wrap break-words font-mono text-slate-700 dark:text-slate-300"
        data-testid="third-party-notices"
      >
        {notices}
      </pre>
    </>
  );
}

export function LegalDialog({ page, onChangePage, onClose }: LegalDialogProps) {
  useEffect(() => {
    if (!page) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [page, onClose]);

  if (!page) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Legal"
        className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-xl bg-white dark:bg-[#12151C] border border-slate-200 dark:border-[#262E3D] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-4 px-5 pt-3 border-b border-slate-200 dark:border-[#1E2430]">
          <div role="tablist" className="flex items-center gap-5">
            {LEGAL_PAGES.map((p) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={page === p.id}
                onClick={() => onChangePage(p.id)}
                className={`pb-2.5 text-sm font-medium border-b-2 cursor-pointer transition-colors ${
                  page === p.id
                    ? 'text-slate-900 dark:text-slate-100 border-amber-500'
                    : 'text-slate-500 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="mb-2 p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1E2430] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 text-xs text-slate-600 dark:text-slate-300">
          {page === 'privacy' && <Privacy />}
          {page === 'terms' && <Terms />}
          {page === 'licences' && <Licences />}
        </div>
      </div>
    </div>
  );
}

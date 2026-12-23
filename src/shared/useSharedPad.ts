import { useCallback, useEffect, useRef, useState } from 'react';
import type { editor } from 'monaco-editor/editor/editor.api';
import type { Awareness } from 'y-protocols/awareness';
import { SHARED_PAD_CONFIG } from './config';
import { listPeople, type Person } from './people';
import { SharedPromptStore } from './sharedPrompt';
import { TurnQueueStore } from './turnQueue';
import { cleanName, readGuestName, roomNameFor, writeGuestName } from './room';

const CONNECT_TIMEOUT_MS = 12_000;

export interface SharedSession {
  /** Connects an editor to the shared text. Returns a function that disconnects it. */
  bindEditor: (target: editor.IStandaloneCodeEditor) => () => void;
  /** The freestyle prompt everyone on the pad sees. */
  prompt: SharedPromptStore;
  /** The line of people waiting to rap. */
  queue: TurnQueueStore;
}

export type SharedPadStatus = 'off' | 'connecting' | 'online' | 'reconnecting' | 'failed';

export interface SharedPad {
  available: boolean;
  status: SharedPadStatus;
  /** Set while the editor shows the shared pad. */
  session: SharedSession | null;
  people: Person[];
  name: string;
  setName: (name: string) => void;
  join: () => void;
  leave: () => void;
}

/**
 * `onEnter` and `onExit` run in the same update that switches `session`, so the
 * app never renders shared lyrics as if they were private, or the reverse.
 */
export function useSharedPad(handlers: {
  onEnter: (lyrics: string) => void;
  onExit: () => void;
}): SharedPad {
  const [status, setStatus] = useState<SharedPadStatus>('off');
  const [session, setSession] = useState<SharedSession | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [name, setNameState] = useState(() => (SHARED_PAD_CONFIG ? readGuestName() : ''));

  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const nameRef = useRef(name);
  nameRef.current = name;
  /** Ends the current attempt or session. Null when there is none. */
  const stopRef = useRef<(() => void) | null>(null);
  const awarenessRef = useRef<Awareness | null>(null);

  const join = useCallback(async () => {
    const config = SHARED_PAD_CONFIG;
    if (!config || stopRef.current) return;

    let stopped = false;
    let entered = false;
    let disconnect = () => {};
    const stop = () => {
      if (stopped) return;
      stopped = true;
      stopRef.current = null;
      awarenessRef.current = null;
      window.clearTimeout(timer);
      disconnect();
      setPeople([]);
      if (entered) {
        setSession(null);
        handlersRef.current.onExit();
      }
    };
    const fail = (err: unknown) => {
      if (stopped) return;
      console.error('Rhymer’s Notepad: could not join the shared pad', err);
      stop();
      setStatus('failed');
    };
    const timer = window.setTimeout(() => fail('timed out'), CONNECT_TIMEOUT_MS);
    stopRef.current = stop;
    setStatus('connecting');

    try {
      const [room, { Doc }, { SharedPadProvider }, { createSupabaseTransport }, { bindEditor }] =
        await Promise.all([
          roomNameFor(config.instanceId),
          import('yjs'),
          import('./provider'),
          import('./supabaseTransport'),
          import('./monacoBinding'),
        ]);
      if (stopped) return;

      const doc = new Doc();
      const text = doc.getText('lyrics');
      let prompt: SharedPromptStore;
      let queue: TurnQueueStore;
      let isConnected = false;
      // The connection itself can take half a minute to notice that the network is gone
      const showOnline = () => {
        const online = isConnected && navigator.onLine;
        prompt.setOnline(online);
        queue.setOnline(online);
        if (entered) setStatus(online ? 'online' : 'reconnecting');
      };
      const provider = new SharedPadProvider(
        doc,
        createSupabaseTransport(config.endpoint, config.publishableKey, room),
        (connected) => {
          if (stopped) return;
          isConnected = connected;
          if (connected && !entered) {
            entered = true;
            window.clearTimeout(timer);
            setSession({
              bindEditor: (target) => bindEditor(target, text, provider.awareness),
              prompt,
              queue,
            });
            handlersRef.current.onEnter(text.toString());
          }
          showOnline();
        }
      );
      const { awareness } = provider;
      prompt = new SharedPromptStore(doc, awareness);
      queue = new TurnQueueStore(doc, awareness);
      const onNetworkChange = () => {
        showOnline();
        if (navigator.onLine) provider.catchUp();
      };
      window.addEventListener('offline', onNetworkChange);
      window.addEventListener('online', onNetworkChange);
      disconnect = () => {
        // Sent by provider.destroy, along with the news that we left
        queue.leave();
        queue.setOnline(false);
        window.removeEventListener('offline', onNetworkChange);
        window.removeEventListener('online', onNetworkChange);
        prompt.setOnline(false);
        provider.destroy();
        doc.destroy();
      };
      awarenessRef.current = awareness;
      awareness.setLocalStateField('name', nameRef.current);
      awareness.on('change', () => {
        if (!stopped) setPeople(listPeople(awareness));
      });
      setPeople(listPeople(awareness));
    } catch (err) {
      fail(err);
    }
  }, []);

  const leave = useCallback(() => {
    stopRef.current?.();
    setStatus('off');
  }, []);

  const setName = useCallback((next: string) => {
    const clean = cleanName(next);
    if (!clean) return;
    setNameState(clean);
    writeGuestName(clean);
    awarenessRef.current?.setLocalStateField('name', clean);
  }, []);

  // Closing the Activity: tell the others straight away instead of after 30 seconds.
  useEffect(() => {
    const onPageHide = (event: PageTransitionEvent) => {
      if (!event.persisted) stopRef.current?.();
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      stopRef.current?.();
    };
  }, []);

  return {
    available: SHARED_PAD_CONFIG !== null,
    status,
    session,
    people,
    name,
    setName,
    join: useCallback(() => void join(), [join]),
    leave,
  };
}

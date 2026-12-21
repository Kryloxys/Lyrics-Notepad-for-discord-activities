import { RealtimeClient } from '@supabase/realtime-js';
import type { Transport } from './provider';

const EVENT = 'pad';

/**
 * Passes messages through a Supabase Realtime broadcast channel. Supabase relays
 * them to whoever is connected and does not write them to the database.
 */
export function createSupabaseTransport(
  endpoint: string,
  publishableKey: string,
  room: string
): Transport {
  const client = new RealtimeClient(endpoint, { params: { apikey: publishableKey } });
  const channel = client.channel(room, {
    config: { broadcast: { self: false, ack: false }, private: false },
  });
  let open = false;

  return {
    open({ onMessage, onOpen, onClose }) {
      channel
        .on('broadcast', { event: EVENT }, ({ payload }) => onMessage(payload))
        .subscribe((status) => {
          open = status === 'SUBSCRIBED';
          if (open) onOpen();
          else onClose();
        });
    },
    send(message) {
      // When not joined, the library would fall back to HTTP requests. Skip
      // instead: the next sync repairs anything missed.
      if (!open) return;
      void channel.send({ type: 'broadcast', event: EVENT, payload: message });
    },
    close() {
      open = false;
      void client.removeChannel(channel).finally(() => client.disconnect());
    },
  };
}

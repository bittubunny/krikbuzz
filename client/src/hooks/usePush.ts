import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function usePush(matchId: string, token: string | null) {
  const [supported, setSupported] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const ok =
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
    setSupported(ok);
    if (!ok) return;

    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setSubscribed(Boolean(sub)))
      .catch(() => {});
  }, []);

  const toggle = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    if (!supported) {
      return { ok: false, message: 'Push notifications are not supported in this browser.' };
    }
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (existing) {
        await api.pushUnsubscribe(existing.endpoint).catch(() => {});
        await existing.unsubscribe();
        setSubscribed(false);
        return { ok: true, message: 'Wicket push alerts muted.' };
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        return { ok: false, message: 'Notification permission denied in browser settings.' };
      }

      const { publicKey } = await api.pushPublicKey();
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });
      await api.pushSubscribe(matchId, sub.toJSON(), token);
      setSubscribed(true);
      return { ok: true, message: 'Wicket push alerts enabled!' };
    } catch (err) {
      return { ok: false, message: (err as Error).message || 'Could not toggle push notifications.' };
    } finally {
      setBusy(false);
    }
  }, [supported, matchId, token]);

  return { supported, subscribed, busy, toggle };
}

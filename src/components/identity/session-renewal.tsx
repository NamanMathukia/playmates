'use client';
import { useEffect } from 'react';
import { requestJson } from '@/core/multiplayer/http-client';
export function SessionRenewal() {
  useEffect(() => {
    function renew() {
      if (document.visibilityState === 'visible' && navigator.onLine)
        void requestJson('/api/players/me', { operation: 'renew' }).catch(
          () => {},
        );
    }
    renew();
    document.addEventListener('visibilitychange', renew);
    const timer = setInterval(renew, 3600000);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', renew);
    };
  }, []);
  return null;
}

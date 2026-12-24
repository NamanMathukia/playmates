'use client';

import { useSyncExternalStore } from 'react';

type AudioPreference = 'music' | 'effects';
const eventName = 'playmates-audio-preferences';
const key = (preference: AudioPreference) => 'playmates-audio-' + preference;
const fallback: Partial<Record<AudioPreference, boolean>> = {};

function subscribe(notify: () => void) {
  window.addEventListener('storage', notify);
  window.addEventListener(eventName, notify);
  return () => {
    window.removeEventListener('storage', notify);
    window.removeEventListener(eventName, notify);
  };
}

function enabled(preference: AudioPreference) {
  if (fallback[preference] !== undefined) return fallback[preference];
  try {
    return window.localStorage.getItem(key(preference)) !== 'off';
  } catch {
    return true;
  }
}

export function useAudioPreference(preference: AudioPreference) {
  return useSyncExternalStore(
    subscribe,
    () => enabled(preference),
    () => true,
  );
}

export function setAudioPreference(
  preference: AudioPreference,
  value: boolean,
) {
  try {
    window.localStorage.setItem(key(preference), value ? 'on' : 'off');
    delete fallback[preference];
  } catch {
    fallback[preference] = value;
  }
  window.dispatchEvent(new Event(eventName));
}

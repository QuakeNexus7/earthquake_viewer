import type { EEWMessage } from '../types/quake';
const EEW_EVENT = 'quake-eew';
export function subscribeEEW(callback: (m: EEWMessage) => void): () => void {
  const h = (e: Event) => callback((e as CustomEvent<EEWMessage>).detail);
  window.addEventListener(EEW_EVENT, h);
  return () => window.removeEventListener(EEW_EVENT, h);
}
export function emitEEW(message: EEWMessage) {
  window.dispatchEvent(new CustomEvent(EEW_EVENT, { detail: message }));
}

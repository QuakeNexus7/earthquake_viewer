export type SoundId = 'eew-warn' | 'eew-f3' | 'eew-f0' | 'eew-update' | 'eew-final' | 'tsunami-signal' | 'tsunami-major' | 'tsunami-advisory' | 'tsunami-clear' | 'quake-info' | 'quake-detail' | 'area-scale' | 'hypocenter' | 'detect-weak' | 'detect-strong' | 'cancel' | 'test-start';
export function stopAllSounds(): void {
  return;
}
export function playSound(_id: SoundId): Promise<void> {
  return Promise.resolve();
}

import newsAccentOne from '../assets/audio/news-accent-01-1.mp3';
import newsAccentTwo from '../assets/audio/news-accent-01-2.mp3';
import eewAlert from '../assets/audio/news-alert-04-1.mp3';
import tsunamiAlert from '../assets/audio/news-alert-03-1.mp3';
import eewWarning from '../assets/audio/soundeffect-lab-warning-01.mp3';
import tsunamiWarning from '../assets/audio/soundeffect-lab-warning-02.mp3';

export type SoundId = 'eew-warn' | 'eew-f3' | 'eew-f0' | 'eew-update' | 'eew-final' | 'tsunami-signal' | 'tsunami-major' | 'tsunami-advisory' | 'tsunami-clear' | 'quake-info' | 'quake-detail' | 'area-scale' | 'hypocenter' | 'detect-weak' | 'detect-strong' | 'cancel' | 'test-start';

const sourceById: Record<SoundId, string> = {
  'eew-warn': eewWarning,
  'eew-f3': eewWarning,
  'eew-f0': eewWarning,
  'eew-update': newsAccentOne,
  'eew-final': eewAlert,
  'tsunami-signal': tsunamiWarning,
  'tsunami-major': tsunamiWarning,
  'tsunami-advisory': tsunamiAlert,
  'tsunami-clear': newsAccentTwo,
  'quake-info': newsAccentOne,
  'quake-detail': newsAccentTwo,
  'area-scale': newsAccentOne,
  hypocenter: newsAccentTwo,
  'detect-weak': newsAccentOne,
  'detect-strong': eewWarning,
  cancel: newsAccentTwo,
  'test-start': eewWarning,
};

const active = new Set<HTMLAudioElement>();

export function stopAllSounds(): void {
  for (const audio of [...active]) {
    audio.pause();
    audio.currentTime = 0;
  }
  active.clear();
}

export async function playSound(id: SoundId): Promise<void> {
  if (typeof Audio === 'undefined') return;
  const audio = new Audio(sourceById[id]);
  audio.volume = 1;
  active.add(audio);
  await new Promise<void>((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      active.delete(audio);
      audio.onended = null;
      audio.onerror = null;
      audio.onpause = null;
      resolve();
    };
    audio.onended = finish;
    audio.onerror = finish;
    audio.onpause = finish;
    void audio.play().catch(finish);
  });
}

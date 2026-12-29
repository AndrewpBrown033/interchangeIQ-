// Web Audio API + SpeechSynthesis Beep Test Cue Engine
// Designed for loud, clear outdoor oval & indoor court speaker playback.

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function unlockBeepAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    // Ignore unlock errors on restricted browsers
  }
}

function playToneSequence(
  notes: { freq: number; delay: number; duration: number; type?: OscillatorType }[],
  volume = 0.85
): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const clampedVol = Math.max(0.05, Math.min(1, volume));
  const baseTime = ctx.currentTime + 0.015;

  notes.forEach((n) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = n.type || 'sine';
    osc.frequency.setValueAtTime(n.freq, baseTime + n.delay);

    const startAt = baseTime + n.delay;
    const endAt = startAt + n.duration;
    const peakGain = clampedVol * 0.35;

    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(peakGain, startAt + 0.015);
    gain.gain.setValueAtTime(peakGain, Math.max(startAt + 0.02, endAt - 0.04));
    gain.gain.exponentialRampToValueAtTime(0.0001, endAt);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(endAt + 0.02);
  });
}

export function speakBeepCue(text: string, enabled = true, volume = 0.85): void {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.05;
    utter.pitch = 1.0;
    utter.volume = Math.max(0.1, Math.min(1, volume));
    window.speechSynthesis.speak(utter);
  } catch {
    // SpeechSynthesis unavailable
  }
}

export function stopBeepVoice(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }
}

export type BeepCueKind = 'countdown' | 'shuttle' | 'level_up' | 'complete' | 'test';

export function playBeepTestCue(
  kind: BeepCueKind,
  options?: {
    muted?: boolean;
    volume?: number;
    voiceEnabled?: boolean;
    level?: number;
    shuttle?: number;
  }
): void {
  if (options?.muted) return;
  const vol = options?.volume ?? 0.85;
  const voice = options?.voiceEnabled ?? true;

  if (kind === 'countdown') {
    playToneSequence([{ freq: 660, delay: 0, duration: 0.14, type: 'triangle' }], vol);
    return;
  }

  if (kind === 'shuttle') {
    // Classic crisp single shuttle beep (cuts cleanly through outdoor noise)
    playToneSequence([{ freq: 1046.5, delay: 0, duration: 0.34, type: 'sine' }], vol);
    return;
  }

  if (kind === 'level_up') {
    // Distinct rising triple-tone marking a new level & faster pace
    playToneSequence(
      [
        { freq: 880, delay: 0, duration: 0.14, type: 'sine' },
        { freq: 1046.5, delay: 0.17, duration: 0.14, type: 'sine' },
        { freq: 1318.5, delay: 0.34, duration: 0.32, type: 'sine' },
      ],
      vol
    );
    if (voice && typeof options?.level === 'number') {
      window.setTimeout(() => {
        speakBeepCue(`Level ${options.level}`, true, vol);
      }, 420);
    }
    return;
  }

  if (kind === 'test') {
    playToneSequence(
      [
        { freq: 880, delay: 0, duration: 0.16, type: 'sine' },
        { freq: 1046.5, delay: 0.2, duration: 0.28, type: 'sine' },
      ],
      vol
    );
    if (voice) {
      window.setTimeout(() => {
        speakBeepCue('Beep test audio ready. Start at Line A.', true, vol);
      }, 320);
    }
    return;
  }

  if (kind === 'complete') {
    playToneSequence(
      [
        { freq: 783.99, delay: 0, duration: 0.18, type: 'triangle' },
        { freq: 987.77, delay: 0.2, duration: 0.18, type: 'triangle' },
        { freq: 1318.51, delay: 0.4, duration: 0.42, type: 'sine' },
      ],
      vol
    );
    if (voice) {
      window.setTimeout(() => {
        speakBeepCue('Beep test complete.', true, vol);
      }, 450);
    }
  }
}

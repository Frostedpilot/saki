// power-sfx.ts — tiny synthesized cues for power activations (no assets).
// Browsers require a user gesture before audio can start; activation buttons
// are clicks, so Windsong can resume the shared context and play immediately.
// Every browser/API failure is swallowed: sound is a garnish, never gameplay.

let audioContext: AudioContext | null = null;

function contextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as typeof window & { webkitAudioContext?: typeof AudioContext };
  return w.AudioContext || w.webkitAudioContext || null;
}

function playWindChime(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const notes = [659.25, 880, 1174.66]; // E5, A5, D6 — a quick rising wind chime
  notes.forEach((freq, index) => {
    const start = now + index * 0.085;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.075, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.38);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.4);
  });
}

export function playPowerSfx(eventType: string | null | undefined): void {
  if (String(eventType || '').toUpperCase() !== 'WINDSONG') return;
  try {
    const Ctor = contextCtor();
    if (!Ctor) return;
    if (!audioContext || audioContext.state === 'closed') audioContext = new Ctor();
    if (audioContext.state === 'suspended') {
      void audioContext.resume().catch(() => {});
    }
    playWindChime(audioContext);
  } catch {
    /* audio is optional */
  }
}

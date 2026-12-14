export const REST_MS = 2 * 60 * 1000;

let context: AudioContext | null = null;
let chimedFor = 0;

function audioContext(): AudioContext | null {
  const Ctx = window.AudioContext;
  if (!Ctx) return null;
  context ??= new Ctx();
  return context;
}

function playChime() {
  const ctx = audioContext();
  if (!ctx) return;
  const start = () => {
    const now = ctx.currentTime;
    const tone = (at: number, frequency: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.18, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(at);
      osc.stop(at + duration + 0.02);
    };
    tone(now, 880, 0.16);
    tone(now + 0.28, 1175, 0.32);
  };
  if (ctx.state === "suspended") {
    void ctx.resume().then(start).catch(() => undefined);
    return;
  }
  start();
}

/** Unlock audio during the tap that starts rest, so the end chime can play later. */
export function primeRestChime(): void {
  const ctx = audioContext();
  if (ctx?.state === "suspended") void ctx.resume();
}

export function notifyRestDone(until: number) {
  if (!until || chimedFor === until) return;
  chimedFor = until;
  playChime();
}

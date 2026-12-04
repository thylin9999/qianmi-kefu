import { readAgentSettings } from "@/lib/agent-settings";

let context: AudioContext | null = null;
let lastPlayedAt = 0;

function audioContext(): AudioContext | null {
  const AudioCtx = window.AudioContext;
  if (!AudioCtx) {
    return null;
  }

  if (!context) {
    context = new AudioCtx();
  }

  return context;
}

export function unlockNotifySound() {
  const current = audioContext();
  if (current?.state === "suspended") {
    void current.resume();
  }
}

export function playNotifySound(options?: { preview?: boolean; volume?: number; kind?: "message" | "customer" }) {
  const nowMs = Date.now();
  if (!options?.preview) {
    if (nowMs - lastPlayedAt < 1200) {
      return;
    }
    lastPlayedAt = nowMs;
  }

  const settings = readAgentSettings();
  const kind = options?.kind ?? "message";

  if (!options?.preview) {
    if (kind === "customer" && !settings.soundCustomer) {
      return;
    }

    if (kind === "message" && !settings.soundMessage) {
      return;
    }
  }

  const volume = options?.volume ?? settings.notifyVolume;
  if (volume <= 0) {
    return;
  }

  const current = audioContext();
  if (!current) {
    return;
  }

  const startSound = () => {
    if (current.state !== "running") {
      return;
    }

    const start = current.currentTime;
    const level = Math.pow(volume / 100, 0.55) * 0.95;
    const notes =
      options?.kind === "customer"
        ? [
            { frequency: 523, at: 0, duration: 0.12 },
            { frequency: 659, at: 0.14, duration: 0.12 },
            { frequency: 784, at: 0.28, duration: 0.28 },
          ]
        : [
            { frequency: 880, at: 0, duration: 0.2 },
            { frequency: 659, at: 0.22, duration: 0.36 },
          ];

    for (const note of notes) {
      const noteStart = start + note.at;
      const peak = Math.max(level, 0.0002);
      const gain = current.createGain();
      gain.connect(current.destination);
      gain.gain.setValueAtTime(0.0001, noteStart);
      gain.gain.exponentialRampToValueAtTime(peak, noteStart + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + note.duration);

      const tone = current.createOscillator();
      tone.type = "triangle";
      tone.frequency.setValueAtTime(note.frequency, noteStart);
      tone.connect(gain);
      tone.start(noteStart);
      tone.stop(noteStart + note.duration + 0.02);
    }
  };

  if (current.state === "suspended") {
    void current.resume().then(startSound);
    return;
  }

  startSound();
}

import { invoke } from "@tauri-apps/api/core";
import type { Plan, Skin } from "./model";
import type { Chart } from "./timeline";

export class PreviewAudio {
  private readonly gain: GainNode;
  private buffers = new Map<string, AudioBuffer>();
  private readonly playing = new Set<AudioBufferSourceNode>();
  private closed = false;
  private layered = true;

  constructor(private readonly context: AudioContext) {
    this.gain = context.createGain();
    this.gain.connect(context.destination);
  }
  setVolume(percent: number) {
    this.gain.gain.value = Math.min(100, Math.max(0, percent)) / 100;
  }
  async load(plan: Plan, base: Skin, chart: Chart) {
    const buffers = new Map<string, AudioBuffer>();
    this.buffers = buffers;
    this.layered =
      (plan.ini.LayeredHitSounds ?? base.config?.LayeredHitSounds) !== "0";
    const available = new Set([...base.items, ...Object.keys(plan.edits)]);
    const names = new Set([
      ...chart.notes.flatMap((n) => n.sounds.flat()),
      "normal-slidertick",
      "soft-slidertick",
      "drum-slidertick",
    ]);
    const keys = [...names].filter(
      (id) =>
        available.has("sound/" + id) && !plan.edits["sound/" + id]?.removed,
    );
    if (!keys.length) return "no matching hitsounds";
    const resumed = this.context.resume();
    const load = async (id: string) => {
      const key = "sound/" + id;
      try {
        const bytes = await invoke<ArrayBuffer>("preview", {
          plan: { ...plan, edits: { [key]: plan.edits[key] ?? {} } },
          key,
          thumb: false,
        });
        if (this.closed || buffers !== this.buffers || !bytes.byteLength)
          return;
        const buffer = await this.context.decodeAudioData(bytes);
        if (!this.closed) buffers.set(id, buffer);
      } catch (error) {
        // A missing optional sample should not interrupt the animation.
        if (!this.closed) console.warn("Skipped preview sample", id, error);
      }
    };
    await Promise.all([resumed, ...keys.map(load)]);
    return buffers.size ? "" : "audio unavailable";
  }
  play(sounds: string[]) {
    if (this.closed || !this.gain.gain.value) return;
    const playable = sounds.filter((id) => this.buffers.has(id));
    for (const id of playable) {
      if (!this.layered && playable.length > 1 && id.endsWith("hitnormal"))
        continue;
      const src = this.context.createBufferSource();
      src.buffer = this.buffers.get(id)!;
      src.connect(this.gain);
      this.playing.add(src);
      src.onended = () => this.playing.delete(src);
      src.start();
    }
  }
  stop() {
    for (const source of this.playing) source.stop();
    this.playing.clear();
  }
  close() {
    this.closed = true;
    this.stop();
    void this.context.close();
  }
}

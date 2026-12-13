// Converts microphone audio to 16-bit PCM in ~100 ms chunks, with a level for the meter.
class PcmWorklet extends AudioWorkletProcessor {
  constructor() {
    super();
    this.chunk = new Int16Array(Math.round(sampleRate / 10));
    this.length = 0;
    this.energy = 0;
    this.port.onmessage = () => {
      this.send();
      this.port.postMessage({ flushed: true });
    };
  }

  send() {
    if (this.length === 0) return;
    const pcm = this.chunk.slice(0, this.length).buffer;
    this.port.postMessage({ pcm, level: Math.sqrt(this.energy / this.length) }, [pcm]);
    this.length = 0;
    this.energy = 0;
  }

  process(inputs) {
    const samples = inputs[0][0];
    if (!samples) return true;
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      this.chunk[this.length++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      this.energy += s * s;
      if (this.length === this.chunk.length) this.send();
    }
    return true;
  }
}

registerProcessor("pcm-worklet", PcmWorklet);

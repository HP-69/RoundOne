import { DeepgramClient } from "@deepgram/sdk";
import { requestJson } from "@/shared/lib/http";
import type { SpeechTiming } from "@/features/interview/schemas";
import {
  applyResult,
  emptyTranscript,
  fullText,
  speechTiming,
  type TranscriptState,
} from "@/features/voice/transcriptState";

type Socket = Awaited<ReturnType<DeepgramClient["listen"]["v1"]["connect"]>>;

type Callbacks = {
  onReady: () => void;
  onTranscript: (state: TranscriptState) => void;
  /** Loudness of the last chunk, 0 to 1. */
  onLevel: (level: number) => void;
  /** The stream is dead. `text` is everything heard so far. */
  onFailure: (message: string, text: string) => void;
};

export type SpokenAnswer = { text: string; speech?: SpeechTiming };

const CHUNK_MS = 100;
/** How long to wait for Deepgram's last words after the mic is closed. */
const DRAIN_TIMEOUT_MS = 4000;

/** One spoken answer: microphone -> PCM worklet -> Deepgram, from start() to finish() or cancel(). */
export class LiveTranscriber {
  private state = emptyTranscript;
  private phase: "live" | "finishing" | "closed" = "live";
  private stream?: MediaStream;
  private audio?: AudioContext;
  private worklet?: AudioWorkletNode;
  private socket?: Socket;
  private socketOpen = false;
  /** Audio captured before the socket opened, so the first words are never lost. */
  private backlog: ArrayBuffer[] = [];
  private audioStartedAt: number | null = null;
  private onDrained?: () => void;

  constructor(
    private readonly sessionId: string,
    private readonly questionEndedAt: number,
    private readonly callbacks: Callbacks,
  ) {}

  async start() {
    try {
      await this.openMicrophone();
      if (this.phase !== "closed") await this.openSocket();
      if (this.phase === "live") this.callbacks.onReady();
    } catch (error) {
      this.fail(describeStartError(error));
    }
  }

  /** Stops listening and resolves once the final words have arrived. */
  async finish(): Promise<SpokenAnswer> {
    this.phase = "finishing";
    await this.flushWorklet();
    this.releaseMicrophone();
    if (this.socketOpen) {
      const drained = new Promise<void>((resolve) => {
        this.onDrained = resolve;
        setTimeout(resolve, DRAIN_TIMEOUT_MS);
      });
      this.socket?.sendCloseStream({ type: "CloseStream" });
      await drained;
    }
    this.close();
    return {
      text: fullText(this.state),
      speech: speechTiming(this.state, this.audioStartedAt ?? this.questionEndedAt, this.questionEndedAt),
    };
  }

  cancel() {
    this.close();
  }

  private async openMicrophone() {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
    if (this.phase === "closed") return stream.getTracks().forEach((t) => t.stop());
    this.stream = stream;
    stream.getAudioTracks()[0].addEventListener("ended", () => this.fail("The microphone was disconnected."));

    const audio = new AudioContext();
    this.audio = audio;
    await audio.audioWorklet.addModule("/pcm-worklet.js");
    if ((this.phase as string) === "closed") return;
    await audio.resume();
    this.worklet = new AudioWorkletNode(audio, "pcm-worklet", { numberOfOutputs: 0 });
    this.worklet.port.addEventListener("message", ({ data }) => {
      if (data.pcm) this.handleChunk(data.pcm, data.level);
    });
    this.worklet.port.start();
    audio.createMediaStreamSource(stream).connect(this.worklet);
  }

  private handleChunk(pcm: ArrayBuffer, level: number) {
    this.audioStartedAt ??= performance.now() - CHUNK_MS;
    this.callbacks.onLevel(level);
    if (this.socketOpen) this.socket?.sendMedia(pcm);
    else this.backlog.push(pcm);
  }

  private async openSocket() {
    const { accessToken } = await requestJson<{ accessToken: string }>("/api/deepgram/token", {
      sessionId: this.sessionId,
    });
    if (this.phase === "closed" || !this.audio) return;

    const socket = await new DeepgramClient({ accessToken }).listen.v1.connect({
      Authorization: `Bearer ${accessToken}`,
      model: "nova-3",
      language: "en",
      encoding: "linear16",
      sample_rate: this.audio.sampleRate,
      channels: 1,
      punctuate: "true",
      interim_results: "true",
      endpointing: 300,
      // Not in the SDK's typed arguments yet, but supported by the API.
      queryParams: { filler_words: "true" },
      // A reconnect would restart word timestamps from zero, so a drop is surfaced instead.
      reconnectAttempts: 0,
    });
    this.socket = socket;
    socket.on("message", (message) => {
      if (message.type !== "Results" || this.phase === "closed") return;
      this.state = applyResult(this.state, message);
      this.callbacks.onTranscript(this.state);
    });
    socket.on("close", () => {
      this.socketOpen = false;
      this.onDrained?.();
      if (this.phase === "live") this.fail("The transcription connection dropped.");
    });
    socket.connect();
    await socket.waitForOpen();
    if ((this.phase as string) === "closed") return socket.close();

    this.socketOpen = true;
    for (const pcm of this.backlog.splice(0)) socket.sendMedia(pcm);
  }

  private flushWorklet() {
    const port = this.worklet?.port;
    if (!port) return;
    return new Promise<void>((resolve) => {
      port.addEventListener("message", ({ data }) => data.flushed && resolve());
      setTimeout(resolve, 250);
      port.postMessage("flush");
    });
  }

  private releaseMicrophone() {
    this.stream?.getTracks().forEach((track) => track.stop());
    if (this.audio && this.audio.state !== "closed") void this.audio.close();
  }

  private fail(message: string) {
    if (this.phase !== "live") return;
    const text = fullText(this.state);
    this.close();
    this.callbacks.onFailure(message, text);
  }

  private close() {
    this.phase = "closed";
    this.releaseMicrophone();
    this.socket?.close();
    this.socketOpen = false;
  }
}

function describeStartError(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError")
    return "Microphone access is blocked. Allow it in your browser's site settings to answer by voice.";
  if (name === "NotFoundError") return "No microphone was found.";
  if (name === "RequestError") return (error as Error).message;
  return "Couldn't connect to live transcription.";
}

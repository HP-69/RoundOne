import type { LiveCallAnswer } from "@/features/interview/schemas";
import { requestJson } from "@/shared/lib/http";

/** The events the page shows something for. The server hears the same ones and is the one that acts on them. */
export type CallEvent =
  | { type: "interviewer_text"; responseId: string; delta: string }
  | { type: "interviewer_speaking"; speaking: boolean }
  | { type: "candidate_text"; text: string }
  | { type: "candidate_speaking"; speaking: boolean }
  | { type: "turn_over" };

type Callbacks = {
  onLive: (minutes: number) => void;
  onEvent: (event: CallEvent) => void;
  /** The call is gone: hung up by the server, or the network failed. Not called after close(). */
  onLost: () => void;
};

/** Networks often recover from a short gap by themselves. */
const GAP_MS = 5000;

/** Loudness is roughly 0 to 0.3 for speech, so it is stretched to fill the indicator. */
const LEVEL_GAIN = 5;

/**
 * The browser's end of a live call: microphone up, interviewer's voice down, straight to OpenAI over WebRTC. It only
 * watches the event channel. Everything about the interview itself is decided on the server.
 */
export class RealtimeCall {
  private closed = false;
  private mic?: MediaStream;
  private peer?: RTCPeerConnection;
  private audio?: AudioContext;
  private meters: Partial<Record<"candidate" | "interviewer", AnalyserNode>> = {};
  private readonly samples = new Float32Array(512);
  private readonly speaker = typeof Audio === "undefined" ? null : new Audio();
  private gap?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly sessionId: string,
    private readonly callbacks: Callbacks,
  ) {}

  /** Call from a click: browsers only allow sound after one. */
  async start(muted: boolean): Promise<void> {
    try {
      this.mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (this.closed) return this.close();
      this.setMuted(muted);
      this.audio = new AudioContext();
      void this.audio.resume();
      this.meter("candidate", this.mic);

      const peer = new RTCPeerConnection();
      this.peer = peer;
      for (const track of this.mic.getTracks()) peer.addTrack(track, this.mic);
      peer.addEventListener("track", ({ streams: [stream] }) => {
        if (!stream || this.closed || !this.speaker) return;
        this.speaker.srcObject = stream;
        void this.speaker.play().catch(() => undefined);
        this.meter("interviewer", stream);
      });
      const channel = peer.createDataChannel("oai-events");
      channel.addEventListener("message", ({ data }) => this.receive(data));
      // Tells the server, which hears every event, that we are ready for the first words.
      channel.addEventListener("open", () => channel.send(JSON.stringify({ type: "input_audio_buffer.clear" })));
      channel.addEventListener("close", () => this.lost());

      await peer.setLocalDescription(await peer.createOffer());
      const answer = await requestJson<LiveCallAnswer>("/api/realtime/session", {
        sessionId: this.sessionId,
        sdpOffer: peer.localDescription!.sdp,
      });
      if (this.closed) return;
      peer.addEventListener("connectionstatechange", () => this.stateChanged(peer, answer.minutes));
      await peer.setRemoteDescription({ type: "answer", sdp: answer.sdpAnswer });
    } catch (error) {
      if (this.closed) return;
      this.close();
      throw new Error(describe(error), { cause: error });
    }
  }

  setMuted(muted: boolean) {
    this.mic?.getAudioTracks().forEach((track) => (track.enabled = !muted));
  }

  /** How loud each side is right now, from 0 to 1. */
  level(side: "candidate" | "interviewer"): number {
    const meter = this.meters[side];
    if (!meter) return 0;
    meter.getFloatTimeDomainData(this.samples);
    const energy = this.samples.reduce((sum, s) => sum + s * s, 0) / this.samples.length;
    return Math.min(1, Math.sqrt(energy) * LEVEL_GAIN);
  }

  /** Stops both voices but keeps the line open, so the server can still collect the last words. */
  silence() {
    this.setMuted(true);
    this.speaker?.pause();
  }

  close() {
    this.closed = true;
    clearTimeout(this.gap);
    this.mic?.getTracks().forEach((track) => track.stop());
    this.peer?.close();
    if (this.speaker) this.speaker.srcObject = null;
    if (this.audio && this.audio.state !== "closed") void this.audio.close();
    this.meters = {};
  }

  private meter(side: "candidate" | "interviewer", stream: MediaStream) {
    if (!this.audio) return;
    const analyser = new AnalyserNode(this.audio, { fftSize: 1024, smoothingTimeConstant: 0.6 });
    this.audio.createMediaStreamSource(stream).connect(analyser);
    this.meters[side] = analyser;
  }

  private stateChanged(peer: RTCPeerConnection, minutes: number) {
    clearTimeout(this.gap);
    if (peer.connectionState === "connected") this.callbacks.onLive(minutes);
    if (peer.connectionState === "disconnected") this.gap = setTimeout(() => this.lost(), GAP_MS);
    if (peer.connectionState === "failed") this.lost();
  }

  private lost() {
    if (this.closed) return;
    this.close();
    this.callbacks.onLost();
  }

  private receive(data: unknown) {
    const event = readCallEvent(String(data));
    if (event) this.callbacks.onEvent(event);
  }
}

/** Turns one of OpenAI's events into something to show, or null. */
export function readCallEvent(data: string): CallEvent | null {
  let event: { type?: string; response_id?: string; delta?: string; transcript?: string };
  try {
    event = JSON.parse(data);
  } catch {
    return null;
  }
  switch (event?.type) {
    case "response.output_audio_transcript.delta":
      return { type: "interviewer_text", responseId: event.response_id ?? "", delta: event.delta ?? "" };
    case "output_audio_buffer.started":
      return { type: "interviewer_speaking", speaking: true };
    case "output_audio_buffer.stopped":
    case "output_audio_buffer.cleared":
      return { type: "interviewer_speaking", speaking: false };
    case "input_audio_buffer.speech_started":
      return { type: "candidate_speaking", speaking: true };
    case "input_audio_buffer.speech_stopped":
      return { type: "candidate_speaking", speaking: false };
    case "conversation.item.input_audio_transcription.completed":
      return { type: "candidate_text", text: event.transcript?.trim() ?? "" };
    case "response.done":
      return { type: "turn_over" };
    default:
      return null;
  }
}

function describe(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError")
    return "Your browser blocked the microphone. Allow it in the address bar, then try again.";
  if (name === "NotFoundError") return "We couldn't find a microphone. Connect one, then try again.";
  if (name === "NotReadableError") return "Another app is using your microphone. Close it, then try again.";
  return error instanceof Error && error.message ? error.message : "We couldn't start the call.";
}

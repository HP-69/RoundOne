/** Reads interviewer text aloud. Swap the implementation to use a hosted voice such as Deepgram Aura. */
export interface SpeechOutput {
  /** Resolves when speech ends, is stopped, or turns out to be unavailable. Never rejects. */
  speak(text: string): Promise<void>;
  stop(): void;
}

/** If the browser has not started speaking by now it is not going to. */
const START_TIMEOUT_MS = 3000;

export class BrowserSpeechOutput implements SpeechOutput {
  private finishCurrent?: () => void;

  async speak(text: string) {
    this.stop();
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    let stopped = false;
    const stop = new Promise<void>((resolve) => {
      this.finishCurrent = () => {
        stopped = true;
        resolve();
      };
    });
    const voice = pickVoice(await loadVoices());
    // One utterance per sentence: Chrome cuts long utterances off after about 15 seconds.
    for (const sentence of text.match(/[^.!?]+[.!?]*\s*/g) ?? [text]) {
      if (stopped) return;
      await Promise.race([stop, speakSentence(sentence, voice)]);
    }
  }

  stop() {
    this.finishCurrent?.();
    this.finishCurrent = undefined;
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  }
}

function speakSentence(text: string, voice: SpeechSynthesisVoice | undefined) {
  return new Promise<void>((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    if (voice) utterance.voice = voice;
    // Generous ceiling, because some browsers never fire `end`.
    const ceiling = 4000 + text.length * 150;
    let timer = setTimeout(resolve, START_TIMEOUT_MS);
    utterance.onstart = () => {
      clearTimeout(timer);
      timer = setTimeout(resolve, ceiling);
    };
    utterance.onend = utterance.onerror = () => {
      clearTimeout(timer);
      resolve();
    };
    window.speechSynthesis.speak(utterance);
  });
}

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const voices = window.speechSynthesis.getVoices();
  if (voices.length) return Promise.resolve(voices);
  return new Promise((resolve) => {
    const done = () => resolve(window.speechSynthesis.getVoices());
    window.speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 500);
  });
}

function pickVoice(voices: SpeechSynthesisVoice[]) {
  const english = voices.filter((v) => v.lang.startsWith("en"));
  return (
    english.find((v) => /natural|premium|enhanced/i.test(v.name)) ??
    english.find((v) => /google us english|samantha/i.test(v.name)) ??
    english.find((v) => v.default) ??
    english[0]
  );
}

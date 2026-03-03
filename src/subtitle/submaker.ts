import type { TTSChunk } from "../types.js";
import { Subtitle, compose } from "./srt-composer.js";

const HUNDRED_NS_TO_MS = 1 / 10000;

export class SubMaker {
  cues: Subtitle[] = [];
  type: "WordBoundary" | "SentenceBoundary" | null = null;

  feed(msg: TTSChunk): void {
    if (msg.type !== "WordBoundary" && msg.type !== "SentenceBoundary") {
      throw new Error(
        "Invalid message type, expected 'WordBoundary' or 'SentenceBoundary'."
      );
    }
    if (this.type === null) {
      this.type = msg.type;
    } else if (this.type !== msg.type) {
      throw new Error(`Expected message type '${this.type}', but got '${msg.type}'.`);
    }
    const startMs = msg.offset * HUNDRED_NS_TO_MS;
    const endMs = (msg.offset + msg.duration) * HUNDRED_NS_TO_MS;
    this.cues.push(
      new Subtitle(this.cues.length + 1, startMs, endMs, msg.text)
    );
  }

  get_srt(): string {
    return compose(this.cues);
  }

  toString(): string {
    return this.get_srt();
  }
}

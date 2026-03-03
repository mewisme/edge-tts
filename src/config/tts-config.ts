export type Boundary = "WordBoundary" | "SentenceBoundary";

function validateStringParam(
  paramName: string,
  paramValue: string,
  pattern: RegExp
): string {
  if (typeof paramValue !== "string") {
    throw new TypeError(`${paramName} must be str`);
  }
  if (!pattern.test(paramValue)) {
    throw new Error(`Invalid ${paramName} '${paramValue}'.`);
  }
  return paramValue;
}

const VOICE_FULL_REGEX = /^Microsoft Server Speech Text to Speech Voice \(.+,.+\)$/;
const VOICE_SHORT_REGEX = /^([a-z]{2,})-([A-Z]{2,})-(.+Neural)$/;
const RATE_REGEX = /^[+-]\d+%$/;
const VOLUME_REGEX = /^[+-]\d+%$/;
const PITCH_REGEX = /^[+-]\d+Hz$/;

export class TTSConfig {
  voice: string;
  rate: string;
  volume: string;
  pitch: string;
  boundary: Boundary;

  constructor(
    voice: string,
    rate: string,
    volume: string,
    pitch: string,
    boundary: Boundary
  ) {
    let normalizedVoice = voice;
    if (typeof normalizedVoice !== "string") {
      throw new TypeError("voice must be str");
    }
    const shortMatch = normalizedVoice.match(VOICE_SHORT_REGEX);
    if (shortMatch) {
      const [, lang, region, name] = shortMatch;
      let r = region ?? "";
      let n = name ?? "";
      const dashIdx = n.indexOf("-");
      if (dashIdx !== -1) {
        r = `${r}-${n.slice(0, dashIdx)}`;
        n = n.slice(dashIdx + 1);
      }
      normalizedVoice = `Microsoft Server Speech Text to Speech Voice (${lang}-${r}, ${n})`;
    }
    validateStringParam("voice", normalizedVoice, VOICE_FULL_REGEX);
    this.voice = normalizedVoice;
    this.rate = validateStringParam("rate", rate, RATE_REGEX);
    this.volume = validateStringParam("volume", volume, VOLUME_REGEX);
    this.pitch = validateStringParam("pitch", pitch, PITCH_REGEX);
    this.boundary = boundary;
  }
}

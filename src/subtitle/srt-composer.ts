const MULTI_WS_REGEX = /\n\n+/g;
const SECONDS_IN_HOUR = 3600;
const SECONDS_IN_MINUTE = 60;

export interface SubtitleLike {
  index: number | null;
  start: number;
  end: number;
  content: string;
}

export class Subtitle implements SubtitleLike {
  index: number | null;
  start: number;
  end: number;
  content: string;

  constructor(
    index: number | null,
    start: number,
    end: number,
    content: string
  ) {
    this.index = index;
    this.start = start;
    this.end = end;
    this.content = content;
  }

  to_srt(eol: string = "\n"): string {
    const outputContent = makeLegalContent(this.content);
    const content = eol !== "\n" ? outputContent.replace(/\n/g, eol) : outputContent;
    return `${this.index ?? 0}${eol}${msToSrtTimestamp(this.start)} --> ${msToSrtTimestamp(this.end)}${eol}${content}${eol}${eol}`;
  }
}

export function makeLegalContent(content: string): string {
  if (content && content[0] !== "\n" && !content.includes("\n\n")) {
    return content;
  }
  return content.replace(MULTI_WS_REGEX, "\n").replace(/^\n|\n$/g, "");
}

export function msToSrtTimestamp(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const milliseconds = Math.floor(ms % 1000);
  const hrs = Math.floor(totalSeconds / SECONDS_IN_HOUR);
  const secsRem = totalSeconds % SECONDS_IN_HOUR;
  const mins = Math.floor(secsRem / SECONDS_IN_MINUTE);
  const secs = secsRem % SECONDS_IN_MINUTE;
  return `${pad(hrs, 2)}:${pad(mins, 2)}:${pad(secs, 2)},${pad(milliseconds, 3)}`;
}

function pad(n: number, width: number): string {
  return n.toString().padStart(width, "0");
}

function shouldSkipSub(subtitle: SubtitleLike): boolean {
  if (!subtitle.content.trim()) return true;
  if (subtitle.start < 0) return true;
  if (subtitle.start >= subtitle.end) return true;
  return false;
}

export function* sortAndReindex(
  subtitles: Iterable<SubtitleLike>,
  startIndex: number = 1,
  inPlace: boolean = false,
  skip: boolean = true
): Generator<Subtitle, void, undefined> {
  const sorted = [...subtitles].sort((a, b) => a.start - b.start || a.end - b.end || (a.index ?? 0) - (b.index ?? 0));
  let skipped = 0;
  let idx = startIndex;
  for (const sub of sorted) {
    const subtitle = inPlace ? sub : new Subtitle(sub.index, sub.start, sub.end, sub.content);
    if (skip && shouldSkipSub(subtitle)) {
      skipped++;
      continue;
    }
    subtitle.index = idx - skipped;
    idx++;
    yield subtitle as Subtitle;
  }
}

export function compose(
  subtitles: Iterable<SubtitleLike>,
  reindex: boolean = true,
  startIndex: number = 1,
  eol: string | null = null,
  inPlace: boolean = false
): string {
  const eolStr = eol ?? "\n";
  const it = reindex
    ? sortAndReindex(subtitles, startIndex, inPlace)
    : subtitles;
  return [...it].map((s) => (s instanceof Subtitle ? s.to_srt(eolStr) : new Subtitle(s.index, s.start, s.end, s.content).to_srt(eolStr))).join("");
}

export function remove_incompatible_characters(str: string | Uint8Array): string {
  const s = typeof str === "string" ? str : new TextDecoder().decode(str);
  const chars = [...s];
  for (let i = 0; i < chars.length; i++) {
    const code = chars[i]!.charCodeAt(0);
    if ((code >= 0 && code <= 8) || (code >= 11 && code <= 12) || (code >= 14 && code <= 31)) {
      chars[i] = " ";
    }
  }
  return chars.join("");
}

export function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function unescapeXml(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function findLastNewlineOrSpaceWithinLimit(buf: Uint8Array, limit: number): number {
  for (let i = Math.min(limit, buf.length) - 1; i >= 0; i--) {
    if (buf[i] === 0x0a) return i;
  }
  for (let i = Math.min(limit, buf.length) - 1; i >= 0; i--) {
    if (buf[i] === 0x20) return i;
  }
  return -1;
}

function findSafeUtf8SplitPoint(buf: Uint8Array): number {
  let splitAt = buf.length;
  while (splitAt > 0) {
    try {
      new TextDecoder().decode(buf.subarray(0, splitAt));
      return splitAt;
    } catch {
      splitAt--;
    }
  }
  return 0;
}

function isWhitespace(b: number): boolean {
  return b === 0x20 || b === 0x09 || b === 0x0a || b === 0x0d || b === 0x0b || b === 0x0c;
}

function trimBytes(buf: Uint8Array): Uint8Array | null {
  let start = 0;
  while (start < buf.length && isWhitespace(buf[start]!)) start++;
  let end = buf.length;
  while (end > start && isWhitespace(buf[end - 1]!)) end--;
  if (start >= end) return null;
  return buf.subarray(start, end);
}

function adjustSplitPointForXmlEntity(buf: Uint8Array, splitAt: number): number {
  const ampersand = 0x26;
  const semicolon = 0x3b;
  while (splitAt > 0) {
    let lastAmp = -1;
    for (let i = 0; i < splitAt; i++) {
      if (buf[i] === ampersand) lastAmp = i;
    }
    if (lastAmp < 0) break;
    let hasSemicolon = false;
    for (let i = lastAmp; i < splitAt; i++) {
      if (buf[i] === semicolon) {
        hasSemicolon = true;
        break;
      }
    }
    if (hasSemicolon) break;
    splitAt = lastAmp;
  }
  return splitAt;
}

export function* splitTextByByteLength(
  text: string | Uint8Array,
  byteLength: number
): Generator<Uint8Array, void, undefined> {
  let buf: Uint8Array =
    typeof text === "string" ? new TextEncoder().encode(text) : new Uint8Array(text);
  if (byteLength <= 0) throw new Error("byte_length must be greater than 0");

  while (buf.length > byteLength) {
    let splitAt = findLastNewlineOrSpaceWithinLimit(buf, byteLength);
    if (splitAt < 0) splitAt = findSafeUtf8SplitPoint(buf.subarray(0, byteLength));
    if (splitAt < 0) splitAt = byteLength;
    splitAt = adjustSplitPointForXmlEntity(buf, splitAt);
    if (splitAt <= 0) {
      throw new Error(
        "Maximum byte length is too small or invalid text structure near '&' or invalid UTF-8"
      );
    }

    const chunk = trimBytes(buf.subarray(0, splitAt));
    if (chunk && chunk.length > 0) yield chunk;

    buf = buf.subarray(splitAt);
  }

  const last = trimBytes(buf);
  if (last && last.length > 0) yield last;
}

import { writeFile } from "node:fs/promises";
import WebSocket from "ws";
import {
  DEFAULT_VOICE,
  SEC_MS_GEC_VERSION,
  VOICE_HEADERS,
  VOICE_LIST,
  WSS_HEADERS,
  WSS_URL,
} from "../constants.js";
import { DRM } from "../drm/index.js";
import {
  NoAudioReceived,
  UnexpectedResponse,
  UnknownResponse,
  WebSocketError,
} from "../errors.js";
import type { CommunicateState, TTSChunk } from "../types.js";
import { TTSConfig } from "../config/index.js";
import { escapeXml, unescapeXml, remove_incompatible_characters, splitTextByByteLength } from "../utils/index.js";

function connectId(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

function getHeadersAndData(
  data: Uint8Array,
  headerLength: number
): { headers: Record<string, string>; data: Uint8Array } {
  const decoder = new TextDecoder();
  const headerBlock = decoder.decode(data.subarray(0, headerLength));
  const headers: Record<string, string> = {};
  for (const line of headerBlock.split("\r\n")) {
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    const value = line.slice(colonIdx + 1).trim();
    headers[key] = value;
  }
  const body = data.subarray(headerLength + 4);
  return { headers, data: body };
}

function dateToString(): string {
  const d = new Date();
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${days[d.getUTCDay()]} ${months[d.getUTCMonth()]} ${pad(d.getUTCDate())} ${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} GMT+0000 (Coordinated Universal Time)`;
}

function mkssml(tc: TTSConfig, escapedText: string | Uint8Array): string {
  const text = typeof escapedText === "string"
    ? escapedText
    : new TextDecoder().decode(escapedText);
  return `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><voice name='${tc.voice}'><prosody pitch='${tc.pitch}' rate='${tc.rate}' volume='${tc.volume}'>${text}</prosody></voice></speak>`;
}

function ssmlHeadersPlusData(requestId: string, timestamp: string, ssml: string): string {
  return (
    `X-RequestId:${requestId}\r\n` +
    "Content-Type:application/ssml+xml\r\n" +
    `X-Timestamp:${timestamp}Z\r\n` +
    "Path:ssml\r\n\r\n" +
    ssml
  );
}

type WsMessage = { type: "text"; data: string } | { type: "binary"; data: Uint8Array } | { type: "error"; error: string };

function createWebSocket(url: string, headers: Record<string, string>): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    ws.on("open", () => resolve(ws));
    ws.on("error", () => reject(new WebSocketError("WebSocket connection failed")));
  });
}

function readWebSocketMessages(ws: WebSocket): AsyncGenerator<WsMessage, void, undefined> {
  const queue: WsMessage[] = [];
  let resolveNext: (() => void) | null = null;

  ws.on("message", (data: Buffer | string) => {
    if (typeof data === "string") {
      queue.push({ type: "text", data });
    } else {
      queue.push({ type: "binary", data: new Uint8Array(data) });
    }
    if (resolveNext) {
      resolveNext();
      resolveNext = null;
    }
  });
  ws.on("error", () => {
    queue.push({ type: "error", error: "WebSocket error" });
    if (resolveNext) {
      resolveNext();
      resolveNext = null;
    }
  });
  ws.on("close", () => {
    if (resolveNext) {
      resolveNext();
      resolveNext = null;
    }
  });

  return (async function* () {
    while (true) {
      if (queue.length > 0) {
        const msg = queue.shift()!;
        if (msg.type === "error") throw new WebSocketError(msg.error);
        yield msg;
      } else {
        await new Promise<void>((r) => { resolveNext = r; });
        if (queue.length === 0 && (ws.readyState === 2 || ws.readyState === 3)) {
          return;
        }
      }
    }
  })();
}

export interface CommunicateOptions {
  voice?: string;
  rate?: string;
  volume?: string;
  pitch?: string;
  boundary?: "WordBoundary" | "SentenceBoundary";
  proxy?: string;
  connectTimeout?: number;
  receiveTimeout?: number;
}

export class Communicate {
  private tts_config: TTSConfig;
  private texts: Uint8Array[];
  private proxy: string | undefined;
  private state: CommunicateState;

  constructor(
    text: string,
    voice: string = DEFAULT_VOICE,
    options: CommunicateOptions = {}
  ) {
    const {
      rate = "+0%",
      volume = "+0%",
      pitch = "+0Hz",
      boundary = "SentenceBoundary",
      proxy,
      connectTimeout = 10,
      receiveTimeout = 60,
    } = options;

    this.tts_config = new TTSConfig(voice, rate, volume, pitch, boundary);
    if (typeof text !== "string") throw new TypeError("text must be str");
    const cleaned = escapeXml(remove_incompatible_characters(text));
    const encoded = new TextEncoder().encode(cleaned);
    this.texts = [...splitTextByByteLength(encoded, 4096)];
    this.proxy = proxy;
    this.state = {
      partial_text: new Uint8Array(0),
      offset_compensation: 0,
      last_duration_offset: 0,
      stream_was_called: false,
    };
  }

  private parseMetadata(data: Uint8Array): TTSChunk {
    const json = JSON.parse(new TextDecoder().decode(data)) as {
      Metadata?: Array<{
        Type: string;
        Data?: {
          Offset: number;
          Duration: number;
          text?: { Text: string };
        };
      }>;
    };
    const meta = json.Metadata ?? [];
    for (const metaObj of meta) {
      const metaType = metaObj.Type;
      if (metaType === "WordBoundary" || metaType === "SentenceBoundary") {
        const d = metaObj.Data;
        if (!d || d.Offset == null || d.Duration == null || !d.text) {
          throw new UnexpectedResponse("Invalid metadata structure");
        }
        const currentOffset = d.Offset + this.state.offset_compensation;
        const text = d.text.Text ? unescapeXml(d.text.Text) : "";
        return {
          type: metaType,
          offset: currentOffset,
          duration: d.Duration,
          text,
        };
      }
      if (metaType === "SessionEnd") continue;
      throw new UnknownResponse(`Unknown metadata type: ${metaType}`);
    }
    throw new UnexpectedResponse("No WordBoundary metadata found");
  }

  private async *streamOneConnection(): AsyncGenerator<TTSChunk, void, undefined> {
    const connectionId = connectId();
    const url = `${WSS_URL}&ConnectionId=${connectionId}&Sec-MS-GEC=${DRM.generate_sec_ms_gec()}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`;
    const headers = DRM.headers_with_muid(WSS_HEADERS);

    const ws = await createWebSocket(url, headers);
    const messages = readWebSocketMessages(ws);

    const wordBoundary = this.tts_config.boundary === "WordBoundary";
    const wd = wordBoundary ? "true" : "false";
    const sq = wordBoundary ? "false" : "true";
    const configMsg =
      `X-Timestamp:${dateToString()}\r\n` +
      "Content-Type:application/json; charset=utf-8\r\n" +
      "Path:speech.config\r\n\r\n" +
      `{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"${sq}","wordBoundaryEnabled":"${wd}"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n`;
    ws.send(configMsg);

    const ssml = mkssml(this.tts_config, this.state.partial_text);
    const ssmlMsg = ssmlHeadersPlusData(connectId(), dateToString(), ssml);
    ws.send(ssmlMsg);

    let audioWasReceived = false;

    for await (const msg of messages) {
      if (msg.type === "text") {
        const encoded = new TextEncoder().encode(msg.data);
        const sepIdx = msg.data.indexOf("\r\n\r\n");
        if (sepIdx === -1) continue;
        const { headers: params, data } = getHeadersAndData(encoded, sepIdx);
        const path = params["Path"] ?? params["path"];
        if (path === "audio.metadata") {
          const parsed = this.parseMetadata(data);
          yield parsed;
          if (parsed.type === "WordBoundary" || parsed.type === "SentenceBoundary") {
            this.state.last_duration_offset = parsed.offset + parsed.duration;
          }
        } else if (path === "turn.end") {
          this.state.offset_compensation = this.state.last_duration_offset;
          this.state.offset_compensation += 8_750_000;
          break;
        } else if (path !== "response" && path !== "turn.start") {
          throw new UnknownResponse(`Unknown path received: ${path}`);
        }
      } else if (msg.type === "binary") {
        const data = msg.data;
        if (data.length < 2) {
          throw new UnexpectedResponse(
            "We received a binary message, but it is missing the header length."
          );
        }
        const headerLength = (data[0]! << 8) | data[1]!;
        if (headerLength > data.length) {
          throw new UnexpectedResponse(
            "The header length is greater than the length of the data."
          );
        }
        const { headers: params, data: body } = getHeadersAndData(data, headerLength);
        const path = params["Path"] ?? params["path"];
        if (path !== "audio") {
          throw new UnexpectedResponse(
            "Received binary message, but the path is not audio."
          );
        }
        const contentType = params["Content-Type"] ?? params["content-type"];
        if (contentType !== undefined && contentType !== "audio/mpeg") {
          throw new UnexpectedResponse(
            "Received binary message, but with an unexpected Content-Type."
          );
        }
        if (contentType === undefined || contentType === null) {
          if (body.length === 0) continue;
          throw new UnexpectedResponse(
            "Received binary message with no Content-Type, but with data."
          );
        }
        if (body.length === 0) {
          throw new UnexpectedResponse(
            "Received binary message, but it is missing the audio data."
          );
        }
        audioWasReceived = true;
        yield { type: "audio", data: body };
      }
    }

    ws.close();
    if (!audioWasReceived) {
      throw new NoAudioReceived(
        "No audio was received. Please verify that your parameters are correct."
      );
    }
  }

  async *stream(): AsyncGenerator<TTSChunk, void, undefined> {
    if (this.state.stream_was_called) {
      throw new Error("stream can only be called once.");
    }
    this.state.stream_was_called = true;

    for (const partial of this.texts) {
      this.state.partial_text = partial;
      try {
        yield* this.streamOneConnection();
      } catch (err) {
        if (err instanceof WebSocketError || (err as Error).message?.includes("403")) {
          try {
            const res = await fetch(
              `${VOICE_LIST}&Sec-MS-GEC=${DRM.generate_sec_ms_gec()}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`,
              { headers: DRM.headers_with_muid(VOICE_HEADERS) }
            );
            if (res.status === 403) {
              DRM.handle_client_response_error(res);
              yield* this.streamOneConnection();
              continue;
            }
          } catch {}
        }
        throw err;
      }
    }
  }

  async save(audioPath: string, metadataPath?: string): Promise<void> {
    const audioChunks: Uint8Array[] = [];
    const metadataLines: string[] = [];
    for await (const message of this.stream()) {
      if (message.type === "audio") {
        audioChunks.push(message.data);
      } else if (message.type === "WordBoundary" || message.type === "SentenceBoundary") {
        metadataLines.push(JSON.stringify(message));
      }
    }
    const totalLen = audioChunks.reduce((s, c) => s + c.length, 0);
    const audioOut = new Uint8Array(totalLen);
    let offset = 0;
    for (const c of audioChunks) {
      audioOut.set(c, offset);
      offset += c.length;
    }
    await writeFile(audioPath, audioOut);
    if (metadataPath) {
      await writeFile(metadataPath, metadataLines.join("\n") + "\n");
    }
  }
}

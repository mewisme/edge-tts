# Usage guide

Detailed usage for `@meewmeew/edge-tts` with Node and TypeScript.

## Imports

Everything you need is on the main entrypoint:

```ts
import {
  Communicate,
  Voice,
  list_voices,
  VoicesManager,
  SubMaker,
  exceptions,
  version,
  versionInfo,
} from "@meewmeew/edge-tts";

import type {
  TTSChunk,
  VoiceInfo,
  VoiceName,
  VoicesManagerVoice,
  VoicesManagerFind,
  CommunicateOptions,
  Boundary,
} from "@meewmeew/edge-tts";
```

## Communicate

### Constructor

```ts
new Communicate(text: string, voice?: string, options?: CommunicateOptions)
```

- **text** – Input text (will be cleaned and split into chunks if long).
- **voice** – Short name, e.g. `en-US-EmmaMultilingualNeural`. Default: `en-US-EmmaMultilingualNeural`.
- **options** – Optional:
  - `voice` – Override voice (same as second argument).
  - `rate` – e.g. `"+0%"`, `"-10%"`. Default `"+0%"`.
  - `volume` – e.g. `"+0%"`, `"+20%"`. Default `"+0%"`.
  - `pitch` – e.g. `"+0Hz"`. Default `"+0Hz"`.
  - `boundary` – `"SentenceBoundary"` (default) or `"WordBoundary"`.
  - `proxy` – Optional proxy URL (if supported by runtime).
  - `connectTimeout`, `receiveTimeout` – Timeouts in seconds.

### stream()

Async generator yielding `TTSChunk`:

- `{ type: "audio", data: Uint8Array }` – MP3 bytes.
- `{ type: "WordBoundary" | "SentenceBoundary", offset, duration, text }` – Timing and text for that segment.

Can only be iterated once per `Communicate` instance.

### save(audioPath, metadataPath?)

Consumes `stream()` and writes:

- **audioPath** – All audio chunks concatenated (e.g. `out.mp3`).
- **metadataPath** (optional) – One JSON object per line for each `WordBoundary`/`SentenceBoundary` chunk.

## SubMaker

Build SRT subtitles from boundary chunks:

```ts
const submaker = new SubMaker();

for await (const chunk of tts.stream()) {
  if (chunk.type === "WordBoundary" || chunk.type === "SentenceBoundary") {
    submaker.feed(chunk);
  }
}

const srtString = submaker.get_srt();
```

Use either only `WordBoundary` or only `SentenceBoundary` in a single `SubMaker`; don’t mix.

## Voices

### list_voices(options?)

Returns `Promise<Voice[]>` with all voices. Options: `{ proxy?: string }`.

### VoicesManager

1. **Create:** `const manager = await VoicesManager.create();`  
   Or with a custom list: `VoicesManager.create(customVoiceArray)`.
2. **Find:** `manager.find({ Gender?: "Female"|"Male", Locale?: string, Language?: string })`  
   Returns voices that match all given fields.

## Errors

Catch and narrow by class:

```ts
import { Communicate, exceptions } from "@meewmeew/edge-tts";

try {
  const tts = new Communicate("Hello", "en-US-EmmaMultilingualNeural");
  await tts.save("out.mp3");
} catch (e) {
  if (e instanceof exceptions.NoAudioReceived) {
    console.error("No audio from service");
  } else if (e instanceof exceptions.WebSocketError) {
    console.error("WebSocket failed", e.message);
  } else if (e instanceof exceptions.SkewAdjustmentError) {
    console.error("Clock skew adjusted; retry may work");
  }
  throw e;
}
```

Common exceptions:

- **NoAudioReceived** – Stream ended without any audio (e.g. bad params).
- **WebSocketError** – Connection or protocol error.
- **UnexpectedResponse** / **UnknownResponse** – Unexpected server message.
- **SkewAdjustmentError** – 403 due to clock skew; library may retry once after adjusting.

## Types

- **TTSChunk** – `{ type: "audio", data }` or `{ type: "WordBoundary"|"SentenceBoundary", offset, duration, text }`.
- **Voice** – `Name`, `ShortName`, `Gender`, `Locale`, `SuggestedCodec`, `FriendlyName`, `Status`, `VoiceTag`.
- **VoicesManagerVoice** – `Voice` plus `Language` (derived from `Locale`).
- **CommunicateOptions** – Options object for `Communicate` constructor.
- **Boundary** – `"WordBoundary" | "SentenceBoundary"`.

## Example: stream to HTTP response

```ts
import { Communicate } from "@meewmeew/edge-tts";

export default {
  async fetch(req: Request) {
    const text = new URL(req.url).searchParams.get("text") ?? "Hello";
    const tts = new Communicate(text, "en-US-EmmaMultilingualNeural");
    const chunks: Uint8Array[] = [];
    for await (const msg of tts.stream()) {
      if (msg.type === "audio") chunks.push(msg.data);
    }
    const body = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
    let off = 0;
    for (const c of chunks) {
      body.set(c, off);
      off += c.length;
    }
    return new Response(body, {
      headers: { "Content-Type": "audio/mpeg" },
    });
  },
};
```

## Example: list then speak

```ts
import { list_voices, Communicate } from "@meewmeew/edge-tts";

const voices = await list_voices();
const enUs = voices.filter((v) => v.Locale === "en-US");
console.log(enUs.map((v) => v.ShortName));

const tts = new Communicate("Done.", enUs[0]!.ShortName);
await tts.save("done.mp3");
```

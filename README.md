# @meewmeew/edge-tts

Microsoft Edge’s online text-to-speech for **Node** and **TypeScript**. No browser or Windows required.

- **Stream** audio and word/sentence boundaries over WebSocket
- **Save** to MP3 and optional SRT subtitles or JSONL metadata
- **List** 300+ neural voices and filter by locale, gender, language
- Runs on **Node.js** 18+ with **pnpm**

## Requirements

- [Node.js](https://nodejs.org/) v18+
- [pnpm](https://pnpm.io/) (or npm / yarn)

## Install

```bash
pnpm add @meewmeew/edge-tts
```

Or clone and use from source:

```bash
git clone https://github.com/mewisme/edge-tts
cd edge-tts
pnpm install
```

## Quick start

```ts
import { Communicate, Voice } from "@meewmeew/edge-tts";

const tts = new Communicate("Hello, world!", Voice.en_US_EmmaMultilingualNeural);

// Save to file
await tts.save("hello.mp3");
await tts.save("hello.mp3", "hello.jsonl"); // with metadata
```

## Usage

### Generate speech and save to file

```ts
import { Communicate } from "@meewmeew/edge-tts";

const tts = new Communicate("Your text here.", "en-US-EmmaMultilingualNeural");

// Audio only
await tts.save("output.mp3");

// Audio + word/sentence boundaries as JSONL
await tts.save("output.mp3", "output.jsonl");
```

### Stream chunks (audio + metadata)

```ts
import { Communicate, SubMaker } from "@meewmeew/edge-tts";

const tts = new Communicate("Hello world. How are you?", "en-GB-SoniaNeural");
const submaker = new SubMaker();

for await (const chunk of tts.stream()) {
  if (chunk.type === "audio") {
    // chunk.data is Uint8Array (MP3 bytes)
    process.stdout.write(chunk.data);
  } else if (chunk.type === "WordBoundary" || chunk.type === "SentenceBoundary") {
    submaker.feed(chunk);
  }
}

console.log(submaker.get_srt()); // SRT subtitles
```

### Use the Voice const (autocomplete)

All voice short names are available as `Voice` keys (generated from the API). Use them with `Communicate` for type-safe autocomplete:

```ts
import { Communicate, Voice } from "@meewmeew/edge-tts";

// Voice.en_US_EmmaMultilingualNeural, Voice.en_GB_SoniaNeural, etc.
const tts = new Communicate("Hello.", Voice.en_GB_SoniaNeural);
await tts.save("out.mp3");
```

To regenerate the list (e.g. when Microsoft add new voices):

```bash
pnpm run generate:voices
```

### List voices

```ts
import { list_voices } from "@meewmeew/edge-tts";

const voices = await list_voices();
console.log(voices.length); // 300+
voices.slice(0, 3).forEach((v) => {
  console.log(v.ShortName, v.Gender, v.Locale);
});
```

### Find voices by criteria

```ts
import { VoicesManager } from "@meewmeew/edge-tts";

const manager = await VoicesManager.create();
const enFemale = manager.find({ Language: "en", Gender: "Female" });
const british = manager.find({ Locale: "en-GB" });
```

### Options (rate, volume, pitch, boundary)

```ts
import { Communicate } from "@meewmeew/edge-tts";

const tts = new Communicate("Slower and louder.", "en-US-EmmaMultilingualNeural", {
  rate: "-10%",
  volume: "+20%",
  pitch: "+0Hz",
  boundary: "WordBoundary", // or "SentenceBoundary" (default)
});

await tts.save("out.mp3");
```

## API overview

| Export | Description |
|--------|-------------|
| `Communicate` | Main TTS class: constructor(text, voice?, options?), `stream()`, `save(path, metadataPath?)` |
| `Voice` | Const object of all voice short names (e.g. `Voice.en_US_EmmaMultilingualNeural`); use with `Communicate` |
| `VoiceName` | Type = union of all voice string values |
| `list_voices(options?)` | Returns all voices from the service |
| `VoicesManager` | `VoicesManager.create(customVoices?)`, then `.find({ Gender?, Locale?, Language? })` |
| `SubMaker` | `.feed(TTSChunk)`, `.get_srt()` for SRT from boundary chunks |
| `exceptions` | `EdgeTTSException`, `NoAudioReceived`, `WebSocketError`, `UnexpectedResponse`, etc. |
| `version`, `versionInfo` | Package version |

**Types:** `TTSChunk`, `VoiceInfo` (full voice object from API), `VoiceName`, `VoicesManagerVoice`, `VoicesManagerFind`, `Boundary`, `CommunicateOptions`, `TTSConfig`.

## Project layout

```
src/
  index.ts           # Public API
  constants.ts       # URLs, headers, default voice
  types.ts           # TTSChunk, Voice, etc.
  version.ts
  errors.ts          # Custom exceptions
  config/            # TTS config and validation
    tts-config.ts
  utils/             # Text/SSML helpers
    text.ts
  drm/               # Sec-MS-GEC token, clock skew
  communicate/       # WebSocket TTS streaming
    communicate.ts
  voices/            # list_voices, VoicesManager, Voice const (voice-names.ts)
  subtitle/          # SubMaker, SRT composition
    srt-composer.ts
    submaker.ts
```

## Build

The published package ships compiled JavaScript in `dist/` and type declarations (`.d.ts`). When clients install the library they use the built output; no TypeScript is required at runtime.

From the repo root:

```bash
pnpm run build
```

`prepublishOnly` runs the build automatically before publishing.

## Run the example

From the repo root (after `pnpm run build`):

```bash
pnpm exec tsx examples/speak.ts
pnpm exec tsx examples/speak.ts --list-voices
```

## License

MIT [LICENSE](./LICENSE)

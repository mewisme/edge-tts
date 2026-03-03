#!/usr/bin/env node

import { readFile, writeFile } from "node:fs/promises";
import { Communicate, SubMaker, list_voices } from "./index.js";
import { DEFAULT_VOICE } from "./constants.js";
import { version } from "./version.js";

const icons = {
  success: "✔",
  error: "✗",
  warning: "⚠",
  info: "ℹ",
  running: "➜",
  next: "→",
} as const;

function parseArgs(): {
  text?: string;
  file?: string;
  voice: string;
  listVoices: boolean;
  rate: string;
  volume: string;
  pitch: string;
  writeMedia?: string;
  writeSubtitles?: string;
  proxy?: string;
  version: boolean;
} {
  const argv = process.argv.slice(2);
  const out: {
    text?: string;
    file?: string;
    voice: string;
    listVoices: boolean;
    rate: string;
    volume: string;
    pitch: string;
    writeMedia?: string;
    writeSubtitles?: string;
    proxy?: string;
    version: boolean;
  } = {
    voice: DEFAULT_VOICE,
    listVoices: false,
    rate: "+0%",
    volume: "+0%",
    pitch: "+0Hz",
    version: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "-t" || arg === "--text") {
      out.text = argv[++i] ?? "";
    } else if (arg === "-f" || arg === "--file") {
      out.file = argv[++i];
    } else if (arg === "-v" || arg === "--voice") {
      out.voice = argv[++i] ?? DEFAULT_VOICE;
    } else if (arg === "-l" || arg === "--list-voices") {
      out.listVoices = true;
    } else if (arg === "--rate") {
      out.rate = argv[++i] ?? "+0%";
    } else if (arg === "--volume") {
      out.volume = argv[++i] ?? "+0%";
    } else if (arg === "--pitch") {
      out.pitch = argv[++i] ?? "+0Hz";
    } else if (arg === "--write-media") {
      out.writeMedia = argv[++i];
    } else if (arg === "--write-subtitles") {
      out.writeSubtitles = argv[++i];
    } else if (arg === "--proxy") {
      out.proxy = argv[++i];
    } else if (arg === "--version") {
      out.version = true;
    }
  }
  return out;
}

async function readStdin(): Promise<string> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf-8");
}

async function main(): Promise<void> {
  const args = parseArgs();

  if (args.version) {
    console.log(`edge-tts ${version}`);
    return;
  }

  if (args.listVoices) {
    const voices = await list_voices({ proxy: args.proxy });
    const sorted = voices.slice().sort((a, b) => a.ShortName.localeCompare(b.ShortName));
    for (const v of sorted) {
      console.log(`${v.ShortName}\t${v.Gender}\t${v.Locale}`);
    }
    return;
  }

  let text: string;
  if (args.file !== undefined) {
    if (args.file === "-" || args.file === "/dev/stdin") {
      text = await readStdin();
    } else {
      text = await readFile(args.file, "utf-8");
    }
  } else if (args.text !== undefined) {
    text = args.text;
  } else {
    console.error(`${icons.error} Error: Missing -t <text> or -f <file>`);
    console.error(`${icons.info} Usage: edge-tts -t <text> | -f <file> [options]`);
    console.error(`   ${icons.next} edge-tts --list-voices`);
    console.error(`   ${icons.next} edge-tts --version`);
    process.exit(1);
  }

  const communicate = new Communicate(text, args.voice, {
    rate: args.rate,
    volume: args.volume,
    pitch: args.pitch,
    proxy: args.proxy,
  });
  const submaker = new SubMaker();

  if (args.writeMedia && args.writeMedia !== "-") {
    console.error(`${icons.running} Running TTS...`);
    await communicate.save(args.writeMedia, args.writeSubtitles);
    console.error(`${icons.success} Success: Wrote ${args.writeMedia}`);
    if (args.writeSubtitles) console.error(`${icons.success} Success: Wrote ${args.writeSubtitles}`);
  } else {
    if (process.stdout.isTTY) {
      console.error(`${icons.warning} Warning: Writing binary audio to terminal. Use --write-media <file> to save to a file.`);
    }
    console.error(`${icons.running} Running TTS...`);
    const audioChunks: Uint8Array[] = [];
    for await (const chunk of communicate.stream()) {
      if (chunk.type === "audio") {
        audioChunks.push(chunk.data);
      } else if (chunk.type === "WordBoundary" || chunk.type === "SentenceBoundary") {
        submaker.feed(chunk);
      }
    }
    const out = new Uint8Array(audioChunks.reduce((s, c) => s + c.length, 0));
    let off = 0;
    for (const c of audioChunks) {
      out.set(c, off);
      off += c.length;
    }
    process.stdout.write(out);
    if (args.writeSubtitles && args.writeSubtitles !== "-") {
      await writeFile(args.writeSubtitles, submaker.get_srt());
      console.error(`${icons.success} Success: Wrote ${args.writeSubtitles}`);
    } else if (args.writeSubtitles === "-") {
      console.error(submaker.get_srt());
    }
  }
}

main().catch((err) => {
  console.error(`${icons.error} Error:`, err);
  process.exit(1);
});

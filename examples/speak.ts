#!/usr/bin/env node

import { Communicate, SubMaker, Voice, list_voices } from "../src/index.js";

const TEXT = "Hello world! This is Edge TTS from Node.";
const VOICE = Voice.en_US_EmmaMultilingualNeural;
const OUTPUT_MP3 = "test.mp3";
const OUTPUT_SRT = "test.srt";

async function main() {
  if (process.argv.includes("--list-voices")) {
    const voices = await list_voices();
    console.log(`Found ${voices.length} voices. First 5:`);
    for (const v of voices.slice(0, 5)) {
      console.log(`  ${v.ShortName} (${v.Gender}, ${v.Locale})`);
    }
    return;
  }

  const communicate = new Communicate(TEXT, VOICE);
  const submaker = new SubMaker();

  console.log("Streaming TTS...");
  let audioSize = 0;
  for await (const chunk of communicate.stream()) {
    if (chunk.type === "audio") {
      audioSize += chunk.data.length;
    } else if (chunk.type === "WordBoundary" || chunk.type === "SentenceBoundary") {
      submaker.feed(chunk);
    }
  }
  console.log(`Received ${audioSize} bytes of audio.`);

  const communicate2 = new Communicate("Short clip.", VOICE);
  await communicate2.save(OUTPUT_MP3, OUTPUT_SRT);
  console.log(`Wrote ${OUTPUT_MP3} and ${OUTPUT_SRT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

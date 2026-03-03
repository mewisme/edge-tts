#!/usr/bin/env node

import { list_voices } from "../src/index.js";
import { writeFile } from "node:fs/promises";

function toKey(shortName: string): string {
  return shortName.replace(/-/g, "_").replace(/[^a-zA-Z0-9_]/g, "_");
}

async function main() {
  console.log("Fetching voices from Edge TTS...");
  const voices = await list_voices();
  console.log(`Got ${voices.length} voices.`);

  const entries = voices
    .map((v) => {
      const key = toKey(v.ShortName);
      return `  ${key}: "${v.ShortName}",`;
    })
    .join("\n");

  const content = `// AUTO-GENERATED: pnpm run generate:voices

export const Voice = {
${entries}
} as const;

export type VoiceName = (typeof Voice)[keyof typeof Voice];
`;

  const outPath = "src/voices/voice-names.ts";
  await writeFile(outPath, content);
  console.log(`Wrote ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

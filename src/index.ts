export { Communicate, type CommunicateOptions } from "./communicate/index.js";
export { SubMaker } from "./subtitle/index.js";
export { list_voices, VoicesManager, Voice, type VoiceName } from "./voices/index.js";
export * as exceptions from "./errors.js";
export { version, versionInfo } from "./version.js";

export type { TTSChunk, Voice as VoiceInfo, VoicesManagerVoice, VoicesManagerFind } from "./types.js";
export type { Boundary } from "./config/index.js";
export { TTSConfig } from "./config/index.js";

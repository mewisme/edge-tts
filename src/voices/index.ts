export { Voice, type VoiceName } from "./voice-names.js";

import { SEC_MS_GEC_VERSION, VOICE_HEADERS, VOICE_LIST } from "../constants.js";
import { DRM } from "../drm/index.js";
import type { Voice, VoicesManagerFind, VoicesManagerVoice } from "../types.js";

async function fetchVoicesList(proxy?: string): Promise<Voice[]> {
  const url = `${VOICE_LIST}&Sec-MS-GEC=${DRM.generate_sec_ms_gec()}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`;
  const headers = DRM.headers_with_muid(VOICE_HEADERS);
  const res = await fetch(url, { headers });
  if (!res.ok) {
    if (res.status === 403) {
      DRM.handle_client_response_error(res);
      return fetchVoicesList(proxy);
    }
    throw new Error(`Voice list request failed: ${res.status} ${res.statusText}`);
  }
  const data = (await res.json()) as Record<string, unknown>[];
  const voices: Voice[] = [];
  for (const v of data) {
    const voice = v as Record<string, unknown>;
    if (!voice.VoiceTag || typeof voice.VoiceTag !== "object") {
      voice.VoiceTag = {};
    }
    const tag = voice.VoiceTag as Record<string, unknown>;
    if (!Array.isArray(tag.ContentCategories)) tag.ContentCategories = [];
    if (!Array.isArray(tag.VoicePersonalities)) tag.VoicePersonalities = [];
    voices.push(voice as unknown as Voice);
  }
  return voices;
}

export async function list_voices(options?: { proxy?: string }): Promise<Voice[]> {
  return fetchVoicesList(options?.proxy);
}

export class VoicesManager {
  voices: VoicesManagerVoice[] = [];
  private calledCreate = false;

  static async create(customVoices?: Voice[]): Promise<VoicesManager> {
    const self = new VoicesManager();
    const list = customVoices ?? (await list_voices());
    self.voices = list.map((voice) => ({
      ...voice,
      Language: voice.Locale.split("-")[0] ?? voice.Locale,
    }));
    self.calledCreate = true;
    return self;
  }

  find(criteria: VoicesManagerFind): VoicesManagerVoice[] {
    if (!this.calledCreate) {
      throw new Error("VoicesManager.find() called before VoicesManager.create()");
    }
    return this.voices.filter((voice) => {
      for (const [k, v] of Object.entries(criteria)) {
        if (v === undefined) continue;
        if ((voice as unknown as Record<string, unknown>)[k] !== v) return false;
      }
      return true;
    });
  }
}

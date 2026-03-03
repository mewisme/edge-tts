import { createHash, randomBytes } from "crypto";
import { TRUSTED_CLIENT_TOKEN } from "../constants.js";
import { SkewAdjustmentError } from "../errors.js";

const WIN_EPOCH = 11644473600;
const S_TO_NS = 1e9;

export class DRM {
  static clock_skew_seconds = 0;

  static adj_clock_skew_seconds(skew_seconds: number): void {
    DRM.clock_skew_seconds += skew_seconds;
  }

  static get_unix_timestamp(): number {
    return Date.now() / 1000 + DRM.clock_skew_seconds;
  }

  static parse_rfc2616_date(date: string): number | null {
    try {
      const parsed = new Date(date);
      if (Number.isNaN(parsed.getTime())) return null;
      return Math.floor(parsed.getTime() / 1000);
    } catch {
      return null;
    }
  }

  static handle_client_response_error(response: Response): void {
    const serverDate = response.headers.get("Date") ?? response.headers.get("date");
    if (serverDate == null || typeof serverDate !== "string") {
      throw new SkewAdjustmentError("No server date in headers.");
    }
    const server_date_parsed = DRM.parse_rfc2616_date(serverDate);
    if (server_date_parsed == null) {
      throw new SkewAdjustmentError(`Failed to parse server date: ${serverDate}`);
    }
    const client_date = DRM.get_unix_timestamp();
    DRM.adj_clock_skew_seconds(server_date_parsed - client_date);
  }

  static generate_sec_ms_gec(): string {
    let ticks = DRM.get_unix_timestamp();
    ticks += WIN_EPOCH;
    ticks -= ticks % 300;
    ticks *= S_TO_NS / 100;
    const str_to_hash = `${Math.floor(ticks)}${TRUSTED_CLIENT_TOKEN}`;
    return createHash("sha256").update(str_to_hash, "ascii").digest("hex").toUpperCase();
  }

  static generate_muid(): string {
    return randomBytes(16).toString("hex").toUpperCase();
  }

  static headers_with_muid(headers: Record<string, string>): Record<string, string> {
    const combined = { ...headers };
    if ("Cookie" in combined) {
      throw new Error("Cookie must not be in headers");
    }
    combined["Cookie"] = `muid=${DRM.generate_muid()};`;
    return combined;
  }
}

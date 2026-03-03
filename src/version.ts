export const version = "7.2.7";
export const versionInfo: readonly [number, number, number] = version
  .split(".")
  .map((n) => parseInt(n, 10)) as [number, number, number];

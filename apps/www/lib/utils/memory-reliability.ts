// Keep the release core and prerelease capture groups shared with PostgreSQL.
// Unknown versions cannot establish that the memory measurement fixes are present.
export const HARNESS_VERSION_PATTERN =
  '^(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)' +
  '(-[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?' +
  '(?:\\+[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?$';

export function isMemoryReliable(
  harnessVersion: string,
  runtimeName: string,
  osName: string,
): boolean {
  const match = new RegExp(HARNESS_VERSION_PATTERN).exec(harnessVersion);
  if (!match || match[0] !== harnessVersion) return false;

  const [major, minor, patch] = match.slice(1, 4).map(BigInt);
  const after = (minimumPatch: bigint) =>
    major > 0n || (major === 0n && (minor > 1n || (minor === 1n && patch > minimumPatch)));

  if (runtimeName === 'llama.cpp' && !after(16n)) return false;
  if (osName.toLowerCase() === 'macos') return true;
  return after(19n) || (major === 0n && minor === 1n && patch === 19n && !match[4]);
}

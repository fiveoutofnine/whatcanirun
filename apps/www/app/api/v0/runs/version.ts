/**
 * Compare dotted version strings numerically, segment by segment.
 *
 * Plain string comparison is lexicographic, so it misorders versions
 * whose segments differ in width (e.g. '0.1.9' > '0.1.19' and
 * '0.1.100' < '0.1.19' as strings). Missing segments count as 0, a
 * leading 'v' is ignored, and a pre-release suffix (e.g. '-beta')
 * sorts before the corresponding release.
 */
export function isVersionLessThan(version: string, minimum: string): boolean {
  const parse = (value: string) => {
    const [core, ...prerelease] = value.trim().replace(/^v/i, '').split('-');
    return {
      segments: core.split('.').map((segment) => {
        const parsed = Number.parseInt(segment, 10);
        return Number.isFinite(parsed) ? parsed : 0;
      }),
      prerelease: prerelease.join('-'),
    };
  };

  const current = parse(version);
  const target = parse(minimum);
  const length = Math.max(current.segments.length, target.segments.length);

  for (let i = 0; i < length; i++) {
    const difference = (current.segments[i] ?? 0) - (target.segments[i] ?? 0);
    if (difference !== 0) return difference < 0;
  }

  return current.prerelease !== '' && target.prerelease === '';
}

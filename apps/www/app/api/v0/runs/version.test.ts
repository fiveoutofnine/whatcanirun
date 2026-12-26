import { isVersionLessThan } from './version';
import { describe, expect, test } from 'bun:test';

describe('isVersionLessThan', () => {
  test('compares segments numerically, not lexicographically', () => {
    // String comparison gets both of these backwards.
    expect(isVersionLessThan('0.1.9', '0.1.19')).toBe(true);
    expect(isVersionLessThan('0.1.100', '0.1.19')).toBe(false);
  });

  test('treats the minimum itself as not less', () => {
    expect(isVersionLessThan('0.1.19', '0.1.19')).toBe(false);
    expect(isVersionLessThan('0.1.20', '0.1.19')).toBe(false);
    expect(isVersionLessThan('0.1.18', '0.1.19')).toBe(true);
  });

  test('compares major and minor segments before patch', () => {
    expect(isVersionLessThan('0.0.99', '0.1.19')).toBe(true);
    expect(isVersionLessThan('0.2.0', '0.1.19')).toBe(false);
    expect(isVersionLessThan('1.0.0', '0.1.19')).toBe(false);
  });

  test('handles missing segments, a leading v, and pre-releases', () => {
    expect(isVersionLessThan('0.1', '0.1.19')).toBe(true);
    expect(isVersionLessThan('v0.1.9', '0.1.19')).toBe(true);
    expect(isVersionLessThan('0.1.19-beta', '0.1.19')).toBe(true);
    expect(isVersionLessThan('0.1.19', '0.1.19-beta')).toBe(false);
  });
});

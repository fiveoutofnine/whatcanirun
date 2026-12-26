import { describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readGgufMetadata } from './gguf';

// Minimal GGUF header with a single `general.file_type` KV pair.
// `general.file_type` is a llama.cpp `GGMLFType` enum value, where
// MOSTLY_Q8_0 = 7, MOSTLY_Q5_0 = 8, and MOSTLY_Q5_1 = 9.
function ggufWithFileType(fileType: number): Uint8Array {
  const key = new TextEncoder().encode('general.file_type');
  const buffer = new ArrayBuffer(4 + 4 + 8 + 8 + 8 + key.length + 4 + 4);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let offset = 0;
  view.setUint32(offset, 0x46554747, true); // "GGUF" magic
  offset += 4;
  view.setUint32(offset, 3, true); // version
  offset += 4;
  view.setBigUint64(offset, 0n, true); // tensor count
  offset += 8;
  view.setBigUint64(offset, 1n, true); // KV count
  offset += 8;
  view.setBigUint64(offset, BigInt(key.length), true);
  offset += 8;
  bytes.set(key, offset);
  offset += key.length;
  view.setUint32(offset, 4, true); // value type: UINT32
  offset += 4;
  view.setUint32(offset, fileType, true);
  return bytes;
}

describe('readGgufMetadata file_type mapping', () => {
  test.each([
    [7, 'q8_0'],
    [8, 'q5_0'],
    [9, 'q5_1'],
  ])('maps general.file_type %i to %s', async (fileType, quant) => {
    const dir = mkdtempSync(join(tmpdir(), 'gguf-test-'));
    const path = join(dir, 'model.gguf');
    try {
      writeFileSync(path, ggufWithFileType(fileType));
      const metadata = await readGgufMetadata(path);
      expect(metadata?.fileType).toBe(fileType);
      expect(metadata?.quant).toBe(quant);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

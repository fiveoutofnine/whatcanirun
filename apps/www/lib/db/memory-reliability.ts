import { sql, type SQLWrapper } from 'drizzle-orm';

import { HARNESS_VERSION_PATTERN } from '@/lib/utils/memory-reliability';

export function isMemoryReliableSql(
  harnessVersion: SQLWrapper,
  runtimeName: SQLWrapper,
  osName: SQLWrapper,
) {
  const parts = sql`regexp_match(${harnessVersion}, ${HARNESS_VERSION_PATTERN})`;
  // Cast only matched digit groups, so malformed versions never cause cast errors.
  const core = sql`(${parts})[1:3]::numeric[]`;
  return sql<boolean>`COALESCE(
    ${core} IS NOT NULL
    AND (${runtimeName} != 'llama.cpp' OR ${core} > ARRAY[0, 1, 16]::numeric[])
    AND (LOWER(${osName}) = 'macos'
      OR ${core} > ARRAY[0, 1, 19]::numeric[]
      OR (${core} = ARRAY[0, 1, 19]::numeric[] AND (${parts})[4] IS NULL)),
    false
  )`;
}

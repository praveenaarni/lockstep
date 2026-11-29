/**
 * Usage: npm run validate -- rooms/study.json [more files...]
 * Prints every problem in each room file. Exit code 1 if any file is invalid.
 */
import { validateFile } from './load';

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('usage: npm run validate -- <room.json> [...]');
  process.exit(2);
}
let failed = false;
for (const file of files) {
  let result;
  try {
    result = validateFile(file);
  } catch (e) {
    console.log(`${file}: cannot read: ${(e as Error).message}`);
    failed = true;
    continue;
  }
  console.log(`${file}: ${result.ok ? 'valid' : `${result.errors.length} error(s)`}`);
  for (const err of result.errors) console.log(`  error: ${err}`);
  for (const w of result.warnings) console.log(`  warning: ${w}`);
  if (!result.ok) failed = true;
}
process.exit(failed ? 1 : 0);

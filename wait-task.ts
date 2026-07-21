import { execSync } from 'child_process';
try {
  const out = execSync('npx tsx test-anon-del.ts', { stdio: 'pipe' });
  console.log(out.toString());
} catch(e) {
  console.log(e.stdout?.toString());
  console.log(e.stderr?.toString());
}

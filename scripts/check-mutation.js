import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

// Demonstrate that the real reservation ownership regression detects an IDOR.
// Only a disposable synthetic copy is modified. The application source is never weakened.
const fixture=mkdtempSync(join(tmpdir(),'eventgumbo-mutation-'));
try{
  mkdirSync(join(fixture,'lib'));mkdirSync(join(fixture,'tests'));
  for(const file of ['package.json','server.js','lib/security.js','lib/payments.js','lib/static.js','tests/application.test.js'])copyFileSync(file,join(fixture,file));
  const source=readFileSync('lib/store.js','utf8'),original="quote && quote.planner_id === userId, 'Quote not found.'";
  assert.ok(source.includes(original),'Expected ownership guard not found; review the mutation check after changes.');
  writeFileSync(join(fixture,'lib/store.js'),source.replace(original,"quote, 'Quote not found.'"));
  const result=spawnSync(process.execPath,['--test','--test-name-pattern=quote acceptance is owner-only','tests/application.test.js'],{cwd:fixture,encoding:'utf8',timeout:60000});
  assert.equal(result.status,1,'The test must fail when reservation ownership is deliberately removed.');
  assert.match(result.stdout+result.stderr,/200\s*!==\s*404/,'The test must fail for the unauthorized quote acceptance.');
  console.log(JSON.stringify({tool:'eventgumbo-security-mutation/1',checkedAt:new Date().toISOString(),result:'pass',syntheticDefect:'Removed reservation owner guard in an isolated temporary fixture',observed:'Regression rejected unauthorized acceptance: expected 404, observed 200',originalSourceUnchanged:true},null,2));
}finally{rmSync(fixture,{recursive:true,force:true});}

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

// Bounded source rules and secret-pattern checks, not a general-purpose SAST guarantee.
const skipped = new Set(['.git','.blocpod','node_modules','.data']);
function files(directory='.') { return readdirSync(directory,{withFileTypes:true}).flatMap(entry=>skipped.has(entry.name)?[]:entry.isDirectory()?files(join(directory,entry.name)):[join(directory,entry.name)]); }
const source = files().filter(path=>/\.(?:js|html|css|json|ya?ml|md|svg|txt)$/.test(path));
const rules = [
  ['dynamic-code',/\b(?:eval|Function)\s*\(/],
  ['unsafe-html-assignment',/\.outerHTML\s*=/],
  ['document-write',/document\.write\s*\(/],
  ['browser-secret-storage',/(?:localStorage|sessionStorage)\.(?:setItem|getItem)\s*\(/],
  ['frontend-network-destination',/fetch\s*\(\s*['"]https?:\/\//],
  ['shell-in-runtime',/from\s+['"]node:child_process/],
  ['sql-template-interpolation',/\.prepare\(\s*`[^`]*\$\{/]
];
const secretRules = [
  ['private-key',/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ['stripe-secret',/\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{20,}/],
  ['github-token',/\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,})/],
  ['cloud-access-key',/\bAKIA[0-9A-Z]{16}\b/],
  ['credential-url',/https?:\/\/[^\s/:]+:[^\s/@]+@/]
];
const findings=[];
for(const path of source){
  const data=readFileSync(path,'utf8');
  if(/^(?:lib\/.*|server|app|script)\.js$/.test(path))for(const [rule,pattern] of rules)if(pattern.test(data))findings.push({scope:'runtime',path,rule});
  for(const [rule,pattern] of secretRules)if(pattern.test(data))findings.push({scope:'current',path,rule});
}
let historyBlobs=0;
try{
  const rows=execFileSync('git',['rev-list','--objects','--all'],{encoding:'utf8',maxBuffer:8*1024*1024}).trim().split('\n');
  for(const row of rows){const [sha,...parts]=row.split(' ');if(!parts.length)continue;
    const type=execFileSync('git',['cat-file','-t',sha],{encoding:'utf8'}).trim();if(type!=='blob')continue;
    const data=execFileSync('git',['cat-file','-p',sha],{encoding:'utf8',maxBuffer:4*1024*1024});historyBlobs++;
    for(const [rule,pattern] of secretRules)if(pattern.test(data))findings.push({scope:'history',object:sha,path:parts.join(' '),rule});
  }
}catch{findings.push({scope:'history',rule:'history-scan-could-not-complete'});}
const pkg=JSON.parse(readFileSync('package.json','utf8'));
const packages=Object.keys(JSON.parse(readFileSync('package-lock.json','utf8')).packages);
const npmDependencies=Object.keys({...pkg.dependencies,...pkg.devDependencies});
if(npmDependencies.length||packages.some(p=>p!==''))findings.push({scope:'dependencies',rule:'unexpected-dependency-requires-advisory-review'});
console.log(JSON.stringify({tool:'eventgumbo-bounded-source-audit/1',checkedAt:new Date().toISOString(),runtime:process.version,currentFiles:source.length,historyBlobs,npmDependencies,findings,limitations:['Rule-based checks and manual data-flow review complement tests; this is not full SAST.','Runtime/OS/browser advisories and production configuration require separate review.','HTML templates use a centralized escaping helper; these sinks require manual review.']},null,2));
if(findings.length)process.exitCode=1;

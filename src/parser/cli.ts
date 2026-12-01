// Usage: npm run parse -- samples/bob.ink
import { readFileSync } from 'node:fs';
import { parseInk } from './parseInk';

const file = process.argv[2];
if (!file) {
  console.error('Usage: npm run parse -- <file.ink>');
  process.exit(1);
}
const { story, warnings } = parseInk(readFileSync(file, 'utf8'));
const name = new Map(story.nodes.map((n) => [n.id, n.title]));

console.log('\nVARIABLES');
for (const v of story.variables) console.log(`  ${v.kind} ${v.name} = ${v.value}`);

console.log('\nNODES');
for (const n of story.nodes) {
  console.log(`  [${n.kind}] ${n.title}  (line ${n.line})`);
  for (const s of n.sections) for (const l of s.lines) console.log(`      ${s.kind}: ${l}`);
}

console.log('\nCONNECTIONS');
for (const e of story.edges) {
  console.log(`  ${name.get(e.from)}  --${e.type}${e.implicit ? ' (implicit)' : ''}-->  ${name.get(e.to)}`);
}
if (warnings.length) {
  console.log('\nWARNINGS');
  warnings.forEach((w) => console.log('  ' + w));
}
console.log();

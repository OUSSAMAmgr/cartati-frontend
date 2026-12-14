// Extrait des contrats épinglés (.contracts/) ce que les interceptors doivent savoir de chaque opération :
//   - x-timeout-ms : budget de réponse (timeoutInterceptor) ;
//   - en-tête Idempotency-Key déclaré : la requête peut être rejouée sans double effet (retryInterceptor).
// Écrit projects/shared/src/lib/http/contract-operations.generated.ts (versionné, vérifié par la CI).
// Usage : node scripts/contract-operations.mjs user acquirer switch token issuer
import { readFileSync, writeFileSync } from 'node:fs';
import yaml from 'js-yaml';

const specs = process.argv.slice(2);
const methods = ['get', 'post', 'put', 'patch', 'delete'];
const out = 'projects/shared/src/lib/http/contract-operations.generated.ts';

function resolveParam(doc, param) {
  if (!param.$ref) return param;
  const name = param.$ref.split('/').pop();
  return doc.components?.parameters?.[name] ?? {};
}

const operations = [];
for (const spec of specs) {
  const doc = yaml.load(readFileSync(`.contracts/${spec}.yaml`, 'utf8'));
  for (const [path, item] of Object.entries(doc.paths ?? {})) {
    for (const method of methods) {
      const op = item[method];
      if (!op) continue;
      const params = [...(item.parameters ?? []), ...(op.parameters ?? [])].map((p) => resolveParam(doc, p));
      operations.push({
        method: method.toUpperCase(),
        path,
        operationId: `${spec}.${op.operationId}`,
        timeoutMs: op['x-timeout-ms'] ?? null,
        idempotencyKey: params.some((p) => p.in === 'header' && p.name?.toLowerCase() === 'idempotency-key'),
      });
    }
  }
}

// Un chemin littéral (/cards/virtual) passe avant un chemin à variable (/cards/{id}) qui le recouvre.
const literalSegments = (path) => path.split('/').filter((s) => s && !s.startsWith('{')).length;
operations.sort((a, b) => literalSegments(b.path) - literalSegments(a.path) || a.path.localeCompare(b.path)
  || a.method.localeCompare(b.method));

const toPattern = (path) => '^' + path.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{[^}]+\}/g, '[^/]+') + '$';

const version = readFileSync('.contracts/VERSION', 'utf8').trim();
const lines = operations.map((o) =>
  `  { method: '${o.method}', path: '${o.path}', pattern: /${toPattern(o.path).replace(/\//g, '\\/')}/, ` +
  `operationId: '${o.operationId}', timeoutMs: ${o.timeoutMs}, idempotencyKey: ${o.idempotencyKey} },`);

writeFileSync(out, `// Généré par scripts/contract-operations.mjs depuis les contrats ${version}. Ne pas modifier à la main.
/* eslint-disable */
import type { ContractOperation } from './contract-operation';

export const CONTRACTS_VERSION = '${version}';

export const CONTRACT_OPERATIONS: readonly ContractOperation[] = [
${lines.join('\n')}
];
`);
console.log(`  - ${operations.length} opérations → ${out}`);

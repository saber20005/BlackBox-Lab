// Fail-closed supply-chain gates for BLACKBOX Firebase Functions (Issue #110).
// Keep this separate from the npm command so malformed/partial audit JSON cannot pass as zero findings.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const PATCHED_DRIVER = '0.8.3';
const SEVERITIES = ['info', 'low', 'moderate', 'high', 'critical'];
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));

export function verifyAuditReport(report) {
  if (!isRecord(report)) throw Error('npm audit response must be a JSON object');
  if (report.error !== undefined && report.error !== null) {
    throw Error('npm audit reported an error: ' + JSON.stringify(report.error).slice(0, 300));
  }
  const counts = report.metadata?.vulnerabilities;
  if (!isRecord(counts) || !isRecord(report.vulnerabilities)) {
    throw Error('npm audit response is missing metadata.vulnerabilities or vulnerabilities');
  }
  for (const name of [...SEVERITIES, 'total']) {
    if (!Number.isSafeInteger(counts[name]) || counts[name] < 0) {
      throw Error('npm audit is missing a valid count for ' + name);
    }
  }
  const sum = SEVERITIES.reduce((n, name) => n + counts[name], 0);
  if (sum !== counts.total) throw Error('npm audit counts do not reconcile');
  for (const [name, finding] of Object.entries(report.vulnerabilities)) {
    if (!isRecord(finding) || !SEVERITIES.includes(finding.severity)) {
      throw Error('npm audit has an invalid finding for ' + name);
    }
    if (finding.severity === 'high' || finding.severity === 'critical') {
      throw Error('npm audit found a ' + finding.severity + ' vulnerability in ' + name);
    }
  }
  if (counts.high !== 0 || counts.critical !== 0) {
    throw Error('npm audit high/critical counts must be zero');
  }
  return counts;
}

export function verifyDriverLock(manifest, lockfile, installedDriver) {
  const pinned = manifest?.overrides?.['websocket-driver'];
  if (pinned !== PATCHED_DRIVER) {
    throw Error('websocket-driver override must remain ' + PATCHED_DRIVER + ' until security review');
  }
  if (!isRecord(lockfile) || !isRecord(lockfile.packages)) {
    throw Error('Functions package-lock.json has no packages map');
  }
  const drivers = Object.entries(lockfile.packages).filter(([path]) =>
    /(?:^|\/)node_modules\/websocket-driver$/.test(path));
  if (drivers.length === 0) throw Error('websocket-driver missing from Functions lockfile');
  for (const [path, entry] of drivers) {
    if (entry?.version !== pinned || typeof entry.integrity !== 'string' ||
        !/^sha512-/.test(entry.integrity)) {
      throw Error('Unpatched or unverifiable websocket-driver at ' + path);
    }
  }
  if (installedDriver?.version !== pinned) {
    throw Error('Installed websocket-driver differs from reviewed lockfile pin');
  }
  return {version: pinned, lockedCopies: drivers.length};
}

function main(args) {
  if (args[0] === '--lock' && args.length === 1) {
    const outcome = verifyDriverLock(
      readJson('functions/package.json'),
      readJson('functions/package-lock.json'),
      readJson('functions/node_modules/websocket-driver/package.json'));
    console.log('Verified installed websocket-driver: ' + JSON.stringify(outcome));
    return;
  }
  if (args[0] === '--audit' && args.length === 2) {
    const counts = verifyAuditReport(readJson(args[1]));
    console.log('BLACKBOX Functions npm audit counts: ' + JSON.stringify(counts));
    return;
  }
  throw Error('Usage: node scripts/check-functions-security.mjs --lock | --audit <audit.json>');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error('Functions security gate FAILED: ' + error.message); process.exitCode = 1; }
}

/** Tier A Stego Suite Challenge mutations; runs only in a temporary copy. */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const temporary = mkdtempSync(join(tmpdir(), 'stego-suite-challenge-mutations-'));
const challenge = 'src/stego-challenge.ts';
const tests = ['src/stego-challenge.test.ts'];
const originals = { [challenge]: readFileSync(join(root, challenge), 'utf8') };
const digest = (value) => createHash('sha256').update(value).digest('hex');
const lockedRunner = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'))
  .packages['node_modules/crypto-lab-hidden-bit'];

const owners = {
  'inverted scorer': 'exposes only copied public fields and scores exact integer guesses',
  'fixed hidden bit': 'exposes only copied public fields and scores exact integer guesses',
  'cover seed ignored': 'draws a fresh cover in every game: seed, source size and window',
  'cover source width fixed': 'draws a fresh cover in every game: seed, source size and window',
  'cover source height fixed': 'draws a fresh cover in every game: seed, source size and window',
  'cover window left edge fixed': 'draws a fresh cover in every game: seed, source size and window',
  'cover window top edge fixed': 'draws a fresh cover in every game: seed, source size and window',
  'cover window cut with the wrong row length': 'draws a fresh cover in every game: seed, source size and window',
  'short cover randomness accepted': 'draws a fresh cover in every game: seed, source size and window',
  'cover randomness ignored': 'draws a fresh cover in every game: seed, source size and window',
  'marked class returns cover': "uses the lab's sample picture and real spatial embedder with fresh payload bytes",
  'payload bit order reversed': "uses the lab's sample picture and real spatial embedder with fresh payload bytes",
  'payload randomness ignored': "uses the lab's sample picture and real spatial embedder with fresh payload bytes",
  'short payload randomness accepted': "uses the lab's sample picture and real spatial embedder with fresh payload bytes",
  'hidden class metadata exposed': 'exposes only copied public fields and scores exact integer guesses',
  'returned bytes alias retained image': 'keeps fixture and returned bytes independent while erasing only retained private data',
  'invalid dimensions accepted': 'rejects wrong return types, malformed fixtures and post-close calls',
  'invalid RGB length accepted': 'rejects wrong return types, malformed fixtures and post-close calls',
  'wrong payload rate accepted': 'rejects wrong return types, malformed fixtures and post-close calls',
  'public argument accepted': 'fails closed on arguments, repeat calls and sticky failures',
  'second query permitted': 'fails closed on arguments, repeat calls and sticky failures',
  'forgotten sticky failure': 'fails closed on arguments, repeat calls and sticky failures',
  'game remains open after scoring': 'rejects wrong return types, malformed fixtures and post-close calls',
  'invalid answer accepted': 'rejects wrong return types, malformed fixtures and post-close calls',
};

const mutations = [
  ['inverted scorer', [[challenge, 'const won = guess === bit;', 'const won = guess !== bit;']]],
  ['fixed hidden bit', [[challenge, 'return (sample[0]! & 1) as Bit;', 'return 0;']]],
  ['cover seed ignored', [[challenge, 'const seed = ((random[0]! << 24) | (random[1]! << 16) | (random[2]! << 8) | random[3]!) >>> 0;', 'const seed = 37;']]],
  ['cover source width fixed', [[challenge, 'const sourceWidth = WIDTH + (word(4) % SOURCE_SIZES);', 'const sourceWidth = WIDTH + 0 * (word(4) % SOURCE_SIZES);']]],
  ['cover source height fixed', [[challenge, 'const sourceHeight = HEIGHT + (word(6) % SOURCE_SIZES);', 'const sourceHeight = HEIGHT + 0 * (word(6) % SOURCE_SIZES);']]],
  ['cover window left edge fixed', [[challenge, 'const x = word(8) % (sourceWidth - WIDTH + 1);', 'const x = 0 * word(8) % (sourceWidth - WIDTH + 1);']]],
  ['cover window top edge fixed', [[challenge, 'const y = word(10) % (sourceHeight - HEIGHT + 1);', 'const y = 0 * word(10) % (sourceHeight - HEIGHT + 1);']]],
  ['cover window cut with the wrong row length', [[challenge, 'const start = ((y + row) * sourceWidth + x) * 4;', 'const start = ((y + row) * WIDTH + x) * 4;']]],
  ['short cover randomness accepted', [[challenge, 'random.length !== COVER_PARAMETER_BYTES', 'random.length < 0']]],
  ['cover randomness ignored', [[challenge, 'const cover = sampleCover(coverParameters(platform.randomBytes(COVER_PARAMETER_BYTES)));', 'const cover = sampleCover(coverParameters((platform.randomBytes(COVER_PARAMETER_BYTES), new Uint8Array(COVER_PARAMETER_BYTES))));']]],
  ['marked class returns cover', [[challenge, 'if (bit === 0) {', 'if (true) {']]],
  ['payload bit order reversed', [[challenge, 'const bits = bytesToBits(random).slice(0, bitCount);', 'const bits = bytesToBits(random).reverse().slice(0, bitCount);']]],
  ['payload randomness ignored', [[challenge, 'const random = platform.randomBytes(Math.ceil(bitCount / 8));', 'const random = new Uint8Array(Math.ceil(bitCount / 8));']]],
  ['short payload randomness accepted', [[challenge, 'if (!(random instanceof Uint8Array) || random.length !== Math.ceil(bitCount / 8)) {', 'if (false && (!(random instanceof Uint8Array) || random.length !== Math.ceil(bitCount / 8))) {']]],
  ['hidden class metadata exposed', [[challenge, '          threshold: DETECT_THRESHOLD,', '          threshold: DETECT_THRESHOLD,\n          hidden_class: bit,']]],
  ['returned bytes alias retained image', [[challenge, '          rgb: sample.rgb.slice(),', '          rgb: sample.rgb,']]],
  ['invalid dimensions accepted', [[challenge, 'if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {', 'if (false && (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1)) {']]],
  ['invalid RGB length accepted', [[challenge, 'if (!(rgb instanceof Uint8Array) || rgb.length !== width * height * 3) {', 'if (false && (!(rgb instanceof Uint8Array) || rgb.length !== width * height * 3)) {']]],
  ['wrong payload rate accepted', [[challenge, 'if (input.payloadRate !== PAYLOAD_RATE) throw new TypeError("Challenge payload rate must be full capacity.");', 'if (false && input.payloadRate !== PAYLOAD_RATE) throw new TypeError("Challenge payload rate must be full capacity.");']]],
  ['public argument accepted', [[challenge, 'if (!noArgument(raw)) fail', 'if (false && !noArgument(raw)) fail']]],
  ['second query permitted', [[challenge, 'if (calls >= 1) fail', 'if (calls >= 2) fail']]],
  ['forgotten sticky failure', [[challenge, 'if (failure) throw failure;', 'if (false) throw failure;']]],
  ['game remains open after scoring', [[challenge, '      closed = true;\n      const won', '      closed = false;\n      const won']]],
  ['invalid answer accepted', [
    [challenge, 'if (raw !== 0 && raw !== 1) return fail', 'if (raw !== 0 && raw !== 1 && raw !== 2) return fail'],
    [challenge, '    return raw;\n  };', '    return raw as Bit;\n  };'],
  ]],
];

const evidence = {
  recordedAt: new Date().toISOString(),
  baselinePassed: 0,
  baselineBuildPassed: false,
  baselineBundle: null,
  sourceSha256: { [challenge]: digest(originals[challenge]) },
  testsSha256: { [tests[0]]: digest(readFileSync(join(root, tests[0]), 'utf8')) },
  runnerSha256: digest(readFileSync(fileURLToPath(import.meta.url), 'utf8')),
  sharedRunner: { resolved: lockedRunner?.resolved, integrity: lockedRunner?.integrity },
  mutations: [],
  restoredPassed: 0,
  restored: false,
  allKilled: false,
};

function requireBuild(label) {
  const result = spawnSync('npm', ['run', 'build'], { cwd: temporary, encoding: 'utf8', timeout: 300_000, maxBuffer: 16 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(`${label} did not typecheck and build: ${result.error ?? result.stdout + result.stderr}`);
}

function productionBundle() {
  const assets = join(temporary, 'dist', 'assets');
  const candidates = readdirSync(assets)
    .filter((name) => /^index-[A-Za-z0-9_-]+\.js$/.test(name))
    .map((name) => join(assets, name))
    .filter((file) => statSync(file).isFile());
  if (candidates.length !== 1) throw new Error(`Expected one index bundle; found ${candidates.length}.`);
  return { file: candidates[0].slice(temporary.length + 1), sha256: digest(readFileSync(candidates[0])) };
}

function runTests() {
  const reportPath = join(temporary, 'mutation-test-report.json');
  rmSync(reportPath, { force: true });
  const result = spawnSync(
    process.execPath,
    [join(root, 'node_modules/vitest/vitest.mjs'), 'run', ...tests, '--reporter=json', `--outputFile=${reportPath}`, '--maxWorkers=2'],
    { cwd: temporary, encoding: 'utf8', timeout: 600_000, maxBuffer: 16 * 1024 * 1024 },
  );
  if (result.error) throw result.error;
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  const failedAssertions = report.testResults.flatMap((file) => file.assertionResults
    .filter((entry) => entry.status === 'failed')
    .map((entry) => ({ name: entry.fullName, messages: entry.failureMessages })));
  return { code: result.status, report, failedAssertions };
}

const restore = () => writeFileSync(join(temporary, challenge), originals[challenge]);
const skip = new Set(['node_modules', '.git', 'dist', 'test-results', 'playwright-report']);

try {
  cpSync(root, temporary, { recursive: true, filter: (source) => !skip.has(source.slice(root.length + 1).split(/[\\/]/)[0]) });
  symlinkSync(join(root, 'node_modules'), join(temporary, 'node_modules'), 'dir');
  requireBuild('Baseline');
  evidence.baselineBuildPassed = true;
  const baselineBundle = productionBundle();
  evidence.baselineBundle = baselineBundle;
  const baseline = runTests();
  if (baseline.code !== 0 || baseline.report.numPassedTests < 1) throw new Error('Baseline tests must pass first.');
  evidence.baselinePassed = baseline.report.numPassedTests;
  console.log(`Baseline: ${baseline.report.numPassedTests} tests passed.`);

  for (const [name, edits] of mutations) {
    restore();
    for (const [file, before, after] of edits) {
      const current = readFileSync(join(temporary, file), 'utf8');
      if (current.split(before).length !== 2) throw new Error(`Mutation anchor must occur exactly once: ${name}`);
      writeFileSync(join(temporary, file), current.replace(before, after));
    }
    requireBuild(`Mutation ${name}`);
    const mutatedBundle = productionBundle();
    if (mutatedBundle.sha256 === baselineBundle.sha256) throw new Error(`Mutation ${name} did not move the bundle.`);
    const result = runTests();
    if (result.code === 0) throw new Error(`SURVIVED: ${name}`);
    const owner = result.failedAssertions.find((entry) => entry.name.endsWith(owners[name]));
    if (!owner) throw new Error(`Mutation ${name} did not fail ${owners[name]}; failures: ${result.failedAssertions.map((entry) => entry.name).join(' | ')}`);
    evidence.mutations.push({
      name,
      owner: owner.name,
      failureMessages: owner.messages.map((message) => message.slice(0, 600)),
      buildPassed: true,
      baselineBundleSha256: baselineBundle.sha256,
      mutatedBundleSha256: mutatedBundle.sha256,
      mutatedSourceSha256: digest(readFileSync(join(temporary, challenge), 'utf8')),
      killed: true,
    });
    console.log(`KILLED: ${name} (${owner.name}).`);
  }

  restore();
  requireBuild('Restoration');
  const restoredBundle = productionBundle();
  const restored = runTests();
  evidence.restoredPassed = restored.report.numPassedTests;
  evidence.restoredBundle = restoredBundle;
  evidence.restoredBundleMatchesBaseline = restoredBundle.sha256 === baselineBundle.sha256;
  evidence.restored = restored.code === 0
    && evidence.restoredPassed === evidence.baselinePassed
    && evidence.restoredBundleMatchesBaseline
    && digest(readFileSync(join(temporary, challenge), 'utf8')) === digest(originals[challenge])
    && digest(readFileSync(join(root, challenge), 'utf8')) === digest(originals[challenge]);
  if (!evidence.restored) throw new Error('Restored source, bundle or tests did not return to baseline.');
  evidence.allKilled = evidence.mutations.length === mutations.length;
  console.log(`All ${mutations.length} Stego Suite Challenge conditions were killed; restored source passes ${evidence.restoredPassed} tests.`);
} finally {
  mkdirSync(join(root, 'test-results'), { recursive: true });
  writeFileSync(join(root, 'test-results/student-challenge-mutations.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  rmSync(temporary, { recursive: true, force: true });
}

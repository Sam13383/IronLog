/**
 * THROWAWAY Metro resolution probe (deleted after the run).
 *
 * Bundles `bodyprobe-metro-entry.tsx` — which imports
 * `react-native-body-highlighter` — for a given platform via the Metro CLI, and
 * reports the module count plus whether the library's own modules and SVG asset
 * data are present in the output.
 *
 * Usage: node bodyprobe-metro.cjs <ios|android|web>
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const platform = process.argv[2] || 'ios';
const projectRoot = __dirname;
const outDir = path.join(projectRoot, 'dist-probe-' + platform);
const outFile = path.join(outDir, 'bundle.js');

fs.mkdirSync(outDir, { recursive: true });
if (fs.existsSync(outFile)) fs.unlinkSync(outFile);

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const args = [
  'metro',
  'build',
  'bodyprobe-metro-entry.tsx',
  '--config',
  'bodyprobe-metro.config.cjs',
  '--platform',
  platform,
  '--out',
  path.relative(projectRoot, outFile),
  '--dev',
  'false',
  '--source-map',
  'true',
  '--minify',
  'false',
];

let stdout = '';
try {
  stdout = execFileSync(npx, args, {
    cwd: projectRoot,
    encoding: 'utf8',
    stdio: 'pipe',
    shell: process.platform === 'win32',
  });
} catch (e) {
  console.error('BUILD FAILED for ' + platform);
  console.error(String(e.stdout || ''));
  console.error(String(e.stderr || ''));
  process.exit(1);
}
void stdout;

const src = fs.readFileSync(outFile, 'utf8');

// Module *paths* live in the sourcemap. Metro may emit it inline
// (`//# sourceMappingURL=data:application/json;base64,...`) or as a sibling file.
const mapFile = outFile + '.map';
let sources = [];

/** Indexed sourcemaps (`sections`) nest their sources one level down. */
function collectSources(map) {
  const out = [];
  if (Array.isArray(map.sources)) out.push(...map.sources);
  if (Array.isArray(map.sections)) {
    for (const s of map.sections) {
      if (s && s.map) out.push(...collectSources(s.map));
    }
  }
  return out;
}

if (fs.existsSync(mapFile)) {
  sources = collectSources(JSON.parse(fs.readFileSync(mapFile, 'utf8')));
} else {
  const m = src.match(
    /\/\/# sourceMappingURL=data:application\/json[^;]*?(?:;charset=[^;]+)?;base64,([A-Za-z0-9+/=]+)/,
  );
  if (m !== null) {
    sources = collectSources(JSON.parse(Buffer.from(m[1], 'base64').toString('utf8')));
  }
}
const libModules = Array.from(
  new Set(
    sources
      .map((s) => String(s).replace(/\\/g, '/'))
      .filter((s) => s.includes('react-native-body-highlighter')),
  ),
).sort();
console.log('SOURCES=' + (sources.length || 'n/a'));

// A bundle's `__d(function(...){...}, <id>, [deps])` calls ≈ module count.
const moduleCalls = (src.match(/__d\(function/g) || []).length;

console.log('PLATFORM=' + platform);
console.log('OUTPUT_BYTES=' + src.length);
console.log('MODULE_DEFINITIONS=' + moduleCalls);
console.log('LIB_MODULES=' + libModules.length);
for (const m of libModules) console.log('  ' + m);
console.log('has_male_svg_path_data=' + src.includes('M 309.48 168.91'));
console.log('has_female_viewbox=' + src.includes('756 0 774 1448'));

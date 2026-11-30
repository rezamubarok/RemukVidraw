import fs from 'node:fs';
import path from 'node:path';
import JavaScriptObfuscator from 'javascript-obfuscator';

const rootDir = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const version = String(pkg.version || '1.0.0').trim();
const distDir = path.join(rootDir, 'dist');
const bundlePath = path.join(distDir, 'remukvidraw.bundle.js');
const bootPath = path.join(distDir, 'boot.js');

if (!fs.existsSync(bundlePath)) {
  throw new Error(`Bundle tidak ditemukan: ${bundlePath}`);
}

console.log(`[postbuild] Meng-obfuscate remukvidraw.bundle.js (v${version})...`);
const rawBundle = fs.readFileSync(bundlePath, 'utf8');

const obfuscatedBundle = JavaScriptObfuscator.obfuscate(rawBundle, {
  compact: true,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  debugProtection: false,
  disableConsoleOutput: false,
  identifierNamesGenerator: 'hexadecimal',
  renameGlobals: false,
  rotateStringArray: true,
  selfDefending: false,
  shuffleStringArray: true,
  simplify: true,
  splitStrings: false,
  stringArray: true,
  stringArrayCallsTransform: true,
  stringArrayCallsTransformThreshold: 0.5,
  stringArrayEncoding: ['rc4'],
  stringArrayIndexShift: true,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 1,
  stringArrayWrappersChainedCalls: false,
  stringArrayWrappersType: 'variable',
  stringArrayThreshold: 1,
  transformObjectKeys: false,
  unicodeEscapeSequence: false,
}).getObfuscatedCode();

// Hard security assertion: ensure sensitive Apps Script endpoint is never plaintext in bundle
const forbiddenLeaks = ['script.google.com', 'AKfycbzX1XP'];
for (const leak of forbiddenLeaks) {
  if (obfuscatedBundle.includes(leak)) {
    throw new Error(`[SECURITY FAIL] String sensitif "${leak}" masih terlihat plaintext di bundle!`);
  }
}

fs.writeFileSync(bundlePath, obfuscatedBundle, 'utf8');
console.log(
  `[postbuild] remukvidraw.bundle.js ter-obfuscate (${(obfuscatedBundle.length / 1024).toFixed(1)} kB) & bebas plaintext leak!`
);

// Generate permanent auto-updating boot.js (hosted at @main/dist/boot.js, loads immutable @vX.Y.Z!)
const rawBoot = `
(function () {
  var tag = 'v${version}';
  var primaryBase = 'https://cdn.jsdelivr.net/gh/rezamubarok/RemukVidraw@' + tag + '/dist';
  var fallbackBase = 'https://cdn.jsdelivr.net/gh/rezamubarok/RemukVidraw@main/dist';
  var bust = '?v=' + encodeURIComponent(tag);

  function showErr(msg) {
    var sub = document.getElementById('remuk-loader-sub');
    if (sub) {
      sub.innerHTML =
        '<p style="color:#f87171;margin:8px 0 14px;">' + msg + '</p>' +
        '<button class="remuk-err-btn" onclick="location.reload()">Muat Ulang</button>';
    }
  }

  function injectAssets(base, allowFallback) {
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = base + '/remukvidraw.css' + bust;
    document.head.appendChild(link);

    var script = document.createElement('script');
    script.src = base + '/remukvidraw.bundle.js' + bust;
    script.async = true;
    script.onerror = function () {
      if (allowFallback) {
        injectAssets(fallbackBase, false);
      } else {
        showErr('Gagal memuat aplikasi. Periksa koneksi internet lalu coba lagi.');
      }
    };
    document.head.appendChild(script);
  }

  injectAssets(primaryBase, true);
})();
`;

const obfuscatedBoot = JavaScriptObfuscator.obfuscate(rawBoot, {
  compact: true,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.5,
  identifierNamesGenerator: 'hexadecimal',
  renameGlobals: false,
  splitStrings: true,
  splitStringsChunkLength: 5,
  stringArray: true,
  stringArrayEncoding: ['rc4'],
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayThreshold: 1,
}).getObfuscatedCode();

fs.writeFileSync(bootPath, obfuscatedBoot, 'utf8');
console.log(
  `[postbuild] dist/boot.js (auto-loader -> @v${version}) ter-obfuscate (${(obfuscatedBoot.length / 1024).toFixed(1)} kB)!`
);

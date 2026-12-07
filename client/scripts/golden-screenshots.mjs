import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { comparePngBuffers, decodePng } from './png-diff.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(clientDir, '..');
const sampleDataDir = path.join(repoRoot, 'sample-data');
const defaultJarPath = path.join(repoRoot, 'server/kt/build/libs/tally-all.jar');
const clientDistDir = path.join(clientDir, 'dist');
const diffOutputDir = path.join(clientDir, 'test-results/golden-screenshots');

const GOLDEN_VIEWPORT = { width: 1280, height: 800, deviceScaleFactor: 2 };
// Fixed local wall-clock date so default range (Nov2025..Jan2027) and Live timestamp (09:00:00)
// are 100% deterministic across runs, dates, and timezones.
const FROZEN_LOCAL_DATE_PARTS = [2026, 10, 27, 9, 0, 0, 0]; // 2026-11-27 09:00:00 local time

const CHANNEL_TOLERANCE = Number(process.env.GOLDEN_CHANNEL_TOLERANCE ?? '4');
const MAX_DIFF_RATIO = Number(process.env.GOLDEN_MAX_DIFF_RATIO ?? '0.0001');

// Pinned reference fonts so Linux hosts (e.g. Ubuntu 22.04 vs Ubuntu 24.04 CI) render identical
// glyphs regardless of distro-shipped font versions or /etc/fonts/conf.d overrides.
const PINNED_FONT_BUNDLE_VERSION = 'liberation-2.1.5-dejavu-2.37';
const PINNED_FONT_ARCHIVES = [
  {
    name: 'liberation-fonts-ttf-2.1.5',
    url: 'https://github.com/liberationfonts/liberation-fonts/files/7261482/liberation-fonts-ttf-2.1.5.tar.gz',
    sha256: '7191c669bf38899f73a2094ed00f7b800553364f90e2637010a69c0e268f25d0',
    tarFlag: '-xzf',
    fontDirRel: 'liberation-fonts-ttf-2.1.5',
    sentinelFile: 'liberation-fonts-ttf-2.1.5/LiberationSans-Regular.ttf',
  },
  {
    name: 'dejavu-fonts-ttf-2.37',
    url: 'https://github.com/dejavu-fonts/dejavu-fonts/releases/download/version_2_37/dejavu-fonts-ttf-2.37.tar.bz2',
    sha256: 'fa9ca4d13871dd122f61258a80d01751d603b4d3ee14095d65453b4e846e17d7',
    tarFlag: '-xjf',
    fontDirRel: 'dejavu-fonts-ttf-2.37/ttf',
    sentinelFile: 'dejavu-fonts-ttf-2.37/ttf/DejaVuSans.ttf',
  },
];

function xmlEscape(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function ensurePinnedFontConfig() {
  if (process.platform !== 'linux') {
    return null;
  }

  const cacheRoot = process.env.TALLY_GOLDEN_FONTS_DIR || path.join(os.homedir(), '.cache', 'tally-golden-fonts');
  const bundleDir = path.join(cacheRoot, PINNED_FONT_BUNDLE_VERSION);
  fs.mkdirSync(bundleDir, { recursive: true });

  for (const archive of PINNED_FONT_ARCHIVES) {
    const sentinelPath = path.join(bundleDir, archive.sentinelFile);
    if (fs.existsSync(sentinelPath)) {
      continue;
    }

    console.log(`Downloading pinned golden screenshot font pack: ${archive.name}...`);
    const response = await fetch(archive.url);
    if (!response.ok) {
      throw new Error(`Failed to download ${archive.url}: HTTP ${response.status} ${response.statusText}`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    const actualSha256 = createHash('sha256').update(buffer).digest('hex');
    if (actualSha256 !== archive.sha256) {
      throw new Error(
        `SHA-256 mismatch for ${archive.name}: expected ${archive.sha256}, got ${actualSha256}`
      );
    }

    const tmpArchive = path.join(bundleDir, `.${archive.name}.${process.pid}.tmp`);
    fs.writeFileSync(tmpArchive, buffer);
    try {
      execFileSync('tar', [archive.tarFlag, tmpArchive, '-C', bundleDir], { stdio: 'inherit' });
    } finally {
      fs.rmSync(tmpArchive, { force: true });
    }

    if (!fs.existsSync(sentinelPath)) {
      throw new Error(`Expected font file missing after extracting ${archive.name}: ${sentinelPath}`);
    }
  }

  const fcCacheDir = path.join(bundleDir, 'fc-cache');
  fs.mkdirSync(fcCacheDir, { recursive: true });
  const fontDirsXml = PINNED_FONT_ARCHIVES.map(
    (archive) => `  <dir>${xmlEscape(path.join(bundleDir, archive.fontDirRel))}</dir>`
  ).join('\n');

  const fontsConf = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig>
${fontDirsXml}
  <cachedir>${xmlEscape(fcCacheDir)}</cachedir>
  <match target="font">
    <edit name="antialias" mode="assign"><bool>true</bool></edit>
    <edit name="hinting" mode="assign"><bool>false</bool></edit>
    <edit name="autohint" mode="assign"><bool>false</bool></edit>
    <edit name="rgba" mode="assign"><const>none</const></edit>
    <edit name="lcdfilter" mode="assign"><const>lcdnone</const></edit>
  </match>
  <alias>
    <family>Arial</family>
    <prefer><family>Liberation Sans</family><family>DejaVu Sans</family></prefer>
  </alias>
  <alias>
    <family>Helvetica</family>
    <prefer><family>Liberation Sans</family><family>DejaVu Sans</family></prefer>
  </alias>
  <alias>
    <family>sans-serif</family>
    <prefer><family>Liberation Sans</family><family>DejaVu Sans</family></prefer>
  </alias>
  <alias>
    <family>Courier New</family>
    <prefer><family>Liberation Mono</family><family>DejaVu Sans Mono</family><family>DejaVu Sans</family></prefer>
  </alias>
  <alias>
    <family>Lucida Console</family>
    <prefer><family>Liberation Mono</family><family>DejaVu Sans Mono</family><family>DejaVu Sans</family></prefer>
  </alias>
  <alias>
    <family>monospace</family>
    <prefer><family>DejaVu Sans Mono</family><family>Liberation Mono</family><family>DejaVu Sans</family></prefer>
  </alias>
  <alias>
    <family>Times New Roman</family>
    <prefer><family>Liberation Serif</family><family>DejaVu Serif</family><family>DejaVu Sans</family></prefer>
  </alias>
  <alias>
    <family>Times</family>
    <prefer><family>Liberation Serif</family><family>DejaVu Serif</family><family>DejaVu Sans</family></prefer>
  </alias>
  <alias>
    <family>serif</family>
    <prefer><family>Liberation Serif</family><family>DejaVu Serif</family><family>DejaVu Sans</family></prefer>
  </alias>
</fontconfig>
`;

  const fontsConfPath = path.join(bundleDir, 'fonts.conf');
  if (!fs.existsSync(fontsConfPath) || fs.readFileSync(fontsConfPath, 'utf8') !== fontsConf) {
    fs.writeFileSync(fontsConfPath, fontsConf, 'utf8');
  }
  return fontsConfPath;
}

function parseArgs(argv) {
  const opts = {
    update: process.env.UPDATE_GOLDEN === '1' || process.env.UPDATE_GOLDEN === 'true',
    jarPath: process.env.TALLY_JAR || defaultJarPath,
    useClientDist: true,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--update' || arg === '-u') {
      opts.update = true;
    } else if (arg === '--no-client-bundle') {
      opts.useClientDist = false;
    } else if (arg === '--jar') {
      if (i + 1 >= argv.length) {
        throw new Error('Missing value for --jar');
      }
      opts.jarPath = path.resolve(argv[++i]);
    } else if (arg.startsWith('--jar=')) {
      opts.jarPath = path.resolve(arg.slice('--jar='.length));
    } else if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

function printUsage() {
  console.log(`Usage: node scripts/golden-screenshots.mjs [options]

Verifies or updates the golden screenshots in sample-data/:
  - sample-data/screenshot.png
  - sample-data/screenshot-statement.png

Options:
  -u, --update           Overwrite the golden screenshots with freshly rendered images
  --jar <path>           Path to tally-all.jar (default: server/kt/build/libs/tally-all.jar)
  --no-client-bundle     Serve frontend embedded in tally-all.jar instead of client/dist
  -h, --help             Show this help message
`);
}

async function loadPuppeteer() {
  const wtrDir = fs.realpathSync(path.join(clientDir, 'node_modules/@web/test-runner-puppeteer'));
  const requireFromWtr = createRequire(path.join(wtrDir, 'package.json'));
  const puppeteerEntry = requireFromWtr.resolve('puppeteer');
  const mod = await import(pathToFileURL(puppeteerEntry).href);
  return mod.default;
}

async function allocateFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      if (!address || typeof address === 'string') {
        srv.close(() => reject(new Error('Failed to allocate ephemeral port')));
        return;
      }
      const { port } = address;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function waitForServer(targetUrl, serverProc, getLogs, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (serverProc.exitCode !== null) {
      throw new Error(
        `Tally server exited prematurely with code ${serverProc.exitCode}.\n${getLogs()}`
      );
    }
    try {
      const res = await fetch(targetUrl);
      if (res.ok) return;
    } catch {
      // Server still booting.
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for Tally server at ${targetUrl}.\n${getLogs()}`);
}

async function captureGoldenScreenshots({ jarPath, useClientDist }) {
  if (!fs.existsSync(jarPath)) {
    throw new Error(
      `Fat JAR not found at ${jarPath}.\nBuild it first with:\n  ./tally.sh build`
    );
  }

  const port = await allocateFreePort();
  const url = `http://127.0.0.1:${port}/`;

  const serverEnv = {
    ...process.env,
    TALLY_FILES: sampleDataDir,
    TALLY_PORT: String(port),
  };

  if (useClientDist && fs.existsSync(path.join(clientDistDir, 'index.html'))) {
    serverEnv.TALLY_CLIENT_BUNDLE = clientDistDir;
  } else {
    delete serverEnv.TALLY_CLIENT_BUNDLE;
  }

  const server = spawn('java', ['-jar', jarPath], {
    env: serverEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let serverLogs = '';
  server.stdout.on('data', (chunk) => {
    serverLogs += chunk.toString();
  });
  server.stderr.on('data', (chunk) => {
    serverLogs += chunk.toString();
  });

  let browser;
  try {
    await waitForServer(url, server, () => serverLogs);
    const fontsConfPath = await ensurePinnedFontConfig();
    const browserEnv = {
      ...process.env,
      TZ: 'UTC',
      LANG: 'C.UTF-8',
      LC_ALL: 'C.UTF-8',
    };
    if (fontsConfPath) {
      browserEnv.FONTCONFIG_FILE = fontsConfPath;
    }

    const puppeteer = await loadPuppeteer();
    browser = await puppeteer.launch({
      headless: true,
      env: browserEnv,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-gpu',
        '--font-render-hinting=none',
        '--force-color-profile=srgb',
        '--hide-scrollbars',
      ],
    });

    const page = await browser.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !msg.text().includes('404 (Not Found)')) {
        pageErrors.push(msg.text());
      }
    });

    // Freeze Date before page scripts execute so range and reload timestamp are deterministic.
    await page.evaluateOnNewDocument((dateParts) => {
      const OriginalDate = Date;
      const fixedTime = new OriginalDate(...dateParts).getTime();

      class FixedDate extends OriginalDate {
        constructor(...args) {
          if (args.length === 0) {
            super(fixedTime);
          } else {
            super(...args);
          }
        }
        static now() {
          return fixedTime;
        }
      }
      // eslint-disable-next-line no-global-assign
      Date = FixedDate;
    }, FROZEN_LOCAL_DATE_PARTS);

    await page.setViewport(GOLDEN_VIEWPORT);
    await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });

    await page.waitForFunction(
      () => {
        const app = document.querySelector('tally-app');
        if (!app || !app.shadowRoot) return false;
        const table = app.shadowRoot.querySelector('summary-table');
        if (!table || !table.shadowRoot) return false;
        const live = app.shadowRoot.querySelector('.live-status');
        return (
          table.shadowRoot.querySelectorAll('tbody tr').length >= 5 &&
          live &&
          live.textContent.includes('Live') &&
          live.textContent.includes('09:00:00')
        );
      },
      { timeout: 15000 }
    );
    await page.evaluate(() => document.fonts.ready);
    await new Promise((r) => setTimeout(r, 250));

    // 1. Main summary table screenshot
    const clipMain = await page.evaluate(() => {
      const app = document.querySelector('tally-app');
      const table = app.shadowRoot.querySelector('summary-table').shadowRoot.querySelector('table');
      const live = app.shadowRoot.querySelector('.live-status');
      const rect = table.getBoundingClientRect();
      const liveRight = live ? live.getBoundingClientRect().right : 0;
      return {
        x: 0,
        y: 0,
        width: Math.min(1280, Math.ceil(Math.max(rect.right, liveRight) + 24)),
        height: Math.min(800, Math.ceil(rect.bottom + 24)),
      };
    });
    const mainBuffer = Buffer.from(await page.screenshot({ clip: clipMain }));

    // 2. Open checking Nov2026 statement popup
    const cellCenter = await page.evaluate(() => {
      const app = document.querySelector('tally-app');
      const table = app.shadowRoot.querySelector('summary-table');
      const headers = Array.from(table.shadowRoot.querySelectorAll('thead tr:first-child th'));
      const monthIdx = headers.findIndex((th) => th.textContent.trim().startsWith('Nov2026'));
      if (monthIdx < 0) {
        throw new Error(
          `Month header Nov2026 not found: ${headers.map((h) => h.textContent.trim()).join(', ')}`
        );
      }
      const acctTd = table.shadowRoot.getElementById('checking');
      if (!acctTd) throw new Error('Account cell checking not found');
      const row = acctTd.closest('tr');
      const cells = row.querySelectorAll('td');
      const balanceCell = cells[1 + (monthIdx - 1) * 4 + 1];
      const r = balanceCell.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });

    await page.mouse.click(cellCenter.x, cellCenter.y);
    await page.waitForFunction(
      () => {
        const app = document.querySelector('tally-app');
        const tip = app.shadowRoot.querySelector('balance-tooltip');
        return (
          tip &&
          tip.shadowRoot &&
          tip.accountName &&
          tip.accountName.endsWith('checking') &&
          tip.shadowRoot.querySelectorAll('tr.highlight').length > 0
        );
      },
      { timeout: 10000 }
    );
    await new Promise((r) => setTimeout(r, 200));

    // 3. Open recurring popup on Electric & gas utility
    const badgePt = await page.evaluate(() => {
      const app = document.querySelector('tally-app');
      const tip = app.shadowRoot.querySelector('balance-tooltip');
      const rows = Array.from(tip.shadowRoot.querySelectorAll('tr.highlight'));
      const row = rows.find((tr) =>
        (tr.querySelectorAll('td')[2]?.textContent ?? '').includes('Electric & gas utility')
      );
      if (!row) throw new Error('Row Electric & gas utility not found');
      const badge = row.querySelectorAll('td')[3]?.querySelector('button.recurring-badge');
      if (!badge) throw new Error('Recurring badge not found on Electric & gas utility');
      const r = badge.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });

    await page.mouse.click(badgePt.x, badgePt.y);
    await page.waitForFunction(
      () => {
        const app = document.querySelector('tally-app');
        const sec = app.shadowRoot.querySelector('.secondary-toolTip');
        const comp = app.shadowRoot.querySelector('recurring-tooltip');
        return (
          sec &&
          sec.style.visibility === 'visible' &&
          comp &&
          comp.shadowRoot &&
          comp.shadowRoot.querySelectorAll('tbody tr').length >= 2
        );
      },
      { timeout: 10000 }
    );
    // Move mouse away from table rows so no incidental hover state affects the screenshot.
    await page.mouse.move(0, 0);
    await new Promise((r) => setTimeout(r, 200));

    const clipStatement = await page.evaluate(() => {
      const app = document.querySelector('tally-app');
      const table = app.shadowRoot.querySelector('summary-table').shadowRoot.querySelector('table');
      const live = app.shadowRoot.querySelector('.live-status');
      const p = app.shadowRoot.querySelector('.toolTip').getBoundingClientRect();
      const s = app.shadowRoot.querySelector('.secondary-toolTip').getBoundingClientRect();
      const t = table.getBoundingClientRect();
      const liveRight = live ? live.getBoundingClientRect().right : 0;
      return {
        x: 0,
        y: 0,
        width: Math.min(1280, Math.ceil(Math.max(t.right, p.right, s.right, liveRight) + 24)),
        height: Math.min(800, Math.ceil(Math.max(t.bottom, p.bottom, s.bottom) + 24)),
      };
    });
    const statementBuffer = Buffer.from(await page.screenshot({ clip: clipStatement }));

    if (pageErrors.length > 0) {
      throw new Error(`Browser console/page errors during screenshot capture:\n${pageErrors.join('\n')}`);
    }

    return [
      {
        name: 'screenshot.png',
        goldenPath: path.join(sampleDataDir, 'screenshot.png'),
        actualBuffer: mainBuffer,
      },
      {
        name: 'screenshot-statement.png',
        goldenPath: path.join(sampleDataDir, 'screenshot-statement.png'),
        actualBuffer: statementBuffer,
      },
    ];
  } finally {
    if (browser) {
      await browser.close();
    }
    if (server.exitCode === null) {
      server.kill('SIGTERM');
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          if (server.exitCode === null) server.kill('SIGKILL');
          resolve();
        }, 3000);
        server.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printUsage();
    return;
  }

  const captures = await captureGoldenScreenshots(opts);

  if (opts.update) {
    for (const item of captures) {
      fs.writeFileSync(item.goldenPath, item.actualBuffer);
      const { width, height } = decodePng(item.actualBuffer);
      const rel = path.relative(repoRoot, item.goldenPath);
      console.log(`UPDATED ${rel} (${width}x${height}, ${item.actualBuffer.length} bytes)`);
    }
    fs.rmSync(diffOutputDir, { recursive: true, force: true });
    return;
  }

  let failed = false;
  for (const item of captures) {
    const rel = path.relative(repoRoot, item.goldenPath);
    if (!fs.existsSync(item.goldenPath)) {
      failed = true;
      fs.mkdirSync(diffOutputDir, { recursive: true });
      const actualOut = path.join(diffOutputDir, item.name.replace(/\.png$/, '.actual.png'));
      fs.writeFileSync(actualOut, item.actualBuffer);
      console.error(`FAIL ${rel}: golden file does not exist (actual saved to ${path.relative(repoRoot, actualOut)})`);
      continue;
    }

    const expectedBuffer = fs.readFileSync(item.goldenPath);
    const result = comparePngBuffers(expectedBuffer, item.actualBuffer, {
      channelTolerance: CHANNEL_TOLERANCE,
      maxDiffRatio: MAX_DIFF_RATIO,
    });

    if (result.match) {
      console.log(
        `PASS ${rel} (${result.actualWidth}x${result.actualHeight}, ${result.diffPixels} diff pixels, max channel delta ${result.maxChannelDiff})`
      );
    } else {
      failed = true;
      fs.mkdirSync(diffOutputDir, { recursive: true });
      const base = item.name.replace(/\.png$/, '');
      const actualOut = path.join(diffOutputDir, `${base}.actual.png`);
      fs.writeFileSync(actualOut, item.actualBuffer);

      if (result.dimensionMismatch) {
        console.error(
          `FAIL ${rel}: dimension mismatch (expected ${result.expectedWidth}x${result.expectedHeight}, got ${result.actualWidth}x${result.actualHeight})`
        );
      } else {
        const pct = (result.diffRatio * 100).toFixed(4);
        const diffOut = path.join(diffOutputDir, `${base}.diff.png`);
        if (result.diffPngBuffer) {
          fs.writeFileSync(diffOut, result.diffPngBuffer);
        }
        console.error(
          `FAIL ${rel}: ${result.diffPixels}/${result.totalPixels} pixels differ (${pct}%, max channel delta ${result.maxChannelDiff})`
        );
        console.error(`  diff image:   ${path.relative(repoRoot, diffOut)}`);
      }
      console.error(`  actual image: ${path.relative(repoRoot, actualOut)}`);
    }
  }

  if (failed) {
    console.error(`
Golden screenshot test failed!
If the visual change is intentional, update the golden screenshots with:
  ./tally.sh screenshots --update
(or from client/: pnpm update:screenshots)
`);
    process.exitCode = 1;
  } else {
    fs.rmSync(diffOutputDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const os = require('os');
const readline = require('readline');

function askContinue(message) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(`${message} Continue anyway? (y/N) `, (answer) => {
      rl.close();
      resolve(answer.trim().toLowerCase() === 'y');
    });
  });
}

const MAIN_BIN_NAME = 'PinOne-Ultra.ino.bin';

// Legacy Arduino IDE builds (and arduino-cli when --build-path is passed
// explicitly) land directly in the OS temp dir, e.g. arduino_build_123456.
function findLegacyTempBuildDirs() {
  const tempDir = os.tmpdir();
  try {
    return fs.readdirSync(tempDir)
      .filter(entry => entry.startsWith('arduino_build_'))
      .map(entry => path.join(tempDir, entry));
  } catch (err) {
    return [];
  }
}

// `arduino-cli compile` with no --build-path caches build output under a
// deterministic, hash-named folder per sketch here instead of the temp dir.
function findArduinoCliSketchBuildDirs() {
  const dataDir = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const sketchesDir = path.join(dataDir, 'arduino', 'sketches');
  try {
    return fs.readdirSync(sketchesDir).map(entry => path.join(sketchesDir, entry));
  } catch (err) {
    return [];
  }
}

function findLatestArduinoBuildFolder() {
  const candidateDirs = [
    ...findLegacyTempBuildDirs(),
    ...findArduinoCliSketchBuildDirs(),
  ];

  const candidates = candidateDirs
    .map(dir => {
      try {
        const stats = fs.statSync(path.join(dir, MAIN_BIN_NAME));
        return { dir, mtime: stats.mtime.getTime() };
      } catch (err) {
        return null;
      }
    })
    .filter(item => item !== null)
    .sort((a, b) => b.mtime - a.mtime);

  if (candidates.length === 0) {
    console.error(`Error finding Arduino build folder: no ${MAIN_BIN_NAME} found in temp arduino_build_* folders or the arduino-cli sketch cache (${path.join(process.env.LOCALAPPDATA || '', 'arduino', 'sketches')})`);
    process.exit(1);
  }

  return candidates[0].dir;
}

// ESP32 board package path — update the version if the Arduino ESP32 core is upgraded.
const ESP32_PARTITIONS_DIR = path.join(
  os.homedir(),
  'AppData', 'Local', 'Arduino15', 'packages', 'esp32',
  'hardware', 'esp32', '3.3.6', 'tools', 'partitions'
);

async function copyEsp32Bins() {
  try {
    const buildDir = findLatestArduinoBuildFolder();
    const targetDir = path.join(__dirname, '..', 'resources');

    // Files from the Arduino build temp folder
    const buildFiles = [
      'PinOne-Ultra.ino.bootloader.bin',
      'PinOne-Ultra.ino.partitions.bin',
      'PinOne-Ultra.ino.bin',
    ];

    // boot_app0.bin comes from the ESP32 SDK tools
    const sdkFile = {
      source: path.join(ESP32_PARTITIONS_DIR, 'boot_app0.bin'),
      name: 'boot_app0.bin',
    };

    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    // Validate freshness of the main .bin to ensure the build is recent
    const mainBin = path.join(buildDir, 'PinOne-Ultra.ino.bin');
    if (!fs.existsSync(mainBin)) {
      throw new Error(`PinOne-Ultra.ino.bin not found in ${buildDir}`);
    }

    const stats = fs.statSync(mainBin);
    const ageInMinutes = (Date.now() - stats.mtime.getTime()) / 1000 / 60;

    console.log(`Build folder: ${buildDir}`);
    console.log(`Main bin timestamp: ${stats.mtime.toISOString()} (${stats.mtime.toLocaleString()})`);
    console.log(`File age: ${ageInMinutes.toFixed(2)} minutes`);

    if (ageInMinutes > 5) {
      const ok = await askContinue(`Build is ${ageInMinutes.toFixed(2)} minutes old.`);
      if (!ok) {
        console.log('Aborted.');
        process.exit(0);
      }
    }

    // Copy build output files
    for (const file of buildFiles) {
      const src = path.join(buildDir, file);
      const dst = path.join(targetDir, file);
      if (!fs.existsSync(src)) {
        throw new Error(`${file} not found in ${buildDir}`);
      }
      fs.copyFileSync(src, dst);
      console.log(`Copied ${file}`);
    }

    // Copy boot_app0.bin from SDK
    if (!fs.existsSync(sdkFile.source)) {
      throw new Error(`boot_app0.bin not found at ${sdkFile.source}`);
    }
    fs.copyFileSync(sdkFile.source, path.join(targetDir, sdkFile.name));
    console.log(`Copied ${sdkFile.name} (from ESP32 SDK)`);

    console.log('\nAll ESP32-S3 binaries copied to resources/ successfully.');

  } catch (error) {
    console.error('Error copying ESP32-S3 binaries:', error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  copyEsp32Bins();
}

module.exports = { copyEsp32Bins };

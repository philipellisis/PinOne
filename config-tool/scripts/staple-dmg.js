#!/usr/bin/env node

// electron-builder (v25, `mac.notarize: true`) notarizes and staples the .app
// but leaves the .dmg wrapper without its own notarization ticket. This hook
// runs after all artifacts are built and submits + staples each .dmg so the
// installer passes Gatekeeper offline on first open.
//
// Skips quietly on non-macOS or when the notarization credentials
// (APPLE_ID / APPLE_APP_SPECIFIC_PASSWORD / APPLE_TEAM_ID) aren't in the env,
// so unsigned local builds still succeed.
//
// On an `Invalid` result it fetches and prints the notary log (which names the
// offending files) before failing, so CI shows the reason without a second run.

const { execFileSync } = require('child_process');

// stapler talks to Apple over the network, so retry transient failures.
function runWithRetry(args, attempts = 4, delayMs = 5000) {
  for (let i = 1; ; i++) {
    try {
      execFileSync('xcrun', args, { stdio: 'inherit' });
      return;
    } catch (e) {
      if (i >= attempts) throw e;
      console.warn(`[staple-dmg] xcrun ${args[0]} failed (attempt ${i}/${attempts}), retrying in ${delayMs / 1000}s`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, delayMs);
    }
  }
}

exports.default = async function afterAllArtifactBuild(context) {
  if (process.platform !== 'darwin') {
    return [];
  }

  const { APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD, APPLE_TEAM_ID } = process.env;
  if (!APPLE_ID || !APPLE_APP_SPECIFIC_PASSWORD || !APPLE_TEAM_ID) {
    console.log('[staple-dmg] APPLE_* env vars not set - skipping .dmg notarization/staple');
    return [];
  }

  const cred = [
    '--apple-id', APPLE_ID,
    '--team-id', APPLE_TEAM_ID,
    '--password', APPLE_APP_SPECIFIC_PASSWORD,
  ];

  const dmgs = (context.artifactPaths || []).filter((p) => p.endsWith('.dmg'));
  if (dmgs.length === 0) {
    return [];
  }

  for (const dmg of dmgs) {
    console.log(`[staple-dmg] notarizing ${dmg}`);
    const raw = execFileSync(
      'xcrun',
      ['notarytool', 'submit', dmg, ...cred, '--wait', '--output-format', 'json'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
    );

    let result = {};
    try {
      result = JSON.parse(raw.trim().split('\n').pop());
    } catch {
      console.error(`[staple-dmg] could not parse notarytool output:\n${raw}`);
    }

    if (result.status !== 'Accepted') {
      console.error(`[staple-dmg] notarization ${result.status || 'failed'} for ${dmg}`);
      if (result.id) {
        console.error(`[staple-dmg] --- notary log ${result.id} ---`);
        try {
          console.error(execFileSync('xcrun', ['notarytool', 'log', result.id, ...cred], { encoding: 'utf8' }));
        } catch (e) {
          console.error(`[staple-dmg] could not fetch log: ${e.message}`);
        }
      }
      throw new Error(`notarization failed for ${dmg}: ${result.status || 'unknown'}`);
    }

    console.log(`[staple-dmg] stapling ${dmg}`);
    runWithRetry(['stapler', 'staple', dmg]);

    // `staple` already reports "The staple and validate action worked!"; this extra
    // validate re-contacts Apple's CloudKit and can fail on a dropped connection
    // (NSURLErrorDomain -1005). Retry it, and only warn if it still can't reach Apple.
    try {
      runWithRetry(['stapler', 'validate', dmg]);
    } catch (e) {
      console.warn(`[staple-dmg] validate could not complete after retries (stapling succeeded): ${e.message}`);
    }
  }

  return [];
};

const { chromium } = require('playwright');
const https = require('https');
const fs = require('fs');
const path = require('path');

const TARGET_URL = process.env.TARGET_URL;
const NTFY_TOPIC = process.env.NTFY_TOPIC;
const SESSION_STATE_FILE = process.env.SESSION_STATE_FILE || process.env.PLAYWRIGHT_STORAGE_STATE_JSON;

const MAX_RUNTIME_SECONDS = process.env.MAX_RUNTIME_SECONDS ? parseInt(process.env.MAX_RUNTIME_SECONDS) : null;
const CHECK_INTERVAL_MS = 5000;
const JITTER_MS = 2000;

function validateConfig() {
  if (!TARGET_URL) throw new Error('TARGET_URL env var is required');
  if (!NTFY_TOPIC) throw new Error('NTFY_TOPIC env var is required');
  if (!SESSION_STATE_FILE) {
    throw new Error('SESSION_STATE_FILE env var is required');
  }
}

function parseStorageState() {
  try {
    // Handle both file paths and JSON strings
    if (SESSION_STATE_FILE.startsWith('{')) {
      // It's a JSON string (GitHub Actions fallback)
      return JSON.parse(SESSION_STATE_FILE);
    } else {
      // It's a file path
      const filePath = path.resolve(SESSION_STATE_FILE);
      if (!fs.existsSync(filePath)) {
        throw new Error(`Session state file not found: ${filePath}`);
      }
      const content = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(content);
    }
  } catch (error) {
    throw new Error(`Failed to parse session state: ${error.message}`);
  }
}

function getJitteredInterval() {
  const jitter = Math.random() * JITTER_MS;
  return CHECK_INTERVAL_MS + jitter;
}

function sendNtfyAlert(title, message) {
  return new Promise((resolve, reject) => {
    const data = `${title}\n${message}`;

    const options = {
      hostname: 'ntfy.sh',
      port: 443,
      path: `/${NTFY_TOPIC}`,
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain',
        'Content-Length': Buffer.byteLength(data),
      },
    };

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve();
        } else {
          reject(new Error(`ntfy.sh returned ${res.statusCode}: ${body}`));
        }
      });
    });

    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function checkAndClaimSpot(page) {
  console.log(`[${new Date().toISOString()}] Checking for available spots...`);

  try {
    await page.goto(TARGET_URL, { waitUntil: 'networkidle' });

    // Debug: Log page content to help identify selectors
    const pageTitle = await page.title();
    console.log(`  Page title: ${pageTitle}`);

    // Look for available spot button (adjust selector based on actual DOM)
    // Try multiple possible selectors
    const spotButton = await page.$(
      'button:has-text("Join"), button:has-text("Reserve"), button:has-text("Book"), [data-testid="join-button"], [data-testid="reserve-button"]'
    );

    if (spotButton) {
      console.log('✓ Available spot found! Clicking...');
      await spotButton.click();
      await page.waitForTimeout(1000);

      // Wait for and handle confirm modal
      const confirmButton = await page.$(
        'button:has-text("Confirm"), button:has-text("Yes"), [data-testid="confirm-button"]'
      );

      if (confirmButton) {
        console.log('✓ Confirmation modal appeared. Confirming...');
        await confirmButton.click();

        // Wait for success
        await page.waitForTimeout(2000);

        const successMessage = `🎉 Booked at ${new Date().toISOString()}`;
        console.log(successMessage);
        await sendNtfyAlert('Altea Sniper: Booking Success', successMessage);
        return true;
      } else {
        console.log('⚠️  No confirmation button found. Spot may have been claimed.');
      }
    } else {
      console.log('  No available spots detected');
    }

    return false;
  } catch (error) {
    console.error('Error during spot check:', error.message);
    throw error;
  }
}

async function runSniper() {
  validateConfig();

  console.log('🎯 Altea Sniper starting...');
  console.log(`Target URL: ${TARGET_URL}`);
  console.log(`Max runtime: ${MAX_RUNTIME_SECONDS ? MAX_RUNTIME_SECONDS + 's' : 'Infinite (until spot found)'}`);
  console.log(`Check interval: ${CHECK_INTERVAL_MS}ms ± ${JITTER_MS}ms`);
  console.log('Press Ctrl+C to stop\n');

  const storageState = parseStorageState();
  const browser = await chromium.launch({ headless: true });

  let spotted = false;
  let authFailed = false;
  const startTime = Date.now();

  try {
    const context = await browser.newContext();

    // Apply stored session state
    if (storageState.cookies) {
      await context.addCookies(storageState.cookies);
    }
    if (storageState.origins) {
      for (const origin of storageState.origins) {
        if (origin.localStorage) {
          await context.addInitScript(
            (items) => {
              items.forEach(({ name, value }) => localStorage.setItem(name, value));
            },
            origin.localStorage
          );
        }
      }
    }

    const page = await context.newPage();
    page.on('response', (response) => {
      if (response.status() === 401 || response.status() === 403) {
        authFailed = true;
        console.error('⚠️ Authentication failed (401/403 detected)');
      }
    });

    while (true) {
      if (authFailed) break;

      // Check if we've exceeded max runtime (if set)
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      if (MAX_RUNTIME_SECONDS && elapsed >= MAX_RUNTIME_SECONDS) break;

      try {
        spotted = await checkAndClaimSpot(page);
        if (spotted) break;
      } catch (error) {
        console.error(`Check failed: ${error.message}`);
      }

      let status;
      if (MAX_RUNTIME_SECONDS) {
        const remaining = MAX_RUNTIME_SECONDS - elapsed;
        status = `⏱️  ${remaining}s remaining`;
      } else {
        status = `⏱️  ${elapsed}s elapsed`;
      }
      console.log(`${status}. Waiting before next check...`);

      await new Promise(resolve => setTimeout(resolve, getJitteredInterval()));
    }

    await context.close();
  } catch (error) {
    console.error('Fatal error:', error.message);

    if (authFailed) {
      console.error('🔐 Session expired or invalid. Update PLAYWRIGHT_STORAGE_STATE_JSON.');
      await sendNtfyAlert(
        'Altea Sniper: Auth Failed',
        `Session invalid. Update credentials in GitHub Secrets.\n\nError: ${error.message}`
      ).catch(e => console.error('Failed to send alert:', e.message));
    } else {
      await sendNtfyAlert(
        'Altea Sniper: Error',
        `${error.message}`
      ).catch(e => console.error('Failed to send alert:', e.message));
    }

    throw error;
  } finally {
    await browser.close();
  }

  const elapsed = Math.floor((Date.now() - startTime) / 1000);
  console.log(`\n✅ Sniper completed in ${elapsed}s`);

  if (!spotted) {
    console.log('No spots available in this run.');
  }

  process.exit(spotted ? 0 : 1);
}

runSniper().catch(error => {
  console.error('Fatal:', error);
  process.exit(1);
});

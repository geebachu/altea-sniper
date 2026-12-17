const { chromium } = require('playwright');
const https = require('https');
const fs = require('fs');
const path = require('path');

const TARGET_URL = process.env.TARGET_URL;
const NTFY_TOPIC = process.env.NTFY_TOPIC;
const SESSION_STATE_FILE = process.env.SESSION_STATE_FILE || process.env.PLAYWRIGHT_STORAGE_STATE_JSON;
const BOOKINGS_FILE = process.env.BOOKINGS_FILE || './bookings.json';

const MAX_RUNTIME_SECONDS = process.env.MAX_RUNTIME_SECONDS ? parseInt(process.env.MAX_RUNTIME_SECONDS) : null;
const CHECK_INTERVAL_MS = 5000;
const JITTER_MS = 2000;

function validateConfig() {
  if (!NTFY_TOPIC) throw new Error('NTFY_TOPIC env var is required');
  if (!SESSION_STATE_FILE) {
    throw new Error('SESSION_STATE_FILE env var is required');
  }
  if (!fs.existsSync(BOOKINGS_FILE)) {
    throw new Error(`Bookings file not found: ${BOOKINGS_FILE}`);
  }
}

function parseStorageState() {
  try {
    if (SESSION_STATE_FILE.startsWith('{')) {
      return JSON.parse(SESSION_STATE_FILE);
    } else {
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

function loadBookings() {
  try {
    const content = fs.readFileSync(BOOKINGS_FILE, 'utf-8');
    return JSON.parse(content).bookings;
  } catch (error) {
    throw new Error(`Failed to load bookings: ${error.message}`);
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

function isBookingWindowOpen(eventDate, windowDays) {
  const event = new Date(eventDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const windowStart = new Date(event);
  windowStart.setDate(windowStart.getDate() - windowDays);
  windowStart.setHours(0, 0, 0, 0);

  return today >= windowStart && today <= event;
}

function getActiveBookings(bookings) {
  return bookings.filter(booking => {
    if (!booking.enabled || booking.booked) return false;
    return isBookingWindowOpen(booking.eventDate, booking.bookingWindowDays);
  });
}

async function checkAndClaimSpot(page, booking) {
  console.log(`[${new Date().toISOString()}] Checking: ${booking.name}...`);

  try {
    await page.goto(booking.url, { waitUntil: 'networkidle' });

    const pageTitle = await page.title();
    console.log(`  Title: ${pageTitle}`);

    // Look for "Book Now" button
    const spotButton = await page.$('button:has-text("Book Now")');

    if (spotButton) {
      console.log(`✓ Spot found for ${booking.name}! Clicking...`);
      await spotButton.click();

      await page.waitForTimeout(2000);

      // Look for "Confirm Booking" button
      const confirmButton = await page.$('button:has-text("Confirm Booking")');

      if (confirmButton) {
        console.log(`✓ Confirming booking for ${booking.name}...`);
        await confirmButton.click();

        await page.waitForTimeout(3000);

        const successMessage = `🎉 ${booking.name} booked!\nTime: ${new Date().toISOString()}`;
        console.log(successMessage);
        await sendNtfyAlert('Altea Sniper: Booking Success', successMessage);
        return true;
      } else {
        console.log(`⚠️  No confirm button for ${booking.name}. Spot may have been claimed.`);
      }
    } else {
      console.log(`  No spot available for ${booking.name}`);
    }

    return false;
  } catch (error) {
    console.error(`Error checking ${booking.name}: ${error.message}`);
    throw error;
  }
}

async function runSniper() {
  validateConfig();

  const bookings = loadBookings();
  const activeBookings = getActiveBookings(bookings);

  console.log('🎯 Altea Sniper (Multi-Booking Mode) starting...');
  console.log(`Total bookings: ${bookings.length}`);
  console.log(`Active bookings (within window): ${activeBookings.length}`);

  if (activeBookings.length === 0) {
    console.log('⚠️  No bookings are within their booking window right now.');
    console.log('Waiting for a booking window to open...\n');

    // Show upcoming windows
    bookings.forEach(booking => {
      if (!booking.booked) {
        const event = new Date(booking.eventDate);
        const windowStart = new Date(event);
        windowStart.setDate(windowStart.getDate() - booking.bookingWindowDays);
        console.log(`  📅 ${booking.name}: Window opens ${windowStart.toLocaleDateString()}`);
      }
    });
    process.exit(0);
  }

  console.log('Active bookings to monitor:');
  activeBookings.forEach(b => console.log(`  • ${b.name}`));
  console.log(`\nMax runtime: ${MAX_RUNTIME_SECONDS ? MAX_RUNTIME_SECONDS + 's' : 'Infinite (until all booked)'}`);
  console.log(`Check interval: ${CHECK_INTERVAL_MS}ms ± ${JITTER_MS}ms`);
  console.log('Press Ctrl+C to stop\n');

  const storageState = parseStorageState();
  const browser = await chromium.launch({ headless: true });

  let bookedCount = 0;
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

      // Re-check active bookings (in case window just opened)
      const currentActive = getActiveBookings(bookings);

      if (currentActive.length === 0) {
        console.log('No more active bookings. Exiting.');
        break;
      }

      try {
        for (const booking of currentActive) {
          if (booking.booked) continue;

          const booked = await checkAndClaimSpot(page, booking);
          if (booked) {
            booking.booked = true;
            bookedCount++;
          }
        }
      } catch (error) {
        console.error(`Check cycle failed: ${error.message}`);
      }

      let status;
      if (MAX_RUNTIME_SECONDS) {
        const remaining = MAX_RUNTIME_SECONDS - elapsed;
        status = `⏱️  ${remaining}s remaining`;
      } else {
        status = `⏱️  ${elapsed}s elapsed`;
      }
      console.log(`${status}. Booked: ${bookedCount}/${activeBookings.length}. Waiting before next check...`);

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
  console.log(`\n✅ Sniper completed in ${elapsed}s. Bookings secured: ${bookedCount}`);

  process.exit(bookedCount > 0 ? 0 : 1);
}

runSniper().catch(error => {
  console.error('Fatal:', error);
  process.exit(1);
});

# Altea Active Waitlist Sniper

Automated booking sniper for Altea Active, running in GitHub Actions on a cron schedule.

## Features

- **Environment-driven**: All secrets and config from GitHub environment variables
- **Single-pass execution**: ~90 second timeout per run, designed for CI/CD workflows
- **Jittered checks**: Random intervals (5–7s) to avoid synchronized hammering
- **Session persistence**: Uses stored Playwright session state (cookies + localStorage)
- **Failure alerts**: Sends push notifications via `ntfy.sh` on booking or errors
- **Automatic cron**: GitHub Actions workflow runs every 15 minutes during peak hours

## Setup

### 1. Export Your Playwright Session State

First, capture your authenticated session:

```bash
# Install dependencies
npm install

# Create a temporary Playwright session by logging in manually
node -e "
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('https://app.altea.com'); // Adjust URL as needed
  
  // Log in manually in the browser window that opens...
  // Once logged in, press Enter in the terminal
  await new Promise(r => process.stdin.once('data', r));
  
  const storage = await context.storageState();
  console.log(JSON.stringify(storage, null, 2));
  
  await browser.close();
})();
"
```

Copy the JSON output (the entire object starting with `{` and ending with `}`).

### 2. Configure Locally

Create a `.env` file from the template:

```bash
cp .env.example .env
```

Edit `.env` and fill in:

```env
TARGET_URL=https://app.altea.com/bookings
NTFY_TOPIC=your-topic
PLAYWRIGHT_STORAGE_STATE_JSON={"cookies":[...], "origins":[...]}
```

Paste the full session state JSON from step 1 for `PLAYWRIGHT_STORAGE_STATE_JSON`.

### 3. Run Locally

**Single run:**
```bash
./sniper-local.sh
```

**Continuous monitoring** (useful for testing or running during peak hours):
```bash
./sniper-watch.sh          # Checks every 5 minutes
./sniper-watch.sh 30       # Custom interval: check every 30 seconds
```

Press `Ctrl+C` to stop the watch mode.

### 4. Create GitHub Secrets (Optional)

Add three secrets to your repository (`Settings > Secrets and variables > Actions`):

| Secret | Value |
|--------|-------|
| `TARGET_URL` | URL of the Altea booking page (e.g., `https://app.altea.com/bookings`) |
| `NTFY_TOPIC` | Your ntfy.sh topic name (create one at https://ntfy.sh/my-topic, e.g., `altea-sniper-123`) |
| `PLAYWRIGHT_STORAGE_STATE_JSON` | The full session state JSON from step 1 |

### 5. Push and Enable GitHub Actions Workflow

Once you're confident it works locally, push to GitHub:

The workflow is in `.github/workflows/sniper.yml`. Once pushed to `main`:

1. Go to your repo's **Actions** tab
2. Click **"Altea Sniper"** workflow
3. Enable it if not already running
4. Optionally trigger a test run with **"Run workflow"**

## Cron Schedule

The default schedule runs every **15 minutes** during peak hours:

```yaml
- cron: '*/15 7-23 * * *'  # Every 15 min, 7 AM–11 PM UTC
```

Adjust in `.github/workflows/sniper.yml` as needed. Use [crontab.guru](https://crontab.guru) to validate schedules.

## How It Works

1. **Checkout** your repo
2. **Install** Node.js, npm dependencies, and Playwright
3. **Load session** from `PLAYWRIGHT_STORAGE_STATE_JSON` (cookies + localStorage)
4. **Loop** for up to ~90 seconds:
   - Check the target URL for available spots
   - If a spot button is found, click it
   - Wait for a confirmation modal and confirm
   - On success, send an alert via ntfy.sh and exit
   - If auth fails (401/403), alert and exit
5. **Fallback alert** if the workflow itself fails

## Notifications

Alerts are sent to your ntfy.sh topic:
- ✅ **Booking success**: "🎉 Booked at [timestamp]"
- ❌ **Auth failure**: "Session invalid. Update credentials in GitHub Secrets."
- ⚠️ **Other errors**: Error message details

Subscribe to your topic on your phone:
- iOS: Use ntfy.sh web app or set up push notifications
- Android: Download the ntfy app from Google Play
- Desktop: Use `curl` or a webhook

## Customization

### Selectors

Edit `sniper.js` to match your site's HTML:

```javascript
// Look for available spot button
const spotButton = await page.$('[data-testid="available-spot-button"], button:has-text("Join"), button:has-text("Reserve")');

// Look for confirm button
const confirmButton = await page.waitForSelector(
  '[data-testid="confirm-button"], button:has-text("Confirm")',
  { timeout: 5000 }
);
```

### Timing

Adjust in `sniper.js`:
- `MAX_RUNTIME_SECONDS` (90): How long each run tries to book
- `CHECK_INTERVAL_MS` (5000): Base wait between checks
- `JITTER_MS` (2000): Random variance to avoid synchronized hits

## Troubleshooting

### "Session expired or invalid"

Your `PLAYWRIGHT_STORAGE_STATE_JSON` is stale. Re-export and update the GitHub Secret.

### No available spots detected

Check your selectors in `sniper.js` match the actual page. Inspect the HTML and update:
```javascript
const spotButton = await page.$('YOUR_SELECTOR_HERE');
```

### Workflow not triggering

1. Ensure the workflow is **enabled** in the Actions tab
2. Check that your branch is **main** (or update the workflow)
3. Verify the cron schedule with [crontab.guru](https://crontab.guru)

### Alerts not arriving

1. Verify `NTFY_TOPIC` is set correctly
2. Test manually: `curl -X POST -d "test" https://ntfy.sh/your-topic`
3. Check you're subscribed to the topic

## Security Notes

- **Session state** (cookies) contains authentication tokens. Store it securely in GitHub Secrets.
- **Never commit** `PLAYWRIGHT_STORAGE_STATE_JSON` to version control.
- **Rotate credentials** periodically by exporting a fresh session state.
- GitHub Actions secrets are **encrypted** and hidden in logs.

## License

MIT

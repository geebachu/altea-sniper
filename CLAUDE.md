# Development Notes

## Session State Export

To generate a fresh `PLAYWRIGHT_STORAGE_STATE_JSON`:

```bash
node -e "
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('https://app.altea.com'); // Update URL
  
  console.log('Log in now. Press Enter when done...');
  await new Promise(r => process.stdin.once('data', r));
  
  const storage = await context.storageState();
  console.log(JSON.stringify(storage, null, 2));
  
  await browser.close();
})();
"
```

Copy the output and store in GitHub Secrets as `PLAYWRIGHT_STORAGE_STATE_JSON`.

## Testing Locally

```bash
export TARGET_URL="https://app.altea.com/bookings"
export NTFY_TOPIC="test-topic"
export PLAYWRIGHT_STORAGE_STATE_JSON='<paste-json-here>'

npm run sniper
```

## Debugging in GitHub Actions

Add this step to the workflow to see Playwright traces:

```yaml
- name: Upload trace
  if: always()
  uses: actions/upload-artifact@v4
  with:
    name: playwright-trace
    path: trace.zip
```

Then add trace recording to `sniper.js`:

```javascript
const context = await browser.newContext();
await context.tracing.start({ screenshots: true, snapshots: true });
// ... your code ...
await context.tracing.stop({ path: 'trace.zip' });
```

## Customizing Selectors

The default selectors may not match your site. Update in `sniper.js`:

```javascript
// Find the button that opens the booking modal
const spotButton = await page.$('YOUR_SELECTOR_HERE');

// Find the confirmation button
const confirmButton = await page.waitForSelector('YOUR_SELECTOR_HERE');
```

Use Playwright Inspector to debug locally:

```bash
PWDEBUG=1 npm run sniper
```

This opens the Playwright Inspector so you can step through and find the right selectors.

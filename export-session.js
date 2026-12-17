const { chromium } = require('playwright');
const fs = require('fs');
const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function question(prompt) {
  return new Promise(resolve => rl.question(prompt, resolve));
}

async function exportSession() {
  console.log('\n📸 Playwright Session State Exporter');
  console.log('=====================================\n');

  const url = await question('Enter the Altea booking URL (e.g., https://app.altea.com/bookings): ');

  if (!url.trim()) {
    console.error('❌ URL is required');
    process.exit(1);
  }

  console.log('\n🔓 Starting browser... A window will open.');
  console.log('   👉 Log in to Altea in that window.');
  console.log('   👉 Once logged in and on the booking page, press Enter here.\n');

  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    await page.goto(url, { waitUntil: 'networkidle' });

    // Wait for user to log in
    await question('Press Enter once you are logged in and ready to export... ');

    console.log('\n📦 Exporting session state...');
    const storage = await context.storageState();

    // Pretty print for readability
    const json = JSON.stringify(storage, null, 2);

    console.log('\n✅ Session exported successfully!\n');
    console.log('Copy the JSON below and paste it into your .env file as PLAYWRIGHT_STORAGE_STATE_JSON:\n');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(json);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

    // Also save to a temporary file for convenience
    const tempFile = 'session-state.json';
    fs.writeFileSync(tempFile, json);
    console.log(`💾 Also saved to ${tempFile} for reference\n`);

  } finally {
    await browser.close();
    rl.close();
  }
}

exportSession().catch(error => {
  console.error('❌ Error:', error.message);
  process.exit(1);
});

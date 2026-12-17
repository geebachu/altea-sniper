const express = require('express');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const app = express();
const PORT = 3000;
const BOOKINGS_FILE = './bookings.json';

app.use(express.json());
app.use(express.static('.'));

// Serve the manager UI
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'manager.html'));
});

// Get all bookings
app.get('/api/bookings', (req, res) => {
  try {
    const data = JSON.parse(fs.readFileSync(BOOKINGS_FILE, 'utf-8'));
    res.json(data.bookings);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Add booking
app.post('/api/bookings', (req, res) => {
  try {
    const booking = req.body;
    const data = JSON.parse(fs.readFileSync(BOOKINGS_FILE, 'utf-8'));

    booking.id = `booking_${Date.now()}`;
    booking.booked = false;

    data.bookings.push(booking);
    fs.writeFileSync(BOOKINGS_FILE, JSON.stringify(data, null, 2));

    res.json(booking);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Update booking
app.put('/api/bookings/:id', (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;
    const data = JSON.parse(fs.readFileSync(BOOKINGS_FILE, 'utf-8'));

    const index = data.bookings.findIndex(b => b.id === id);
    if (index === -1) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    data.bookings[index] = { ...data.bookings[index], ...updates };
    fs.writeFileSync(BOOKINGS_FILE, JSON.stringify(data, null, 2));

    res.json(data.bookings[index]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Delete booking
app.delete('/api/bookings/:id', (req, res) => {
  try {
    const { id } = req.params;
    const data = JSON.parse(fs.readFileSync(BOOKINGS_FILE, 'utf-8'));

    data.bookings = data.bookings.filter(b => b.id !== id);
    fs.writeFileSync(BOOKINGS_FILE, JSON.stringify(data, null, 2));

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Update GitHub workflow
app.post('/api/github/update-workflow', async (req, res) => {
  try {
    const { frequency, trigger } = req.body;
    const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
    const GITHUB_USERNAME = process.env.GITHUB_USERNAME || 'geebachu';

    if (!GITHUB_TOKEN) {
      return res.status(400).json({ error: 'GITHUB_TOKEN not set in .env' });
    }

    // 1. Get the workflow file
    const getResponse = await fetch(
      `https://api.github.com/repos/${GITHUB_USERNAME}/altea-sniper/contents/.github/workflows/sniper.yml`,
      {
        headers: {
          'Authorization': `token ${GITHUB_TOKEN}`,
          'Accept': 'application/vnd.github.v3+raw'
        }
      }
    );

    if (!getResponse.ok) {
      throw new Error(`GitHub API error: ${getResponse.status}`);
    }

    let workflowContent = await getResponse.text();

    // 2. Update the cron line
    const cronPattern = /- cron: '\*\/\d+ 7-23 \* \* \*'/;
    const newCron = `- cron: '*/${frequency} 7-23 * * *'`;
    workflowContent = workflowContent.replace(cronPattern, newCron);

    // 3. Get current file SHA
    const metaResponse = await fetch(
      `https://api.github.com/repos/${GITHUB_USERNAME}/altea-sniper/contents/.github/workflows/sniper.yml`,
      {
        headers: {
          'Authorization': `token ${GITHUB_TOKEN}`,
          'Accept': 'application/vnd.github.v3+json'
        }
      }
    );

    const metaData = await metaResponse.json();

    // 4. Update the file
    const updateResponse = await fetch(
      `https://api.github.com/repos/${GITHUB_USERNAME}/altea-sniper/contents/.github/workflows/sniper.yml`,
      {
        method: 'PUT',
        headers: {
          'Authorization': `token ${GITHUB_TOKEN}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          message: `Update workflow frequency to every ${frequency} minutes`,
          content: Buffer.from(workflowContent).toString('base64'),
          sha: metaData.sha
        })
      }
    );

    if (!updateResponse.ok) {
      throw new Error(`Failed to update workflow: ${updateResponse.status}`);
    }

    res.json({
      success: true,
      frequency,
      message: `Workflow updated to ${frequency} minutes`
    });
  } catch (error) {
    console.error('GitHub API error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Trigger GitHub workflow
app.post('/api/github/trigger-workflow', async (req, res) => {
  try {
    const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
    const GITHUB_USERNAME = process.env.GITHUB_USERNAME || 'geebachu';

    if (!GITHUB_TOKEN) {
      return res.status(400).json({ error: 'GITHUB_TOKEN not set in .env' });
    }

    const triggerResponse = await fetch(
      `https://api.github.com/repos/${GITHUB_USERNAME}/altea-sniper/actions/workflows/sniper.yml/dispatches`,
      {
        method: 'POST',
        headers: {
          'Authorization': `token ${GITHUB_TOKEN}`,
          'Accept': 'application/vnd.github.v3+json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          ref: 'main'
        })
      }
    );

    if (!triggerResponse.ok) {
      throw new Error(`Failed to trigger workflow: ${triggerResponse.status}`);
    }

    res.json({
      success: true,
      message: 'Workflow triggered successfully'
    });
  } catch (error) {
    console.error('GitHub trigger error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Scrape booking info from URL
app.post('/api/scrape-booking', async (req, res) => {
  try {
    const { url } = req.body;
    const SESSION_STATE_FILE = process.env.SESSION_STATE_FILE || './session-state.json';

    if (!url) {
      return res.status(400).json({ error: 'URL is required' });
    }

    // Load session state
    let storageState = null;
    try {
      const sessionPath = SESSION_STATE_FILE.startsWith('/') ? SESSION_STATE_FILE : path.resolve(SESSION_STATE_FILE);
      if (fs.existsSync(sessionPath)) {
        storageState = JSON.parse(fs.readFileSync(sessionPath, 'utf-8'));
      }
    } catch (e) {
      console.warn('Could not load session state:', e.message);
    }

    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext();

    // Apply session state if available
    if (storageState) {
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
    }

    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'networkidle', timeout: 10000 });

    // Extract booking info
    const bookingInfo = await page.evaluate(() => {
      // Get the main heading with event name
      const heading = document.querySelector('h1, h2, [class*="title"]');
      let name = heading ? heading.innerText.trim() : null;

      // Get date and time info from top right area
      const timeElements = document.querySelectorAll('div');
      let dateStr = null;
      let timeStr = null;

      for (const el of timeElements) {
        const text = el.innerText;
        // Look for day of week pattern
        if (/^(MON|TUE|WED|THU|FRI|SAT|SUN)/.test(text.trim())) {
          dateStr = text.trim().split('\n')[0]; // e.g., "FRI" or "FRI 18"
          if (el.nextSibling) {
            const timeContent = el.nextSibling.innerText;
            if (/^\d{1,2}:\d{2}/.test(timeContent)) {
              timeStr = timeContent;
            }
          }
          break;
        }
      }

      return { name, dateStr, timeStr };
    });

    // Convert date string to ISO format (best effort)
    let isoDate = null;
    if (bookingInfo.dateStr) {
      const today = new Date();
      const currentYear = today.getFullYear();
      const currentMonth = today.getMonth();

      // Parse day of week and date number
      const dayMatch = bookingInfo.dateStr.match(/([A-Z]{3})\s+(\d{1,2})?/);
      if (dayMatch) {
        const dayNum = dayMatch[2] ? parseInt(dayMatch[2]) : null;

        if (dayNum) {
          // Try to figure out the month
          // If the day is in the future this month, use this month
          // Otherwise, check next month
          let month = currentMonth;
          let year = currentYear;

          const testDate = new Date(year, month, dayNum);
          if (testDate < today) {
            // Try next month
            month++;
            if (month > 11) {
              month = 0;
              year++;
            }
          }

          isoDate = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
        }
      }
    }

    await browser.close();

    res.json({
      name: bookingInfo.name || 'Altea Booking',
      date: isoDate
    });
  } catch (error) {
    console.error('Scrape error:', error);
    res.status(500).json({ error: error.message });
  }
});

app.listen(PORT, () => {
  console.log(`\n🎯 Altea Sniper Manager running at http://localhost:${PORT}`);
  console.log('Open this in your browser to manage bookings\n');
});

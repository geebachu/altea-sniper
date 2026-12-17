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

// Scrape booking info from URL
app.post('/api/scrape-booking', async (req, res) => {
  try {
    const { url } = req.body;

    if (!url) {
      return res.status(400).json({ error: 'URL is required' });
    }

    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext();
    const page = await context.newPage();

    await page.goto(url, { waitUntil: 'networkidle' });

    // Extract booking name and date from page
    const pageTitle = await page.title();

    // Look for the event name in the page content
    const eventName = await page.evaluate(() => {
      // Try to find event name in common places
      const h1 = document.querySelector('h1');
      const heading = document.querySelector('[class*="title"], [class*="event"], [class*="heading"]');
      const metaOg = document.querySelector('meta[property="og:title"]');

      if (h1) return h1.textContent;
      if (heading) return heading.textContent;
      if (metaOg) return metaOg.getAttribute('content');
      return null;
    });

    // Look for event date
    const eventDate = await page.evaluate(() => {
      // Look for date patterns like "FRI 24" or similar
      const text = document.body.innerText;
      const dateMatch = text.match(/([A-Za-z]{3})\s+(\d{1,2})/);

      // Look for ISO date format
      const isoMatch = text.match(/(\d{4})-(\d{2})-(\d{2})/);

      if (isoMatch) {
        return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
      }

      return null;
    });

    await browser.close();

    res.json({
      name: eventName || 'Altea Booking',
      date: eventDate || null
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.listen(PORT, () => {
  console.log(`\n🎯 Altea Sniper Manager running at http://localhost:${PORT}`);
  console.log('Open this in your browser to manage bookings\n');
});

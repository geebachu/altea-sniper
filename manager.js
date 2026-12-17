const express = require('express');
const fs = require('fs');
const path = require('path');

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

app.listen(PORT, () => {
  console.log(`\n🎯 Altea Sniper Manager running at http://localhost:${PORT}`);
  console.log('Open this in your browser to manage bookings\n');
});

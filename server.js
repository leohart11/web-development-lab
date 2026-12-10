
const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Biy daalt server
const biyDaaltApp = require('./biy_daalt/server');
app.use('/biy_daalt', biyDaaltApp);

// Main website and lab folders
app.use(express.static(__dirname));

// Main page
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
    console.log(`Main server running on port ${PORT}`);
});

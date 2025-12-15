const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());

// Initialize SQLite Database
const db = new sqlite3.Database(path.join(__dirname, 'grocery_requests.db'), (err) => {
    if (err) console.error('❌ Database error:', err);
    else console.log('✅ Connected to SQLite database');
});

// Create table if it doesn't exist
db.serialize(() => {
    db.run(`
        CREATE TABLE IF NOT EXISTS grocery_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            submitted_by TEXT DEFAULT 'chef',
            items TEXT NOT NULL,
            is_approved BOOLEAN DEFAULT 0,
            is_delivered BOOLEAN DEFAULT 0,
            submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            approved_at DATETIME,
            delivered_at DATETIME,
            approved_by TEXT,
            delivered_by TEXT
        )
    `, (err) => {
        if (err) console.error('❌ Table creation error:', err);
        else console.log('✅ Table ready');
    });
});

// MARK: - API Routes

// Create a new grocery request (Chef)
app.post('/api/grocery_requests', (req, res) => {
    const { items } = req.body;
    
    if (!items || !Array.isArray(items)) {
        return res.status(400).json({ error: 'Invalid items array' });
    }
    
    const itemsJson = JSON.stringify(items);
    const submittedBy = req.body.submitted_by || 'Chef';
    
    db.run(
        'INSERT INTO grocery_requests (items, submitted_by) VALUES (?, ?)',
        [itemsJson, submittedBy],
        function(err) {
            if (err) {
                console.error('❌ Insert error:', err);
                return res.status(500).json({ error: 'Failed to create request' });
            }
            
            console.log(`✅ Created request ID: ${this.lastID} by ${submittedBy}`);
            res.status(201).json({
                id: this.lastID,
                submitted_by: submittedBy,
                items: items,
                is_approved: false,
                is_delivered: false,
                submitted_at: new Date().toISOString()
            });
        }
    );
});

// Get requests with query parameters:
// ?all=true - All requests (Chef's My Submissions)
// ?approved=true - Approved but not delivered (Staff)
// ?delivered=true - Delivered requests (Manager History)
// default - Pending requests (Manager)
app.get('/api/grocery_requests', (req, res) => {
    const showAll = req.query.all === 'true';
    const showApproved = req.query.approved === 'true';
    const showDelivered = req.query.delivered === 'true';
    
    let query;
    let logMessage;
    
    if (showAll) {
        query = 'SELECT * FROM grocery_requests ORDER BY submitted_at DESC';
        logMessage = 'total';
    } else if (showDelivered) {
        query = 'SELECT * FROM grocery_requests WHERE is_delivered = 1 ORDER BY delivered_at DESC';
        logMessage = 'delivered';
    } else if (showApproved) {
        query = 'SELECT * FROM grocery_requests WHERE is_approved = 1 AND is_delivered = 0 ORDER BY approved_at DESC';
        logMessage = 'approved (pending delivery)';
    } else {
        query = 'SELECT * FROM grocery_requests WHERE is_approved = 0 AND is_delivered = 0 ORDER BY submitted_at DESC';
        logMessage = 'pending';
    }
    
    db.all(
        query,
        [],
        (err, rows) => {
            if (err) {
                console.error('❌ Query error:', err);
                return res.status(500).json({ error: 'Failed to fetch requests' });
            }
            
            const formattedRows = rows.map(row => ({
                id: row.id,
                submitted_by: row.submitted_by,
                items: JSON.parse(row.items),
                is_approved: row.is_approved === 1,
                is_delivered: row.is_delivered === 1,
                submitted_at: row.submitted_at,
                approved_at: row.approved_at,
                delivered_at: row.delivered_at,
                approved_by: row.approved_by,
                delivered_by: row.delivered_by
            }));
            
            console.log(`📦 Fetched ${formattedRows.length} ${logMessage} requests`);
            res.json(formattedRows);
        }
    );
});

// Get single request
app.get('/api/grocery_requests/:id', (req, res) => {
    const { id } = req.params;
    
    db.get('SELECT * FROM grocery_requests WHERE id = ?', [id], (err, row) => {
        if (err) return res.status(500).json({ error: 'Database error' });
        if (!row) return res.status(404).json({ error: 'Request not found' });
        
        res.json({
            id: row.id,
            submitted_by: row.submitted_by,
            items: JSON.parse(row.items),
            is_approved: row.is_approved === 1,
            is_delivered: row.is_delivered === 1,
            submitted_at: row.submitted_at,
            approved_at: row.approved_at,
            delivered_at: row.delivered_at,
            approved_by: row.approved_by,
            delivered_by: row.delivered_by
        });
    });
});

// Approve request (Manager)
app.put('/api/grocery_requests/:id/approve', (req, res) => {
    const { id } = req.params;
    const { approved_items, approved_by = 'manager' } = req.body;
    
    const approvedItemsJson = JSON.stringify(approved_items || []);
    const approvedAt = new Date().toISOString();
    
    db.run(
        'UPDATE grocery_requests SET is_approved = 1, approved_at = ?, approved_by = ?, items = ? WHERE id = ?',
        [approvedAt, approved_by, approvedItemsJson, id],
        function(err) {
            if (err) return res.status(500).json({ error: 'Failed to approve' });
            if (this.changes === 0) return res.status(404).json({ error: 'Request not found' });
            
            console.log(`✅ Approved request ID: ${id}`);
            res.json({ success: true, id: id });
        }
    );
});

// Mark as delivered (Staff)
app.put('/api/grocery_requests/:id/deliver', (req, res) => {
    const { id } = req.params;
    const { delivered_by = 'staff' } = req.body;
    
    const deliveredAt = new Date().toISOString();
    
    db.run(
        'UPDATE grocery_requests SET is_delivered = 1, delivered_at = ?, delivered_by = ? WHERE id = ?',
        [deliveredAt, delivered_by, id],
        function(err) {
            if (err) return res.status(500).json({ error: 'Failed to mark delivered' });
            if (this.changes === 0) return res.status(404).json({ error: 'Request not found' });
            
            console.log(`✅ Marked delivered: ${id}`);
            res.json({ success: true, id: id });
        }
    );
});

// Get delivered requests
app.get('/api/grocery_requests/delivered', (req, res) => {
    const query = 'SELECT * FROM grocery_requests WHERE is_delivered = 1 ORDER BY delivered_at DESC';
    
    db.all(query, [], (err, rows) => {
        if (err) return res.status(500).json({ error: 'Database error' });
        
        const formattedRows = rows.map(row => ({
            id: row.id,
            submitted_by: row.submitted_by,
            items: JSON.parse(row.items),
            is_approved: row.is_approved === 1,
            is_delivered: row.is_delivered === 1,
            submitted_at: row.submitted_at,
            approved_at: row.approved_at,
            delivered_at: row.delivered_at,
            approved_by: row.approved_by,
            delivered_by: row.delivered_by
        }));
        
        console.log(`📦 Fetched ${formattedRows.length} delivered requests`);
        res.json(formattedRows);
    });
});

// Health check
app.get('/health', (req, res) => {
    res.json({ status: 'ok', message: 'Server is running' });
});

// Error handling
app.use((err, req, res, next) => {
    console.error('❌ Error:', err);
    res.status(500).json({ error: 'Internal server error' });
});

// Start server
app.listen(PORT, () => {
    console.log(`\n🚀 Server running on http://localhost:${PORT}`);
    console.log(`📍 Health check: http://localhost:${PORT}/health\n`);
});

// Graceful shutdown
process.on('SIGINT', () => {
    db.close((err) => {
        if (err) console.error('Database close error:', err);
        console.log('\n✅ Database closed');
        process.exit(0);
    });
});

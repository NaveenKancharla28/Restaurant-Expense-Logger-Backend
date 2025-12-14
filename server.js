const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Data file path
const DATA_FILE = path.join(__dirname, 'data.json');

// Initialize data
let data = { requests: [], nextId: 1 };

// Load data from file
function loadData() {
    try {
        if (fs.existsSync(DATA_FILE)) {
            const fileContent = fs.readFileSync(DATA_FILE, 'utf8');
            data = JSON.parse(fileContent);
            console.log('✅ Loaded data from file');
        }
    } catch (err) {
        console.log('📁 Starting with fresh data');
    }
}

// Save data to file
function saveData() {
    try {
        fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
    } catch (err) {
        console.error('❌ Save error:', err);
    }
}

// Load on startup
loadData();

// MARK: - API Routes

// Create a new grocery request (Chef)
app.post('/api/grocery_requests', (req, res) => {
    const { items } = req.body;
    
    if (!items || !Array.isArray(items)) {
        return res.status(400).json({ error: 'Invalid items array' });
    }
    
    const newRequest = {
        id: data.nextId++,
        submitted_by: 'chef',
        items: items,
        is_approved: false,
        is_delivered: false,
        submitted_at: new Date().toISOString(),
        approved_at: null,
        delivered_at: null,
        approved_by: null,
        delivered_by: null
    };
    
    data.requests.push(newRequest);
    saveData();
    
    console.log(`✅ Created request ID: ${newRequest.id}`);
    res.status(201).json(newRequest);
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
    
    let results;
    let logMessage;
    
    if (showAll) {
        results = [...data.requests].sort((a, b) => 
            new Date(b.submitted_at) - new Date(a.submitted_at)
        );
        logMessage = 'total';
    } else if (showDelivered) {
        results = data.requests
            .filter(r => r.is_delivered)
            .sort((a, b) => new Date(b.delivered_at) - new Date(a.delivered_at));
        logMessage = 'delivered';
    } else if (showApproved) {
        results = data.requests
            .filter(r => r.is_approved && !r.is_delivered)
            .sort((a, b) => new Date(b.approved_at) - new Date(a.approved_at));
        logMessage = 'approved (pending delivery)';
    } else {
        results = data.requests
            .filter(r => !r.is_approved && !r.is_delivered)
            .sort((a, b) => new Date(b.submitted_at) - new Date(a.submitted_at));
        logMessage = 'pending';
    }
    
    console.log(`📦 Fetched ${results.length} ${logMessage} requests`);
    res.json(results);
});

// Get single request
app.get('/api/grocery_requests/:id', (req, res) => {
    const id = parseInt(req.params.id);
    const request = data.requests.find(r => r.id === id);
    
    if (!request) {
        return res.status(404).json({ error: 'Request not found' });
    }
    
    res.json(request);
});

// Approve request (Manager)
app.put('/api/grocery_requests/:id/approve', (req, res) => {
    const id = parseInt(req.params.id);
    const { approved_items, approved_by = 'manager' } = req.body;
    
    const request = data.requests.find(r => r.id === id);
    
    if (!request) {
        return res.status(404).json({ error: 'Request not found' });
    }
    
    request.is_approved = true;
    request.approved_at = new Date().toISOString();
    request.approved_by = approved_by;
    if (approved_items) {
        request.items = approved_items;
    }
    
    saveData();
    
    console.log(`✅ Approved request ID: ${id}`);
    res.json({ success: true, id: id });
});

// Mark as delivered (Staff)
app.put('/api/grocery_requests/:id/deliver', (req, res) => {
    const id = parseInt(req.params.id);
    const { delivered_by = 'staff' } = req.body;
    
    const request = data.requests.find(r => r.id === id);
    
    if (!request) {
        return res.status(404).json({ error: 'Request not found' });
    }
    
    request.is_delivered = true;
    request.delivered_at = new Date().toISOString();
    request.delivered_by = delivered_by;
    
    saveData();
    
    console.log(`✅ Marked delivered: ${id}`);
    res.json({ success: true, id: id });
});

// Health check
app.get('/health', (req, res) => {
    res.json({ status: 'ok', message: 'Server is running', requests: data.requests.length });
});

// Root route
app.get('/', (req, res) => {
    res.json({ 
        message: 'Restaurant Expense Logger API',
        endpoints: [
            'GET /api/grocery_requests',
            'POST /api/grocery_requests',
            'PUT /api/grocery_requests/:id/approve',
            'PUT /api/grocery_requests/:id/deliver',
            'GET /health'
        ]
    });
});

// Error handling
app.use((err, req, res, next) => {
    console.error('❌ Error:', err);
    res.status(500).json({ error: 'Internal server error' });
});

// Start server
app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n🚀 Server running on port ${PORT}`);
    console.log(`📍 Health check: /health\n`);
});

const express = require('express');
const cors = require('cors');
const path = require('path');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const db = require('./db');
const rateEngine = require('./services/rateEngine');
const assignEngine = require('./services/assignEngine');
const notifyService = require('./services/notifyService');

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-logistics-jwt-key-2026';

app.use(cors());
app.use(express.json());

// Auth Middleware
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (!token) {
    req.user = null;
    return next();
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      req.user = null;
    } else {
      req.user = user;
    }
    next();
  });
}

app.use(authenticateToken);

// ==========================================
// 1. AUTHENTICATION ENDPOINTS
// ==========================================

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const token = jwt.sign(
    { id: user.id, email: user.email, name: user.name, role: user.role },
    JWT_SECRET,
    { expiresIn: '24h' }
  );

  const { password: _, ...userWithoutPassword } = user;
  res.json({ token, user: userWithoutPassword });
});

app.post('/api/auth/register', (req, res) => {
  const { email, password, name, role = 'CUSTOMER', phone, address } = req.body;
  if (!email || !password || !name) {
    return res.status(400).json({ error: 'Email, password, and name are required' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(400).json({ error: 'User with this email already exists' });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const id = 'usr_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4);

  try {
    db.prepare(`
      INSERT INTO users (id, email, password, name, role, phone, address)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, email, passwordHash, name, role.toUpperCase(), phone || '', address || '');

    // If registered as agent, create entry in agents table
    if (role.toUpperCase() === 'DELIVERY_AGENT') {
      const agentId = 'agent_' + Date.now();
      db.prepare(`
        INSERT INTO agents (id, user_id, status, home_zone_id, current_lat, current_lng, current_location_name)
        VALUES (?, ?, 'AVAILABLE', 'zone_central', 28.6139, 77.2090, 'Central Dispatch Station')
      `).run(agentId, id);
    }

    const token = jwt.sign({ id, email, name, role: role.toUpperCase() }, JWT_SECRET, { expiresIn: '24h' });
    res.status(201).json({ token, user: { id, email, name, role: role.toUpperCase(), phone, address } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create user: ' + err.message });
  }
});

app.get('/api/auth/me', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
  const user = db.prepare('SELECT id, email, name, role, phone, address, created_at FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ user });
});

// Quick switch users list for UI demo switcher
app.get('/api/auth/users', (req, res) => {
  const users = db.prepare('SELECT id, email, name, role, phone, address FROM users ORDER BY role, name').all();
  res.json({ users });
});

// ==========================================
// 2. RATE ENGINE & ZONES ENDPOINTS
// ==========================================

app.post('/api/rate/calculate', (req, res) => {
  try {
    const result = rateEngine.calculateDeliveryCharge(req.body);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/zones', (req, res) => {
  const zones = db.prepare('SELECT * FROM zones ORDER BY code').all();
  const zonesWithAreas = zones.map(z => {
    const areas = db.prepare('SELECT pincode, area_name, city FROM zone_areas WHERE zone_id = ?').all(z.id);
    const agentCount = db.prepare('SELECT COUNT(*) as cnt FROM agents WHERE home_zone_id = ?').get(z.id).cnt;
    return { ...z, areas, agentCount };
  });
  res.json({ zones: zonesWithAreas });
});

app.post('/api/zones/lookup', (req, res) => {
  const { pincode } = req.body;
  if (!pincode) return res.status(400).json({ error: 'Pincode is required' });
  const zoneInfo = rateEngine.detectZone(pincode);
  if (!zoneInfo) return res.status(444).json({ error: 'Pincode not serviceable' });
  res.json({ zone: zoneInfo });
});

// ==========================================
// 3. ORDERS & LIFECYCLE ENDPOINTS
// ==========================================

app.get('/api/orders', (req, res) => {
  const { status, customer_id, agent_id, role } = req.query;
  let query = `
    SELECT o.*, 
           u_cust.name as customer_name, u_cust.email as customer_email, u_cust.phone as customer_phone,
           u_agent.name as agent_name, u_agent.phone as agent_phone,
           ag.current_lat as agent_lat, ag.current_lng as agent_lng, ag.current_location_name as agent_location,
           pz.name as pickup_zone_name, dz.name as drop_zone_name
    FROM orders o
    JOIN users u_cust ON o.customer_id = u_cust.id
    LEFT JOIN agents ag ON o.assigned_agent_id = ag.id
    LEFT JOIN users u_agent ON ag.user_id = u_agent.id
    LEFT JOIN zones pz ON o.pickup_zone_id = pz.id
    LEFT JOIN zones dz ON o.drop_zone_id = dz.id
    WHERE 1=1
  `;

  const params = [];

  if (customer_id) {
    query += ' AND o.customer_id = ?';
    params.push(customer_id);
  }

  if (agent_id) {
    query += ' AND o.assigned_agent_id = ?';
    params.push(agent_id);
  }

  if (status) {
    query += ' AND o.status = ?';
    params.push(status);
  }

  query += ' ORDER BY o.created_at DESC';

  const orders = db.prepare(query).all(...params);
  res.json({ orders });
});

app.post('/api/orders', (req, res) => {
  try {
    const {
      pickup_address, pickup_pincode,
      drop_address, drop_pincode,
      length_cm, width_cm, height_cm, actual_weight_kg,
      order_type = 'B2C', payment_type = 'PREPAID',
      customer_id
    } = req.body;

    const actorUser = req.user || { id: customer_id || 'usr_cust_1', name: 'Customer User', role: 'CUSTOMER' };
    const effectiveCustId = customer_id || actorUser.id;

    // Calculate charges via Rate Engine
    const calc = rateEngine.calculateDeliveryCharge({
      pickup_pincode, drop_pincode,
      length_cm, width_cm, height_cm, actual_weight_kg,
      order_type, payment_type
    });

    const orderId = 'ord_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4);
    const trackingNumber = 'TRK-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000);

    const insertTx = db.transaction(() => {
      db.prepare(`
        INSERT INTO orders (
          id, tracking_number, customer_id, created_by_id, pickup_address, pickup_pincode, pickup_zone_id,
          drop_address, drop_pincode, drop_zone_id, length_cm, width_cm, height_cm, actual_weight_kg,
          volumetric_weight_kg, chargeable_weight_kg, order_type, payment_type, is_inter_zone,
          base_charge, weight_charge, cod_surcharge, total_charge, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CREATED')
      `).run(
        orderId, trackingNumber, effectiveCustId, actorUser.id,
        pickup_address, pickup_pincode, calc.pickup_zone.zone_id,
        drop_address, drop_pincode, calc.drop_zone.zone_id,
        calc.length_cm, calc.width_cm, calc.height_cm, calc.actual_weight_kg,
        calc.volumetric_weight_kg, calc.chargeable_weight_kg,
        calc.order_type, calc.payment_type, calc.is_inter_zone ? 1 : 0,
        calc.base_charge, calc.weight_charge, calc.cod_surcharge, calc.total_charge
      );

      // Audit log entry
      const histId = 'hist_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4);
      db.prepare(`
        INSERT INTO order_tracking_history (id, order_id, status, actor_id, actor_name, actor_role, notes, location)
        VALUES (?, ?, 'CREATED', ?, ?, ?, ?, ?)
      `).run(
        histId, orderId, actorUser.id, actorUser.name || 'Customer', actorUser.role || 'CUSTOMER',
        `Order created. Chargeable weight: ${calc.chargeable_weight_kg}kg (${calc.billed_weight_reason}). Total charge: $${calc.total_charge}`,
        pickup_pincode
      );
    });

    insertTx();

    // Trigger Notification
    const custUser = db.prepare('SELECT email, name FROM users WHERE id = ?').get(effectiveCustId);
    if (custUser) {
      notifyService.sendNotification({
        userId: effectiveCustId,
        orderId: orderId,
        type: 'EMAIL',
        recipient: custUser.email,
        subject: `Order Created: ${trackingNumber}`,
        message: `Your order ${trackingNumber} has been successfully created. Amount: $${calc.total_charge}`
      });
    }

    // Auto-attempt agent assignment right after creation
    let assignResult = null;
    try {
      assignResult = assignEngine.autoAssignAgent(orderId, actorUser.id, actorUser.name || 'System', actorUser.role || 'SYSTEM');
    } catch (assignErr) {
      console.log('Auto-assignment on creation note:', assignErr.message);
    }

    const createdOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    res.status(201).json({ order: createdOrder, calculation: calc, autoAssignment: assignResult });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/orders/:id', (req, res) => {
  const order = db.prepare(`
    SELECT o.*, 
           u_cust.name as customer_name, u_cust.email as customer_email, u_cust.phone as customer_phone,
           u_agent.name as agent_name, u_agent.phone as agent_phone,
           ag.current_lat as agent_lat, ag.current_lng as agent_lng, ag.current_location_name as agent_location,
           pz.name as pickup_zone_name, dz.name as drop_zone_name
    FROM orders o
    JOIN users u_cust ON o.customer_id = u_cust.id
    LEFT JOIN agents ag ON o.assigned_agent_id = ag.id
    LEFT JOIN users u_agent ON ag.user_id = u_agent.id
    LEFT JOIN zones pz ON o.pickup_zone_id = pz.id
    LEFT JOIN zones dz ON o.drop_zone_id = dz.id
    WHERE o.id = ? OR o.tracking_number = ?
  `).get(req.params.id, req.params.id);

  if (!order) return res.status(404).json({ error: 'Order not found' });

  const history = db.prepare(`
    SELECT * FROM order_tracking_history
    WHERE order_id = ?
    ORDER BY created_at ASC
  `).all(order.id);

  res.json({ order, history });
});

// Auto-assign agent to specific order
app.post('/api/orders/:id/assign', (req, res) => {
  try {
    const actor = req.user || { id: 'usr_admin_1', name: 'System Admin', role: 'ADMIN' };
    const { agent_id } = req.body;

    if (agent_id) {
      // Manual Assignment
      const agent = db.prepare(`
        SELECT a.*, u.name as agent_name, u.phone as agent_phone, u.email as agent_email
        FROM agents a JOIN users u ON a.user_id = u.id WHERE a.id = ?
      `).get(agent_id);

      if (!agent) return res.status(404).json({ error: 'Selected agent not found' });

      const manualTx = db.transaction(() => {
        db.prepare("UPDATE orders SET assigned_agent_id = ?, status = 'AGENT_ASSIGNED', updated_at = CURRENT_TIMESTAMP WHERE id = ?")
          .run(agent.id, req.params.id);

        db.prepare("UPDATE agents SET status = 'ON_DELIVERY', active_order_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
          .run(req.params.id, agent.id);

        const histId = 'hist_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4);
        db.prepare(`
          INSERT INTO order_tracking_history (id, order_id, status, actor_id, actor_name, actor_role, notes, location)
          VALUES (?, ?, 'AGENT_ASSIGNED', ?, ?, ?, ?, ?)
        `).run(histId, req.params.id, actor.id, actor.name, actor.role, `Manually assigned to agent ${agent.agent_name}`, agent.current_location_name || 'Hub');
      });

      manualTx();
      return res.json({ success: true, message: `Assigned order to ${agent.agent_name}` });
    }

    // Auto-Assignment
    const result = assignEngine.autoAssignAgent(req.params.id, actor.id, actor.name, actor.role);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Update Order Status Lifecycle
app.patch('/api/orders/:id/status', (req, res) => {
  try {
    const { status, notes, failure_reason, rescheduled_date, rescheduled_time_slot, location } = req.body;
    const actor = req.user || { id: 'usr_admin_1', name: 'Operations Manager', role: 'ADMIN' };

    const validStatuses = ['CREATED', 'AGENT_ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED', 'RESCHEDULED'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: `Invalid status: ${status}. Must be one of ${validStatuses.join(', ')}` });
    }

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const updateTx = db.transaction(() => {
      // Update Order record
      let query = 'UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP';
      const params = [status];

      if (status === 'FAILED' && failure_reason) {
        query += ', failure_reason = ?';
        params.push(failure_reason);
      }

      if (status === 'RESCHEDULED') {
        if (rescheduled_date) {
          query += ', rescheduled_date = ?';
          params.push(rescheduled_date);
        }
        if (rescheduled_time_slot) {
          query += ', rescheduled_time_slot = ?';
          params.push(rescheduled_time_slot);
        }
      }

      query += ' WHERE id = ?';
      params.push(order.id);
      db.prepare(query).run(...params);

      // If status is terminal (DELIVERED or FAILED), release assigned agent back to AVAILABLE
      if (['DELIVERED', 'FAILED'].includes(status) && order.assigned_agent_id) {
        db.prepare("UPDATE agents SET status = 'AVAILABLE', active_order_id = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
          .run(order.assigned_agent_id);
      }

      // Add to tracking history
      const histId = 'hist_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4);
      let statusNotes = notes || `Status updated to ${status}`;
      if (status === 'FAILED' && failure_reason) statusNotes += ` (Reason: ${failure_reason})`;
      if (status === 'RESCHEDULED' && rescheduled_date) statusNotes += ` (Rescheduled to ${rescheduled_date} ${rescheduled_time_slot || ''})`;

      db.prepare(`
        INSERT INTO order_tracking_history (id, order_id, status, actor_id, actor_name, actor_role, notes, location)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(histId, order.id, status, actor.id, actor.name, actor.role, statusNotes, location || 'Transit Hub');
    });

    updateTx();

    // Trigger notification to Customer
    const customer = db.prepare('SELECT email FROM users WHERE id = ?').get(order.customer_id);
    if (customer) {
      notifyService.sendNotification({
        userId: order.customer_id,
        orderId: order.id,
        type: 'EMAIL',
        recipient: customer.email,
        subject: `Order #${order.tracking_number} Status Update: ${status}`,
        message: `Order #${order.tracking_number} is now ${status}.`
      });
    }

    const updatedOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
    res.json({ order: updatedOrder, message: `Status updated to ${status}` });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ==========================================
// 4. ADMIN & FLEET MANAGEMENT ENDPOINTS
// ==========================================

app.get('/api/admin/rate-cards', (req, res) => {
  const cards = db.prepare('SELECT * FROM rate_cards').all();
  res.json({ rateCards: cards });
});

app.put('/api/admin/rate-cards/:id', (req, res) => {
  const {
    intra_zone_base_rate, intra_zone_per_kg_rate,
    inter_zone_base_rate, inter_zone_per_kg_rate,
    min_charge, cod_surcharge_flat, cod_surcharge_pct
  } = req.body;

  try {
    db.prepare(`
      UPDATE rate_cards
      SET intra_zone_base_rate = ?, intra_zone_per_kg_rate = ?,
          inter_zone_base_rate = ?, inter_zone_per_kg_rate = ?,
          min_charge = ?, cod_surcharge_flat = ?, cod_surcharge_pct = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      parseFloat(intra_zone_base_rate), parseFloat(intra_zone_per_kg_rate),
      parseFloat(inter_zone_base_rate), parseFloat(inter_zone_per_kg_rate),
      parseFloat(min_charge), parseFloat(cod_surcharge_flat), parseFloat(cod_surcharge_pct),
      req.params.id
    );

    const updatedCard = db.prepare('SELECT * FROM rate_cards WHERE id = ?').get(req.params.id);
    res.json({ rateCard: updatedCard, message: 'Rate card updated successfully' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/zones', (req, res) => {
  const { zone_id, pincode, area_name, city } = req.body;
  if (!zone_id || !pincode || !area_name) {
    return res.status(400).json({ error: 'zone_id, pincode, and area_name are required' });
  }

  try {
    const areaId = 'area_' + Date.now();
    db.prepare(`
      INSERT INTO zone_areas (id, zone_id, pincode, area_name, city)
      VALUES (?, ?, ?, ?, ?)
    `).run(areaId, zone_id, pincode.trim(), area_name, city || 'Metro');

    res.status(201).json({ message: `Pincode ${pincode} added to zone` });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/admin/agents', (req, res) => {
  const agents = db.prepare(`
    SELECT a.*, u.name as name, u.email as email, u.phone as phone, z.name as zone_name,
           o.tracking_number as active_order_tracking
    FROM agents a
    JOIN users u ON a.user_id = u.id
    LEFT JOIN zones z ON a.home_zone_id = z.id
    LEFT JOIN orders o ON a.active_order_id = o.id
    ORDER BY u.name
  `).all();
  res.json({ agents });
});

app.put('/api/admin/agents/:id', (req, res) => {
  const { status, current_lat, current_lng, current_location_name } = req.body;
  const agent = db.prepare('SELECT * FROM agents WHERE id = ?').get(req.params.id);
  if (!agent) return res.status(404).json({ error: 'Agent not found' });

  try {
    let query = 'UPDATE agents SET updated_at = CURRENT_TIMESTAMP';
    const params = [];

    if (status) {
      query += ', status = ?';
      params.push(status);
    }
    if (current_lat !== undefined && current_lng !== undefined) {
      query += ', current_lat = ?, current_lng = ?';
      params.push(parseFloat(current_lat), parseFloat(current_lng));
    }
    if (current_location_name) {
      query += ', current_location_name = ?';
      params.push(current_location_name);
    }

    query += ' WHERE id = ?';
    params.push(agent.id);

    db.prepare(query).run(...params);
    const updated = db.prepare('SELECT * FROM agents WHERE id = ?').get(agent.id);
    res.json({ agent: updated, message: 'Agent details updated' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/auto-assign-all', (req, res) => {
  const unassignedOrders = db.prepare("SELECT id FROM orders WHERE status = 'CREATED' OR status = 'RESCHEDULED'").all();
  const results = [];

  for (const ord of unassignedOrders) {
    try {
      const resVal = assignEngine.autoAssignAgent(ord.id);
      results.push({ order_id: ord.id, ...resVal });
    } catch (err) {
      results.push({ order_id: ord.id, success: false, message: err.message });
    }
  }

  res.json({ processed: unassignedOrders.length, results });
});

app.get('/api/notifications', (req, res) => {
  const notifications = notifyService.getNotifications(100);
  res.json({ notifications });
});

// Serve frontend in production mode
const distPath = path.join(__dirname, '..', 'client', 'dist');
app.use(express.static(distPath));

app.use((req, res) => {
  const indexPath = path.join(distPath, 'index.html');
  if (require('fs').existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.status(200).send('Last-Mile Delivery Backend Server Running on Port ' + PORT);
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Last-Mile Delivery Backend Server running on http://localhost:${PORT}`);
});

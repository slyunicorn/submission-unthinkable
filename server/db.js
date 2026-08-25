const Database = require('better-sqlite3');
const path = require('path');
const bcrypt = require('bcryptjs');

const dbPath = path.join(__dirname, '..', 'delivery.db');
const db = new Database(dbPath);

// Enable foreign keys
db.pragma('foreign_keys = ON');

function initDb() {
  console.log('Initializing database schema...');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('CUSTOMER', 'DELIVERY_AGENT', 'ADMIN')),
      phone TEXT,
      address TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS zones (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      center_lat REAL DEFAULT 28.6139,
      center_lng REAL DEFAULT 77.2090,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS zone_areas (
      id TEXT PRIMARY KEY,
      zone_id TEXT NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
      pincode TEXT NOT NULL,
      area_name TEXT NOT NULL,
      city TEXT NOT NULL,
      UNIQUE(pincode)
    );

    CREATE TABLE IF NOT EXISTS rate_cards (
      id TEXT PRIMARY KEY,
      order_type TEXT UNIQUE NOT NULL CHECK(order_type IN ('B2B', 'B2C')),
      intra_zone_base_rate REAL NOT NULL,
      intra_zone_per_kg_rate REAL NOT NULL,
      inter_zone_base_rate REAL NOT NULL,
      inter_zone_per_kg_rate REAL NOT NULL,
      min_charge REAL NOT NULL,
      cod_surcharge_flat REAL NOT NULL DEFAULT 0,
      cod_surcharge_pct REAL NOT NULL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK(status IN ('AVAILABLE', 'ON_DELIVERY', 'OFFLINE')),
      home_zone_id TEXT REFERENCES zones(id) ON DELETE SET NULL,
      current_lat REAL NOT NULL,
      current_lng REAL NOT NULL,
      current_location_name TEXT,
      active_order_id TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      tracking_number TEXT UNIQUE NOT NULL,
      customer_id TEXT NOT NULL REFERENCES users(id),
      created_by_id TEXT NOT NULL REFERENCES users(id),
      pickup_address TEXT NOT NULL,
      pickup_pincode TEXT NOT NULL,
      pickup_zone_id TEXT REFERENCES zones(id),
      drop_address TEXT NOT NULL,
      drop_pincode TEXT NOT NULL,
      drop_zone_id TEXT REFERENCES zones(id),
      length_cm REAL NOT NULL,
      width_cm REAL NOT NULL,
      height_cm REAL NOT NULL,
      actual_weight_kg REAL NOT NULL,
      volumetric_weight_kg REAL NOT NULL,
      chargeable_weight_kg REAL NOT NULL,
      order_type TEXT NOT NULL CHECK(order_type IN ('B2B', 'B2C')),
      payment_type TEXT NOT NULL CHECK(payment_type IN ('PREPAID', 'COD')),
      is_inter_zone INTEGER NOT NULL DEFAULT 0,
      base_charge REAL NOT NULL,
      weight_charge REAL NOT NULL,
      cod_surcharge REAL NOT NULL DEFAULT 0,
      total_charge REAL NOT NULL,
      assigned_agent_id TEXT REFERENCES agents(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'CREATED' CHECK(status IN (
        'CREATED', 'AGENT_ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED', 'RESCHEDULED'
      )),
      failure_reason TEXT,
      rescheduled_date TEXT,
      rescheduled_time_slot TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS order_tracking_history (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      actor_id TEXT REFERENCES users(id),
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      notes TEXT,
      location TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id),
      order_id TEXT REFERENCES orders(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK(type IN ('EMAIL', 'SMS')),
      recipient TEXT NOT NULL,
      subject TEXT,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'SENT',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  seedData();
}

function seedData() {
  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
  if (userCount > 0) return;

  console.log('Seeding initial system data...');

  const passwordHash = bcrypt.hashSync('Password123!', 10);

  // 1. Create Users (Admin, Customers, Agents)
  const insertUser = db.prepare(`
    INSERT INTO users (id, email, password, name, role, phone, address)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  insertUser.run('usr_admin_1', 'admin@logistics.com', passwordHash, 'System Admin', 'ADMIN', '+18005550199', 'HQ Operations Center');
  insertUser.run('usr_cust_1', 'acme.inc@b2b.com', passwordHash, 'Acme Corp Logistics', 'CUSTOMER', '+18005550101', '100 Tech Park, Zone Central');
  insertUser.run('usr_cust_2', 'john.doe@gmail.com', passwordHash, 'John Doe', 'CUSTOMER', '+18005550102', '42 Maple Street, North District');
  
  insertUser.run('usr_agent_1', 'agent.raj@logistics.com', passwordHash, 'Rajesh Kumar (Agent)', 'DELIVERY_AGENT', '+18005550201', 'North Hub Depot');
  insertUser.run('usr_agent_2', 'agent.sarah@logistics.com', passwordHash, 'Sarah Jenkins (Agent)', 'DELIVERY_AGENT', '+18005550202', 'South Express Hub');
  insertUser.run('usr_agent_3', 'agent.mike@logistics.com', passwordHash, 'Michael Chang (Agent)', 'DELIVERY_AGENT', '+18005550203', 'Central Hub Station');

  // 2. Create Zones
  const insertZone = db.prepare(`
    INSERT INTO zones (id, code, name, description, center_lat, center_lng)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  insertZone.run('zone_north', 'ZONE_NORTH', 'North Zone', 'Northern Hub & Outskirts', 28.7041, 77.1025);
  insertZone.run('zone_south', 'ZONE_SOUTH', 'South Zone', 'Southern Metropolitan Area', 28.5355, 77.2410);
  insertZone.run('zone_central', 'ZONE_CENTRAL', 'Central Zone', 'Downtown & Business District', 28.6139, 77.2090);
  insertZone.run('zone_west', 'ZONE_WEST', 'West Zone', 'Western Industrial Sector', 28.6518, 77.1200);

  // 3. Create Zone Areas (Pincodes)
  const insertArea = db.prepare(`
    INSERT INTO zone_areas (id, zone_id, pincode, area_name, city)
    VALUES (?, ?, ?, ?, ?)
  `);

  // North Pincodes
  insertArea.run('area_101', 'zone_north', '110001', 'Connaught Place / Civic Center', 'New Delhi');
  insertArea.run('area_102', 'zone_north', '110007', 'Delhi University / Model Town', 'New Delhi');
  insertArea.run('area_103', 'zone_north', '110009', 'GTB Nagar / Kingsway', 'New Delhi');

  // South Pincodes
  insertArea.run('area_201', 'zone_south', '110017', 'Malviya Nagar / Saket', 'New Delhi');
  insertArea.run('area_202', 'zone_south', '110019', 'Kalkaji / Nehru Place', 'New Delhi');
  insertArea.run('area_203', 'zone_south', '110048', 'Greater Kailash / CR Park', 'New Delhi');

  // Central Pincodes
  insertArea.run('area_301', 'zone_central', '110002', 'Daryaganj / ITO', 'New Delhi');
  insertArea.run('area_302', 'zone_central', '110003', 'Pandara Road / Golf Links', 'New Delhi');
  insertArea.run('area_303', 'zone_central', '110005', 'Karol Bagh / Rajendra Nagar', 'New Delhi');

  // West Pincodes
  insertArea.run('area_401', 'zone_west', '110015', 'Kirti Nagar / Patel Nagar', 'New Delhi');
  insertArea.run('area_402', 'zone_west', '110018', 'Janakpuri / Tilak Nagar', 'New Delhi');
  insertArea.run('area_403', 'zone_west', '110026', 'Punjabi Bagh / Paschim Vihar', 'New Delhi');

  // 4. Create Rate Cards (B2B & B2C)
  const insertRateCard = db.prepare(`
    INSERT INTO rate_cards (id, order_type, intra_zone_base_rate, intra_zone_per_kg_rate, inter_zone_base_rate, inter_zone_per_kg_rate, min_charge, cod_surcharge_flat, cod_surcharge_pct)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // B2B Rate Card (Higher volume, bulk discounts per kg, standard fixed flat COD)
  insertRateCard.run('rc_b2b', 'B2B', 80.0, 15.0, 150.0, 25.0, 100.0, 30.0, 1.5);

  // B2C Rate Card (Standard consumer retail pricing)
  insertRateCard.run('rc_b2c', 'B2C', 50.0, 20.0, 110.0, 35.0, 60.0, 25.0, 2.0);

  // 5. Create Agents
  const insertAgent = db.prepare(`
    INSERT INTO agents (id, user_id, status, home_zone_id, current_lat, current_lng, current_location_name)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  insertAgent.run('agent_1', 'usr_agent_1', 'AVAILABLE', 'zone_north', 28.7041, 77.1025, 'Model Town Depot (North)');
  insertAgent.run('agent_2', 'usr_agent_2', 'AVAILABLE', 'zone_south', 28.5355, 77.2410, 'Saket District Center (South)');
  insertAgent.run('agent_3', 'usr_agent_3', 'AVAILABLE', 'zone_central', 28.6139, 77.2090, 'ITO Transit Hub (Central)');

  // 6. Create Initial Demo Orders
  const insertOrder = db.prepare(`
    INSERT INTO orders (
      id, tracking_number, customer_id, created_by_id, pickup_address, pickup_pincode, pickup_zone_id,
      drop_address, drop_pincode, drop_zone_id, length_cm, width_cm, height_cm, actual_weight_kg,
      volumetric_weight_kg, chargeable_weight_kg, order_type, payment_type, is_inter_zone,
      base_charge, weight_charge, cod_surcharge, total_charge, assigned_agent_id, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertHistory = db.prepare(`
    INSERT INTO order_tracking_history (id, order_id, status, actor_id, actor_name, actor_role, notes, location)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Sample Order 1: Delivered B2B Intra-zone Order
  const order1Id = 'ord_demo_101';
  insertOrder.run(
    order1Id, 'TRK-2026-9001', 'usr_cust_1', 'usr_cust_1',
    'Acme Warehouse, 100 Tech Park', '110001', 'zone_north',
    'Global Retail Store, Model Town', '110007', 'zone_north',
    40.0, 30.0, 20.0, 5.0, 4.8, 5.0, 'B2B', 'PREPAID', 0,
    80.0, 75.0, 0.0, 155.0, 'agent_1', 'DELIVERED'
  );

  insertHistory.run('h1', order1Id, 'CREATED', 'usr_cust_1', 'Acme Corp Logistics', 'CUSTOMER', 'Order created with auto-calculated charge', '110001');
  insertHistory.run('h2', order1Id, 'AGENT_ASSIGNED', 'usr_admin_1', 'System Auto-Assign', 'ADMIN', 'Assigned agent Rajesh Kumar (Nearest to North Zone)', 'Model Town Depot');
  insertHistory.run('h3', order1Id, 'PICKED_UP', 'usr_agent_1', 'Rajesh Kumar (Agent)', 'DELIVERY_AGENT', 'Package picked up from Acme Warehouse', '110001');
  insertHistory.run('h4', order1Id, 'IN_TRANSIT', 'usr_agent_1', 'Rajesh Kumar (Agent)', 'DELIVERY_AGENT', 'Package in transit via Express Route 4', 'GTB Nagar Crossing');
  insertHistory.run('h5', order1Id, 'OUT_FOR_DELIVERY', 'usr_agent_1', 'Rajesh Kumar (Agent)', 'DELIVERY_AGENT', 'Out for final delivery to recipient', 'Model Town');
  insertHistory.run('h6', order1Id, 'DELIVERED', 'usr_agent_1', 'Rajesh Kumar (Agent)', 'DELIVERY_AGENT', 'Delivered successfully and signed by Receiver', 'Model Town Store');

  // Sample Order 2: Inter-Zone Active B2C COD Order
  const order2Id = 'ord_demo_102';
  insertOrder.run(
    order2Id, 'TRK-2026-9002', 'usr_cust_2', 'usr_cust_2',
    'John Doe Residence, 42 Maple Street', '110001', 'zone_north',
    'Relative House, Saket Extension', '110017', 'zone_south',
    50.0, 40.0, 30.0, 8.0, 12.0, 12.0, 'B2C', 'COD', 1,
    110.0, 420.0, 35.6, 565.6, 'agent_2', 'IN_TRANSIT'
  );

  insertHistory.run('h201', order2Id, 'CREATED', 'usr_cust_2', 'John Doe', 'CUSTOMER', 'Order created with COD payment', '110001');
  insertHistory.run('h202', order2Id, 'AGENT_ASSIGNED', 'usr_admin_1', 'System Auto-Assign', 'ADMIN', 'Assigned agent Sarah Jenkins', 'Saket District Center');
  insertHistory.run('h203', order2Id, 'PICKED_UP', 'usr_agent_2', 'Sarah Jenkins (Agent)', 'DELIVERY_AGENT', 'Item picked up from 42 Maple Street', '110001');
  insertHistory.run('h204', order2Id, 'IN_TRANSIT', 'usr_agent_2', 'Sarah Jenkins (Agent)', 'DELIVERY_AGENT', 'Transferring between North and South Inter-Zone Hub', 'Central Outer Ring');

  console.log('Database initialization and seeding complete.');
}

initDb();

module.exports = db;

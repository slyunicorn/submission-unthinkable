const db = require('../db');
const notifyService = require('./notifyService');

/**
 * Calculate distance between two lat/lng coordinates in kilometers using Haversine Formula
 */
function calculateHaversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Radius of Earth in km
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c; // Distance in km
}

/**
 * Intelligent Auto-Assignment Engine
 * Finds the nearest AVAILABLE agent to the order's pickup zone center / location
 */
function autoAssignAgent(orderId, actorId = 'usr_admin_1', actorName = 'System Auto-Assign', actorRole = 'ADMIN') {
  // 1. Fetch Order Details
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) {
    throw new Error(`Order with ID ${orderId} not found`);
  }

  if (order.status !== 'CREATED' && order.status !== 'RESCHEDULED') {
    throw new Error(`Order cannot be auto-assigned. Current status: ${order.status}`);
  }

  // 2. Determine Pickup Coordinates
  let pickupLat = 28.6139;
  let pickupLng = 77.2090;

  if (order.pickup_zone_id) {
    const zone = db.prepare('SELECT center_lat, center_lng FROM zones WHERE id = ?').get(order.pickup_zone_id);
    if (zone && zone.center_lat && zone.center_lng) {
      pickupLat = zone.center_lat;
      pickupLng = zone.center_lng;
    }
  }

  // 3. Find All Available Agents
  const availableAgents = db.prepare(`
    SELECT a.*, u.name as agent_name, u.email as agent_email, u.phone as agent_phone, z.name as zone_name
    FROM agents a
    JOIN users u ON a.user_id = u.id
    LEFT JOIN zones z ON a.home_zone_id = z.id
    WHERE a.status = 'AVAILABLE'
  `).all();

  if (!availableAgents || availableAgents.length === 0) {
    return {
      success: false,
      message: 'No available delivery agents found in system at this moment.',
      assignedAgent: null
    };
  }

  // 4. Calculate Distance for Each Agent & Select Nearest
  let nearestAgent = null;
  let minDistanceKm = Infinity;

  for (const agent of availableAgents) {
    const distance = calculateHaversineDistance(
      pickupLat,
      pickupLng,
      agent.current_lat,
      agent.current_lng
    );

    if (distance < minDistanceKm) {
      minDistanceKm = distance;
      nearestAgent = {
        ...agent,
        distance_km: Number(distance.toFixed(2))
      };
    }
  }

  if (!nearestAgent) {
    return {
      success: false,
      message: 'Failed to calculate proximity for available agents.',
      assignedAgent: null
    };
  }

  // 5. Database Transaction to Assign Agent & Update Order Status
  const assignTx = db.transaction(() => {
    // Update Order
    db.prepare(`
      UPDATE orders
      SET assigned_agent_id = ?, status = 'AGENT_ASSIGNED', updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(nearestAgent.id, order.id);

    // Update Agent Status
    db.prepare(`
      UPDATE agents
      SET status = 'ON_DELIVERY', active_order_id = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(order.id, nearestAgent.id);

    // Record History Audit Log
    const historyId = 'hist_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4);
    db.prepare(`
      INSERT INTO order_tracking_history (id, order_id, status, actor_id, actor_name, actor_role, notes, location)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      historyId,
      order.id,
      'AGENT_ASSIGNED',
      actorId,
      actorName,
      actorRole,
      `Auto-assigned nearest agent ${nearestAgent.agent_name} (${nearestAgent.distance_km} km away)`,
      nearestAgent.current_location_name || 'Dispatch Depot'
    );
  });

  assignTx();

  // 6. Trigger Mock Notifications
  const customer = db.prepare('SELECT email, phone, name FROM users WHERE id = ?').get(order.customer_id);
  if (customer) {
    notifyService.sendNotification({
      userId: order.customer_id,
      orderId: order.id,
      type: 'EMAIL',
      recipient: customer.email,
      subject: `Agent Assigned for Tracking #${order.tracking_number}`,
      message: `Hello ${customer.name}, Agent ${nearestAgent.agent_name} has been assigned to pickup your order #${order.tracking_number}.`
    });
  }

  notifyService.sendNotification({
    userId: nearestAgent.user_id,
    orderId: order.id,
    type: 'SMS',
    recipient: nearestAgent.agent_phone || nearestAgent.agent_email,
    subject: `New Order Assignment: #${order.tracking_number}`,
    message: `New Order Assigned #${order.tracking_number}. Pickup: ${order.pickup_address}. Drop: ${order.drop_address}.`
  });

  return {
    success: true,
    message: `Successfully assigned agent ${nearestAgent.agent_name} (${nearestAgent.distance_km} km away)`,
    assignedAgent: nearestAgent
  };
}

module.exports = {
  calculateHaversineDistance,
  autoAssignAgent
};

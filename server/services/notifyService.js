const db = require('../db');

/**
 * Log notification entry into SQLite database
 */
function sendNotification({ userId, orderId, type = 'EMAIL', recipient, subject = '', message }) {
  try {
    const id = 'notif_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
    db.prepare(`
      INSERT INTO notifications (id, user_id, order_id, type, recipient, subject, message, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'SENT')
    `).run(id, userId || null, orderId || null, type, recipient, subject, message);

    console.log(`[NOTIFICATION SENT] [${type}] To: ${recipient} | Subject: ${subject}`);
    return { id, status: 'SENT' };
  } catch (error) {
    console.error('Failed to log notification:', error.message);
    return null;
  }
}

/**
 * Retrieve recent notifications
 */
function getNotifications(limit = 50) {
  return db.prepare(`
    SELECT n.*, o.tracking_number, u.name as user_name
    FROM notifications n
    LEFT JOIN orders o ON n.order_id = o.id
    LEFT JOIN users u ON n.user_id = u.id
    ORDER BY n.created_at DESC
    LIMIT ?
  `).all(limit);
}

module.exports = {
  sendNotification,
  getNotifications
};

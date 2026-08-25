# Last-Mile Delivery Management Platform

An enterprise-grade **Last-Mile Delivery Tracker Platform** built with **Node.js, Express, SQLite (better-sqlite3), and React (Vite)**. The platform features dynamic B2B/B2C freight rate calculation, an intelligent proximity-based agent auto-assignment engine, an immutable order lifecycle tracking trail, and an interactive multi-role workspace (Admin, Customer, Delivery Agent).

---

## 🌟 Key Features

1. **Dynamic Freight Rate Engine**
   - **Volumetric Weight Calculation**: Automatically computes volumetric weight using $(L \times W \times H) / 5000$ and bills based on $\max(\text{actual weight}, \text{volumetric weight})$.
   - **Zone-Based Pricing**: Detects pickup and drop zones based on pincodes to determine Intra-Zone vs. Inter-Zone rates.
   - **Segmented Rate Cards**: Supports separate B2B (bulk enterprise) and B2C (retail consumer) rate cards with customizable base rates, per-kg charges, minimum charge floors, and Cash-on-Delivery (COD) surcharges (flat + percentage).

2. **Intelligent Agent Auto-Assignment Engine**
   - Implements the **Haversine Distance Formula** to calculate real-time geographical distance between available delivery agents (`status = 'AVAILABLE'`) and the order's pickup zone center.
   - Automatically assigns the nearest available agent, updates agent state to `ON_DELIVERY`, and records audit history and system notifications.

3. **Immutable Order Tracking Lifecycle**
   - Strict state transitions: `CREATED` $\rightarrow$ `AGENT_ASSIGNED` $\rightarrow$ `PICKED_UP` $\rightarrow$ `IN_TRANSIT` $\rightarrow$ `OUT_FOR_DELIVERY` $\rightarrow$ `DELIVERED` / `FAILED` / `RESCHEDULED`.
   - Records an immutable timestamped audit trail in `order_tracking_history` with actor details, role, remarks, and checkpoint locations.
   - Terminal status handling for delivery failures (with failure reasons) and rescheduled slots.

4. **Multi-Role Workspaces & Demo Persona Switcher**
   - Built-in 1-click **Demo Role Switcher** to seamlessly test the application from any perspective:
     - **Admin Command Center**: System overview metrics, rate card editor, zone/pincode coverage manager, fleet status, batch auto-assignment.
     - **Customer Portal**: Interactive shipping cost estimator, delivery booking form, order history, and visual tracking modal.
     - **Delivery Agent Workspace**: Active delivery queue, lifecycle status updates, and GPS location reporter.

---

## 🏗️ Architecture & Technology Stack

```
+-------------------------------------------------------------------------------+
|                             REACT FRONTEND CLIENT                             |
|  +---------------------+  +---------------------+  +-----------------------+  |
|  |  Customer Portal    |  |  Agent Workspace    |  | Admin Command Center  |  |
|  | - Rate Calculator   |  | - Assigned Orders   |  | - Rate Card Editor    |  |
|  | - Order Booking     |  | - Status Lifecycle  |  | - Zone Management     |  |
|  | - Real-time Tracker |  | - GPS & Availability|  | - Agent Auto-Assign   |  |
|  +---------------------+  +---------------------+  +-----------------------+  |
+---------------------------------------+---------------------------------------+
                                        | REST API (JWT Auth)
+---------------------------------------v---------------------------------------+
|                            EXPRESS BACKEND SERVER                             |
|  +-----------------+  +-------------------+  +-----------------------------+  |
|  | Auth & Security |  | Dynamic Rate Engine|  | Auto-Assignment Algorithm   |  |
|  | (Bcrypt/JWT)    |  | (Volumetric/Zones)|  | (Haversine Distance Match)  |  |
|  +-----------------+  +-------------------+  +-----------------------------+  |
|  +-------------------------------------------------------------------------+  |
|  | Order Lifecycle & Immutable Tracking History Log                        |  |
|  | (CREATED -> ASSIGNED -> PICKED_UP -> IN_TRANSIT -> DELIVERED / FAILED)  |  |
|  +-------------------------------------------------------------------------+  |
+---------------------------------------+---------------------------------------+
                                        | SQLite (better-sqlite3)
+---------------------------------------v---------------------------------------+
|                             DATABASE SCHEMA (db.js)                           |
| Users | Zones | Zone Areas | Rate Cards | Agents | Orders | History | Notify  |
+-------------------------------------------------------------------------------+
```

- **Backend**: Node.js, Express, SQLite (`better-sqlite3`), JSON Web Tokens (`jsonwebtoken`), `bcryptjs`.
- **Frontend**: React 18, Vite, Lucide Icons, Vanilla CSS (Glassmorphism design system).
- **Database**: SQLite (transact-safe with foreign keys enabled).

---

## 📐 Dynamic Rate Calculation Engine Formula

```math
\text{Volumetric Weight (kg)} = \frac{\text{Length (cm)} \times \text{Width (cm)} \times \text{Height (cm)}}{5000}
```

```math
\text{Chargeable Weight (kg)} = \max(\text{Actual Weight}, \text{Volumetric Weight})
```

$$\text{Base Freight} = \text{Base Rate} + (\text{Chargeable Weight} \times \text{Per Kg Rate})$$

$$\text{Subtotal} = \max(\text{Base Freight}, \text{Minimum Charge Floor})$$

$$\text{COD Surcharge} = \text{Flat COD Fee} + \left(\text{Subtotal} \times \frac{\text{COD Percentage}}{100}\right) \quad (\text{if payment type is COD})$$

$$\text{Total Charge} = \text{Subtotal} + \text{COD Surcharge}$$

---

## 📍 Auto-Assignment Algorithm (Haversine Distance)

The auto-assignment service calculates proximity using the Haversine formula:

```js
a = sin²(Δlat/2) + cos(lat1) * cos(lat2) * sin²(Δlon/2)
c = 2 * atan2(√a, √(1-a))
d = R * c  (where R = 6371 km)
```

The system queries all agents where `status = 'AVAILABLE'`, evaluates distance $d$ to the pickup zone coordinates $(\text{lat}_1, \text{lng}_1)$, selects the minimum $d$, updates the agent status to `ON_DELIVERY`, and records the assignment event.

---

## 🗄️ Database Schema Overview

- **`users`**: User profiles with roles (`ADMIN`, `CUSTOMER`, `DELIVERY_AGENT`), password hashes, and contact details.
- **`zones`**: Delivery zones (code, name, center lat/lng coordinates).
- **`zone_areas`**: Serviceable pincodes mapped to specific zones.
- **`rate_cards`**: B2B and B2C pricing parameters (intra-zone base/per-kg, inter-zone base/per-kg, min charge, COD flat/pct).
- **`agents`**: Agent roster, availability status (`AVAILABLE`, `ON_DELIVERY`, `OFFLINE`), current GPS coordinates, home zone, active order reference.
- **`orders`**: Order records with dimensions, actual/volumetric/chargeable weights, base charge, weight charge, COD surcharge, total charge, assigned agent, current status.
- **`order_tracking_history`**: Immutable state transition audit trail.
- **`notifications`**: Mock Email/SMS dispatch log.

---

## 🚀 Getting Started & Running Locally

### 1. Prerequisites
- Node.js (v18 or higher)
- npm

### 2. Install Dependencies
```bash
npm install
npm run client -- prefix client # Or cd client && npm install
```

### 3. Run Backend & Application
To start the production server (which serves the pre-built React client static assets):
```bash
npm run build
npm start
```
Open **http://localhost:5000** in your browser.

To run Vite dev server for client development:
```bash
npm run client
```

### 4. Build Release Zip Package
To build the distribution zip file excluding `node_modules` and build binaries:
```bash
npm run build:zip
```
This generates `delivery-tracker.zip` in the root workspace folder.

---

## 🔌 Core REST API Endpoints

- `POST /api/rate/calculate`: Calculate rate for given dimensions, weight, and pincodes.
- `GET /api/orders`: List orders (supports filters for customer, agent, status).
- `POST /api/orders`: Create new shipping order.
- `GET /api/orders/:id`: Get order details with complete audit history.
- `POST /api/orders/:id/assign`: Trigger agent auto-assignment for order.
- `PATCH /api/orders/:id/status`: Update order status (with failure/reschedule details).
- `GET /api/admin/rate-cards`: Fetch B2B/B2C rate cards.
- `PUT /api/admin/rate-cards/:id`: Update rate card parameters.
- `GET /api/admin/agents`: Fetch agent roster and live locations.
- `POST /api/admin/auto-assign-all`: Trigger batch auto-assignment for all pending orders.
- `GET /api/notifications`: Retrieve notification logs.

---
*Developed with Antigravity*

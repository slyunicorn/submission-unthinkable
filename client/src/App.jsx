import React, { useState, useEffect } from 'react';
import { 
  Truck, Calculator, Package, UserCheck, Shield, Clock, MapPin, 
  DollarSign, AlertTriangle, CheckCircle, RefreshCw, Layers, ArrowRight,
  Send, Plus, Edit2, Search, Eye, Filter, Zap, ChevronRight, X, Phone, Mail
} from 'lucide-react';

const API_BASE = '/api';

export default function App() {
  // Global & Role State
  const [currentUser, setCurrentUser] = useState({
    id: 'usr_admin_1',
    name: 'System Admin',
    email: 'admin@logistics.com',
    role: 'ADMIN',
    agent_id: null
  });

  const [availableUsers, setAvailableUsers] = useState([]);
  const [activeTab, setActiveTab] = useState('calculator'); // calculator, customer, agent, admin
  const [toast, setToast] = useState(null);

  // Rate Calculator State
  const [calcInput, setCalcInput] = useState({
    pickup_pincode: '110001',
    drop_pincode: '110017',
    length_cm: 40,
    width_cm: 30,
    height_cm: 20,
    actual_weight_kg: 5,
    order_type: 'B2C',
    payment_type: 'PREPAID'
  });
  const [calcResult, setCalcResult] = useState(null);
  const [calcLoading, setCalcLoading] = useState(false);

  // Orders State
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderHistory, setOrderHistory] = useState([]);

  // Agent State
  const [agentList, setAgentList] = useState([]);
  const [myAgentRecord, setMyAgentRecord] = useState(null);

  // Admin State
  const [rateCards, setRateCards] = useState([]);
  const [zones, setZones] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [editingRateCard, setEditingRateCard] = useState(null);

  // Modal Controls
  const [showBookModal, setShowBookModal] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusUpdateForm, setStatusUpdateForm] = useState({
    order_id: '',
    status: 'PICKED_UP',
    notes: '',
    failure_reason: 'Recipient Unavailable',
    rescheduled_date: new Date().toISOString().split('T')[0],
    rescheduled_time_slot: 'Morning (9 AM - 12 PM)',
    location: 'Central Depot'
  });

  const [newPincodeForm, setNewPincodeForm] = useState({
    zone_id: 'zone_north',
    pincode: '',
    area_name: '',
    city: 'New Delhi'
  });

  // Helper Toast
  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Initial Data Load
  useEffect(() => {
    fetchUsers();
    fetchZones();
    fetchOrders();
    fetchRateCards();
    fetchAgents();
    fetchNotifications();
  }, []);

  // When current user changes, adjust view tab defaults
  useEffect(() => {
    if (currentUser.role === 'DELIVERY_AGENT') {
      setActiveTab('agent');
    } else if (currentUser.role === 'CUSTOMER') {
      setActiveTab('customer');
    }
    // Find agent object if current user is an agent
    if (agentList.length > 0 && currentUser.role === 'DELIVERY_AGENT') {
      const match = agentList.find(a => a.user_id === currentUser.id);
      setMyAgentRecord(match || null);
    }
  }, [currentUser, agentList]);

  // Data Fetchers
  const fetchUsers = async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/users`);
      const data = await res.json();
      if (data.users) setAvailableUsers(data.users);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchOrders = async () => {
    setOrdersLoading(true);
    try {
      const res = await fetch(`${API_BASE}/orders`);
      const data = await res.json();
      if (data.orders) setOrders(data.orders);
    } catch (e) {
      console.error(e);
    } finally {
      setOrdersLoading(false);
    }
  };

  const fetchZones = async () => {
    try {
      const res = await fetch(`${API_BASE}/zones`);
      const data = await res.json();
      if (data.zones) setZones(data.zones);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchRateCards = async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/rate-cards`);
      const data = await res.json();
      if (data.rateCards) setRateCards(data.rateCards);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchAgents = async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/agents`);
      const data = await res.json();
      if (data.agents) setAgentList(data.agents);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchNotifications = async () => {
    try {
      const res = await fetch(`${API_BASE}/notifications`);
      const data = await res.json();
      if (data.notifications) setNotifications(data.notifications);
    } catch (e) {
      console.error(e);
    }
  };

  // 1. Calculate Rate
  const handleCalculateRate = async (e) => {
    if (e) e.preventDefault();
    setCalcLoading(true);
    try {
      const res = await fetch(`${API_BASE}/rate/calculate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(calcInput)
      });
      const data = await res.json();
      if (res.ok) {
        setCalcResult(data);
      } else {
        showToast(data.error || 'Calculation failed', 'error');
        setCalcResult(null);
      }
    } catch (err) {
      showToast('Server connection error', 'error');
    } finally {
      setCalcLoading(false);
    }
  };

  // 2. Create Order
  const handleCreateOrder = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...calcInput,
          pickup_address: calcInput.pickup_address || '100 Central Warehouse',
          drop_address: calcInput.drop_address || '42 Commercial Plaza',
          customer_id: currentUser.id
        })
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Order created successfully! Tracking #${data.order.tracking_number}`);
        setShowBookModal(false);
        fetchOrders();
        fetchAgents();
        if (data.autoAssignment && data.autoAssignment.success) {
          showToast(`Auto-assigned Agent: ${data.autoAssignment.assignedAgent.agent_name}`);
        }
      } else {
        showToast(data.error || 'Order creation failed', 'error');
      }
    } catch (err) {
      showToast('Failed to connect to server', 'error');
    }
  };

  // 3. View Single Order & History Modal
  const handleViewOrder = async (orderId) => {
    try {
      const res = await fetch(`${API_BASE}/orders/${orderId}`);
      const data = await res.json();
      if (res.ok) {
        setSelectedOrder(data.order);
        setOrderHistory(data.history || []);
      }
    } catch (e) {
      showToast('Error loading order tracking', 'error');
    }
  };

  // 4. Auto-Assign Order
  const handleAutoAssign = async (orderId) => {
    try {
      const res = await fetch(`${API_BASE}/orders/${orderId}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message);
        fetchOrders();
        fetchAgents();
      } else {
        showToast(data.message || data.error || 'Assignment failed', 'error');
      }
    } catch (e) {
      showToast('Auto-assignment failed', 'error');
    }
  };

  // 5. Update Order Status
  const handleUpdateStatusSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/orders/${statusUpdateForm.order_id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(statusUpdateForm)
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Status updated to ${data.order.status}`);
        setShowStatusModal(false);
        fetchOrders();
        fetchAgents();
        fetchNotifications();
        if (selectedOrder && selectedOrder.id === data.order.id) {
          handleViewOrder(data.order.id);
        }
      } else {
        showToast(data.error || 'Status update failed', 'error');
      }
    } catch (e) {
      showToast('Status update failed', 'error');
    }
  };

  // 6. Admin Update Rate Card
  const handleSaveRateCard = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/admin/rate-cards/${editingRateCard.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingRateCard)
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`${editingRateCard.order_type} Rate Card updated successfully!`);
        setEditingRateCard(null);
        fetchRateCards();
      } else {
        showToast(data.error || 'Update failed', 'error');
      }
    } catch (e) {
      showToast('Failed to update rate card', 'error');
    }
  };

  // 7. Admin Add Pincode to Zone
  const handleAddPincode = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/admin/zones`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newPincodeForm)
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Pincode ${newPincodeForm.pincode} added to coverage zone!`);
        setNewPincodeForm({ zone_id: 'zone_north', pincode: '', area_name: '', city: 'New Delhi' });
        fetchZones();
      } else {
        showToast(data.error || 'Failed to add pincode', 'error');
      }
    } catch (e) {
      showToast('Failed to add pincode', 'error');
    }
  };

  // 8. Admin Trigger Auto Assign All
  const handleAutoAssignAll = async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/auto-assign-all`, { method: 'POST' });
      const data = await res.json();
      showToast(`Processed auto-assignment for ${data.processed} pending orders!`);
      fetchOrders();
      fetchAgents();
    } catch (e) {
      showToast('Batch auto-assignment failed', 'error');
    }
  };

  // Helper Badge Render
  const renderStatusBadge = (status) => {
    const s = (status || 'CREATED').toLowerCase();
    return (
      <span className={`badge badge-${s}`}>
        {status === 'AGENT_ASSIGNED' && <UserCheck size={12} />}
        {status === 'DELIVERED' && <CheckCircle size={12} />}
        {status === 'FAILED' && <AlertTriangle size={12} />}
        {status === 'IN_TRANSIT' && <Truck size={12} />}
        {status || 'CREATED'}
      </span>
    );
  };

  // User Switch Handler
  const handleSwitchRoleUser = (u) => {
    const matchedAgent = agentList.find(a => a.user_id === u.id);
    setCurrentUser({
      ...u,
      agent_id: matchedAgent ? matchedAgent.id : null
    });
    showToast(`Switched persona to ${u.name} (${u.role})`);
  };

  return (
    <div className="app-root">
      {/* Toast Notification Banner */}
      {toast && (
        <div className="toast-container">
          <div className={`toast ${toast.type}`}>
            {toast.type === 'error' ? <AlertTriangle size={18} /> : <CheckCircle size={18} />}
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {/* HEADER & ROLE SWITCHER */}
      <header className="app-header">
        <div className="header-container">
          <div className="logo-brand">
            <div className="logo-icon">
              <Truck size={22} />
            </div>
            <div>
              <span>LAST-MILE</span>
              <span style={{ color: 'var(--primary)', marginLeft: '4px' }}>EXPRESS</span>
            </div>
          </div>

          {/* Quick Demo Persona Switcher */}
          <div className="role-switcher">
            <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)', fontWeight: 600, paddingLeft: '8px' }}>
              DEMO PERSONA:
            </span>
            {availableUsers.slice(0, 5).map((u) => (
              <button
                key={u.id}
                onClick={() => handleSwitchRoleUser(u)}
                className={`role-btn ${currentUser.id === u.id ? 'active' : ''}`}
                title={u.email}
              >
                {u.role === 'ADMIN' && <Shield size={13} />}
                {u.role === 'CUSTOMER' && <Package size={13} />}
                {u.role === 'DELIVERY_AGENT' && <Truck size={13} />}
                {u.name.split(' ')[0]}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* TABS NAVIGATION */}
      <nav className="nav-tabs">
        <button
          onClick={() => setActiveTab('calculator')}
          className={`tab-btn ${activeTab === 'calculator' ? 'active' : ''}`}
        >
          <Calculator size={18} /> Rate Engine & Zone Lookup
        </button>

        <button
          onClick={() => setActiveTab('customer')}
          className={`tab-btn ${activeTab === 'customer' ? 'active' : ''}`}
        >
          <Package size={18} /> Customer Shipping Portal
        </button>

        <button
          onClick={() => setActiveTab('agent')}
          className={`tab-btn ${activeTab === 'agent' ? 'active' : ''}`}
        >
          <Truck size={18} /> Delivery Agent Hub
          {orders.filter(o => o.assigned_agent_id && (myAgentRecord ? o.assigned_agent_id === myAgentRecord.id : true) && o.status !== 'DELIVERED').length > 0 && (
            <span style={{ background: 'var(--amber)', color: '#000', borderRadius: '10px', padding: '1px 6px', fontSize: '0.7rem' }}>
              {orders.filter(o => o.assigned_agent_id && (myAgentRecord ? o.assigned_agent_id === myAgentRecord.id : true) && o.status !== 'DELIVERED').length}
            </span>
          )}
        </button>

        {currentUser.role === 'ADMIN' && (
          <button
            onClick={() => setActiveTab('admin')}
            className={`tab-btn ${activeTab === 'admin' ? 'active' : ''}`}
          >
            <Shield size={18} /> Operations Command Center
          </button>
        )}
      </nav>

      {/* MAIN CONTENT AREA */}
      <main className="main-content">
        
        {/* KPI OVERVIEW METRICS BANNER */}
        <div className="metrics-grid">
          <div className="glass-card metric-card">
            <div className="metric-icon metric-blue"><Package /></div>
            <div>
              <div className="metric-label">Total Shipments</div>
              <div className="metric-value">{orders.length}</div>
            </div>
          </div>

          <div className="glass-card metric-card">
            <div className="metric-icon metric-amber"><Clock /></div>
            <div>
              <div className="metric-label">Unassigned Orders</div>
              <div className="metric-value">
                {orders.filter(o => o.status === 'CREATED' || o.status === 'RESCHEDULED').length}
              </div>
            </div>
          </div>

          <div className="glass-card metric-card">
            <div className="metric-icon metric-emerald"><UserCheck /></div>
            <div>
              <div className="metric-label">Active Agents</div>
              <div className="metric-value">
                {agentList.filter(a => a.status === 'AVAILABLE' || a.status === 'ON_DELIVERY').length}
              </div>
            </div>
          </div>

          <div className="glass-card metric-card">
            <div className="metric-icon metric-purple"><DollarSign /></div>
            <div>
              <div className="metric-label">Revenue Generated</div>
              <div className="metric-value">
                ${orders.reduce((acc, o) => acc + (o.total_charge || 0), 0).toFixed(2)}
              </div>
            </div>
          </div>
        </div>

        {/* TAB 1: RATE ENGINE & CALCULATOR */}
        {activeTab === 'calculator' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
            {/* Form */}
            <div className="glass-card" style={{ padding: '1.75rem' }}>
              <h2 style={{ fontSize: '1.25rem', marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Calculator style={{ color: 'var(--primary)' }} /> Dynamic Rate Calculator
              </h2>

              <form onSubmit={handleCalculateRate}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="form-group">
                    <label className="form-label">Pickup Pincode</label>
                    <input
                      type="text"
                      className="form-control"
                      value={calcInput.pickup_pincode}
                      onChange={e => setCalcInput({ ...calcInput, pickup_pincode: e.target.value })}
                      placeholder="e.g. 110001"
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Drop Pincode</label>
                    <input
                      type="text"
                      className="form-control"
                      value={calcInput.drop_pincode}
                      onChange={e => setCalcInput({ ...calcInput, drop_pincode: e.target.value })}
                      placeholder="e.g. 110017"
                      required
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '0.75rem' }}>
                  <div className="form-group">
                    <label className="form-label">Length (cm)</label>
                    <input
                      type="number"
                      className="form-control"
                      value={calcInput.length_cm}
                      onChange={e => setCalcInput({ ...calcInput, length_cm: e.target.value })}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Width (cm)</label>
                    <input
                      type="number"
                      className="form-control"
                      value={calcInput.width_cm}
                      onChange={e => setCalcInput({ ...calcInput, width_cm: e.target.value })}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Height (cm)</label>
                    <input
                      type="number"
                      className="form-control"
                      value={calcInput.height_cm}
                      onChange={e => setCalcInput({ ...calcInput, height_cm: e.target.value })}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Actual Wt (kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      className="form-control"
                      value={calcInput.actual_weight_kg}
                      onChange={e => setCalcInput({ ...calcInput, actual_weight_kg: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="form-group">
                    <label className="form-label">Order Category</label>
                    <select
                      className="form-control"
                      value={calcInput.order_type}
                      onChange={e => setCalcInput({ ...calcInput, order_type: e.target.value })}
                    >
                      <option value="B2C">B2C Retail Delivery</option>
                      <option value="B2B">B2B Enterprise Freight</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Payment Terms</label>
                    <select
                      className="form-control"
                      value={calcInput.payment_type}
                      onChange={e => setCalcInput({ ...calcInput, payment_type: e.target.value })}
                    >
                      <option value="PREPAID">Prepaid (Digital)</option>
                      <option value="COD">COD (Cash on Delivery)</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
                  <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={calcLoading}>
                    {calcLoading ? <RefreshCw className="spin" size={18} /> : <Zap size={18} />} Calculate Shipping Cost
                  </button>

                  <button
                    type="button"
                    className="btn btn-emerald"
                    onClick={() => {
                      handleCalculateRate();
                      setShowBookModal(true);
                    }}
                  >
                    <Package size={18} /> Book Order Now
                  </button>
                </div>
              </form>
            </div>

            {/* Breakdown Result */}
            <div className="glass-card" style={{ padding: '1.75rem' }}>
              <h2 style={{ fontSize: '1.25rem', marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Layers style={{ color: 'var(--emerald)' }} /> Freight Rate Analysis
              </h2>

              {calcResult ? (
                <div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.25rem' }}>
                    <div style={{ background: 'var(--bg-elevated)', padding: '1rem', borderRadius: 'var(--radius-sm)' }}>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Pickup Zone</div>
                      <div style={{ fontWeight: 700, fontSize: '1.1rem', color: '#fff' }}>{calcResult.pickup_zone.zone_name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>{calcResult.pickup_zone.area_name} ({calcInput.pickup_pincode})</div>
                    </div>

                    <div style={{ background: 'var(--bg-elevated)', padding: '1rem', borderRadius: 'var(--radius-sm)' }}>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Drop Zone</div>
                      <div style={{ fontWeight: 700, fontSize: '1.1rem', color: '#fff' }}>{calcResult.drop_zone.zone_name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>{calcResult.drop_zone.area_name} ({calcInput.drop_pincode})</div>
                    </div>
                  </div>

                  {/* Volumetric Weight vs Actual Weight Box */}
                  <div style={{ background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.3)', padding: '1rem', borderRadius: 'var(--radius-sm)', marginBottom: '1.25rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>Weight Billed ({calcResult.billed_weight_reason}):</span>
                      <span style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--primary)' }}>{calcResult.chargeable_weight_kg} kg</span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      <div>Actual Weight: {calcResult.actual_weight_kg} kg</div>
                      <div>Volumetric Wt (L×W×H/5000): {calcResult.volumetric_weight_kg} kg</div>
                    </div>
                  </div>

                  {/* Charge Breakdown List */}
                  <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0', fontSize: '0.9rem' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Route Classification:</span>
                      <span style={{ fontWeight: 600 }}>{calcResult.is_inter_zone ? 'Inter-Zone Movement' : 'Intra-Zone Local'}</span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0', fontSize: '0.9rem' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Base Freight Fee:</span>
                      <span style={{ fontWeight: 600 }}>${calcResult.base_charge.toFixed(2)}</span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0', fontSize: '0.9rem' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Weight Surcharge ({calcResult.chargeable_weight_kg} kg):</span>
                      <span style={{ fontWeight: 600 }}>${calcResult.weight_charge.toFixed(2)}</span>
                    </div>

                    {calcResult.cod_surcharge > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0', fontSize: '0.9rem', color: 'var(--amber)' }}>
                        <span>COD Cash Handling Fee:</span>
                        <span style={{ fontWeight: 600 }}>+${calcResult.cod_surcharge.toFixed(2)}</span>
                      </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '2px dashed var(--border-color)', marginTop: '0.75rem', paddingTop: '0.75rem', fontSize: '1.25rem', fontWeight: 800 }}>
                      <span>Total Estimated Cost:</span>
                      <span style={{ color: 'var(--emerald)' }}>${calcResult.total_charge.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
                  <Calculator size={48} style={{ opacity: 0.3, marginBottom: '1rem' }} />
                  <p>Enter parcel dimensions and pincodes on the left to see the instant logistics rate breakdown.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: CUSTOMER PORTAL */}
        {activeTab === 'customer' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <div>
                <h2 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Customer Order Portal</h2>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  Logged in as: <strong style={{ color: '#fff' }}>{currentUser.name}</strong> ({currentUser.email})
                </p>
              </div>

              <button className="btn btn-primary" onClick={() => setShowBookModal(true)}>
                <Plus size={18} /> Book New Shipment
              </button>
            </div>

            {/* Orders Table */}
            <div className="glass-card">
              <div className="table-responsive">
                <table className="custom-table">
                  <thead>
                    <tr>
                      <th>Tracking #</th>
                      <th>Type</th>
                      <th>Pickup & Drop</th>
                      <th>Chargeable Wt</th>
                      <th>Total Fee</th>
                      <th>Assigned Agent</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders
                      .filter(o => o.customer_id === currentUser.id || currentUser.role === 'ADMIN')
                      .map((o) => (
                        <tr key={o.id}>
                          <td>
                            <div style={{ fontWeight: 700, color: 'var(--primary)' }}>{o.tracking_number}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
                              {new Date(o.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </div>
                          </td>

                          <td>
                            <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', background: 'var(--bg-elevated)', border: '1px solid var(--border-color)' }}>
                              {o.order_type} • {o.payment_type}
                            </span>
                          </td>

                          <td>
                            <div style={{ fontSize: '0.85rem' }}>{o.pickup_address} ({o.pickup_pincode})</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>➔ {o.drop_address} ({o.drop_pincode})</div>
                          </td>

                          <td style={{ fontWeight: 600 }}>{o.chargeable_weight_kg} kg</td>
                          <td style={{ fontWeight: 700, color: 'var(--emerald)' }}>${o.total_charge.toFixed(2)}</td>

                          <td>
                            {o.agent_name ? (
                              <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                                {o.agent_name}
                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>📞 {o.agent_phone}</div>
                              </div>
                            ) : (
                              <span style={{ fontSize: '0.8rem', color: 'var(--amber)' }}>Pending Auto-Assign</span>
                            )}
                          </td>

                          <td>{renderStatusBadge(o.status)}</td>

                          <td>
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleViewOrder(o.id)}
                            >
                              <Eye size={14} /> Track
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: DELIVERY AGENT HUB */}
        {activeTab === 'agent' && (
          <div>
            <div className="glass-card" style={{ padding: '1.5rem', marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Truck style={{ color: 'var(--primary)' }} /> Agent Workspace: {currentUser.name}
                </h2>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  Current Location: {myAgentRecord ? myAgentRecord.current_location_name : 'North Hub Depot'}
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>Live Duty Status:</span>
                <span className={`badge ${myAgentRecord?.status === 'AVAILABLE' ? 'badge-delivered' : 'badge-in_transit'}`}>
                  {myAgentRecord?.status || 'AVAILABLE'}
                </span>
              </div>
            </div>

            {/* Agent Active Orders List */}
            <div className="glass-card">
              <div style={{ padding: '1.25rem', borderBottom: '1px solid var(--border-color)', fontWeight: 700 }}>
                Assigned Orders Queue ({orders.filter(o => !myAgentRecord || o.assigned_agent_id === myAgentRecord.id).length})
              </div>

              <div className="table-responsive">
                <table className="custom-table">
                  <thead>
                    <tr>
                      <th>Tracking #</th>
                      <th>Customer Details</th>
                      <th>Pickup Address</th>
                      <th>Drop Address</th>
                      <th>Payment</th>
                      <th>Current Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders
                      .filter(o => !myAgentRecord || o.assigned_agent_id === myAgentRecord.id || currentUser.role === 'ADMIN')
                      .map((o) => (
                        <tr key={o.id}>
                          <td style={{ fontWeight: 700, color: 'var(--primary)' }}>{o.tracking_number}</td>

                          <td>
                            <div style={{ fontWeight: 600 }}>{o.customer_name}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>📞 {o.customer_phone}</div>
                          </td>

                          <td style={{ fontSize: '0.85rem' }}>{o.pickup_address} ({o.pickup_pincode})</td>
                          <td style={{ fontSize: '0.85rem' }}>{o.drop_address} ({o.drop_pincode})</td>

                          <td>
                            <span style={{ fontWeight: 700, color: o.payment_type === 'COD' ? 'var(--amber)' : 'var(--emerald)' }}>
                              {o.payment_type} (${o.total_charge.toFixed(2)})
                            </span>
                          </td>

                          <td>{renderStatusBadge(o.status)}</td>

                          <td>
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                              <button
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                  setStatusUpdateForm({
                                    ...statusUpdateForm,
                                    order_id: o.id,
                                    status: o.status === 'CREATED' ? 'PICKED_UP' : o.status === 'AGENT_ASSIGNED' ? 'PICKED_UP' : o.status === 'PICKED_UP' ? 'IN_TRANSIT' : o.status === 'IN_TRANSIT' ? 'OUT_FOR_DELIVERY' : 'DELIVERED'
                                  });
                                  setShowStatusModal(true);
                                }}
                              >
                                <Edit2 size={13} /> Update Status
                              </button>

                              <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => handleViewOrder(o.id)}
                              >
                                <Eye size={13} /> Details
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: ADMIN COMMAND CENTER */}
        {activeTab === 'admin' && currentUser.role === 'ADMIN' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <h2 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Operations Command Center</h2>

              <div style={{ display: 'flex', gap: '1rem' }}>
                <button className="btn btn-primary" onClick={handleAutoAssignAll}>
                  <Zap size={18} /> Batch Auto-Assign Pending Orders
                </button>
              </div>
            </div>

            {/* Rate Cards Management */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem', marginBottom: '2rem' }}>
              {rateCards.map((rc) => (
                <div key={rc.id} className="glass-card" style={{ padding: '1.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--primary)' }}>
                      {rc.order_type} Dynamic Rate Card
                    </h3>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => setEditingRateCard(rc)}
                    >
                      <Edit2 size={14} /> Edit Rates
                    </button>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.85rem' }}>
                    <div>Intra-Zone Base: <strong>${rc.intra_zone_base_rate}</strong></div>
                    <div>Intra-Zone Per Kg: <strong>${rc.intra_zone_per_kg_rate}</strong></div>
                    <div>Inter-Zone Base: <strong>${rc.inter_zone_base_rate}</strong></div>
                    <div>Inter-Zone Per Kg: <strong>${rc.inter_zone_per_kg_rate}</strong></div>
                    <div>Min Charge Floor: <strong>${rc.min_charge}</strong></div>
                    <div>COD Surcharge: <strong>${rc.cod_surcharge_flat} + {rc.cod_surcharge_pct}%</strong></div>
                  </div>
                </div>
              ))}
            </div>

            {/* Fleet Agents Overview */}
            <div className="glass-card" style={{ padding: '1.5rem', marginBottom: '2rem' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '1rem' }}>
                Delivery Fleet Roster & Proximity Status
              </h3>

              <div className="table-responsive">
                <table className="custom-table">
                  <thead>
                    <tr>
                      <th>Agent Name</th>
                      <th>Contact</th>
                      <th>Home Zone</th>
                      <th>Current GPS Location</th>
                      <th>Status</th>
                      <th>Active Assignment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {agentList.map((a) => (
                      <tr key={a.id}>
                        <td style={{ fontWeight: 700 }}>{a.name}</td>
                        <td style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{a.email} • {a.phone}</td>
                        <td>{a.zone_name || 'Central'}</td>
                        <td style={{ fontSize: '0.85rem' }}>{a.current_location_name} ({a.current_lat}, {a.current_lng})</td>
                        <td>
                          <span className={`badge ${a.status === 'AVAILABLE' ? 'badge-delivered' : 'badge-in_transit'}`}>
                            {a.status}
                          </span>
                        </td>
                        <td>
                          {a.active_order_tracking ? (
                            <span style={{ color: 'var(--primary)', fontWeight: 600 }}>{a.active_order_tracking}</span>
                          ) : (
                            <span style={{ color: 'var(--text-dim)' }}>None (Idle)</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* System Notifications Log */}
            <div className="glass-card" style={{ padding: '1.5rem' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '1rem' }}>
                System Audit & Notification Dispatch Logs
              </h3>

              <div style={{ maxHeight: '300px', overflowY: 'auto' }}>
                {notifications.map((n) => (
                  <div key={n.id} style={{ padding: '0.65rem', borderBottom: '1px solid var(--border-color)', fontSize: '0.85rem', display: 'flex', justifyContent: 'space-between' }}>
                    <div>
                      <span style={{ fontWeight: 700, color: 'var(--primary)', marginRight: '8px' }}>[{n.type}]</span>
                      <span>To: {n.recipient} | <strong>{n.subject}</strong></span>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{n.message}</div>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
                      {new Date(n.created_at).toLocaleTimeString()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* MODAL 1: BOOK ORDER */}
      {showBookModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <button className="modal-close" onClick={() => setShowBookModal(false)}><X /></button>
            <h2 style={{ fontSize: '1.25rem', marginBottom: '1rem' }}>Confirm & Book New Delivery</h2>

            <form onSubmit={handleCreateOrder}>
              <div className="form-group">
                <label className="form-label">Pickup Address</label>
                <input
                  type="text"
                  className="form-control"
                  defaultValue="Acme Logistics Hub, 100 Tech Park"
                  id="pickup_address_input"
                  onChange={e => setCalcInput({ ...calcInput, pickup_address: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Drop-off Address</label>
                <input
                  type="text"
                  className="form-control"
                  defaultValue="Customer Receiver, 42 Commercial St"
                  id="drop_address_input"
                  onChange={e => setCalcInput({ ...calcInput, drop_address: e.target.value })}
                  required
                />
              </div>

              {calcResult && (
                <div style={{ background: 'var(--bg-card)', padding: '1rem', borderRadius: 'var(--radius-sm)', marginBottom: '1rem', border: '1px solid var(--border-color)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                    <span>Estimated Total Charge:</span>
                    <span style={{ color: 'var(--emerald)' }}>${calcResult.total_charge.toFixed(2)}</span>
                  </div>
                </div>
              )}

              <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                <CheckCircle size={18} /> Confirm Order Booking
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ORDER TRACKING TIMELINE */}
      {selectedOrder && (
        <div className="modal-overlay">
          <div className="modal-content">
            <button className="modal-close" onClick={() => setSelectedOrder(null)}><X /></button>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
              <div>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--primary)' }}>
                  Tracking #{selectedOrder.tracking_number}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Created by: {selectedOrder.customer_name}
                </div>
              </div>
              {renderStatusBadge(selectedOrder.status)}
            </div>

            {/* Step Progress Visualizer */}
            <div style={{ display: 'flex', justifyContent: 'space-between', background: 'var(--bg-card)', padding: '1rem', borderRadius: 'var(--radius-sm)', marginBottom: '1.5rem', border: '1px solid var(--border-color)', fontSize: '0.75rem', textAlign: 'center' }}>
              <div style={{ opacity: selectedOrder.status ? 1 : 0.4 }}>📦 Created</div>
              <div>➔</div>
              <div style={{ opacity: ['AGENT_ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(selectedOrder.status) ? 1 : 0.4 }}>👤 Assigned</div>
              <div>➔</div>
              <div style={{ opacity: ['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(selectedOrder.status) ? 1 : 0.4 }}>🚚 Picked Up</div>
              <div>➔</div>
              <div style={{ opacity: ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(selectedOrder.status) ? 1 : 0.4 }}>🗺️ In Transit</div>
              <div>➔</div>
              <div style={{ opacity: selectedOrder.status === 'DELIVERED' ? 1 : 0.4, color: selectedOrder.status === 'DELIVERED' ? 'var(--emerald)' : 'inherit', fontWeight: selectedOrder.status === 'DELIVERED' ? 700 : 'normal' }}>✅ Delivered</div>
            </div>

            {/* Audit History Timeline */}
            <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '0.5rem' }}>Immutable Audit History</h3>
            <div className="timeline">
              {orderHistory.map((h) => (
                <div key={h.id} className="timeline-item">
                  <div className={`timeline-dot ${h.status === 'DELIVERED' ? 'delivered' : h.status === 'FAILED' ? 'failed' : ''}`} />
                  <div className="timeline-content">
                    <div className="timeline-header">
                      <span>{h.status}</span>
                      <span className="timeline-time">{new Date(h.created_at).toLocaleString()}</span>
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--primary)', marginBottom: '0.2rem' }}>
                      By: {h.actor_name} ({h.actor_role}) @ {h.location}
                    </div>
                    <div className="timeline-notes">{h.notes}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Action Buttons inside modal */}
            {selectedOrder.status === 'CREATED' && (
              <button
                className="btn btn-primary"
                style={{ width: '100%', marginTop: '1rem' }}
                onClick={() => handleAutoAssign(selectedOrder.id)}
              >
                <Zap size={18} /> Trigger Nearest Agent Auto-Assignment
              </button>
            )}
          </div>
        </div>
      )}

      {/* MODAL 3: AGENT UPDATE STATUS */}
      {showStatusModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <button className="modal-close" onClick={() => setShowStatusModal(false)}><X /></button>
            <h2 style={{ fontSize: '1.25rem', marginBottom: '1rem' }}>Update Delivery Lifecycle Status</h2>

            <form onSubmit={handleUpdateStatusSubmit}>
              <div className="form-group">
                <label className="form-label">New Status</label>
                <select
                  className="form-control"
                  value={statusUpdateForm.status}
                  onChange={e => setStatusUpdateForm({ ...statusUpdateForm, status: e.target.value })}
                >
                  <option value="PICKED_UP">PICKED UP (Package collected)</option>
                  <option value="IN_TRANSIT">IN TRANSIT (En route to hub)</option>
                  <option value="OUT_FOR_DELIVERY">OUT FOR DELIVERY (Final leg)</option>
                  <option value="DELIVERED">DELIVERED (Successfully completed)</option>
                  <option value="FAILED">FAILED (Delivery attempt unsuccessful)</option>
                  <option value="RESCHEDULED">RESCHEDULED (Customer requested new slot)</option>
                </select>
              </div>

              {statusUpdateForm.status === 'FAILED' && (
                <div className="form-group">
                  <label className="form-label">Reason for Delivery Failure</label>
                  <select
                    className="form-control"
                    value={statusUpdateForm.failure_reason}
                    onChange={e => setStatusUpdateForm({ ...statusUpdateForm, failure_reason: e.target.value })}
                  >
                    <option value="Recipient Unavailable">Recipient Unavailable at Address</option>
                    <option value="Incorrect Address">Incorrect / Untraceable Address</option>
                    <option value="COD Cash Refused">COD Cash Amount Refused by Recipient</option>
                    <option value="Package Damaged">Package Damaged during transit</option>
                  </select>
                </div>
              )}

              {statusUpdateForm.status === 'RESCHEDULED' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="form-group">
                    <label className="form-label">Reschedule Date</label>
                    <input
                      type="date"
                      className="form-control"
                      value={statusUpdateForm.rescheduled_date}
                      onChange={e => setStatusUpdateForm({ ...statusUpdateForm, rescheduled_date: e.target.value })}
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Time Slot</label>
                    <select
                      className="form-control"
                      value={statusUpdateForm.rescheduled_time_slot}
                      onChange={e => setStatusUpdateForm({ ...statusUpdateForm, rescheduled_time_slot: e.target.value })}
                    >
                      <option value="Morning (9 AM - 12 PM)">Morning (9 AM - 12 PM)</option>
                      <option value="Afternoon (12 PM - 4 PM)">Afternoon (12 PM - 4 PM)</option>
                      <option value="Evening (4 PM - 8 PM)">Evening (4 PM - 8 PM)</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="form-group">
                <label className="form-label">Current Checkpoint Location</label>
                <input
                  type="text"
                  className="form-control"
                  value={statusUpdateForm.location}
                  onChange={e => setStatusUpdateForm({ ...statusUpdateForm, location: e.target.value })}
                  placeholder="e.g. Model Town Checkpoint / Customer Doorstep"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Status Notes / Remarks</label>
                <textarea
                  className="form-control"
                  rows="3"
                  value={statusUpdateForm.notes}
                  onChange={e => setStatusUpdateForm({ ...statusUpdateForm, notes: e.target.value })}
                  placeholder="Optional delivery notes..."
                ></textarea>
              </div>

              <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                <CheckCircle size={18} /> Update Status & Log Audit Trail
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: EDIT RATE CARD */}
      {editingRateCard && (
        <div className="modal-overlay">
          <div className="modal-content">
            <button className="modal-close" onClick={() => setEditingRateCard(null)}><X /></button>
            <h2 style={{ fontSize: '1.25rem', marginBottom: '1rem' }}>Edit {editingRateCard.order_type} Rate Card</h2>

            <form onSubmit={handleSaveRateCard}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div className="form-group">
                  <label className="form-label">Intra-Zone Base Rate ($)</label>
                  <input
                    type="number" step="0.1" className="form-control"
                    value={editingRateCard.intra_zone_base_rate}
                    onChange={e => setEditingRateCard({ ...editingRateCard, intra_zone_base_rate: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Intra-Zone Per-Kg ($)</label>
                  <input
                    type="number" step="0.1" className="form-control"
                    value={editingRateCard.intra_zone_per_kg_rate}
                    onChange={e => setEditingRateCard({ ...editingRateCard, intra_zone_per_kg_rate: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Inter-Zone Base Rate ($)</label>
                  <input
                    type="number" step="0.1" className="form-control"
                    value={editingRateCard.inter_zone_base_rate}
                    onChange={e => setEditingRateCard({ ...editingRateCard, inter_zone_base_rate: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Inter-Zone Per-Kg ($)</label>
                  <input
                    type="number" step="0.1" className="form-control"
                    value={editingRateCard.inter_zone_per_kg_rate}
                    onChange={e => setEditingRateCard({ ...editingRateCard, inter_zone_per_kg_rate: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Min Charge Floor ($)</label>
                  <input
                    type="number" step="0.1" className="form-control"
                    value={editingRateCard.min_charge}
                    onChange={e => setEditingRateCard({ ...editingRateCard, min_charge: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">COD Flat Surcharge ($)</label>
                  <input
                    type="number" step="0.1" className="form-control"
                    value={editingRateCard.cod_surcharge_flat}
                    onChange={e => setEditingRateCard({ ...editingRateCard, cod_surcharge_flat: e.target.value })}
                  />
                </div>
              </div>

              <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '1rem' }}>
                <CheckCircle size={18} /> Save Rate Card Configuration
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

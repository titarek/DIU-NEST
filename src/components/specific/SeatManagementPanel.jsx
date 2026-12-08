import React, { useEffect, useState } from 'react';
import {
  Building2,
  LayoutGrid,
  List,
  Wrench,
  Plus,
  CheckCircle2,
  XCircle,
  RefreshCw
} from 'lucide-react';
import Card from '../common/Card';
import Badge from '../common/Badge';
import Button from '../common/Button';
import StatCard from '../common/StatCard';
import Modal from '../common/Modal';
import { apiRequest } from '../../api/client';
import { useToast } from '../../context/ToastContext';

const SEAT_STATUS_COLORS = {
  available: { bg: '#ecfdf5', border: '#10b981', text: '#065f46' },
  reserved: { bg: '#eff6ff', border: '#3b82f6', text: '#1e40af' },
  occupied: { bg: '#fef2f2', border: '#ef4444', text: '#991b1b' },
  maintenance: { bg: '#fffbeb', border: '#f59e0b', text: '#92400e' }
};

export default function SeatManagementPanel() {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState('occupancy');
  const [viewMode, setViewMode] = useState('grid');
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [loading, setLoading] = useState(true);

  const [inventory, setInventory] = useState({
    summary: { total: 0, available: 0, reserved: 0, occupied: 0, maintenance: 0, occupancyRate: 0 },
    halls: [],
    floors: [],
    rooms: [],
    seats: []
  });
  const [transfers, setTransfers] = useState([]);
  const [residencyReqs, setResidencyReqs] = useState([]);

  const [filters, setFilters] = useState({
    hallId: '',
    floorNo: '',
    roomType: '',
    status: ''
  });

  const [bulkOpen, setBulkOpen] = useState(false);
  const [selectedSeat, setSelectedSeat] = useState(null);
  const [seatUpdating, setSeatUpdating] = useState(false);
  const [bulkForm, setBulkForm] = useState({
    hallId: '',
    floorNo: 1,
    roomNumbersText: '',
    roomType: 'quad',
    capacity: 4,
    trimesterRent: 18000
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filters.hallId) params.set('hallId', filters.hallId);
      if (filters.floorNo !== '') params.set('floorNo', filters.floorNo);
      if (filters.roomType) params.set('roomType', filters.roomType);
      if (filters.status) params.set('status', filters.status);

      const [inv, tr, rr] = await Promise.all([
        apiRequest(`/seats/inventory?${params.toString()}`),
        apiRequest('/seats/transfers'),
        apiRequest('/seats/residency-requests')
      ]);
      setInventory(inv);
      setTransfers(tr.transfers || []);
      setResidencyReqs(rr.residencyRequests || []);
      if (!bulkForm.hallId && inv.halls?.[0]?.id) {
        setBulkForm((prev) => ({ ...prev, hallId: inv.halls[0].id }));
      }
    } catch (err) {
      showToast(err.message || 'Failed to load seat inventory.', 'danger');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [filters]);

  const handleUpdateSeatStatus = async (seat, newStatus) => {
    setSeatUpdating(true);
    try {
      await apiRequest(`/seats/seats/${seat.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: newStatus,
          reason: newStatus === 'maintenance' ? 'Blocked by Hall Admin for maintenance' : 'Marked available by Hall Admin'
        })
      });
      showToast(
        `Room ${seat.roomNo} (${seat.seatNo}) is now ${newStatus}.`,
        'success'
      );
      setSelectedSeat(null);
      loadAll();
    } catch (err) {
      showToast(err.message || 'Failed to update seat status.', 'danger');
    } finally {
      setSeatUpdating(false);
    }
  };

  const handleBulkCreate = async (e) => {
    e.preventDefault();
    const roomNumbers = bulkForm.roomNumbersText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      const res = await apiRequest('/seats/rooms/bulk', {
        method: 'POST',
        body: JSON.stringify({
          hallId: bulkForm.hallId,
          floorNo: Number(bulkForm.floorNo),
          roomNumbers,
          roomType: bulkForm.roomType,
          capacity: Number(bulkForm.capacity),
          trimesterRent: Number(bulkForm.trimesterRent)
        })
      });
      setBulkOpen(false);
      showToast(`Created ${res.roomsCreated} room(s) and ${res.seatsCreated} seat(s).`, 'success');
      loadAll();
    } catch (err) {
      showToast(err.message || 'Bulk creation failed.', 'danger');
    }
  };

  const handleReviewTransfer = async (id, approved) => {
    try {
      await apiRequest(`/seats/transfers/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ approved, remarks: approved ? 'Approved by Hall Admin' : 'Declined by Hall Admin' })
      });
      showToast(`Transfer/Swap ${approved ? 'approved' : 'rejected'}.`, 'success');
      loadAll();
    } catch (err) {
      showToast(err.message || 'Review failed.', 'danger');
    }
  };

  const handleReviewResidency = async (id, approved) => {
    try {
      await apiRequest(`/seats/residency-requests/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ approved, remarks: approved ? 'Approved by Hall Admin' : 'Declined' })
      });
      showToast(`Residency request ${approved ? 'approved' : 'rejected'}.`, 'success');
      loadAll();
    } catch (err) {
      showToast(err.message || 'Review failed.', 'danger');
    }
  };

  // Group filtered seats by hall -> room for Grid view
  const roomsGrouped = new Map();
  for (const s of inventory.seats) {
    if (!roomsGrouped.has(s.roomId)) {
      roomsGrouped.set(s.roomId, {
        roomId: s.roomId,
        hallName: s.hallName,
        floorNo: s.floorNo,
        roomNo: s.roomNo,
        roomType: s.roomType,
        trimesterRent: s.trimesterRent,
        seats: []
      });
    }
    roomsGrouped.get(s.roomId).seats.push(s);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Live Summary Counters */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '1rem' }}>
        <StatCard title="Total Seats" value={inventory.summary.total} subtitle={`${inventory.summary.occupancyRate}% occupied/reserved`} icon={Building2} color="navy" />
        <StatCard title="Available" value={inventory.summary.available} subtitle="Ready for allocation" icon={CheckCircle2} color="success" />
        <StatCard title="Reserved" value={inventory.summary.reserved} subtitle="Pending offer / check-in" icon={RefreshCw} color="primary" />
        <StatCard title="Occupied" value={inventory.summary.occupied} subtitle="Active residents" icon={Building2} color="danger" />
        <StatCard title="Maintenance" value={inventory.summary.maintenance} subtitle="Blocked from pool" icon={Wrench} color="warning" />
      </div>

      {/* Sub-navigation */}
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Button size="sm" variant={subTab === 'occupancy' ? 'primary' : 'outline'} onClick={() => setSubTab('occupancy')}>
            Occupancy & Maintenance
          </Button>
          <Button size="sm" variant={subTab === 'transfers' ? 'primary' : 'outline'} onClick={() => setSubTab('transfers')}>
            Transfer / Swap Requests ({transfers.length})
          </Button>
          <Button size="sm" variant={subTab === 'residency' ? 'primary' : 'outline'} onClick={() => setSubTab('residency')}>
            Renewal & Vacate ({residencyReqs.length})
          </Button>
        </div>
        <Button size="sm" variant="primary" icon={Plus} onClick={() => setBulkOpen(true)}>
          Add Rooms & Seats
        </Button>
      </div>

      {subTab === 'occupancy' && (
        <Card
          title="Real-Time Hall Occupancy"
          headerActions={
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <Button size="sm" variant={viewMode === 'grid' ? 'primary' : 'outline'} icon={LayoutGrid} onClick={() => setViewMode('grid')}>
                Grid View
              </Button>
              <Button size="sm" variant={viewMode === 'list' ? 'primary' : 'outline'} icon={List} onClick={() => setViewMode('list')}>
                List View
              </Button>
            </div>
          }
        >
          {/* Filters */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', marginBottom: '1.25rem' }}>
            <select className="form-select" value={filters.hallId} onChange={(e) => setFilters((f) => ({ ...f, hallId: e.target.value }))}>
              <option value="">All Halls</option>
              {inventory.halls.map((h) => (
                <option key={h.id} value={h.id}>{h.name}</option>
              ))}
            </select>
            <select className="form-select" value={filters.floorNo} onChange={(e) => { setVisibleLimit(60); setFilters((f) => ({ ...f, floorNo: e.target.value })); }}>
              <option value="">All Floors</option>
              {Array.from(
                new Set(
                  (inventory.floors || [])
                    .filter((fl) => !filters.hallId || fl.hall_id === filters.hallId)
                    .map((fl) => Number(fl.floor_no))
                )
              )
                .sort((a, b) => a - b)
                .map((fl) => (
                  <option key={fl} value={fl}>Floor {fl}</option>
                ))}
            </select>
            <select className="form-select" value={filters.roomType} onChange={(e) => setFilters((f) => ({ ...f, roomType: e.target.value }))}>
              <option value="">All Room Types</option>
              <option value="triple">Triple</option>
              <option value="quad">Quad</option>
            </select>
            <select className="form-select" value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}>
              <option value="">All Seat Statuses</option>
              <option value="available">Available</option>
              <option value="reserved">Reserved</option>
              <option value="occupied">Occupied</option>
              <option value="maintenance">Under Maintenance</option>
            </select>
          </div>

          {loading ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--diu-text-muted)' }}>
              Loading real-time seat inventory...
            </div>
          ) : viewMode === 'grid' ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
                {Array.from(roomsGrouped.values()).slice(0, visibleLimit).map((rm) => (
                  <div key={rm.roomId} style={{ padding: '0.9rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--diu-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                      <div>
                        <strong style={{ color: 'var(--diu-navy)' }}>Room {rm.roomNo}</strong>
                        <div style={{ fontSize: '0.74rem', color: 'var(--diu-text-muted)' }}>
                          {rm.hallName} · Fl {rm.floorNo} · {rm.roomType}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.45rem' }}>
                      {rm.seats.map((s) => {
                        const colors = SEAT_STATUS_COLORS[s.status] || SEAT_STATUS_COLORS.available;
                        const label = String(s.seatNo || '').toLowerCase().startsWith('seat') ? s.seatNo : `Seat ${s.seatNo}`;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => setSelectedSeat(s)}
                            title={s.occupant ? `${s.occupant.name} (${s.occupant.studentId}) — Click to manage` : `Status: ${s.status} — Click to manage`}
                            style={{
                              padding: '0.45rem',
                              borderRadius: 'var(--radius-sm)',
                              background: colors.bg,
                              border: `1px solid ${colors.border}`,
                              color: colors.text,
                              fontSize: '0.75rem',
                              textAlign: 'left',
                              cursor: 'pointer'
                            }}
                          >
                            <div style={{ fontWeight: 700 }}>{label}</div>
                            <div style={{ fontSize: '0.68rem' }}>
                              {s.occupant ? s.occupant.name : s.status}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              {roomsGrouped.size > visibleLimit && (
                <div style={{ marginTop: '1rem', textAlign: 'center' }}>
                  <Button variant="outline" size="sm" onClick={() => setVisibleLimit((v) => v + 60)}>
                    Load More Rooms ({visibleLimit} of {roomsGrouped.size} shown)
                  </Button>
                </div>
              )}
            </>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid var(--diu-border)', textAlign: 'left', color: 'var(--diu-text-muted)' }}>
                    <th style={{ padding: '0.65rem' }}>Hall / Room</th>
                    <th style={{ padding: '0.65rem' }}>Seat</th>
                    <th style={{ padding: '0.65rem' }}>Type / Rent</th>
                    <th style={{ padding: '0.65rem' }}>Occupant</th>
                    <th style={{ padding: '0.65rem' }}>Status</th>
                    <th style={{ padding: '0.65rem' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {inventory.seats.map((s) => (
                    <tr key={s.id} style={{ borderBottom: '1px solid var(--diu-border)' }}>
                      <td style={{ padding: '0.65rem' }}>
                        <strong>{s.hallName}</strong> (Fl {s.floorNo}, Rm {s.roomNo})
                      </td>
                      <td style={{ padding: '0.65rem', fontWeight: 600 }}>{s.seatNo}</td>
                      <td style={{ padding: '0.65rem' }}>{s.roomType}</td>
                      <td style={{ padding: '0.65rem' }}>{s.occupant ? `${s.occupant.name} (${s.occupant.studentId})` : '-'}</td>
                      <td style={{ padding: '0.65rem' }}>
                        <Badge variant={s.status === 'available' ? 'success' : s.status === 'maintenance' ? 'warning' : 'info'}>
                          {s.status}
                        </Badge>
                      </td>
                      <td style={{ padding: '0.65rem', display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {s.status !== 'available' && (
                          <Button size="sm" variant="primary" onClick={() => handleUpdateSeatStatus(s, 'available')}>
                            Make Available
                          </Button>
                        )}
                        {s.status === 'available' && (
                          <Button size="sm" variant="outline" onClick={() => handleUpdateSeatStatus(s, 'maintenance')}>
                            Block Maintenance
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {subTab === 'transfers' && (
        <Card title="Seat Transfer & Swap Requests">
          {transfers.length === 0 ? (
            <p style={{ color: 'var(--diu-text-muted)', fontSize: '0.875rem' }}>No transfer or swap requests.</p>
          ) : (
            <div style={{ display: 'grid', gap: '0.75rem' }}>
              {transfers.map((tr) => (
                <div key={tr.id} style={{ padding: '0.85rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--diu-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <div style={{ fontSize: '0.85rem' }}>
                    <strong>{tr.student_name} ({tr.student_id_code})</strong> · {tr.request_type.toUpperCase()}
                    {tr.target_student_name && <span> ↔ {tr.target_student_name} (Peer: {tr.peer_consent_status})</span>}
                    <div style={{ color: 'var(--diu-text-secondary)', marginTop: '0.2rem' }}>{tr.reason}</div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
                    <Badge variant="info">{tr.status}</Badge>
                    {tr.status === 'pending_approval' && (
                      <>
                        <Button size="sm" variant="primary" icon={CheckCircle2} onClick={() => handleReviewTransfer(tr.id, true)}>Approve</Button>
                        <Button size="sm" variant="danger" icon={XCircle} onClick={() => handleReviewTransfer(tr.id, false)}>Reject</Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {subTab === 'residency' && (
        <Card title="End-of-Term Renewal & Vacate Requests">
          {residencyReqs.length === 0 ? (
            <p style={{ color: 'var(--diu-text-muted)', fontSize: '0.875rem' }}>No renewal or vacate requests.</p>
          ) : (
            <div style={{ display: 'grid', gap: '0.75rem' }}>
              {residencyReqs.map((rr) => (
                <div key={rr.id} style={{ padding: '0.85rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--diu-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <div style={{ fontSize: '0.85rem' }}>
                    <strong>{rr.student_name} ({rr.student_id_code})</strong> — {rr.request_type.toUpperCase()}
                    {rr.planned_date && <span> · Planned: {String(rr.planned_date).substring(0, 10)}</span>}
                    {rr.reason && <div style={{ color: 'var(--diu-text-secondary)' }}>{rr.reason}</div>}
                  </div>
                  <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
                    <Badge variant="info">{rr.status}</Badge>
                    {rr.status === 'pending' && (
                      <>
                        <Button size="sm" variant="primary" onClick={() => handleReviewResidency(rr.id, true)}>Approve</Button>
                        <Button size="sm" variant="danger" onClick={() => handleReviewResidency(rr.id, false)}>Reject</Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Add Rooms & Seats Modal */}
      <Modal isOpen={bulkOpen} onClose={() => setBulkOpen(false)} title="Add Rooms & Seats" size="sm">
        <form onSubmit={handleBulkCreate} style={{ display: 'grid', gap: '0.85rem' }}>
          <div className="form-group">
            <label className="form-label">Hall</label>
            <select className="form-select" value={bulkForm.hallId} onChange={(e) => setBulkForm({ ...bulkForm, hallId: e.target.value })}>
              {inventory.halls.map((h) => (
                <option key={h.id} value={h.id}>{h.name}</option>
              ))}
            </select>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label">Floor #</label>
              <input type="number" min="1" className="form-control" value={bulkForm.floorNo} onChange={(e) => setBulkForm({ ...bulkForm, floorNo: e.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label">Room Type</label>
              <select className="form-select" value={bulkForm.roomType} onChange={(e) => setBulkForm({ ...bulkForm, roomType: e.target.value })}>
                <option value="quad">Quad (4)</option>
                <option value="triple">Triple (3)</option>
              </select>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Room Numbers (comma-separated)</label>
            <input type="text" className="form-control" value={bulkForm.roomNumbersText} onChange={(e) => setBulkForm({ ...bulkForm, roomNumbersText: e.target.value })} required />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label">Capacity / Room</label>
              <input type="number" min="1" max="6" className="form-control" value={bulkForm.capacity} onChange={(e) => setBulkForm({ ...bulkForm, capacity: e.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label">Trimester Fee (4 Months, BDT)</label>
              <input type="number" min="0" className="form-control" value={bulkForm.trimesterRent} onChange={(e) => setBulkForm({ ...bulkForm, trimesterRent: e.target.value })} required />
            </div>
          </div>
          <Button type="submit" variant="primary">Create Rooms & Seats</Button>
        </form>
      </Modal>

      {/* Manage Selected Seat Modal */}
      <Modal
        isOpen={Boolean(selectedSeat)}
        onClose={() => setSelectedSeat(null)}
        title={selectedSeat ? `Manage ${selectedSeat.seatNo} — Room ${selectedSeat.roomNo}` : 'Manage Seat'}
        size="sm"
      >
        {selectedSeat && (
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div style={{ fontSize: '0.88rem', color: 'var(--diu-text-secondary)', lineHeight: 1.6 }}>
              <div><strong>Hall:</strong> {selectedSeat.hallName}</div>
              <div><strong>Floor / Room:</strong> Floor {selectedSeat.floorNo} · Room {selectedSeat.roomNo} ({selectedSeat.roomType})</div>
              <div>
                <strong>Current Status:</strong>{' '}
                <Badge variant={selectedSeat.status === 'available' ? 'success' : selectedSeat.status === 'maintenance' ? 'warning' : 'info'}>
                  {selectedSeat.status}
                </Badge>
              </div>
              {selectedSeat.occupant && (
                <div><strong>Occupant:</strong> {selectedSeat.occupant.name} ({selectedSeat.occupant.studentId})</div>
              )}
              {selectedSeat.maintenanceReason && (
                <div><strong>Maintenance Note:</strong> {selectedSeat.maintenanceReason}</div>
              )}
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              {selectedSeat.status !== 'available' && (
                <Button
                  variant="primary"
                  disabled={seatUpdating}
                  onClick={() => handleUpdateSeatStatus(selectedSeat, 'available')}
                >
                  {seatUpdating ? 'Updating...' : 'Make Available'}
                </Button>
              )}
              {selectedSeat.status === 'available' && (
                <Button
                  variant="outline"
                  disabled={seatUpdating}
                  onClick={() => handleUpdateSeatStatus(selectedSeat, 'maintenance')}
                >
                  {seatUpdating ? 'Updating...' : 'Block for Maintenance'}
                </Button>
              )}
              <Button variant="ghost" onClick={() => setSelectedSeat(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

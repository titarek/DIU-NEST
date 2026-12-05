import React, { useEffect, useState } from 'react';
import { Send, ArrowLeftRight, Calendar } from 'lucide-react';
import Card from '../../../components/common/Card';
import Badge from '../../../components/common/Badge';
import Button from '../../../components/common/Button';
import EmptyState from '../../../components/common/EmptyState';
import { apiRequest } from '../../../api/client';
import { useToast } from '../../../context/ToastContext';

export default function StudentRequestsPage({
  reqForm,
  setReqForm,
  studentRequests,
  handleCreateRequest
}) {
  const { showToast } = useToast();
  const [transfers, setTransfers] = useState([]);
  const [residencyReqs, setResidencyReqs] = useState([]);

  const [swapForm, setSwapForm] = useState({
    requestType: 'transfer',
    targetStudentId: '',
    reason: ''
  });
  const [residencyForm, setResidencyForm] = useState({
    requestType: 'renewal',
    plannedDate: '',
    reason: ''
  });

  const loadSeatRequests = () => {
    apiRequest('/seats/transfers').then((r) => setTransfers(r.transfers || [])).catch(() => {});
    apiRequest('/seats/residency-requests').then((r) => setResidencyReqs(r.residencyRequests || [])).catch(() => {});
  };

  useEffect(() => {
    loadSeatRequests();
  }, []);

  const handleSubmitTransferOrSwap = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/seats/transfers', {
        method: 'POST',
        body: JSON.stringify(swapForm)
      });
      setSwapForm({ requestType: 'transfer', targetStudentId: '', reason: '' });
      showToast('Seat transfer/swap request submitted.', 'success');
      loadSeatRequests();
    } catch (err) {
      showToast(err.message || 'Failed to submit request.', 'danger');
    }
  };

  const handlePeerConsent = async (id, accept) => {
    try {
      await apiRequest(`/seats/transfers/${id}/peer-consent`, {
        method: 'POST',
        body: JSON.stringify({ accept })
      });
      showToast(`Swap request ${accept ? 'accepted and forwarded to Hall Admin' : 'declined'}.`, 'info');
      loadSeatRequests();
    } catch (err) {
      showToast(err.message || 'Action failed.', 'danger');
    }
  };

  const handleSubmitResidency = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/seats/residency-requests', {
        method: 'POST',
        body: JSON.stringify(residencyForm)
      });
      setResidencyForm({ requestType: 'renewal', plannedDate: '', reason: '' });
      showToast('End-of-term residency request submitted.', 'success');
      loadSeatRequests();
    } catch (err) {
      showToast(err.message || 'Failed to submit residency request.', 'danger');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.5rem' }}>
        <Card title="Submit Support / Maintenance Request">
          <form onSubmit={handleCreateRequest} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div className="form-group">
                <label className="form-label">Request Type</label>
                <select className="form-select" value={reqForm.type} onChange={(e) => setReqForm({ ...reqForm, type: e.target.value })}>
                  <option value="Maintenance">Maintenance</option>
                  <option value="Grievance / Appeal">Grievance / Appeal</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Priority</label>
                <select className="form-select" value={reqForm.priority} onChange={(e) => setReqForm({ ...reqForm, priority: e.target.value })}>
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                </select>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Subject / Title</label>
              <input type="text" className="form-control" placeholder="e.g. Fan regulator issue" value={reqForm.title} onChange={(e) => setReqForm({ ...reqForm, title: e.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label">Details</label>
              <textarea className="form-control" rows={3} placeholder="Describe the issue..." value={reqForm.description} onChange={(e) => setReqForm({ ...reqForm, description: e.target.value })} required />
            </div>
            <Button type="submit" variant="primary" icon={Send}>Submit Request</Button>
          </form>
        </Card>

        <Card title="Seat Transfer / Swap Request (FR-SEAT-06)">
          <form onSubmit={handleSubmitTransferOrSwap} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div className="form-group">
              <label className="form-label">Request Type</label>
              <select className="form-select" value={swapForm.requestType} onChange={(e) => setSwapForm({ ...swapForm, requestType: e.target.value })}>
                <option value="transfer">Seat Transfer</option>
                <option value="swap">Peer Seat Swap</option>
              </select>
            </div>
            {swapForm.requestType === 'swap' && (
              <div className="form-group">
                <label className="form-label">Target Student ID (Peer)</label>
                <input type="text" className="form-control" placeholder="e.g. 221-15-5005" value={swapForm.targetStudentId} onChange={(e) => setSwapForm({ ...swapForm, targetStudentId: e.target.value })} required />
              </div>
            )}
            <div className="form-group">
              <label className="form-label">Reason</label>
              <textarea className="form-control" rows={2} value={swapForm.reason} onChange={(e) => setSwapForm({ ...swapForm, reason: e.target.value })} required />
            </div>
            <Button type="submit" variant="outline" icon={ArrowLeftRight}>Submit Transfer / Swap</Button>
          </form>

          {transfers.length > 0 && (
            <div style={{ marginTop: '1rem', display: 'grid', gap: '0.5rem' }}>
              {transfers.map((tr) => (
                <div key={tr.id} style={{ padding: '0.6rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--diu-border)', fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div>
                    <strong>{tr.request_type.toUpperCase()}</strong> · <Badge variant="info">{tr.status}</Badge>
                    <div style={{ color: 'var(--diu-text-muted)' }}>{tr.reason}</div>
                  </div>
                  {tr.status === 'pending_peer_consent' && (
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <Button size="sm" variant="primary" onClick={() => handlePeerConsent(tr.id, true)}>Accept Swap</Button>
                      <Button size="sm" variant="danger" onClick={() => handlePeerConsent(tr.id, false)}>Decline</Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.5rem' }}>
        <Card title="End-of-Term Renewal / Vacate (FR-SEAT-09)">
          <form onSubmit={handleSubmitResidency} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div className="form-group">
                <label className="form-label">Action</label>
                <select className="form-select" value={residencyForm.requestType} onChange={(e) => setResidencyForm({ ...residencyForm, requestType: e.target.value })}>
                  <option value="renewal">Keep Seat (Renewal)</option>
                  <option value="vacate">Vacate Notice</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Planned Date</label>
                <input type="date" className="form-control" value={residencyForm.plannedDate} onChange={(e) => setResidencyForm({ ...residencyForm, plannedDate: e.target.value })} />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Remarks / Reason</label>
              <input type="text" className="form-control" value={residencyForm.reason} onChange={(e) => setResidencyForm({ ...residencyForm, reason: e.target.value })} />
            </div>
            <Button type="submit" variant="outline" icon={Calendar}>Submit Residency Request</Button>
          </form>
          {residencyReqs.length > 0 && (
            <div style={{ marginTop: '0.85rem', display: 'grid', gap: '0.4rem', fontSize: '0.8rem' }}>
              {residencyReqs.map((rr) => (
                <div key={rr.id} style={{ padding: '0.5rem', border: '1px solid var(--diu-border)', borderRadius: 'var(--radius-sm)', display: 'flex', justifyContent: 'space-between' }}>
                  <span>{rr.request_type.toUpperCase()}</span>
                  <Badge variant="info">{rr.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="My Submitted Maintenance & Support Requests">
          {studentRequests.length === 0 ? (
            <EmptyState title="No requests found" description="Requests you submit will be tracked here." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {studentRequests.map((r) => (
                <div key={r.id} style={{ padding: '0.9rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--diu-border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                    <span style={{ fontWeight: 700, color: 'var(--diu-navy)' }}>{r.title || r.category}</span>
                    <Badge variant={r.status === 'Resolved' || r.status === 'resolved' ? 'success' : 'info'}>{r.status}</Badge>
                  </div>
                  <p style={{ fontSize: '0.82rem', color: 'var(--diu-text-secondary)' }}>{r.description || r.reason}</p>
                  <div style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)', marginTop: '0.4rem' }}>
                    {r.type} · {r.submittedAt}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

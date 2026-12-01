import React, { useEffect, useState } from 'react';
import {
  ShieldAlert,
  ZoomIn,
  ZoomOut,
  RotateCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  UserCheck,
  Users,
  Eye
} from 'lucide-react';
import Card from '../common/Card';
import Button from '../common/Button';
import Badge from '../common/Badge';
import Modal from '../common/Modal';
import { apiRequest, getStoredToken } from '../../api/client';
import { useToast } from '../../context/ToastContext';

function InlineDocCanvas({ doc }) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  useEffect(() => {
    let active = true;
    let objUrl = null;
    setZoom(1);
    setRotation(0);

    if (!doc?.url) {
      setBlobUrl(null);
      return undefined;
    }

    const token = getStoredToken();
    fetch(doc.url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        objUrl = URL.createObjectURL(blob);
        setBlobUrl(objUrl);
      })
      .catch(() => {});

    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [doc?.id, doc?.url, doc?.version]);

  if (!doc) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--diu-text-muted)' }}>
        Select a document to preview.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>
          {doc.docType} (v{doc.version || 1}) · {doc.mimeType}
        </div>
        <div style={{ display: 'flex', gap: '0.35rem' }}>
          <Button type="button" variant="outline" size="sm" icon={ZoomOut} onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}>
            -
          </Button>
          <span style={{ fontSize: '0.78rem', alignSelf: 'center', minWidth: 42, textAlign: 'center' }}>
            {Math.round(zoom * 100)}%
          </span>
          <Button type="button" variant="outline" size="sm" icon={ZoomIn} onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}>
            +
          </Button>
          <Button type="button" variant="outline" size="sm" icon={RotateCw} onClick={() => setRotation((r) => (r + 90) % 360)}>
            Rotate
          </Button>
        </div>
      </div>

      <div
        style={{
          height: 360,
          overflow: 'auto',
          border: '1px solid var(--diu-border)',
          borderRadius: 'var(--radius-md)',
          background: '#0f172a',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0.75rem'
        }}
      >
        {!blobUrl ? (
          <span style={{ color: '#94a3b8', fontSize: '0.85rem' }}>Loading preview...</span>
        ) : doc.mimeType === 'application/pdf' ? (
          <iframe
            title={doc.docType}
            src={blobUrl}
            style={{
              width: '100%',
              height: '100%',
              border: 'none',
              transform: `scale(${zoom})`,
              transformOrigin: 'center center'
            }}
          />
        ) : (
          <img
            src={blobUrl}
            alt={doc.docType}
            style={{
              maxWidth: '100%',
              maxHeight: '100%',
              transform: `scale(${zoom}) rotate(${rotation}deg)`,
              transition: 'transform 0.2s ease'
            }}
          />
        )}
      </div>
    </div>
  );
}

export default function VerificationQueuePanel({ halls = [] }) {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [filters, setFilters] = useState({
    hallId: '',
    status: '',
    fromDate: '',
    toDate: '',
    view: 'all',
    flaggedOnly: false,
    sort: 'newest',
    page: 1,
    limit: 10
  });

  const [reviewAppId, setReviewAppId] = useState(null);
  const [reviewData, setReviewData] = useState(null);
  const [selectedDocId, setSelectedDocId] = useState(null);
  const [docRemarks, setDocRemarks] = useState('');
  const [flagNotes, setFlagNotes] = useState({});

  const loadQueue = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filters.hallId) params.set('hallId', filters.hallId);
      if (filters.status) params.set('status', filters.status);
      if (filters.fromDate) params.set('fromDate', filters.fromDate);
      if (filters.toDate) params.set('toDate', filters.toDate);
      params.set('view', filters.view);
      params.set('flaggedOnly', String(filters.flaggedOnly));
      params.set('sort', filters.sort);
      params.set('page', String(filters.page));
      params.set('limit', String(filters.limit));

      const res = await apiRequest(`/verification/queue?${params.toString()}`);
      setItems(res.items || []);
      setOfficers(res.officers || []);
      setTotal(res.total || 0);
      setTotalPages(res.totalPages || 1);
    } catch (err) {
      showToast(err.message || 'Failed to load verification queue.', 'danger');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadQueue();
    const tick = () => {
      if (document.visibilityState === 'visible' && !reviewAppId) {
        loadQueue(true);
      }
    };
    const interval = setInterval(tick, 5000);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', tick);
    };
  }, [filters, reviewAppId]);

  const openReview = async (appId) => {
    setReviewAppId(appId);
    setDocRemarks('');
    try {
      const data = await apiRequest(`/verification/${appId}`);
      setReviewData(data);
      setSelectedDocId(data.documents?.[0]?.id || null);
    } catch (err) {
      showToast(err.message || 'Failed to load application details.', 'danger');
    }
  };

  const handleAssign = async (appId, verifierId) => {
    try {
      await apiRequest(`/verification/${appId}/assign`, {
        method: 'POST',
        body: JSON.stringify({ verifierId })
      });
      showToast('Application assigned.', 'success');
      loadQueue();
    } catch (err) {
      showToast(err.message || 'Assignment failed.', 'danger');
    }
  };

  const handleAutoAssign = async () => {
    try {
      const res = await apiRequest('/verification/auto-assign', { method: 'POST' });
      showToast(`Balanced auto-assignment completed (${res.assignedCount} assigned).`, 'success');
      loadQueue();
    } catch (err) {
      showToast(err.message || 'Auto-assign failed.', 'danger');
    }
  };

  const handleReviewDoc = async (docId, status) => {
    if ((status === 'rejected' || status === 'needs_correction') && !docRemarks.trim()) {
      showToast(`Remarks are mandatory when marking a document as ${status}.`, 'danger');
      return;
    }
    try {
      await apiRequest(`/verification/${reviewAppId}/documents/${docId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, remarks: docRemarks })
      });
      showToast(`Document marked as ${status}.`, 'success');
      setDocRemarks('');
      await openReview(reviewAppId);
      loadQueue();
    } catch (err) {
      showToast(err.message || 'Document review failed.', 'danger');
    }
  };

  const handleResolveFlag = async (flagId, status) => {
    const notes = flagNotes[flagId] || '';
    if (!notes.trim()) {
      showToast('Resolution justification is required.', 'danger');
      return;
    }
    try {
      await apiRequest(`/verification/flags/${flagId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ status, resolutionNotes: notes })
      });
      showToast(`Flag marked as ${status}.`, 'success');
      await openReview(reviewAppId);
      loadQueue();
    } catch (err) {
      showToast(err.message || 'Failed to resolve flag.', 'danger');
    }
  };

  const selectedDoc = reviewData?.documents?.find((d) => d.id === selectedDocId) || null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Officer Workload Bar */}
      <Card
        title="Verification Officer Workload"
        icon={Users}
        headerActions={
          <Button variant="primary" size="sm" icon={UserCheck} onClick={handleAutoAssign}>
            Auto-Assign Balanced
          </Button>
        }
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
          {officers.map((o) => (
            <div
              key={o.id}
              style={{
                padding: '0.45rem 0.75rem',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--diu-border)',
                background: 'var(--diu-surface-hover)',
                fontSize: '0.8rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem'
              }}
            >
              <strong>{o.name}</strong>
              <Badge variant="info">{o.active_workload} active</Badge>
            </div>
          ))}
        </div>
      </Card>

      {/* Queue Filters & Table */}
      <Card
        title={`Verification Queue (${total})`}
        headerActions={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <Button size="sm" variant="outline" onClick={loadQueue}>
              Refresh
            </Button>
            {['all', 'mine', 'unassigned'].map((v) => (
              <Button
                key={v}
                size="sm"
                variant={filters.view === v ? 'primary' : 'outline'}
                onClick={() => setFilters((f) => ({ ...f, view: v, page: 1 }))}
              >
                {v === 'all' ? 'All Applications' : v === 'mine' ? 'My Assigned Queue' : 'Unassigned'}
              </Button>
            ))}
          </div>
        }
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: '0.75rem', marginBottom: '1rem' }}>
          <select
            className="form-select"
            value={filters.hallId}
            onChange={(e) => setFilters((f) => ({ ...f, hallId: e.target.value, page: 1 }))}
          >
            <option value="">All Halls</option>
            {halls.map((h) => (
              <option key={h.id} value={h.id}>{h.name}</option>
            ))}
          </select>
          <select
            className="form-select"
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}
          >
            <option value="">All Queue Statuses</option>
            <option value="pending">Pending</option>
            <option value="in_review">In Review</option>
            <option value="needs_correction">Needs Correction</option>
            <option value="resubmitted">Resubmitted</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="flagged">Flagged Only</option>
          </select>
          <input
            type="date"
            className="form-control"
            value={filters.fromDate}
            onChange={(e) => setFilters((f) => ({ ...f, fromDate: e.target.value, page: 1 }))}
            title="From submission date"
          />
          <input
            type="date"
            className="form-control"
            value={filters.toDate}
            onChange={(e) => setFilters((f) => ({ ...f, toDate: e.target.value, page: 1 }))}
            title="To submission date"
          />
          <select
            className="form-select"
            value={filters.sort}
            onChange={(e) => setFilters((f) => ({ ...f, sort: e.target.value, page: 1 }))}
          >
            <option value="oldest">Oldest First</option>
            <option value="newest">Newest First</option>
            <option value="flagged_first">Flagged First</option>
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={filters.flaggedOnly}
              onChange={(e) => setFilters((f) => ({ ...f, flaggedOnly: e.target.checked, page: 1 }))}
            />
            Flagged Cases Only
          </label>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid var(--diu-border)', textAlign: 'left', color: 'var(--diu-text-muted)' }}>
                <th style={{ padding: '0.65rem' }}>App #</th>
                <th style={{ padding: '0.65rem' }}>Student</th>
                <th style={{ padding: '0.65rem' }}>Hall</th>
                <th style={{ padding: '0.65rem' }}>Status</th>
                <th style={{ padding: '0.65rem' }}>Flags</th>
                <th style={{ padding: '0.65rem' }}>Assigned Verifier</th>
                <th style={{ padding: '0.65rem' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--diu-text-muted)' }}>
                    Loading verification queue...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--diu-text-muted)' }}>
                    No applications match the selected filters.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} style={{ borderBottom: '1px solid var(--diu-border)' }}>
                    <td style={{ padding: '0.65rem', fontWeight: 600 }}>
                      {item.appNumber}
                      {item.resubmittedAt && (
                        <div><Badge variant="info">Resubmitted</Badge></div>
                      )}
                    </td>
                    <td style={{ padding: '0.65rem' }}>
                      <div style={{ fontWeight: 600 }}>{item.studentName}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)' }}>
                        {item.studentId} · {item.department} · CGPA {item.cgpa ?? '-'}
                      </div>
                    </td>
                    <td style={{ padding: '0.65rem' }}>{item.hallName || '-'}</td>
                    <td style={{ padding: '0.65rem' }}>
                      <Badge variant={item.status === 'verified' ? 'success' : item.status === 'rejected_ineligible' ? 'danger' : 'warning'}>
                        {item.status}
                      </Badge>
                    </td>
                    <td style={{ padding: '0.65rem' }}>
                      {item.openFlagCount > 0 ? (
                        <Badge variant="danger">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                            <ShieldAlert size={12} /> {item.openFlagCount} Open
                          </span>
                        </Badge>
                      ) : (
                        <span style={{ color: 'var(--diu-text-muted)', fontSize: '0.78rem' }}>Clear</span>
                      )}
                    </td>
                    <td style={{ padding: '0.65rem' }}>
                      <select
                        className="form-select"
                        style={{ minWidth: 160, fontSize: '0.8rem', padding: '0.25rem 0.5rem' }}
                        value={item.assignedVerifierId || ''}
                        onChange={(e) => e.target.value && handleAssign(item.id, e.target.value)}
                      >
                        <option value="">Unassigned</option>
                        {officers.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name} ({o.active_workload})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={{ padding: '0.65rem' }}>
                      <Button variant="primary" size="sm" icon={Eye} onClick={() => openReview(item.id)}>
                        Review
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--diu-text-muted)', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span>Page {filters.page} of {totalPages} ({total} total)</span>
            <select
              className="form-select"
              style={{ width: 'auto', fontSize: '0.78rem', padding: '0.2rem 0.45rem' }}
              value={filters.limit}
              onChange={(e) => setFilters((f) => ({ ...f, limit: Number(e.target.value), page: 1 }))}
            >
              <option value={5}>5 / page</option>
              <option value={10}>10 / page</option>
              <option value={20}>20 / page</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <Button
              size="sm"
              variant="outline"
              disabled={filters.page <= 1}
              onClick={() => setFilters((f) => ({ ...f, page: Math.max(1, f.page - 1) }))}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={filters.page >= totalPages}
              onClick={() => setFilters((f) => ({ ...f, page: Math.min(totalPages, f.page + 1) }))}
            >
              Next
            </Button>
          </div>
        </div>
      </Card>

      {/* Inline Document Review Modal */}
      <Modal
        isOpen={Boolean(reviewAppId && reviewData)}
        onClose={() => {
          setReviewAppId(null);
          setReviewData(null);
        }}
        title={reviewData ? `Document Verification — ${reviewData.application.appNumber}` : 'Verification Review'}
        size="xl"
      >
        {reviewData && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Suspicious Flags Alert */}
            {reviewData.flags?.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {reviewData.flags.map((flag) => (
                  <div
                    key={flag.id}
                    style={{
                      padding: '0.85rem',
                      borderRadius: 'var(--radius-md)',
                      background: flag.status === 'open' ? 'var(--diu-danger-subtle)' : 'var(--diu-surface-hover)',
                      border: `1px solid ${flag.status === 'open' ? 'var(--diu-danger-border)' : 'var(--diu-border)'}`
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <strong style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.875rem' }}>
                        <ShieldAlert size={15} /> {flag.flagType} ({flag.severity})
                      </strong>
                      <Badge variant={flag.status === 'open' ? 'danger' : 'success'}>{flag.status}</Badge>
                    </div>
                    <p style={{ fontSize: '0.82rem', margin: '0.35rem 0' }}>{flag.reason}</p>
                    {flag.status === 'open' ? (
                      <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          className="form-control"
                          style={{ flex: 1, minWidth: 200 }}
                          placeholder="Mandatory resolution justification..."
                          value={flagNotes[flag.id] || ''}
                          onChange={(e) => setFlagNotes((prev) => ({ ...prev, [flag.id]: e.target.value }))}
                        />
                        <Button size="sm" variant="primary" onClick={() => handleResolveFlag(flag.id, 'resolved')}>
                          Resolve
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => handleResolveFlag(flag.id, 'dismissed')}>
                          Dismiss
                        </Button>
                      </div>
                    ) : (
                      <div style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)' }}>
                        Resolved by {flag.resolvedBy}: {flag.resolutionNotes}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Side-by-Side Profile Comparison & Inline Viewer */}
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 1fr) 2fr', gap: '1rem' }}>
              <div style={{ border: '1px solid var(--diu-border)', borderRadius: 'var(--radius-md)', padding: '0.85rem', fontSize: '0.82rem', display: 'grid', gap: '0.45rem', alignContent: 'start' }}>
                <div style={{ fontWeight: 700, color: 'var(--diu-navy)', marginBottom: '0.25rem' }}>
                  Student Profile Comparison
                </div>
                <div><strong>Name:</strong> {reviewData.studentProfile?.name}</div>
                <div><strong>Student ID:</strong> {reviewData.studentProfile?.studentId}</div>
                <div><strong>Department:</strong> {reviewData.studentProfile?.department} (Batch {reviewData.studentProfile?.batch})</div>
                <div><strong>CGPA:</strong> {reviewData.studentProfile?.cgpa}</div>
                <div><strong>NID / Birth Reg:</strong> {reviewData.studentProfile?.nidOrBirthReg || 'N/A'}</div>
                <div><strong>Phone:</strong> {reviewData.studentProfile?.phone}</div>
                <div><strong>District:</strong> {reviewData.studentProfile?.homeDistrict}, {reviewData.studentProfile?.homeUpazila}</div>
                <div><strong>Distance:</strong> {reviewData.studentProfile?.distanceCategory || 'N/A'} ({reviewData.studentProfile?.distanceKm ?? '-'} km)</div>

                <div style={{ borderTop: '1px solid var(--diu-border)', marginTop: '0.5rem', paddingTop: '0.5rem', fontWeight: 700 }}>
                  Uploaded Documents ({reviewData.documents?.length || 0})
                </div>
                {reviewData.documents?.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className={`btn btn-sm ${selectedDocId === d.id ? 'btn-primary' : 'btn-outline'}`}
                    style={{ justifyContent: 'space-between', display: 'flex' }}
                    onClick={() => setSelectedDocId(d.id)}
                  >
                    <span>{d.docType} (v{d.version})</span>
                    <span>{d.verificationStatus}</span>
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <InlineDocCanvas doc={selectedDoc} />

                {selectedDoc && (
                  <div style={{ border: '1px solid var(--diu-border)', borderRadius: 'var(--radius-md)', padding: '0.85rem', display: 'grid', gap: '0.6rem' }}>
                    <div style={{ fontSize: '0.82rem' }}>
                      <strong>Current Status:</strong> {selectedDoc.verificationStatus}
                      {selectedDoc.remarks && (
                        <span style={{ color: 'var(--diu-text-secondary)' }}> — "{selectedDoc.remarks}"</span>
                      )}
                    </div>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Review remarks (mandatory for Reject or Needs Correction)..."
                      value={docRemarks}
                      onChange={(e) => setDocRemarks(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <Button size="sm" variant="primary" icon={CheckCircle2} onClick={() => handleReviewDoc(selectedDoc.id, 'approved')}>
                        Approve Document
                      </Button>
                      <Button size="sm" variant="outline" icon={AlertTriangle} onClick={() => handleReviewDoc(selectedDoc.id, 'needs_correction')}>
                        Needs Correction
                      </Button>
                      <Button size="sm" variant="danger" icon={XCircle} onClick={() => handleReviewDoc(selectedDoc.id, 'rejected')}>
                        Reject Document
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

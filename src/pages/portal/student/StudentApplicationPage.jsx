import React, { useEffect, useState } from 'react';
import {
  Printer,
  Download,
  Save,
  Send,
  Upload,
  Trash2,
  Edit3,
  AlertCircle,
  CheckCircle2,
  XCircle,
  CreditCard,
  Info
} from 'lucide-react';
import Card from '../../../components/common/Card';
import Badge from '../../../components/common/Badge';
import Button from '../../../components/common/Button';
import Modal from '../../../components/common/Modal';
import ApplicationTimeline from '../../../components/specific/ApplicationTimeline';
import MeritScoreBreakdown from '../../../components/specific/MeritScoreBreakdown';
import { apiRequest, getStoredToken } from '../../../api/client';
import { useToast } from '../../../context/ToastContext';

const DOC_LABELS = {
  id_card: 'DIU Student ID Card',
  admission_proof: 'Admission / Enrollment Proof',
  photograph: 'Passport-Size Photograph',
  income_certificate: 'Guardian Income Certificate',
  other: 'Supporting Claim Document'
};

export default function StudentApplicationPage({
  activeApp,
  eligibleHalls,
  profileCompleteness,
  onOpenSlip,
  onGoToProfile,
  onRefreshData,
  onAcceptOffer,
  onDeclineOffer,
  onPayNow
}) {
  const { showToast } = useToast();
  const [workingApp, setWorkingApp] = useState(activeApp);
  const [editMode, setEditMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [eligibilityErrors, setEligibilityErrors] = useState([]);
  const [withdrawModalOpen, setWithdrawModalOpen] = useState(false);
  const [withdrawReason, setWithdrawReason] = useState('');

  const [form, setForm] = useState({
    primaryHallId: eligibleHalls[0]?.id || '',
    secondaryHallId: '',
    roomType: 'quad',
    specialCategory: 'none',
    specialCategoryNotes: '',
    coCurricularLevel: 'none',
    coCurricularDetails: ''
  });

  useEffect(() => {
    setWorkingApp(activeApp);
    if (activeApp) {
      setForm({
        primaryHallId: activeApp.hallPreferences?.[0]?.hallId || eligibleHalls[0]?.id || '',
        secondaryHallId: activeApp.hallPreferences?.[1]?.hallId || '',
        roomType: activeApp.roomType || 'quad',
        specialCategory: activeApp.specialCategory || 'none',
        specialCategoryNotes: activeApp.specialCategoryNotes || '',
        coCurricularLevel: activeApp.coCurricularLevel || 'none',
        coCurricularDetails: activeApp.coCurricularDetails || ''
      });
    }
  }, [activeApp?.id, activeApp?.status]);

  const buildPreferencesPayload = () => {
    const prefs = [];
    const h1 = eligibleHalls.find((h) => h.id === form.primaryHallId);
    if (h1) prefs.push({ priority: 1, hallId: h1.id, hallName: h1.name, roomType: form.roomType });
    if (form.secondaryHallId && form.secondaryHallId !== form.primaryHallId) {
      const h2 = eligibleHalls.find((h) => h.id === form.secondaryHallId);
      if (h2) prefs.push({ priority: 2, hallId: h2.id, hallName: h2.name, roomType: form.roomType });
    }
    return prefs;
  };

  const handleStartDraft = async () => {
    setSaving(true);
    try {
      const res = await apiRequest('/applications/draft', { method: 'POST' });
      setWorkingApp(res.application);
      if (onRefreshData) onRefreshData();
      showToast(res.resumed ? 'Resumed your saved draft.' : 'Draft application started.', 'success');
    } catch (err) {
      showToast(err.message || 'Could not start draft.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDraftOrEdit = async () => {
    if (!workingApp) return;
    setSaving(true);
    try {
      const endpoint =
        workingApp.status === 'draft'
          ? `/applications/${workingApp.id}/draft`
          : `/applications/${workingApp.id}/edit`;
      const res = await apiRequest(endpoint, {
        method: 'PUT',
        body: JSON.stringify({
          hallPreferences: buildPreferencesPayload(),
          roomType: form.roomType,
          specialCategory: form.specialCategory,
          specialCategoryNotes: form.specialCategoryNotes,
          coCurricularLevel: form.coCurricularLevel,
          coCurricularDetails: form.coCurricularDetails
        })
      });
      setWorkingApp(res.application);
      setEditMode(false);
      if (onRefreshData) onRefreshData();
      showToast('Application preferences saved.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to save changes.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadDoc = async (docType, file) => {
    if (!file || !workingApp) return;
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) {
      showToast('Only PDF, JPG, and PNG files are allowed.', 'danger');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      showToast('File size must be under 3 MB.', 'danger');
      return;
    }
    try {
      const dataBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });
      const res = await apiRequest(`/applications/${workingApp.id}/documents`, {
        method: 'POST',
        body: JSON.stringify({
          docType,
          fileName: file.name,
          mimeType: file.type,
          dataBase64
        })
      });
      setWorkingApp(res.application);
      showToast(`${DOC_LABELS[docType] || docType} uploaded.`, 'success');
    } catch (err) {
      showToast(err.message || 'Upload failed.', 'danger');
    }
  };

  const handleRemoveDoc = async (docId) => {
    try {
      const res = await apiRequest(`/applications/${workingApp.id}/documents/${docId}`, {
        method: 'DELETE'
      });
      setWorkingApp(res.application);
      showToast('Document removed.', 'info');
    } catch (err) {
      showToast(err.message || 'Failed to remove document.', 'danger');
    }
  };

  const handleSubmit = async () => {
    if (!workingApp) return;
    setSubmitting(true);
    setEligibilityErrors([]);
    try {
      await apiRequest(`/applications/${workingApp.id}/draft`, {
        method: 'PUT',
        body: JSON.stringify({
          hallPreferences: buildPreferencesPayload(),
          roomType: form.roomType,
          specialCategory: form.specialCategory,
          specialCategoryNotes: form.specialCategoryNotes,
          coCurricularLevel: form.coCurricularLevel,
          coCurricularDetails: form.coCurricularDetails
        })
      });

      const res = await apiRequest(`/applications/${workingApp.id}/submit`, { method: 'POST' });
      setWorkingApp(res.application);
      if (onRefreshData) onRefreshData();
      showToast(`Application ${res.application.appNumber} submitted!`, 'success');
    } catch (err) {
      showToast(err.message || 'Submission blocked by eligibility rules.', 'danger');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!workingApp) return;
    try {
      const token = getStoredToken();
      const res = await fetch(`/api/applications/${workingApp.id}/slip.pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (!res.ok) throw new Error('Failed to download PDF');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `DIU-Nest-Slip-${workingApp.appNumber}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(err.message || 'Could not download PDF slip.', 'danger');
    }
  };

  const handleConfirmWithdraw = async () => {
    if (!workingApp) return;
    try {
      await apiRequest(`/applications/${workingApp.id}/withdraw`, {
        method: 'POST',
        body: JSON.stringify({ reason: withdrawReason || 'Withdrawn by student' })
      });
      setWithdrawModalOpen(false);
      setWithdrawReason('');
      setWorkingApp(null);
      if (onRefreshData) onRefreshData();
      showToast('Application withdrawn. You may start a new application before the deadline.', 'info');
    } catch (err) {
      showToast(err.message || 'Withdrawal failed.', 'danger');
    }
  };

  // No active application or draft yet
  if (!workingApp) {
    return (
      <Card title="Hall Seat Application">
        {!profileCompleteness.isComplete && (
          <div
            style={{
              padding: '1rem',
              marginBottom: '1rem',
              borderRadius: 'var(--radius-md)',
              background: 'var(--diu-warning-subtle)',
              border: '1px solid var(--diu-warning-border)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem'
            }}
          >
            <div style={{ fontSize: '0.875rem', color: 'var(--diu-warning-text)' }}>
              <strong>Profile Incomplete ({profileCompleteness.percentage}%):</strong> You can save a draft now, but your profile must be 100% complete before final submission.
            </div>
            <Button type="button" variant="outline" size="sm" onClick={onGoToProfile}>
              Complete My Profile
            </Button>
          </div>
        )}
        <p style={{ color: 'var(--diu-text-secondary)', marginBottom: '1rem' }}>
          Start a new draft application for the active residential hall seat cycle. You can save progress and return anytime before the deadline.
        </p>
        <Button variant="primary" onClick={handleStartDraft} disabled={saving}>
          {saving ? 'Starting Draft...' : 'Start New Seat Application'}
        </Button>
      </Card>
    );
  }

  const isDraftOrEditing = workingApp.status === 'draft' || editMode;
  const requiredDocs = (workingApp.requiredDocuments || []).filter(
    (d) => d !== 'id_card' && d !== 'admission_proof'
  );
  const docByType = Object.fromEntries((workingApp.documents || []).map((d) => [d.docType, d]));

  const statusLabels = {
    draft: 'Draft',
    submitted: 'Submitted',
    under_verification: 'Under Verification',
    correction_required: 'Correction Needed',
    verified: 'Approved / Verified',
    scored_ranked: 'Scored & Ranked',
    shortlisted: 'Shortlisted',
    waitlisted: 'Waitlisted',
    seat_offered: 'Seat Offered',
    seat_accepted_payment: 'Payment Pending',
    allocated: 'Allocated',
    allocated_checked_in: 'Checked In',
    rejected_ineligible: 'Rejected',
    offer_expired_declined: 'Declined / Expired'
  };

  const activeStageIdx =
    workingApp.status === 'draft'
      ? (Object.keys(docByType).length >= requiredDocs.length ? 1 : 0)
      : ['submitted', 'under_verification', 'correction_required'].includes(workingApp.status)
        ? 2
        : ['verified', 'scored_ranked', 'shortlisted', 'waitlisted'].includes(workingApp.status)
          ? 2
          : 3;

  const journeySteps = [
    { num: 1, title: 'Preferences', sub: 'Hall & room choice' },
    { num: 2, title: 'Documents', sub: `${Object.keys(docByType).length}/${requiredDocs.length} uploaded` },
    { num: 3, title: 'Verification', sub: workingApp.meritScore ? `${workingApp.meritScore.totalScore} pts` : 'Officer review' },
    { num: 4, title: 'Seat Booking', sub: workingApp.seatOffer ? `Rm ${workingApp.seatOffer.roomNumber}` : 'Allocation' }
  ];

  return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <Card title="Application Lifecycle">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem' }}>
          {journeySteps.map((st, idx) => {
            const done = idx < activeStageIdx || workingApp.status === 'allocated_checked_in';
            const current = idx === activeStageIdx && workingApp.status !== 'allocated_checked_in';
            return (
              <div
                key={st.num}
                style={{
                  padding: '0.85rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  border: `1px solid ${current ? 'var(--diu-primary)' : done ? 'var(--diu-success-border)' : 'var(--diu-border)'}`,
                  background: current ? 'var(--diu-primary-subtle)' : done ? 'var(--diu-success-subtle)' : 'var(--diu-surface-hover)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem'
                }}
              >
                <div style={{
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  background: done ? 'var(--diu-success)' : current ? 'var(--diu-primary)' : 'var(--diu-border)',
                  color: done || current ? '#FFF' : 'var(--diu-text-muted)',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  {st.num}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0F172A' }}>{st.title}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--diu-text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {st.sub}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
      {/* State-aware Next Step Card */}
      {workingApp.status !== 'draft' && workingApp.status !== 'correction_required' && (
        <Card title="Current Stage & Next Step">
          {workingApp.status === 'seat_offered' && workingApp.seatOffer ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <div style={{ fontWeight: 700, color: 'var(--diu-navy)', fontSize: '1.02rem' }}>
                  Provisional Seat Offer: {workingApp.seatOffer.hallName} — Room {workingApp.seatOffer.roomNumber} (Seat {workingApp.seatOffer.seatNo})
                </div>
                <div style={{ fontSize: '0.85rem', color: 'var(--diu-text-secondary)', marginTop: '0.25rem' }}>
                  Accept this offer before {workingApp.seatOffer.expiresAt ? new Date(workingApp.seatOffer.expiresAt).toLocaleString() : 'expiry'} to proceed to confirmation payment.
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <Button variant="primary" size="sm" icon={CheckCircle2} onClick={onAcceptOffer}>
                  Accept Seat Offer
                </Button>
                <Button variant="outline" size="sm" icon={XCircle} onClick={onDeclineOffer}>
                  Decline
                </Button>
              </div>
            </div>
          ) : workingApp.status === 'seat_accepted_payment' && workingApp.seatOffer?.status !== 'allocated' ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <div style={{ fontSize: '0.88rem', color: 'var(--diu-text-secondary)' }}>
                <strong>Next Step:</strong> Your seat offer is accepted. Complete your confirmation fee payment to finalize your room allocation.
              </div>
              <Button variant="primary" size="sm" icon={CreditCard} onClick={() => onPayNow('bKash Gateway')}>
                Pay Confirmation Fee (bKash)
              </Button>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.88rem', color: 'var(--diu-text-secondary)' }}>
              <Info size={16} color="var(--diu-primary)" />
              <span>
                {workingApp.status === 'submitted' && 'Your application has been submitted and is awaiting verification officer assignment.'}
                {workingApp.status === 'under_verification' && 'Your documents are currently under review by a verification officer.'}
                {(workingApp.status === 'verified' || workingApp.status === 'scored_ranked' || workingApp.status === 'shortlisted') &&
                  'Your application is verified and scored. Awaiting seat allocation from the Hall Authority.'}
                {workingApp.status === 'waitlisted' &&
                  'You are currently on the waitlist. You will be notified automatically if a seat becomes available.'}
                {workingApp.status === 'seat_accepted_payment' && workingApp.seatOffer?.status === 'allocated' &&
                  'Confirmation payment received! Please report to your Hall Office for physical Check-In.'}
                {workingApp.status === 'allocated_checked_in' &&
                  `Checked In: ${workingApp.seatOffer?.hallName || 'Hall'} — Room ${workingApp.seatOffer?.roomNumber || '-'}, Seat ${workingApp.seatOffer?.seatNo || '-'}.`}
                {(workingApp.status === 'rejected_ineligible' || workingApp.status === 'offer_expired_declined') &&
                  'This application is closed.'}
              </span>
            </div>
          )}
        </Card>
      )}

      <Card
        title={`Application ${workingApp.appNumber}`}
        headerActions={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <Badge variant={workingApp.status === 'draft' ? 'warning' : 'primary'}>
              {statusLabels[workingApp.status] || workingApp.status}
            </Badge>
            {workingApp.status !== 'draft' && (
              <>
                <Button variant="primary" size="sm" icon={Download} onClick={handleDownloadPdf}>
                  Download PDF Slip
                </Button>
                <Button variant="outline" size="sm" icon={Printer} onClick={onOpenSlip}>
                  Preview Slip
                </Button>
              </>
            )}
            {workingApp.status === 'submitted' && workingApp.canEdit && (
              <Button variant="outline" size="sm" icon={Edit3} onClick={() => setEditMode(!editMode)}>
                {editMode ? 'Cancel Edit' : 'Edit'}
              </Button>
            )}
            {workingApp.canWithdraw && (
              <Button variant="danger" size="sm" onClick={() => setWithdrawModalOpen(true)}>
                Withdraw
              </Button>
            )}
          </div>
        }
      >
        {workingApp.status === 'correction_required' && (
          <div style={{ padding: '1rem', marginBottom: '1rem', borderRadius: 'var(--radius-md)', background: 'var(--diu-warning-subtle)', border: '1px solid var(--diu-warning-border)', fontSize: '0.875rem', color: 'var(--diu-warning-text)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div>
              <strong>Action Required: Correction Requested</strong>
              <div style={{ marginTop: '0.25rem' }}>
                {workingApp.timeline?.slice().reverse().find((t) => t.status === 'correction_required')?.remarks ||
                  'Please review and re-upload any flagged documents below, then resubmit for verification.'}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.65rem' }}>
              {requiredDocs.map((docType) => {
                const existingDoc = docByType[docType];
                return (
                  <div key={docType} style={{ padding: '0.65rem', borderRadius: 'var(--radius-sm)', background: '#FFF', border: '1px solid var(--diu-warning-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                    <div style={{ fontSize: '0.8rem', color: 'var(--diu-navy)' }}>
                      <strong>{DOC_LABELS[docType] || docType}</strong>
                      <div style={{ fontSize: '0.72rem', color: 'var(--diu-text-muted)' }}>
                        {existingDoc ? existingDoc.verificationStatus : 'missing'}
                      </div>
                    </div>
                    <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
                      <Upload size={12} /> {existingDoc ? 'Re-upload' : 'Upload'}
                      <input
                        type="file"
                        accept="application/pdf,image/jpeg,image/png"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          handleUploadDoc(docType, f);
                        }}
                      />
                    </label>
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                type="button"
                variant="primary"
                size="sm"
                icon={Send}
                onClick={async () => {
                  try {
                    const res = await apiRequest(`/applications/${workingApp.id}/resubmit`, { method: 'POST' });
                    setWorkingApp(res.application);
                    if (onRefreshData) onRefreshData();
                    showToast('Corrections submitted and routed back to verification.', 'success');
                  } catch (err) {
                    showToast(err.message || 'Resubmission failed.', 'danger');
                  }
                }}
              >
                Resubmit for Verification
              </Button>
            </div>
          </div>
        )}

        {workingApp.status === 'submitted' && !workingApp.canEdit && (
          <div style={{ marginBottom: '1rem', fontSize: '0.82rem', color: 'var(--diu-text-muted)' }}>
            Editing and withdrawal are locked because the cycle deadline has passed or verification has started.
          </div>
        )}

        {eligibilityErrors.length > 0 && (
          <div style={{ padding: '0.85rem', marginBottom: '1rem', borderRadius: 'var(--radius-md)', background: 'var(--diu-danger-subtle)', border: '1px solid var(--diu-danger-border)', color: 'var(--diu-danger-text)', fontSize: '0.85rem' }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <AlertCircle size={15} /> Submission Blocked:
            </strong>
            <ul style={{ margin: '0.4rem 0 0 1.25rem' }}>
              {eligibilityErrors.map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          </div>
        )}

        {isDraftOrEditing ? (
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
              <div className="form-group">
                <label className="form-label">1st Choice Hall *</label>
                <select className="form-select" value={form.primaryHallId} onChange={(e) => setForm({ ...form, primaryHallId: e.target.value })}>
                  {eligibleHalls.map((h) => (
                    <option key={h.id} value={h.id}>{h.name} ({h.availableCount} beds)</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">2nd Choice Hall (Optional)</label>
                <select className="form-select" value={form.secondaryHallId} onChange={(e) => setForm({ ...form, secondaryHallId: e.target.value })}>
                  <option value="">None</option>
                  {eligibleHalls.map((h) => (
                    <option key={h.id} value={h.id}>{h.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Room Type Preference *</label>
                <select className="form-select" value={form.roomType} onChange={(e) => setForm({ ...form, roomType: e.target.value })}>
                  <option value="quad">4-Bed Shared (Quad)</option>
                  <option value="triple">3-Bed Shared (Triple)</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Special Category Claim</label>
                <select className="form-select" value={form.specialCategory} onChange={(e) => setForm({ ...form, specialCategory: e.target.value })}>
                  <option value="none">None (Standard Merit)</option>
                  <option value="financial_hardship">Financial Hardship</option>
                  <option value="freedom_fighter">Freedom Fighter Quota</option>
                  <option value="disability">Medical / Disability</option>
                  <option value="ethnic_minority">Ethnic Minority</option>
                </select>
              </div>
            </div>

            {form.specialCategory !== 'none' && (
              <div className="form-group">
                <label className="form-label">Special Category Justification / Notes</label>
                <textarea
                  className="form-control"
                  rows={2}
                  value={form.specialCategoryNotes}
                  onChange={(e) => setForm({ ...form, specialCategoryNotes: e.target.value })}
                  placeholder="Provide brief justification for your special category claim..."
                />
              </div>
            )}

            <div style={{ padding: '1rem', borderRadius: 'var(--radius-md)', background: 'var(--diu-surface-hover)', border: '1px solid var(--diu-border)', display: 'grid', gap: '0.85rem' }}>
              <div>
                <div style={{ fontWeight: 700, color: 'var(--diu-navy)', fontSize: '0.9rem' }}>
                  Merit Marking Criteria &amp; Co-Curricular Activities
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--diu-text-secondary)', marginTop: '0.2rem' }}>
                  Your application is scored using CGPA ({workingApp.cgpa ?? 'from profile'}), Home Distance ({workingApp.distanceKm != null ? `${workingApp.distanceKm} km` : 'from profile'}), Financial Need, Special Category, and optional Co-Curricular Leadership.
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
                <div className="form-group">
                  <label className="form-label">Co-Curricular &amp; Leadership (Optional)</label>
                  <select
                    className="form-select"
                    value={form.coCurricularLevel}
                    onChange={(e) => setForm({ ...form, coCurricularLevel: e.target.value })}
                  >
                    <option value="none">None / Not Applicable</option>
                    <option value="club_member">Active DIU Club / Volunteer Member</option>
                    <option value="club_executive">Club Executive / Committee Lead</option>
                    <option value="university_team">University Sports / Cultural / Tech Team</option>
                    <option value="national_award">National / International Competition Award</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Co-Curricular Details / Achievements (Optional)</label>
                  <input
                    type="text"
                    className="form-control"
                    value={form.coCurricularDetails}
                    onChange={(e) => setForm({ ...form, coCurricularDetails: e.target.value })}
                    placeholder="e.g. CPC Executive, ICPC Regionalist, DIU Football Team..."
                  />
                </div>
              </div>
            </div>

            {/* Cycle-Defined Mandatory Documents */}
            {requiredDocs.length > 0 && (
              <div style={{ borderTop: '1px solid var(--diu-border)', paddingTop: '1rem' }}>
                <div style={{ fontWeight: 700, color: 'var(--diu-navy)', marginBottom: '0.6rem', fontSize: '0.9rem' }}>
                  Cycle Mandatory Documents (PDF, JPG, PNG · Max 3 MB)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem' }}>
                  {requiredDocs.map((docType) => {
                    const uploaded = docByType[docType];
                    return (
                      <div key={docType} style={{ padding: '0.75rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--diu-border)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontWeight: 600, fontSize: '0.82rem' }}>{DOC_LABELS[docType] || docType} *</span>
                          <Badge variant={uploaded ? 'success' : 'warning'}>
                            {uploaded ? 'Uploaded' : 'Missing'}
                          </Badge>
                        </div>
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          <label className="btn btn-outline btn-sm" style={{ flex: 1, cursor: 'pointer', textAlign: 'center' }}>
                            <Upload size={12} /> {uploaded ? 'Replace' : 'Upload'}
                            <input
                              type="file"
                              accept="application/pdf,image/jpeg,image/png"
                              style={{ display: 'none' }}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                handleUploadDoc(docType, f);
                              }}
                            />
                          </label>
                          {uploaded && workingApp.status === 'draft' && (
                            <Button type="button" variant="ghost" size="sm" icon={Trash2} onClick={() => handleRemoveDoc(uploaded.id)} />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <Button type="button" variant="outline" icon={Save} onClick={handleSaveDraftOrEdit} disabled={saving}>
                {saving ? 'Saving...' : workingApp.status === 'draft' ? 'Save Draft' : 'Save Changes'}
              </Button>
              {workingApp.status === 'draft' && (
                <Button
                  type="button"
                  variant="primary"
                  icon={Send}
                  onClick={handleSubmit}
                  disabled={submitting || !profileCompleteness.isComplete}
                >
                  {submitting ? 'Submitting...' : 'Submit Final Application'}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem', fontSize: '0.875rem' }}>
            <div><strong>Student:</strong> {workingApp.studentName} ({workingApp.studentId})</div>
            <div><strong>Department:</strong> {workingApp.deptShort} (CGPA: {workingApp.cgpa})</div>
            <div><strong>Preferred Hall:</strong> {workingApp.hallPreferences?.map((p) => p.hallName).join(' → ') || '-'}</div>
            <div><strong>Room Type:</strong> {workingApp.roomType}</div>
            <div><strong>Special Category:</strong> {workingApp.specialCategory || 'none'}</div>
            <div>
              <strong>Co-Curricular (Optional):</strong>{' '}
              {workingApp.coCurricularLevel && workingApp.coCurricularLevel !== 'none'
                ? `${workingApp.coCurricularLevel.replace(/_/g, ' ')}${workingApp.coCurricularDetails ? ` — ${workingApp.coCurricularDetails}` : ''}`
                : 'None specified'}
            </div>
            <div>
              <strong>Profile Status:</strong>{' '}
              <span style={{ color: 'var(--diu-success)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                <CheckCircle2 size={14} /> Verified Complete
              </span>
            </div>
          </div>
        )}
      </Card>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem' }}>
        <Card title="Application Status History">
          <ApplicationTimeline currentStatus={workingApp.status} timeline={workingApp.timeline} />
        </Card>
        <MeritScoreBreakdown meritScore={workingApp.meritScore} />
      </div>

      <Modal
        isOpen={withdrawModalOpen}
        onClose={() => setWithdrawModalOpen(false)}
        title="Confirm Application Withdrawal"
        size="sm"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <p style={{ fontSize: '0.875rem', color: 'var(--diu-text-secondary)' }}>
            Are you sure you want to withdraw application <strong>{workingApp.appNumber}</strong>?
          </p>
          <input
            type="text"
            className="form-control"
            placeholder="Optional withdrawal reason..."
            value={withdrawReason}
            onChange={(e) => setWithdrawReason(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <Button variant="outline" size="sm" onClick={() => setWithdrawModalOpen(false)}>Cancel</Button>
            <Button variant="danger" size="sm" onClick={handleConfirmWithdraw}>Confirm Withdraw</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

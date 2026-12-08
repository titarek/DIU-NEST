import React from 'react';
import {
  FileText,
  CreditCard,
  User,
  CheckCircle2,
  XCircle,
  Printer,
  Home,
  Award,
  Bell,
  ArrowRight,
  Wrench
} from 'lucide-react';
import StatCard from '../../../components/common/StatCard';
import Card from '../../../components/common/Card';
import Button from '../../../components/common/Button';
import ApplicationTimeline from '../../../components/specific/ApplicationTimeline';

export default function StudentOverviewPage({
  currentUser,
  activeApp,
  totalPaid,
  trimesterSummary,
  studentPayments,
  profileCompleteness,
  correctionData,
  studentNotifications,
  showDeclineBox,
  setShowDeclineBox,
  declineReason,
  setDeclineReason,
  handleAcceptOffer,
  handleDeclineOffer,
  handlePayNow,
  handleResubmitDoc,
  onOpenSlip,
  onNavigateTab
}) {
  const formatStatusLabel = (status) => {
    const map = {
      draft: 'Draft',
      submitted: 'Submitted',
      under_verification: 'Under Review',
      needs_correction: 'Needs Fix',
      verified: 'Verified',
      shortlisted_merit: 'Shortlisted',
      waitlisted: 'Waitlisted',
      seat_offered: 'Seat Offered',
      seat_accepted_payment: 'Payment Due',
      allocated: 'Allocated',
      allocated_checked_in: 'Checked In',
      rejected: 'Rejected',
      declined: 'Declined',
      withdrawn: 'Withdrawn'
    };
    return map[status] || status || 'Not Applied';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(235px, 1fr))', gap: '1.25rem' }}>
        <StatCard
          title="Application Status"
          value={activeApp ? formatStatusLabel(activeApp.status) : 'Not Applied'}
          subtitle={activeApp ? activeApp.appNumber : 'Spring 2027 Cycle Open'}
          icon={FileText}
          color="primary"
        />
        <StatCard
          title="Merit Score"
          value={activeApp?.meritScore ? `${activeApp.meritScore.totalScore}/100` : 'Pending'}
          subtitle={activeApp?.meritScore ? `Rank #${activeApp.meritScore.rank}` : 'Computed after verification'}
          icon={Award}
          color="navy"
        />
        <StatCard
          title="Assigned Hall / Room"
          value={currentUser?.activeAllocation ? `Rm ${currentUser.activeAllocation.roomNumber}` : (activeApp?.seatOffer ? `Rm ${activeApp.seatOffer.roomNumber}` : 'None')}
          subtitle={currentUser?.activeAllocation?.hallName || activeApp?.seatOffer?.hallName || 'No active allocation'}
          icon={Home}
          color="success"
        />
        <StatCard
          title="Trimester Payment"
          value={
            trimesterSummary?.status === 'active'
              ? 'Paid (Active)'
              : trimesterSummary?.status === 'expiring_soon'
                ? 'Expiring Soon'
                : trimesterSummary?.status === 'expired'
                  ? 'Expired'
                  : 'Unpaid'
          }
          subtitle={
            trimesterSummary?.seatValidUntil
              ? `Valid until ${trimesterSummary.seatValidUntil} · Paid BDT ${totalPaid.toLocaleString()} (${studentPayments.length} tx)`
              : `Due: ${trimesterSummary?.nextPaymentDueDate || 'Before Trimester'} (BDT ${(trimesterSummary?.feeAmount || 18000).toLocaleString()})`
          }
          icon={CreditCard}
          color={trimesterSummary?.status === 'active' ? 'success' : trimesterSummary?.status === 'expired' ? 'danger' : 'warning'}
        />
        <StatCard
          title="Profile Completeness"
          value={`${profileCompleteness.percentage}%`}
          subtitle={profileCompleteness.isComplete ? 'Ready to apply' : `${profileCompleteness.missingFields.length} item(s) missing`}
          icon={User}
          color={profileCompleteness.isComplete ? 'success' : 'warning'}
        />
      </div>

      {correctionData?.application && (
        <Card title={`Action Required: Document Correction (${correctionData.application.appNumber})`}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ fontSize: '0.85rem', color: correctionData.application.isExpired ? 'var(--diu-danger-text)' : 'var(--diu-warning-text)' }}>
              {correctionData.application.isExpired
                ? 'Resubmission deadline has expired. Please contact the Hall Verification Office.'
                : `Resubmission Deadline: ${new Date(correctionData.application.resubmissionDeadline).toLocaleString()}`}
            </div>
            {correctionData.documents
              .filter((d) => d.verificationStatus === 'needs_correction')
              .map((d) => (
                <div
                  key={d.id}
                  style={{
                    padding: '0.75rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--diu-warning-border)',
                    background: 'var(--diu-warning-subtle)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.75rem'
                  }}
                >
                  <div style={{ fontSize: '0.85rem' }}>
                    <strong>{d.docType} (v{d.version})</strong>
                    <div style={{ color: 'var(--diu-text-secondary)' }}>Verifier Remarks: {d.remarks}</div>
                  </div>
                  <label className="btn btn-primary btn-sm" style={{ cursor: correctionData.application.isExpired ? 'not-allowed' : 'pointer', opacity: correctionData.application.isExpired ? 0.5 : 1 }}>
                    Resubmit {d.docType}
                    <input
                      type="file"
                      accept="application/pdf,image/jpeg,image/png,image/webp"
                      style={{ display: 'none' }}
                      disabled={correctionData.application.isExpired}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        handleResubmitDoc(correctionData.application.id, d.id, f);
                      }}
                    />
                  </label>
                </div>
              ))}
            {correctionData.documents.filter((d) => d.verificationStatus === 'needs_correction').length === 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--diu-text-secondary)' }}>
                  Your application requires corrections. Open My Seat Application to update or re-upload documents.
                </span>
                <Button variant="primary" size="sm" onClick={() => onNavigateTab('application')}>
                  Go to Application
                </Button>
              </div>
            )}
          </div>
        </Card>
      )}

      {studentNotifications.length > 0 && (
        <Card title="Recent Notifications">
          <div style={{ display: 'grid', gap: '0.65rem' }}>
            {studentNotifications.slice(0, 5).map((n) => (
              <div key={n.id} style={{ padding: '0.75rem 0.9rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--diu-border)', background: 'var(--diu-surface-hover)', display: 'flex', alignItems: 'flex-start', gap: '0.75rem', fontSize: '0.84rem' }}>
                <div style={{ width: 28, height: 28, borderRadius: '8px', background: 'var(--diu-primary-subtle)', color: 'var(--diu-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: '1px' }}>
                  <Bell size={14} />
                </div>
                <div>
                  <strong style={{ color: '#0F172A' }}>{n.title}</strong>
                  <div style={{ color: 'var(--diu-text-secondary)', marginTop: '0.15rem', lineHeight: 1.5 }}>{n.body}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {(activeApp?.status === 'seat_offered' || activeApp?.status === 'Seat Offered') && activeApp.seatOffer && (
        <Card title="Action Required: Provisional Seat Offer">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <div style={{ fontWeight: 700, color: 'var(--diu-navy)', fontSize: '1.05rem' }}>
                {activeApp.seatOffer.hallName} — Room {activeApp.seatOffer.roomNumber} (Seat {activeApp.seatOffer.seatNo || activeApp.seatOffer.seatNumber})
              </div>
              <p style={{ fontSize: '0.875rem', color: 'var(--diu-text-secondary)', marginTop: '0.25rem' }}>
                {activeApp.roomType || activeApp.seatOffer.roomType} · Expires: {activeApp.seatOffer.expiresAt ? new Date(activeApp.seatOffer.expiresAt).toLocaleString() : activeApp.seatOffer.expiryDate}
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <Button variant="primary" size="sm" icon={CheckCircle2} onClick={handleAcceptOffer}>
                Accept Seat Offer
              </Button>
              <Button variant="outline" size="sm" icon={XCircle} onClick={() => setShowDeclineBox(!showDeclineBox)}>
                Decline
              </Button>
            </div>
          </div>
          {showDeclineBox && (
            <div style={{ marginTop: '1rem', display: 'flex', gap: '0.5rem' }}>
              <input
                type="text"
                className="form-control"
                placeholder="Reason for declining (optional)"
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
              />
              <Button variant="danger" size="sm" onClick={handleDeclineOffer}>Confirm Decline</Button>
            </div>
          )}
        </Card>
      )}

      {(activeApp?.status === 'seat_accepted_payment' || activeApp?.status === 'Accepted') && activeApp?.seatOffer?.status !== 'allocated' && (
        <Card title="Next Step: Complete Seat Confirmation Payment">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <p style={{ fontSize: '0.9rem', color: 'var(--diu-text-secondary)' }}>
              Your seat offer is accepted. Pay BDT {(activeApp.seatOffer?.totalInitialPayable || 3000).toLocaleString()} confirmation fee to finalize your room allocation.
            </p>
            <Button variant="primary" size="sm" icon={CreditCard} onClick={() => handlePayNow('bKash Gateway')}>
              Pay Now (bKash)
            </Button>
          </div>
        </Card>
      )}

      {activeApp ? (
        <Card
          title={`Application Progress — ${activeApp.appNumber}`}
          headerActions={
            <Button variant="outline" size="sm" icon={Printer} onClick={onOpenSlip}>
              Acknowledgement Slip
            </Button>
          }
        >
          <ApplicationTimeline currentStatus={activeApp.status} timeline={activeApp.timeline} />
        </Card>
      ) : (
        <Card title="Start Your Hall Seat Application">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
            <p style={{ color: 'var(--diu-text-secondary)', margin: 0 }}>
              You have not submitted an application for the active cycle yet.
            </p>
            <Button variant="primary" icon={ArrowRight} iconPosition="right" onClick={() => onNavigateTab('application')}>
              Apply for Residential Seat
            </Button>
          </div>
        </Card>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
        <Card title="Residency & Seat Details">
          {currentUser?.activeAllocation || activeApp?.seatOffer ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.86rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.5rem', borderBottom: '1px solid var(--diu-border)' }}>
                <span style={{ color: 'var(--diu-text-muted)' }}>Hall</span>
                <strong style={{ color: '#0F172A' }}>{currentUser?.activeAllocation?.hallName || activeApp?.seatOffer?.hallName}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.5rem', borderBottom: '1px solid var(--diu-border)' }}>
                <span style={{ color: 'var(--diu-text-muted)' }}>Room &amp; Seat</span>
                <strong style={{ color: '#0F172A' }}>
                  Room {currentUser?.activeAllocation?.roomNumber || activeApp?.seatOffer?.roomNumber} · Seat {currentUser?.activeAllocation?.seatNumber || activeApp?.seatOffer?.seatNo || activeApp?.seatOffer?.seatNumber}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--diu-text-muted)' }}>Status</span>
                <strong style={{ color: 'var(--diu-success)' }}>{activeApp ? formatStatusLabel(activeApp.status) : 'Allocated'}</strong>
              </div>
            </div>
          ) : (
            <p style={{ fontSize: '0.86rem', color: 'var(--diu-text-muted)', margin: 0 }}>
              No room or seat assigned yet. Once your application is approved and booked, your room and seat number will appear here.
            </p>
          )}
        </Card>

        <Card title="Quick Portal Shortcuts">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.65rem' }}>
            <Button variant="secondary" size="sm" icon={FileText} onClick={() => onNavigateTab('application')}>
              Application
            </Button>
            <Button variant="secondary" size="sm" icon={CreditCard} onClick={() => onNavigateTab('payments')}>
              Payments
            </Button>
            <Button variant="secondary" size="sm" icon={Wrench} onClick={() => onNavigateTab('requests')}>
              Support
            </Button>
            <Button variant="secondary" size="sm" icon={Bell} onClick={() => onNavigateTab('notices')}>
              Notices
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Key,
  Download,
  LogOut as CheckOutIcon,
  Sparkles,
  ShieldCheck,
  BedDouble,
  MoreHorizontal,
  SlidersHorizontal
} from 'lucide-react';
import Card from '../../../components/common/Card';
import Badge from '../../../components/common/Badge';
import Button from '../../../components/common/Button';
import VerificationQueuePanel from '../../../components/specific/VerificationQueuePanel';

const APP_STATUS_LABELS = {
  draft: 'Draft',
  submitted: 'Submitted',
  under_verification: 'Under Review',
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

export default function AdminApplicationsPage({
  halls,
  filteredApps,
  searchQuery,
  setSearchQuery,
  downloadCsv,
  handleVerify,
  handleCheckIn,
  handleCheckOut,
  autoBookOnApproval = false,
  onToggleAutoBook,
  onAutoBookApproved,
  onOfferSeat,
  onOpenRankModal
}) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [openMenuId, setOpenMenuId] = useState(null);
  const menuContainerRef = useRef(null);

  useEffect(() => {
    const handleDocClick = (e) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target)) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleDocClick);
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, []);

  const awaitingSeatCount = filteredApps.filter(
    (a) => ['verified', 'scored_ranked', 'shortlisted'].includes(a.status) && !a.seatOffer
  ).length;

  const displayedApps = filteredApps.filter((a) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'pending') return ['submitted', 'under_verification', 'correction_required'].includes(a.status);
    if (statusFilter === 'approved') return ['verified', 'scored_ranked', 'shortlisted'].includes(a.status);
    if (statusFilter === 'offered') return ['seat_offered', 'seat_accepted_payment', 'allocated'].includes(a.status);
    if (statusFilter === 'checked_in') return ['allocated_checked_in', 'Checked-in'].includes(a.status);
    return true;
  });

  const formatStatus = (status) => APP_STATUS_LABELS[status] || status;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <Card
        title="Warden Seat Auto-Booking & Allocation Guard"
        headerActions={
          <Badge variant={autoBookOnApproval ? 'success' : 'neutral'}>
            {autoBookOnApproval ? 'Auto-Booking Enabled' : 'Manual Offer Mode'}
          </Badge>
        }
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1.25rem' }}>
          <div style={{ flex: '1 1 320px', minWidth: 0 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.65rem', cursor: 'pointer', fontWeight: 700, color: '#0F172A', fontSize: '0.95rem' }}>
              <input
                type="checkbox"
                checked={autoBookOnApproval}
                onChange={(e) => onToggleAutoBook && onToggleAutoBook(e.target.checked)}
                style={{ width: 18, height: 18, accentColor: 'var(--diu-primary)', cursor: 'pointer' }}
              />
              <span>Automatically book an exclusive seat when an application is approved</span>
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginTop: '0.45rem', fontSize: '0.82rem', color: 'var(--diu-text-secondary)' }}>
              <ShieldCheck size={15} color="#059669" style={{ flexShrink: 0 }} />
              <span>
                Single-seat lock enforced: PostgreSQL row locking (<code>FOR UPDATE SKIP LOCKED</code>) and unique seat indexes prevent any seat from being assigned to more than one student.
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div style={{ padding: '0.5rem 0.85rem', borderRadius: 'var(--radius-md)', background: 'var(--diu-surface-alt)', border: '1px solid var(--diu-border)', fontSize: '0.8rem' }}>
              Awaiting Seat: <strong style={{ color: '#0F172A', fontVariantNumeric: 'tabular-nums' }}>{awaitingSeatCount}</strong>
            </div>
            <Button
              variant="primary"
              size="sm"
              icon={Sparkles}
              disabled={awaitingSeatCount === 0}
              onClick={onAutoBookApproved}
            >
              Auto-Book Approved ({awaitingSeatCount})
            </Button>
          </div>
        </div>
      </Card>

      <VerificationQueuePanel halls={halls} />

      <Card
        title="All Applications Overview"
        headerActions={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              className="form-control"
              placeholder="Search name, ID, or app #..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ width: '220px' }}
            />
            <Button variant="outline" size="sm" icon={Download} onClick={() => downloadCsv('allocations')}>
              Export CSV
            </Button>
          </div>
        }
      >
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
          {[
            { key: 'all', label: `All (${filteredApps.length})` },
            { key: 'pending', label: 'Pending Review' },
            { key: 'approved', label: 'Approved / Verified' },
            { key: 'offered', label: 'Seat Booked / Offered' },
            { key: 'checked_in', label: 'Checked In' }
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`btn btn-sm ${statusFilter === tab.key ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setStatusFilter(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Applicant</th>
                <th>App #</th>
                <th>CGPA / Score</th>
                <th>Status</th>
                <th>Booked Seat</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {displayedApps.map((app) => (
                <tr key={app.id}>
                  <td>
                    <div style={{ fontWeight: 600, color: 'var(--diu-navy)' }}>{app.studentName}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)' }}>{app.studentId} · {app.deptShort}</div>
                  </td>
                  <td style={{ fontVariantNumeric: 'tabular-nums' }}>{app.appNumber}</td>
                  <td style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {app.cgpa} · {app.meritScore ? `${app.meritScore.totalScore} pts${app.meritScore.rank ? ` (#${app.meritScore.rank})` : ''}` : `${app.distanceKm ?? '-'} km`}
                  </td>
                  <td>
                    <Badge variant={
                      ['allocated', 'allocated_checked_in', 'verified', 'Checked-in', 'Verified'].includes(app.status)
                        ? 'success'
                        : ['rejected_ineligible', 'Rejected', 'offer_expired_declined'].includes(app.status)
                          ? 'danger'
                          : 'info'
                    }>
                      {formatStatus(app.status)}
                    </Badge>
                  </td>
                  <td>
                    {app.seatOffer ? (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem', fontWeight: 600, color: '#059669' }}>
                        <BedDouble size={14} />
                        <span>{app.seatOffer.hallName} · Rm {app.seatOffer.roomNumber} ({app.seatOffer.seatNo || app.seatOffer.seatNumber})</span>
                      </div>
                    ) : (
                      <span style={{ fontSize: '0.78rem', color: 'var(--diu-text-muted)' }}>Unassigned</span>
                    )}
                  </td>
                  <td>
                    <div
                      ref={openMenuId === app.id ? menuContainerRef : null}
                      style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', whiteSpace: 'nowrap' }}
                    >
                      {(app.status === 'Allocated' || app.status === 'seat_accepted_payment') ? (
                        <Button variant="primary" size="sm" icon={Key} onClick={() => handleCheckIn(app)}>
                          Check-In
                        </Button>
                      ) : (app.status === 'Checked-in' || app.status === 'allocated_checked_in') ? (
                        <Button variant="outline" size="sm" icon={CheckOutIcon} onClick={() => handleCheckOut(app)}>
                          Check-Out
                        </Button>
                      ) : ['submitted', 'under_verification', 'correction_required', 'verified', 'scored_ranked', 'shortlisted', 'waitlisted', 'Pending', 'Under Verification', 'Verified'].includes(app.status) && !app.seatOffer ? (
                        <Button variant="primary" size="sm" icon={BedDouble} onClick={() => onOfferSeat(app)}>
                          Approve Seat
                        </Button>
                      ) : (
                        <Button variant="primary" size="sm" icon={CheckCircle2} onClick={() => handleVerify(app.id, 'verify')}>
                          {autoBookOnApproval ? 'Approve & Book' : 'Verify'}
                        </Button>
                      )}

                      <button
                        type="button"
                        aria-label="More actions"
                        onClick={() => setOpenMenuId((prev) => (prev === app.id ? null : app.id))}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: '32px',
                          height: '32px',
                          borderRadius: 'var(--radius-md)',
                          border: '1px solid var(--diu-border)',
                          background: openMenuId === app.id ? '#F1F5F9' : '#FFFFFF',
                          color: 'var(--diu-navy)',
                          cursor: 'pointer'
                        }}
                      >
                        <MoreHorizontal size={16} />
                      </button>

                      {openMenuId === app.id && (
                        <div
                          style={{
                            position: 'absolute',
                            top: 'calc(100% + 6px)',
                            right: 0,
                            zIndex: 40,
                            minWidth: '185px',
                            background: '#FFFFFF',
                            border: '1px solid var(--diu-border)',
                            borderRadius: '10px',
                            boxShadow: '0 10px 25px rgba(15, 23, 42, 0.12)',
                            padding: '0.35rem',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '2px'
                          }}
                        >
                          {!['verified', 'Verified', 'allocated_checked_in', 'Checked-in'].includes(app.status) && (
                            <button
                              type="button"
                              onClick={() => { setOpenMenuId(null); handleVerify(app.id, 'verify'); }}
                              style={{
                                display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%',
                                padding: '0.45rem 0.65rem', border: 'none', background: 'transparent',
                                borderRadius: '6px', fontSize: '0.8rem', fontWeight: 500,
                                color: 'var(--diu-navy)', cursor: 'pointer', textAlign: 'left'
                              }}
                            >
                              <CheckCircle2 size={14} color="#059669" />
                              {autoBookOnApproval ? 'Verify & Auto-Book' : 'Verify Only'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => { setOpenMenuId(null); handleVerify(app.id, 'correction'); }}
                            style={{
                              display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%',
                              padding: '0.45rem 0.65rem', border: 'none', background: 'transparent',
                              borderRadius: '6px', fontSize: '0.8rem', fontWeight: 500,
                              color: 'var(--diu-navy)', cursor: 'pointer', textAlign: 'left'
                            }}
                          >
                            <AlertTriangle size={14} color="#D97706" />
                            Request Correction
                          </button>
                          <button
                            type="button"
                            onClick={() => { setOpenMenuId(null); onOpenRankModal(app); }}
                            style={{
                              display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%',
                              padding: '0.45rem 0.65rem', border: 'none', background: 'transparent',
                              borderRadius: '6px', fontSize: '0.8rem', fontWeight: 500,
                              color: 'var(--diu-navy)', cursor: 'pointer', textAlign: 'left'
                            }}
                          >
                            <SlidersHorizontal size={14} color="#2563EB" />
                            Adjust Rank
                          </button>
                          <div style={{ height: '1px', background: 'var(--diu-border)', margin: '0.2rem 0' }} />
                          <button
                            type="button"
                            onClick={() => { setOpenMenuId(null); handleVerify(app.id, 'reject'); }}
                            style={{
                              display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%',
                              padding: '0.45rem 0.65rem', border: 'none', background: 'transparent',
                              borderRadius: '6px', fontSize: '0.8rem', fontWeight: 600,
                              color: '#DC2626', cursor: 'pointer', textAlign: 'left'
                            }}
                          >
                            <XCircle size={14} color="#DC2626" />
                            Reject Application
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

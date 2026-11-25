import React from 'react';
import {
  Check,
  Clock,
  AlertTriangle,
  FileCheck,
  UserCheck,
  Award,
  CheckCircle,
  Home,
  Key,
  XCircle,
  FileText
} from 'lucide-react';
import Badge from '../common/Badge';

const STATUS_LABELS = {
  draft: 'Draft',
  submitted: 'Submitted',
  under_verification: 'Under Verification',
  needs_correction: 'Correction Required',
  verified: 'Verified',
  scored: 'Scored & Ranked',
  shortlisted_merit: 'Shortlisted',
  waitlisted: 'Waitlisted',
  seat_offered: 'Seat Offered',
  seat_accepted_payment: 'Accepted',
  allocated: 'Allocated',
  allocated_checked_in: 'Checked-in',
  rejected: 'Rejected',
  declined: 'Declined',
  withdrawn: 'Withdrawn'
};

export default function ApplicationTimeline({ timeline = [], currentStatus = '' }) {
  const formatStatus = (status) => STATUS_LABELS[status] || status || 'Submitted';

  const getIconForStatus = (status) => {
    const label = formatStatus(status);
    switch (label) {
      case 'Draft': return FileText;
      case 'Submitted': return Check;
      case 'Under Verification': return Clock;
      case 'Correction Required': return AlertTriangle;
      case 'Verified': return FileCheck;
      case 'Scored & Ranked': return Award;
      case 'Shortlisted': return UserCheck;
      case 'Seat Offered': return Home;
      case 'Accepted': return CheckCircle;
      case 'Allocated': return CheckCircle;
      case 'Checked-in': return Key;
      case 'Rejected':
      case 'Declined': return XCircle;
      default: return Check;
    }
  };

  const items = timeline.length > 0
    ? timeline
    : [{
        status: formatStatus(currentStatus),
        timestamp: 'Current Stage',
        actor: 'DIU Nest System',
        remarks: 'Your application is active in this stage.'
      }];

  return (
    <div className="tracking-timeline">
      {items.map((item, idx) => {
        const displayStatus = formatStatus(item.status);
        const Icon = getIconForStatus(displayStatus);
        const isLatest = idx === items.length - 1;
        const isWarn = displayStatus === 'Correction Required' || displayStatus === 'Rejected';

        return (
          <div
            key={idx}
            className={`timeline-item ${isLatest ? (isWarn ? 'warn' : 'active') : 'completed'}`}
          >
            <div className="timeline-node">
              <Icon size={17} />
            </div>
            <div className="timeline-card">
              <div className="timeline-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                  <span className="timeline-title">{displayStatus}</span>
                  {isLatest && <Badge variant="info">Current State</Badge>}
                </div>
                <span className="timeline-date">{item.timestamp}</span>
              </div>
              <p className="timeline-desc">
                Action by: <strong>{item.actor}</strong>
              </p>
              {item.remarks && (
                <div className="timeline-remarks">
                  <strong>Remarks:</strong> {item.remarks}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}


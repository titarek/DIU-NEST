import React from 'react';
import { FileCheck, Building2, CreditCard, ShieldAlert, Download } from 'lucide-react';
import StatCard from '../../../components/common/StatCard';
import Card from '../../../components/common/Card';
import Button from '../../../components/common/Button';

export default function AdminOverviewPage({
  applications,
  pendingAppsCount,
  halls,
  payments,
  paymentSummary,
  totalRevenue,
  auditLogs,
  downloadCsv
}) {
  const totalSeats = halls.reduce((s, h) => s + (h.totalCapacity || 0), 0);
  const availableSeats = halls.reduce((s, h) => s + (h.availableCount || 0), 0);
  const totalApps = applications.length || 1;
  const stageCounts = [
    {
      label: 'Pending Review',
      count: applications.filter((a) => ['submitted', 'under_verification', 'Submitted', 'Under Verification'].includes(a.status)).length,
      color: 'var(--diu-warning)'
    },
    {
      label: 'Approved / Awaiting Seat',
      count: applications.filter((a) => ['verified', 'scored_ranked', 'shortlisted', 'Verified'].includes(a.status)).length,
      color: 'var(--diu-primary)'
    },
    {
      label: 'Seat Booked / Offered',
      count: applications.filter((a) => ['seat_offered', 'seat_accepted_payment', 'allocated', 'Allocated'].includes(a.status)).length,
      color: '#0D9488'
    },
    {
      label: 'Checked-In Residents',
      count: applications.filter((a) => ['allocated_checked_in', 'Checked-in'].includes(a.status)).length,
      color: 'var(--diu-success)'
    }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem' }}>
        <StatCard title="Applications" value={applications.length} subtitle={`${pendingAppsCount} awaiting review`} icon={FileCheck} color="primary" />
        <StatCard title="Hall Capacity" value={`${availableSeats}/${totalSeats}`} subtitle="Beds currently available" icon={Building2} color="success" />
        <StatCard title="Trimester Revenue" value={`BDT ${totalRevenue.toLocaleString()}`} subtitle={`${payments.length} transaction(s) · ${paymentSummary?.activePaidCount ?? 0} active paid · ${paymentSummary?.expiredCount ?? 0} expired`} icon={CreditCard} color="navy" />
        <StatCard title="Audit Events" value={auditLogs.length} subtitle="Immutable PostgreSQL trail" icon={ShieldAlert} color="warning" />
      </div>

      <Card title="Allocation Pipeline Breakdown">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
          {stageCounts.map((st) => {
            const pct = Math.round((st.count / totalApps) * 100);
            return (
              <div key={st.label} style={{ padding: '1rem', borderRadius: 'var(--radius-md)', background: 'var(--diu-surface-hover)', border: '1px solid var(--diu-border)' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--diu-text-muted)' }}>{st.label}</div>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', margin: '0.35rem 0 0.65rem' }}>
                  <strong style={{ fontSize: '1.5rem', color: '#0F172A', fontVariantNumeric: 'tabular-nums' }}>{st.count}</strong>
                  <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--diu-text-muted)', fontVariantNumeric: 'tabular-nums' }}>{pct}%</span>
                </div>
                <div style={{ height: 5, borderRadius: 9999, background: 'var(--diu-border)', overflow: 'hidden' }}>
                  <div style={{ width: `${pct}%`, height: '100%', background: st.color, borderRadius: 9999 }} />
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <Card
        title="Hall Occupancy & Quick CSV Reports"
        headerActions={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <Button variant="outline" size="sm" icon={Download} onClick={() => downloadCsv('merit-list')}>Merit List CSV</Button>
            <Button variant="outline" size="sm" icon={Download} onClick={() => downloadCsv('payments')}>Payments CSV</Button>
            <Button variant="outline" size="sm" icon={Download} onClick={() => downloadCsv('vacancy')}>Vacancy CSV</Button>
          </div>
        }
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
          {halls.map((h) => {
            const cap = h.totalCapacity || (h.allocatedCount + h.availableCount) || 1;
            const pct = Math.min(100, Math.round(((h.allocatedCount || 0) / cap) * 100));
            return (
              <div key={h.id} className="card-hover" style={{ padding: '1.15rem', borderRadius: 'var(--radius-lg)', border: '1px solid var(--diu-border)', background: '#FFFFFF' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.35rem' }}>
                  <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '0.95rem', lineHeight: 1.3 }}>{h.name}</div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--diu-primary)', background: 'var(--diu-primary-subtle)', padding: '0.15rem 0.5rem', borderRadius: '9999px', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                    {pct}%
                  </span>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--diu-text-muted)', marginBottom: '0.85rem' }}>
                  {h.type} · {h.campus}
                </div>
                <div style={{ height: 6, borderRadius: 9999, background: 'var(--diu-surface-alt)', overflow: 'hidden', marginBottom: '0.85rem' }}>
                  <div style={{ width: `${pct}%`, height: '100%', borderRadius: 9999, background: pct > 90 ? 'var(--diu-warning)' : 'var(--diu-primary)', transition: 'width 300ms ease' }} />
                </div>
                <div style={{ fontSize: '0.82rem', display: 'flex', justifyContent: 'space-between', color: 'var(--diu-text-secondary)' }}>
                  <span>Allocated: <strong style={{ color: '#0F172A', fontVariantNumeric: 'tabular-nums' }}>{h.allocatedCount}</strong></span>
                  <span>Available: <strong style={{ color: 'var(--diu-success)', fontVariantNumeric: 'tabular-nums' }}>{h.availableCount}</strong></span>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

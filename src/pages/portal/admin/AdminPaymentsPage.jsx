import { useMemo, useState } from 'react';
import { Download, CheckCircle2, AlertTriangle, Clock, Calendar } from 'lucide-react';
import Card from '../../../components/common/Card';
import Badge from '../../../components/common/Badge';
import Button from '../../../components/common/Button';
import StatCard from '../../../components/common/StatCard';

export default function AdminPaymentsPage({
  payments,
  paymentSummary,
  downloadCsv,
  handleVerifyOffline
}) {
  const [occupantTab, setOccupantTab] = useState('active');

  const computedSummary = useMemo(() => {
    if (paymentSummary) return paymentSummary;
    const paid = payments.filter((p) => p.status === 'Successful' || p.status === 'success');
    const byTrimester = new Map();
    for (const p of payments) {
      const key = p.trimesterName || 'Unassigned';
      if (!byTrimester.has(key)) {
        byTrimester.set(key, { trimesterName: key, totalTransactions: 0, successfulCount: 0, totalCollected: 0 });
      }
      const row = byTrimester.get(key);
      row.totalTransactions += 1;
      if (p.status === 'Successful' || p.status === 'success') {
        row.successfulCount += 1;
        row.totalCollected += Number(p.amount || 0);
      }
    }
    return {
      activePaidCount: paid.filter((p) => p.occupancyStatus === 'active' || p.occupancyStatus === 'expiring_soon' || p.isPeriodActive).length,
      expiredCount: paid.filter((p) => p.occupancyStatus === 'expired').length,
      upcomingExpirationsCount: paid.filter((p) => p.occupancyStatus === 'expiring_soon').length,
      activePaidStudents: paid.filter((p) => p.isPeriodActive),
      expiredStudents: paid.filter((p) => p.occupancyStatus === 'expired'),
      upcomingExpirations: paid.filter((p) => p.occupancyStatus === 'expiring_soon'),
      trimesterReports: [...byTrimester.values()]
    };
  }, [paymentSummary, payments]);

  const occupantRows =
    occupantTab === 'expired'
      ? computedSummary.expiredStudents || []
      : occupantTab === 'expiring'
        ? computedSummary.upcomingExpirations || []
        : computedSummary.activePaidStudents || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem' }}>
        <StatCard
          title="Active Paid Students"
          value={computedSummary.activePaidCount ?? 0}
          subtitle="Valid 4-month trimester coverage"
          icon={CheckCircle2}
          color="success"
        />
        <StatCard
          title="Expired Students"
          value={computedSummary.expiredCount ?? 0}
          subtitle="Inactive until trimester renewal"
          icon={AlertTriangle}
          color="danger"
        />
        <StatCard
          title="Upcoming Expirations"
          value={computedSummary.upcomingExpirationsCount ?? 0}
          subtitle="Expiring within 14 days"
          icon={Clock}
          color="warning"
        />
        <StatCard
          title="Trimesters Tracked"
          value={(computedSummary.trimesterReports || []).length}
          subtitle="4-month billing periods"
          icon={Calendar}
          color="primary"
        />
      </div>

      <Card title="Trimester-Wise Payment Reports">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid var(--diu-border)', textAlign: 'left', color: 'var(--diu-text-muted)' }}>
                <th style={{ padding: '0.65rem' }}>Trimester</th>
                <th style={{ padding: '0.65rem' }}>Total Transactions</th>
                <th style={{ padding: '0.65rem' }}>Successful Payments</th>
                <th style={{ padding: '0.65rem' }}>Total Collected (BDT)</th>
              </tr>
            </thead>
            <tbody>
              {(computedSummary.trimesterReports || []).map((rep) => (
                <tr key={rep.trimesterName} style={{ borderBottom: '1px solid var(--diu-border)' }}>
                  <td style={{ padding: '0.65rem', fontWeight: 700 }}>{rep.trimesterName}</td>
                  <td style={{ padding: '0.65rem' }}>{rep.totalTransactions}</td>
                  <td style={{ padding: '0.65rem' }}>{rep.successfulCount}</td>
                  <td style={{ padding: '0.65rem', fontWeight: 700, color: 'var(--diu-primary)' }}>
                    BDT {Number(rep.totalCollected || 0).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card
        title="Occupant Trimester Validity Status"
        headerActions={
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <Button size="sm" variant={occupantTab === 'active' ? 'primary' : 'outline'} onClick={() => setOccupantTab('active')}>
              Active Paid ({computedSummary.activePaidCount ?? 0})
            </Button>
            <Button size="sm" variant={occupantTab === 'expiring' ? 'primary' : 'outline'} onClick={() => setOccupantTab('expiring')}>
              Upcoming Expirations ({computedSummary.upcomingExpirationsCount ?? 0})
            </Button>
            <Button size="sm" variant={occupantTab === 'expired' ? 'danger' : 'outline'} onClick={() => setOccupantTab('expired')}>
              Expired ({computedSummary.expiredCount ?? 0})
            </Button>
          </div>
        }
      >
        {occupantRows.length === 0 ? (
          <div style={{ color: 'var(--diu-text-muted)', fontSize: '0.85rem', padding: '0.5rem 0' }}>
            No students in this category.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--diu-border)', textAlign: 'left', color: 'var(--diu-text-muted)' }}>
                  <th style={{ padding: '0.65rem' }}>Student</th>
                  <th style={{ padding: '0.65rem' }}>Hall &amp; Seat</th>
                  <th style={{ padding: '0.65rem' }}>Trimester</th>
                  <th style={{ padding: '0.65rem' }}>Valid Until</th>
                  <th style={{ padding: '0.65rem' }}>Occupancy Status</th>
                </tr>
              </thead>
              <tbody>
                {occupantRows.map((o, idx) => (
                  <tr key={o.allocationId || o.id || idx} style={{ borderBottom: '1px solid var(--diu-border)' }}>
                    <td style={{ padding: '0.65rem', fontWeight: 600 }}>{o.studentName} ({o.studentId})</td>
                    <td style={{ padding: '0.65rem' }}>{o.hallName} {o.roomNo ? `· Rm ${o.roomNo} (${o.seatNo || ''})` : o.seatLabel || ''}</td>
                    <td style={{ padding: '0.65rem' }}>{o.trimesterName || '—'}</td>
                    <td style={{ padding: '0.65rem', fontWeight: 600 }}>{o.seatValidUntil || '—'}</td>
                    <td style={{ padding: '0.65rem' }}>
                      <Badge variant={o.occupancyStatus === 'expired' ? 'danger' : o.occupancyStatus === 'expiring_soon' ? 'warning' : 'success'}>
                        {o.occupancyStatus === 'expired' ? 'Expired (Inactive)' : o.occupancyStatus === 'expiring_soon' ? 'Expiring Soon' : 'Active Paid'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title="Trimester Fee Transactions & Revenue Ledger"
        headerActions={
          <Button variant="outline" size="sm" icon={Download} onClick={() => downloadCsv('payments')}>
            Export Ledger CSV
          </Button>
        }
      >
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid var(--diu-border)', textAlign: 'left', color: 'var(--diu-text-muted)' }}>
                <th style={{ padding: '0.75rem' }}>Student</th>
                <th style={{ padding: '0.75rem' }}>Hall &amp; Seat</th>
                <th style={{ padding: '0.75rem' }}>Trimester</th>
                <th style={{ padding: '0.75rem' }}>Transaction / Slip</th>
                <th style={{ padding: '0.75rem' }}>Amount</th>
                <th style={{ padding: '0.75rem' }}>Payment Date</th>
                <th style={{ padding: '0.75rem' }}>Expiry Date</th>
                <th style={{ padding: '0.75rem' }}>Status</th>
                <th style={{ padding: '0.75rem' }}>Verify</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} style={{ borderBottom: '1px solid var(--diu-border)' }}>
                  <td style={{ padding: '0.75rem', fontWeight: 500 }}>{p.studentName} ({p.studentId})</td>
                  <td style={{ padding: '0.75rem' }}>
                    <div>{p.hallName || 'DIU Hall'}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)' }}>{p.seatLabel || 'Pending Seat'}</div>
                  </td>
                  <td style={{ padding: '0.75rem', fontWeight: 600 }}>{p.trimesterName || '—'}</td>
                  <td style={{ padding: '0.75rem' }}>
                    <div>{p.trxId}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)' }}>{p.paymentMethod}</div>
                  </td>
                  <td style={{ padding: '0.75rem', fontWeight: 600 }}>BDT {Number(p.amount).toLocaleString()}</td>
                  <td style={{ padding: '0.75rem', fontSize: '0.8rem' }}>{p.paymentDate || '—'}</td>
                  <td style={{ padding: '0.75rem', fontWeight: 600 }}>{p.seatValidUntil || p.paymentPeriodEnd || '—'}</td>
                  <td style={{ padding: '0.75rem' }}>
                    <Badge variant={p.status === 'Successful' || p.status === 'success' ? 'success' : p.status === 'Rejected' || p.status === 'failed' ? 'danger' : 'warning'}>{p.status}</Badge>
                  </td>
                  <td style={{ padding: '0.75rem' }}>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      {(p.status === 'Pending Verification' || p.status === 'pending' || p.status === 'Pending' || p.status === 'Under Verification') && (
                        <>
                          <Button size="sm" variant="primary" onClick={() => handleVerifyOffline(p.id, true)}>Approve</Button>
                          <Button size="sm" variant="danger" onClick={() => handleVerifyOffline(p.id, false)}>Reject</Button>
                        </>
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

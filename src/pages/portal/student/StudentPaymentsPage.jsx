import { CreditCard, Printer, RefreshCw, Calendar, AlertTriangle, CheckCircle2 } from 'lucide-react';
import Card from '../../../components/common/Card';
import Badge from '../../../components/common/Badge';
import Button from '../../../components/common/Button';
import EmptyState from '../../../components/common/EmptyState';

export default function StudentPaymentsPage({
  studentPayments,
  offlineSlip,
  setOfflineSlip,
  handlePayNow,
  handleRenewTrimester,
  trimesterSummary,
  handleOfflinePaymentSubmit,
  onSelectReceipt
}) {
  const statusLabel = {
    active: 'Active (Paid for 4-Month Trimester)',
    expiring_soon: 'Expiring Soon — Renew Next Trimester',
    expired: 'Expired — Inactive Until Renewed',
    unpaid: 'Unpaid — Trimester Fee Required'
  }[trimesterSummary?.status || 'unpaid'];

  const statusVariant =
    trimesterSummary?.status === 'active'
      ? 'success'
      : trimesterSummary?.status === 'expired'
        ? 'danger'
        : 'warning';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <Card title="Current Trimester Seat Validity & Renewal (4-Month Cycle)">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '1rem',
            alignItems: 'center'
          }}
        >
          <div style={{ padding: '0.85rem', borderRadius: 'var(--radius-md)', background: 'var(--diu-surface-hover)', border: '1px solid var(--diu-border)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)', fontWeight: 600 }}>Current Trimester Status</div>
            <div style={{ marginTop: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              {trimesterSummary?.status === 'active' ? <CheckCircle2 size={16} color="var(--diu-success)" /> : <AlertTriangle size={16} color="var(--diu-warning)" />}
              <Badge variant={statusVariant}>{statusLabel}</Badge>
            </div>
          </div>
          <div style={{ padding: '0.85rem', borderRadius: 'var(--radius-md)', background: 'var(--diu-surface-hover)', border: '1px solid var(--diu-border)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)', fontWeight: 600 }}>Seat Valid Until</div>
            <div style={{ marginTop: '0.25rem', fontWeight: 700, fontSize: '1.05rem', color: 'var(--diu-navy)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Calendar size={15} />
              {trimesterSummary?.seatValidUntil || 'Not Yet Paid'}
            </div>
          </div>
          <div style={{ padding: '0.85rem', borderRadius: 'var(--radius-md)', background: 'var(--diu-surface-hover)', border: '1px solid var(--diu-border)' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)', fontWeight: 600 }}>Next Payment Due Date</div>
            <div style={{ marginTop: '0.25rem', fontWeight: 700, fontSize: '1.05rem', color: 'var(--diu-primary)' }}>
              {trimesterSummary?.nextPaymentDueDate || '—'} ({trimesterSummary?.nextTrimesterName || 'Next Trimester'})
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <Button
              variant="primary"
              size="sm"
              icon={RefreshCw}
              onClick={() => handleRenewTrimester('bKash Gateway')}
            >
              Renew {trimesterSummary?.nextTrimesterName || 'Next Trimester'} (BDT {(trimesterSummary?.feeAmount || 18000).toLocaleString()})
            </Button>
          </div>
        </div>
      </Card>

      <Card
        title="Trimester Fee Payments & Receipts"
        headerActions={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <Button variant="primary" size="sm" icon={CreditCard} onClick={() => handlePayNow('bKash Gateway')}>
              Pay Trimester Fee (bKash)
            </Button>
            <Button variant="outline" size="sm" onClick={() => handlePayNow('Nagad Online')}>
              Pay via Nagad
            </Button>
          </div>
        }
      >
        {studentPayments.length === 0 ? (
          <EmptyState title="No payments yet" description="Your full 4-month trimester fee transactions and official receipts will appear here." />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--diu-border)', textAlign: 'left', color: 'var(--diu-text-muted)' }}>
                  <th style={{ padding: '0.75rem' }}>Receipt / Trx ID</th>
                  <th style={{ padding: '0.75rem' }}>Hall &amp; Seat</th>
                  <th style={{ padding: '0.75rem' }}>Trimester</th>
                  <th style={{ padding: '0.75rem' }}>Amount</th>
                  <th style={{ padding: '0.75rem' }}>Payment Date</th>
                  <th style={{ padding: '0.75rem' }}>Valid Until</th>
                  <th style={{ padding: '0.75rem' }}>Status</th>
                  <th style={{ padding: '0.75rem' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {studentPayments.map((p) => (
                  <tr key={p.id} style={{ borderBottom: '1px solid var(--diu-border)' }}>
                    <td style={{ padding: '0.75rem' }}>
                      <div style={{ fontWeight: 600 }}>{p.receiptNumber}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)' }}>{p.trxId}</div>
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      <div style={{ fontWeight: 500 }}>{p.hallName || 'DIU Hall'}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)' }}>{p.seatLabel || 'Pending Seat'}</div>
                    </td>
                    <td style={{ padding: '0.75rem', fontWeight: 600 }}>{p.trimesterName || '—'}</td>
                    <td style={{ padding: '0.75rem', fontWeight: 600 }}>BDT {Number(p.amount).toLocaleString()}</td>
                    <td style={{ padding: '0.75rem', fontSize: '0.8rem' }}>{p.paymentDate || '—'}</td>
                    <td style={{ padding: '0.75rem', fontWeight: 600, color: p.isPeriodActive ? 'var(--diu-success-text)' : 'var(--diu-text-muted)' }}>
                      {p.seatValidUntil || p.paymentPeriodEnd || '—'}
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      <Badge variant={p.status === 'Successful' || p.status === 'success' ? 'success' : 'warning'}>{p.status}</Badge>
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      <Button variant="outline" size="sm" icon={Printer} onClick={() => onSelectReceipt(p)}>
                        Receipt
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Record Offline Bank Deposit Slip (Full Trimester Payment · FR-PAY-04)">
        <form onSubmit={handleOfflinePaymentSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem', alignItems: 'end' }}>
          <div className="form-group">
            <label className="form-label">Bank Name</label>
            <input type="text" className="form-control" value={offlineSlip.bankName} onChange={(e) => setOfflineSlip({ ...offlineSlip, bankName: e.target.value })} required />
          </div>
          <div className="form-group">
            <label className="form-label">Deposit Slip #</label>
            <input type="text" className="form-control" placeholder="e.g. DBBL-88412" value={offlineSlip.slipNumber} onChange={(e) => setOfflineSlip({ ...offlineSlip, slipNumber: e.target.value })} required />
          </div>
          <div className="form-group">
            <label className="form-label">Trimester Fee Amount (BDT)</label>
            <input type="number" min="16000" className="form-control" value={offlineSlip.amount} onChange={(e) => setOfflineSlip({ ...offlineSlip, amount: Number(e.target.value) })} required />
          </div>
          <Button type="submit" variant="outline">Submit Bank Slip</Button>
        </form>
      </Card>
    </div>
  );
}

import React from 'react';
import { CreditCard, Printer } from 'lucide-react';
import Card from '../../../components/common/Card';
import Badge from '../../../components/common/Badge';
import Button from '../../../components/common/Button';
import EmptyState from '../../../components/common/EmptyState';

export default function StudentPaymentsPage({
  studentPayments,
  offlineSlip,
  setOfflineSlip,
  handlePayNow,
  handleOfflinePaymentSubmit,
  onSelectReceipt
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <Card
        title="Fee Payments & Receipts"
        headerActions={
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <Button variant="primary" size="sm" icon={CreditCard} onClick={() => handlePayNow('bKash Gateway')}>
              Pay Seat Fee (bKash)
            </Button>
            <Button variant="outline" size="sm" onClick={() => handlePayNow('Nagad Online')}>
              Pay via Nagad
            </Button>
          </div>
        }
      >
        {studentPayments.length === 0 ? (
          <EmptyState title="No payments yet" description="Your hall fee transactions and official receipts will appear here." />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--diu-border)', textAlign: 'left', color: 'var(--diu-text-muted)' }}>
                  <th style={{ padding: '0.75rem' }}>Receipt / Trx ID</th>
                  <th style={{ padding: '0.75rem' }}>Purpose</th>
                  <th style={{ padding: '0.75rem' }}>Method</th>
                  <th style={{ padding: '0.75rem' }}>Amount</th>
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
                    <td style={{ padding: '0.75rem' }}>{p.purpose}</td>
                    <td style={{ padding: '0.75rem' }}>{p.paymentMethod}</td>
                    <td style={{ padding: '0.75rem', fontWeight: 600 }}>BDT {Number(p.amount).toLocaleString()}</td>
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

      <Card title="Record Offline Bank Deposit Slip (FR-PAY-04)">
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
            <label className="form-label">Amount (BDT)</label>
            <input type="number" className="form-control" value={offlineSlip.amount} onChange={(e) => setOfflineSlip({ ...offlineSlip, amount: Number(e.target.value) })} required />
          </div>
          <Button type="submit" variant="outline">Submit Bank Slip</Button>
        </form>
      </Card>
    </div>
  );
}

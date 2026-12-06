import React from 'react';
import { Download } from 'lucide-react';
import Card from '../../../components/common/Card';
import Badge from '../../../components/common/Badge';
import Button from '../../../components/common/Button';

export default function AdminPaymentsPage({
  payments,
  downloadCsv,
  handleVerifyOffline
}) {
  return (
    <Card
      title="Hall Fee Transactions & Revenue Ledger"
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
              <th style={{ padding: '0.75rem' }}>Transaction / Slip</th>
              <th style={{ padding: '0.75rem' }}>Method</th>
              <th style={{ padding: '0.75rem' }}>Amount</th>
              <th style={{ padding: '0.75rem' }}>Status</th>
              <th style={{ padding: '0.75rem' }}>Verify</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id} style={{ borderBottom: '1px solid var(--diu-border)' }}>
                <td style={{ padding: '0.75rem' }}>{p.studentName} ({p.studentId})</td>
                <td style={{ padding: '0.75rem' }}>{p.trxId}</td>
                <td style={{ padding: '0.75rem' }}>{p.paymentMethod}</td>
                <td style={{ padding: '0.75rem', fontWeight: 600 }}>BDT {Number(p.amount).toLocaleString()}</td>
                <td style={{ padding: '0.75rem' }}>
                  <Badge variant={p.status === 'Successful' || p.status === 'success' ? 'success' : p.status === 'Rejected' || p.status === 'failed' ? 'danger' : 'warning'}>{p.status}</Badge>
                </td>
                <td style={{ padding: '0.75rem' }}>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    {(p.status === 'Pending Verification' || p.status === 'pending') && (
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
  );
}

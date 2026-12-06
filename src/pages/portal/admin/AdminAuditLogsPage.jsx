import React from 'react';
import Card from '../../../components/common/Card';
import Badge from '../../../components/common/Badge';

export default function AdminAuditLogsPage({ auditLogs = [] }) {
  return (
    <Card title="Immutable System Audit Trail">
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid var(--diu-border)', textAlign: 'left', color: 'var(--diu-text-muted)' }}>
              <th style={{ padding: '0.65rem' }}>Timestamp</th>
              <th style={{ padding: '0.65rem' }}>Actor</th>
              <th style={{ padding: '0.65rem' }}>Action</th>
              <th style={{ padding: '0.65rem' }}>Target</th>
              <th style={{ padding: '0.65rem' }}>Justification</th>
            </tr>
          </thead>
          <tbody>
            {auditLogs.map((log) => (
              <tr key={log.id} style={{ borderBottom: '1px solid var(--diu-border)' }}>
                <td style={{ padding: '0.65rem', whiteSpace: 'nowrap' }}>{log.timestamp}</td>
                <td style={{ padding: '0.65rem' }}>{log.user} ({log.role})</td>
                <td style={{ padding: '0.65rem' }}><Badge variant="navy">{log.action}</Badge></td>
                <td style={{ padding: '0.65rem' }}>{log.target}</td>
                <td style={{ padding: '0.65rem', color: 'var(--diu-text-secondary)' }}>{log.justification}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

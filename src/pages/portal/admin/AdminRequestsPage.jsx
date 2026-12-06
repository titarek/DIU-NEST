import React from 'react';
import Card from '../../../components/common/Card';
import Badge from '../../../components/common/Badge';
import Button from '../../../components/common/Button';

export default function AdminRequestsPage({
  requests,
  inquiries,
  handleResolveRequest
}) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.5rem' }}>
      <Card title="Student Maintenance & Support Requests">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {requests.map((r) => (
            <div key={r.id} style={{ padding: '0.9rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--diu-border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ color: 'var(--diu-navy)' }}>{r.title || r.category}</strong>
                <Badge variant={r.status === 'Resolved' || r.status === 'resolved' ? 'success' : 'info'}>{r.status}</Badge>
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--diu-text-muted)', margin: '0.25rem 0' }}>{r.studentName} · {r.hallName}</div>
              <p style={{ fontSize: '0.82rem', color: 'var(--diu-text-secondary)' }}>{r.description}</p>
              {r.status !== 'Resolved' && r.status !== 'resolved' && (
                <div style={{ marginTop: '0.6rem', display: 'flex', gap: '0.5rem' }}>
                  <Button size="sm" variant="outline" onClick={() => handleResolveRequest(r.id, 'in_progress')}>In Progress</Button>
                  <Button size="sm" variant="primary" onClick={() => handleResolveRequest(r.id, 'resolved')}>Mark Resolved</Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>

      <Card title="Public Contact Inquiries">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {inquiries.length === 0 ? (
            <p style={{ color: 'var(--diu-text-muted)', fontSize: '0.875rem' }}>No public inquiries submitted yet.</p>
          ) : (
            inquiries.map((inq) => (
              <div key={inq.id} style={{ padding: '0.9rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--diu-border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{inq.subject}</strong>
                  <Badge variant="info">{inq.ticket_number}</Badge>
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--diu-text-muted)', margin: '0.25rem 0' }}>{inq.name} · {inq.email}</div>
                <p style={{ fontSize: '0.82rem', color: 'var(--diu-text-secondary)' }}>{inq.message}</p>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}

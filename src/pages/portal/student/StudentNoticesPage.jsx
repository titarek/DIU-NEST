import React from 'react';
import Card from '../../../components/common/Card';
import Badge from '../../../components/common/Badge';

export default function StudentNoticesPage({ notices = [] }) {
  return (
    <Card title="Official Residential Hall Notices">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {notices.map((n) => (
          <div key={n.id} style={{ padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--diu-border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
              <h4 style={{ margin: 0, color: 'var(--diu-navy)' }}>{n.title}</h4>
              <Badge variant="navy">{n.category || 'Announcement'}</Badge>
            </div>
            <p style={{ fontSize: '0.875rem', color: 'var(--diu-text-secondary)' }}>{n.content || n.summary}</p>
            <div style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)', marginTop: '0.4rem' }}>
              Published: {n.publishedAt || n.date}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

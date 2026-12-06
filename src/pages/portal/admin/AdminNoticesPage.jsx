import React from 'react';
import { Send } from 'lucide-react';
import Card from '../../../components/common/Card';
import Badge from '../../../components/common/Badge';
import Button from '../../../components/common/Button';

export default function AdminNoticesPage({
  noticeForm,
  setNoticeForm,
  notices,
  handlePublishNotice
}) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.5rem' }}>
      <Card title="Publish Official Notice">
        <form onSubmit={handlePublishNotice} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div className="form-group">
            <label className="form-label">Title</label>
            <input type="text" className="form-control" value={noticeForm.title} onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })} required />
          </div>
          <div className="form-group">
            <label className="form-label">Category</label>
            <select className="form-select" value={noticeForm.category} onChange={(e) => setNoticeForm({ ...noticeForm, category: e.target.value })}>
              <option value="Allocation">Allocation</option>
              <option value="Maintenance">Maintenance</option>
              <option value="Finance">Finance</option>
              <option value="General">General</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Content</label>
            <textarea className="form-control" rows={4} value={noticeForm.content} onChange={(e) => setNoticeForm({ ...noticeForm, content: e.target.value })} required />
          </div>
          <Button type="submit" variant="primary" icon={Send}>Publish Notice</Button>
        </form>
      </Card>
      <Card title="Published Notices">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {notices.map((n) => (
            <div key={n.id} style={{ padding: '0.85rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--diu-border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <strong>{n.title}</strong>
                <Badge variant="navy">{n.category || 'General'}</Badge>
              </div>
              <p style={{ fontSize: '0.82rem', color: 'var(--diu-text-secondary)', marginTop: '0.3rem' }}>{n.content || n.summary}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

import React from 'react';
import { Upload } from 'lucide-react';
import Card from '../../../components/common/Card';
import Badge from '../../../components/common/Badge';
import Button from '../../../components/common/Button';

export default function AdminUsersPage({
  adminUsers,
  newUserForm,
  setNewUserForm,
  csvText,
  setCsvText,
  sysSettings,
  setSysSettings,
  handleCreateStaffUser,
  handleToggleUserStatus,
  handleImportCsv,
  handleSaveSettings
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.5rem' }}>
        <Card title="Create Staff / Authority Account (FR-AUTH-06)">
          <form onSubmit={handleCreateStaffUser} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div className="form-group">
              <label className="form-label">Full Name</label>
              <input type="text" className="form-control" value={newUserForm.name} onChange={(e) => setNewUserForm({ ...newUserForm, name: e.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label">DIU Email</label>
              <input type="email" className="form-control" value={newUserForm.email} onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label">Assigned Role</label>
              <select className="form-select" value={newUserForm.role} onChange={(e) => setNewUserForm({ ...newUserForm, role: e.target.value })}>
                <option value="hall_admin">Hall Admin / Warden</option>
                <option value="verification_officer">Verification Officer</option>
                <option value="provost">Provost</option>
                <option value="accounts_officer">Accounts Officer</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </div>
            <Button type="submit" variant="primary">Create Staff Account</Button>
          </form>
        </Card>

        <Card title="Bulk CSV Student Import (FR-ADM-04)">
          <form onSubmit={handleImportCsv} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <textarea className="form-control" rows={5} value={csvText} onChange={(e) => setCsvText(e.target.value)} />
            <Button type="submit" variant="outline" icon={Upload}>Import Student Records</Button>
          </form>
        </Card>
      </div>

      <Card title="Registered System Users">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid var(--diu-border)', textAlign: 'left', color: 'var(--diu-text-muted)' }}>
                <th style={{ padding: '0.65rem' }}>Name</th>
                <th style={{ padding: '0.65rem' }}>Email</th>
                <th style={{ padding: '0.65rem' }}>Role</th>
                <th style={{ padding: '0.65rem' }}>Status</th>
                <th style={{ padding: '0.65rem' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {adminUsers.map((u) => (
                <tr key={u.id} style={{ borderBottom: '1px solid var(--diu-border)' }}>
                  <td style={{ padding: '0.65rem', fontWeight: 600 }}>{u.name}</td>
                  <td style={{ padding: '0.65rem' }}>{u.email}</td>
                  <td style={{ padding: '0.65rem' }}><Badge variant="info">{u.role}</Badge></td>
                  <td style={{ padding: '0.65rem' }}><Badge variant={u.status === 'suspended' ? 'danger' : 'success'}>{u.status || 'active'}</Badge></td>
                  <td style={{ padding: '0.65rem' }}>
                    <Button size="sm" variant="outline" onClick={() => handleToggleUserStatus(u)}>
                      {u.status === 'suspended' ? 'Activate' : 'Suspend'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {sysSettings && (
        <Card title="System Fee & Policy Configuration (FR-ADM-06)">
          <form onSubmit={handleSaveSettings} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', alignItems: 'end' }}>
            <div className="form-group">
              <label className="form-label">Trimester Fee (4 Months, BDT)</label>
              <input type="number" className="form-control" value={sysSettings.trimesterRentBdt ?? 18000} onChange={(e) => setSysSettings({ ...sysSettings, trimesterRentBdt: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">Registration Fee (BDT)</label>
              <input type="number" className="form-control" value={sysSettings.registrationFeeBdt} onChange={(e) => setSysSettings({ ...sysSettings, registrationFeeBdt: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">Min CGPA Eligibility</label>
              <input type="number" step="0.01" className="form-control" value={sysSettings.minCgpaEligibility} onChange={(e) => setSysSettings({ ...sysSettings, minCgpaEligibility: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">Offer Validity (Days)</label>
              <input type="number" className="form-control" value={sysSettings.offerValidityDays} onChange={(e) => setSysSettings({ ...sysSettings, offerValidityDays: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">Correction Window (Hours)</label>
              <input type="number" className="form-control" value={sysSettings.correctionWindowHours ?? 72} onChange={(e) => setSysSettings({ ...sysSettings, correctionWindowHours: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label" style={{ cursor: 'pointer', gap: '0.5rem' }}>
                <input
                  type="checkbox"
                  checked={Boolean(sysSettings.autoBookOnApproval)}
                  onChange={(e) => setSysSettings({ ...sysSettings, autoBookOnApproval: e.target.checked })}
                />
                Auto-Book Seat on Approval
              </label>
            </div>
            <Button type="submit" variant="primary">Save Settings</Button>
          </form>
        </Card>
      )}
    </div>
  );
}

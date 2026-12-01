import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Copy,
  Calendar,
  Plus,
  Save,
  Trash2,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import Card from '../common/Card';
import Badge from '../common/Badge';
import Button from '../common/Button';
import { apiRequest } from '../../api/client';
import { useToast } from '../../context/ToastContext';

function toLocalDateTimeInput(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function CycleManagementPanel({
  cycles = [],
  halls = [],
  onRunAllocation,
  onPublishMerit,
  onCyclesChanged
}) {
  const { showToast } = useToast();
  const [selectedCycleId, setSelectedCycleId] = useState(
    () => cycles.find((c) => c.status === 'open')?.id || cycles[0]?.id || ''
  );
  const [creatingNew, setCreatingNew] = useState(false);
  const [configTab, setConfigTab] = useState('details');
  const [saving, setSaving] = useState(false);

  const selectedCycle = cycles.find((c) => c.id === selectedCycleId) || cycles.find((c) => c.status === 'open') || cycles[0] || null;

  useEffect(() => {
    if (!selectedCycleId && cycles.length > 0) {
      setSelectedCycleId(cycles.find((c) => c.status === 'open')?.id || cycles[0].id);
    }
  }, [cycles, selectedCycleId]);

  const [form, setForm] = useState({
    title: '',
    term: '',
    openAt: '',
    closeAt: '',
    targetHalls: [],
    seatQuotas: {},
    eligibilityRules: {
      minCgpa: 2.5,
      genderRestricted: true,
      excludeActiveAllocation: true,
      requireCompleteProfile: true
    },
    requiredDocuments: [
      { key: 'photograph', label: 'Passport-Size Photograph', isMandatory: false, maxSizeMb: 3 }
    ],
    scoringWeights: {
      academic_cgpa: 40,
      home_distance: 30,
      financial_need: 20,
      semester_seniority: 10
    }
  });

  const [newDoc, setNewDoc] = useState({ key: '', label: '', isMandatory: true, maxSizeMb: 3 });
  const [extForm, setExtForm] = useState({ newCloseAt: '', reason: '' });

  useEffect(() => {
    if (creatingNew || !selectedCycle) return;
    setForm({
      title: selectedCycle.title || '',
      term: selectedCycle.term || '',
      openAt: toLocalDateTimeInput(selectedCycle.openAt),
      closeAt: toLocalDateTimeInput(selectedCycle.closeAt),
      targetHalls: selectedCycle.targetHalls || [],
      seatQuotas: selectedCycle.seatQuotas || {},
      eligibilityRules: {
        minCgpa: selectedCycle.eligibilityRules?.minCgpa ?? 2.5,
        genderRestricted: selectedCycle.eligibilityRules?.genderRestricted ?? true,
        excludeActiveAllocation: selectedCycle.eligibilityRules?.excludeActiveAllocation ?? true,
        requireCompleteProfile: selectedCycle.eligibilityRules?.requireCompleteProfile ?? true
      },
      requiredDocuments: selectedCycle.requiredDocuments || [],
      scoringWeights: {
        academic_cgpa: Number(selectedCycle.scoringWeights?.academic_cgpa ?? 40),
        home_distance: Number(selectedCycle.scoringWeights?.home_distance ?? 30),
        financial_need: Number(selectedCycle.scoringWeights?.financial_need ?? 20),
        semester_seniority: Number(selectedCycle.scoringWeights?.semester_seniority ?? 10)
      }
    });
    setExtForm({
      newCloseAt: toLocalDateTimeInput(selectedCycle.closeAt),
      reason: ''
    });
  }, [selectedCycle?.id, selectedCycle?.closeAt, creatingNew]);

  const weightSum = Object.values(form.scoringWeights).reduce((s, v) => s + Number(v || 0), 0);
  const weightsValid = Math.abs(weightSum - 100) <= 0.01;

  const handleStartNew = () => {
    setCreatingNew(true);
    const now = new Date();
    const later = new Date(Date.now() + 21 * 86400000);
    setForm({
      title: '',
      term: '',
      openAt: toLocalDateTimeInput(now.toISOString()),
      closeAt: toLocalDateTimeInput(later.toISOString()),
      targetHalls: halls.map((h) => h.id),
      seatQuotas: Object.fromEntries(halls.map((h) => [h.id, h.totalCapacity || 100])),
      eligibilityRules: {
        minCgpa: 2.5,
        genderRestricted: true,
        excludeActiveAllocation: true,
        requireCompleteProfile: true
      },
      requiredDocuments: [
        { key: 'photograph', label: 'Passport-Size Photograph', isMandatory: false, maxSizeMb: 3 }
      ],
      scoringWeights: {
        academic_cgpa: 40,
        home_distance: 30,
        financial_need: 20,
        semester_seniority: 10
      }
    });
  };

  const handleSaveCycle = async () => {
    if (!weightsValid) {
      showToast(`Scoring weights must sum to 100% (currently ${weightSum}%).`, 'danger');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        openAt: new Date(form.openAt).toISOString(),
        closeAt: new Date(form.closeAt).toISOString()
      };
      if (creatingNew) {
        const res = await apiRequest('/cycles', { method: 'POST', body: JSON.stringify(payload) });
        setCreatingNew(false);
        setSelectedCycleId(res.cycle.id);
        showToast('Cycle created in draft status.', 'success');
      } else if (selectedCycle) {
        await apiRequest(`/cycles/${selectedCycle.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        showToast('Cycle configuration updated.', 'success');
      }
      if (onCyclesChanged) await onCyclesChanged();
    } catch (err) {
      showToast(err.message || 'Failed to save cycle.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const handleChangeStatus = async (status) => {
    if (!selectedCycle) return;
    try {
      await apiRequest(`/cycles/${selectedCycle.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      showToast(`Cycle transitioned to '${status}'.`, 'success');
      if (onCyclesChanged) await onCyclesChanged();
    } catch (err) {
      showToast(err.message || 'Status update failed.', 'danger');
    }
  };

  const handleClone = async () => {
    if (!selectedCycle) return;
    try {
      const res = await apiRequest(`/cycles/${selectedCycle.id}/clone`, { method: 'POST', body: JSON.stringify({}) });
      setCreatingNew(false);
      setSelectedCycleId(res.cycle.id);
      showToast(`Cloned into "${res.cycle.title}" (draft).`, 'success');
      if (onCyclesChanged) await onCyclesChanged();
    } catch (err) {
      showToast(err.message || 'Clone failed.', 'danger');
    }
  };

  const handleExtendDeadline = async (e) => {
    e.preventDefault();
    if (!selectedCycle) return;
    if (!extForm.reason.trim()) {
      showToast('A logged reason is mandatory to extend the deadline.', 'danger');
      return;
    }
    try {
      await apiRequest(`/cycles/${selectedCycle.id}/deadline`, {
        method: 'PATCH',
        body: JSON.stringify({
          newCloseAt: new Date(extForm.newCloseAt).toISOString(),
          reason: extForm.reason.trim()
        })
      });
      setExtForm((f) => ({ ...f, reason: '' }));
      showToast('Deadline extended and logged.', 'success');
      if (onCyclesChanged) await onCyclesChanged();
    } catch (err) {
      showToast(err.message || 'Deadline extension failed.', 'danger');
    }
  };

  const toggleHall = (hallId) => {
    const exists = form.targetHalls.includes(hallId);
    setForm((prev) => ({
      ...prev,
      targetHalls: exists
        ? prev.targetHalls.filter((id) => id !== hallId)
        : [...prev.targetHalls, hallId]
    }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Cycle Selector & Actions */}
      <Card
        title="Application Cycle Management"
        headerActions={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <Button size="sm" variant="outline" icon={Plus} onClick={handleStartNew}>
              New Cycle
            </Button>
            {selectedCycle && !creatingNew && (
              <>
                <Button size="sm" variant="secondary" icon={Copy} onClick={handleClone}>
                  Clone Cycle
                </Button>
                <Button size="sm" variant="primary" icon={Sparkles} onClick={() => onRunAllocation(selectedCycle.id)}>
                  Run Smart Allocation
                </Button>
                <Button size="sm" variant="outline" onClick={() => onPublishMerit(selectedCycle.id)}>
                  Publish Merit List
                </Button>
              </>
            )}
          </div>
        }
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <select
              className="form-select"
              style={{ minWidth: 280 }}
              value={creatingNew ? '' : selectedCycle?.id || ''}
              onChange={(e) => {
                setCreatingNew(false);
                setSelectedCycleId(e.target.value);
              }}
            >
              {cycles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.term}) — {c.status}
                </option>
              ))}
            </select>
            {selectedCycle && !creatingNew && (
              <Badge variant={selectedCycle.status === 'open' ? 'success' : selectedCycle.status === 'closed' ? 'danger' : 'primary'}>
                {selectedCycle.status}
              </Badge>
            )}
          </div>

          {selectedCycle && !creatingNew && (
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {selectedCycle.status === 'draft' && (
                <Button size="sm" variant="outline" onClick={() => handleChangeStatus('scheduled')}>Schedule</Button>
              )}
              {['draft', 'scheduled', 'closed'].includes(selectedCycle.status) && (
                <Button size="sm" variant="primary" onClick={() => handleChangeStatus('open')}>Open Now</Button>
              )}
              {selectedCycle.status === 'open' && (
                <Button size="sm" variant="danger" onClick={() => handleChangeStatus('closed')}>Close</Button>
              )}
              {['closed', 'published', 'completed'].includes(selectedCycle.status) && (
                <Button size="sm" variant="ghost" onClick={() => handleChangeStatus('archived')}>Archive</Button>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* Tabbed Configuration Editor */}
      <Card
        title={creatingNew ? 'Create New Application Cycle' : `Configure: ${selectedCycle?.title || ''}`}
        headerActions={
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            {[
              ['details', 'Details & Quotas'],
              ['eligibility', 'Eligibility Rules'],
              ['documents', 'Required Docs'],
              ['weights', 'Scoring Weights']
            ].map(([key, label]) => (
              <Button
                key={key}
                size="sm"
                variant={configTab === key ? 'primary' : 'outline'}
                onClick={() => setConfigTab(key)}
              >
                {label}
              </Button>
            ))}
          </div>
        }
      >
        {configTab === 'details' && (
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
              <div className="form-group">
                <label className="form-label">Cycle Name *</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Spring 2027 Seat Allocation"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Academic Term *</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.term}
                  onChange={(e) => setForm({ ...form, term: e.target.value })}
                  placeholder="e.g. Spring 2027"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Open Date/Time (Local) *</label>
                <input
                  type="datetime-local"
                  className="form-control"
                  value={form.openAt}
                  onChange={(e) => setForm({ ...form, openAt: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Close Date/Time (Local) *</label>
                <input
                  type="datetime-local"
                  className="form-control"
                  value={form.closeAt}
                  onChange={(e) => setForm({ ...form, closeAt: e.target.value })}
                />
              </div>
            </div>

            <div>
              <div style={{ fontWeight: 700, fontSize: '0.875rem', marginBottom: '0.5rem', color: 'var(--diu-navy)' }}>
                Target Halls & Seat Quotas
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '0.6rem' }}>
                {halls.map((h) => {
                  const selected = form.targetHalls.includes(h.id);
                  return (
                    <div key={h.id} style={{ padding: '0.65rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--diu-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', cursor: 'pointer' }}>
                        <input type="checkbox" checked={selected} onChange={() => toggleHall(h.id)} />
                        <span>{h.name}</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        className="form-control"
                        style={{ width: 80, padding: '0.25rem 0.4rem', fontSize: '0.8rem' }}
                        disabled={!selected}
                        value={form.seatQuotas[h.id] ?? h.totalCapacity ?? 100}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            seatQuotas: { ...prev.seatQuotas, [h.id]: Number(e.target.value) }
                          }))
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {configTab === 'eligibility' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label">Minimum CGPA Eligibility</label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="4"
                className="form-control"
                value={form.eligibilityRules.minCgpa}
                onChange={(e) =>
                  setForm({
                    ...form,
                    eligibilityRules: { ...form.eligibilityRules, minCgpa: Number(e.target.value) }
                  })
                }
              />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}>
              <input
                type="checkbox"
                checked={form.eligibilityRules.genderRestricted}
                onChange={(e) =>
                  setForm({
                    ...form,
                    eligibilityRules: { ...form.eligibilityRules, genderRestricted: e.target.checked }
                  })
                }
              />
              Enforce Gender-Hall Restriction
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}>
              <input
                type="checkbox"
                checked={form.eligibilityRules.excludeActiveAllocation}
                onChange={(e) =>
                  setForm({
                    ...form,
                    eligibilityRules: { ...form.eligibilityRules, excludeActiveAllocation: e.target.checked }
                  })
                }
              />
              Exclude Students with Active Allocation
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}>
              <input
                type="checkbox"
                checked={form.eligibilityRules.requireCompleteProfile}
                onChange={(e) =>
                  setForm({
                    ...form,
                    eligibilityRules: { ...form.eligibilityRules, requireCompleteProfile: e.target.checked }
                  })
                }
              />
              Require 100% Complete Profile (FR-PROF-05)
            </label>
          </div>
        )}

        {configTab === 'documents' && (
          <div style={{ display: 'grid', gap: '0.85rem' }}>
            {form.requiredDocuments.map((doc, idx) => (
              <div key={doc.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.6rem 0.8rem', border: '1px solid var(--diu-border)', borderRadius: 'var(--radius-sm)', gap: '0.5rem' }}>
                <div style={{ fontSize: '0.85rem' }}>
                  <strong>{doc.label}</strong> (<code>{doc.key}</code>) · Max {doc.maxSizeMb || 3} MB
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <Badge variant={doc.isMandatory ? 'primary' : 'secondary'}>
                    {doc.isMandatory ? 'Mandatory' : 'Optional'}
                  </Badge>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    icon={Trash2}
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        requiredDocuments: prev.requiredDocuments.filter((_, i) => i !== idx)
                      }))
                    }
                  />
                </div>
              </div>
            ))}
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="text"
                className="form-control"
                style={{ width: 160 }}
                placeholder="key (e.g. income_certificate)"
                value={newDoc.key}
                onChange={(e) => setNewDoc({ ...newDoc, key: e.target.value })}
              />
              <input
                type="text"
                className="form-control"
                style={{ flex: 1, minWidth: 180 }}
                placeholder="Display Name"
                value={newDoc.label}
                onChange={(e) => setNewDoc({ ...newDoc, label: e.target.value })}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                icon={Plus}
                onClick={() => {
                  if (!newDoc.key.trim() || !newDoc.label.trim()) return;
                  setForm((prev) => ({
                    ...prev,
                    requiredDocuments: [...prev.requiredDocuments, { ...newDoc }]
                  }));
                  setNewDoc({ key: '', label: '', isMandatory: true, maxSizeMb: 3 });
                }}
              >
                Add Document
              </Button>
            </div>
          </div>
        )}

        {configTab === 'weights' && (
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Badge variant={weightsValid ? 'success' : 'danger'}>
                {weightsValid ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                    <CheckCircle2 size={13} /> Total: {weightSum}% (Valid)
                  </span>
                ) : (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                    <AlertCircle size={13} /> Total: {weightSum}% (Must equal 100%)
                  </span>
                )}
              </Badge>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
              {[
                ['academic_cgpa', 'Academic CGPA (%)'],
                ['home_distance', 'Campus Distance (%)'],
                ['financial_need', 'Financial Hardship (%)'],
                ['semester_seniority', 'Semester Seniority (%)']
              ].map(([key, label]) => (
                <div className="form-group" key={key}>
                  <label className="form-label">{label}</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    className="form-control"
                    value={form.scoringWeights[key]}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        scoringWeights: { ...prev.scoringWeights, [key]: Number(e.target.value) }
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.25rem' }}>
          <Button type="button" variant="primary" icon={Save} onClick={handleSaveCycle} disabled={saving}>
            {saving ? 'Saving...' : creatingNew ? 'Create Draft Cycle' : 'Save Cycle Configuration'}
          </Button>
        </div>
      </Card>

      {/* Deadline Extension & History */}
      {selectedCycle && !creatingNew && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem' }}>
          <Card title="Extend Deadline (FR-CYC-04)">
            <form onSubmit={handleExtendDeadline} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div className="form-group">
                <label className="form-label">New Close Date/Time *</label>
                <input
                  type="datetime-local"
                  className="form-control"
                  value={extForm.newCloseAt}
                  onChange={(e) => setExtForm({ ...extForm, newCloseAt: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Mandatory Audit Reason *</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. Extended due to semester registration delay"
                  value={extForm.reason}
                  onChange={(e) => setExtForm({ ...extForm, reason: e.target.value })}
                  required
                />
              </div>
              <Button type="submit" variant="outline" icon={Calendar}>
                {selectedCycle.status === 'closed' ? 'Extend & Reopen Cycle' : 'Extend Deadline'}
              </Button>
            </form>
          </Card>

          <Card title="Deadline Extension History">
            {(selectedCycle.deadlineExtensions || []).length === 0 ? (
              <p style={{ fontSize: '0.85rem', color: 'var(--diu-text-muted)' }}>
                No deadline extensions recorded for this cycle.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', fontSize: '0.82rem' }}>
                {selectedCycle.deadlineExtensions.map((ext) => (
                  <div key={ext.id} style={{ padding: '0.65rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--diu-border)' }}>
                    <div style={{ fontWeight: 600 }}>
                      {new Date(ext.previousCloseAt).toLocaleString()} → {new Date(ext.newCloseAt).toLocaleString()}
                    </div>
                    <div style={{ color: 'var(--diu-text-secondary)', marginTop: '0.2rem' }}>{ext.reason}</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--diu-text-muted)', marginTop: '0.2rem' }}>
                      By {ext.extendedBy} · {new Date(ext.extendedAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import {
  User,
  GraduationCap,
  Phone,
  Users,
  MapPin,
  Upload,
  Lock,
  CheckCircle2,
  AlertCircle,
  FileText,
  Trash2
} from 'lucide-react';
import Card from '../common/Card';
import Button from '../common/Button';
import Badge from '../common/Badge';
import { apiRequest, getStoredToken } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import {
  getDivisions,
  getDistrictsByDivision,
  getUpazilasByDistrict
} from '../../../shared/bdLocations';
import {
  DOCUMENT_RULES,
  validateProfileInput,
  validateDocumentUpload
} from '../../../shared/profileValidation';

function AuthorizedDocPreview({ doc }) {
  const [blobUrl, setBlobUrl] = useState(null);

  useEffect(() => {
    let active = true;
    let objectUrl = null;
    if (!doc?.url || !doc.mimeType?.startsWith('image/')) {
      setBlobUrl(null);
      return undefined;
    }

    const token = getStoredToken();
    fetch(doc.url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      })
      .catch(() => {});

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [doc?.url, doc?.mimeType, doc?.uploadedAt]);

  if (!doc) return null;

  if (doc.mimeType?.startsWith('image/') && blobUrl) {
    return (
      <img
        src={blobUrl}
        alt={doc.originalName}
        style={{
          width: 64,
          height: 64,
          objectFit: 'cover',
          borderRadius: 'var(--radius-md)',
          border: '1px solid var(--diu-border)'
        }}
      />
    );
  }

  return (
    <div
      style={{
        width: 64,
        height: 64,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 'var(--radius-md)',
        background: 'var(--diu-surface-hover)',
        border: '1px solid var(--diu-border)',
        color: 'var(--diu-primary)'
      }}
    >
      <FileText size={24} />
    </div>
  );
}

export default function StudentProfileManager({ onProfileUpdated }) {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingType, setUploadingType] = useState(null);
  const [form, setForm] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [completeness, setCompleteness] = useState({
    percentage: 0,
    isComplete: false,
    missingFields: []
  });

  const loadProfile = async () => {
    setLoading(true);
    try {
      const data = await apiRequest('/profile');
      const raw = data.profile || {};
      const cleanedProfile = {
        ...raw,
        guardianName: raw.guardianName === 'Parent / Guardian' ? '' : (raw.guardianName || ''),
        address: raw.address === 'Dhaka, Bangladesh' ? '' : (raw.address || ''),
        guardianPhone: raw.guardianPhone && raw.phone && raw.guardianPhone === raw.phone ? '' : (raw.guardianPhone || ''),
        homeUpazila: !raw.homeDivision && raw.homeUpazila === 'Savar' ? '' : (raw.homeUpazila || '')
      };
      setForm(cleanedProfile);
      setDocuments(data.documents || []);
      setCompleteness(data.completeness || { percentage: 0, isComplete: false, missingFields: [] });
      if (onProfileUpdated) onProfileUpdated(data);
    } catch (err) {
      showToast(err.message || 'Failed to load profile.', 'danger');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    const validation = validateProfileInput(form);
    if (!validation.valid) {
      showToast(validation.errors[0], 'danger', 'Validation Error');
      return;
    }

    setSaving(true);
    try {
      const payload = { ...form };
      if (form.academicDataLocked) {
        delete payload.department;
        delete payload.program;
        delete payload.batch;
        delete payload.semester;
        delete payload.cgpa;
      }

      const data = await apiRequest('/profile', {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      setForm(data.profile);
      setDocuments(data.documents || []);
      setCompleteness(data.completeness);
      if (onProfileUpdated) onProfileUpdated(data);
      showToast('Student profile saved successfully.', 'success', 'Profile Updated');
    } catch (err) {
      showToast(err.message || 'Failed to save profile.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = async (docType, file) => {
    if (!file) return;
    const validation = validateDocumentUpload({
      docType,
      mimeType: file.type,
      sizeBytes: file.size
    });
    if (!validation.valid) {
      showToast(validation.error, 'danger', 'Invalid File');
      return;
    }

    setUploadingType(docType);
    try {
      const dataBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });

      const data = await apiRequest('/profile/documents', {
        method: 'POST',
        body: JSON.stringify({
          docType,
          fileName: file.name,
          mimeType: file.type,
          dataBase64
        })
      });

      setForm(data.profile);
      setDocuments(data.documents || []);
      setCompleteness(data.completeness);
      if (onProfileUpdated) onProfileUpdated(data);
      showToast(`${DOCUMENT_RULES[docType].label} uploaded.`, 'success');
    } catch (err) {
      showToast(err.message || 'Upload failed.', 'danger');
    } finally {
      setUploadingType(null);
    }
  };

  const handleDeleteDocument = async (docId) => {
    try {
      const data = await apiRequest(`/profile/documents/${docId}`, { method: 'DELETE' });
      setForm(data.profile);
      setDocuments(data.documents || []);
      setCompleteness(data.completeness);
      if (onProfileUpdated) onProfileUpdated(data);
      showToast('Document removed.', 'info');
    } catch (err) {
      showToast(err.message || 'Failed to delete document.', 'danger');
    }
  };

  if (loading || !form) {
    return (
      <Card title="Student Profile">
        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--diu-text-muted)' }}>
          Loading student profile...
        </div>
      </Card>
    );
  }

  const divisions = getDivisions();
  const districts = getDistrictsByDivision(form.homeDivision);
  const upazilas = getUpazilasByDistrict(form.homeDivision, form.homeDistrict);
  const locked = Boolean(form.academicDataLocked);

  const docByType = Object.fromEntries(documents.map((d) => [d.docType, d]));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Completeness Progress Card */}
      <Card
        title="Profile Completeness & Application Eligibility"
        headerActions={
          <Badge variant={completeness.isComplete ? 'success' : 'warning'}>
            {completeness.percentage}% Complete
          </Badge>
        }
      >
        <div style={{ display: 'grid', gap: '0.85rem' }}>
          <div
            style={{
              height: 10,
              borderRadius: 999,
              background: 'var(--diu-surface-hover)',
              overflow: 'hidden',
              border: '1px solid var(--diu-border)'
            }}
          >
            <div
              style={{
                width: `${completeness.percentage}%`,
                height: '100%',
                background: completeness.isComplete ? 'var(--diu-success)' : 'var(--diu-primary)',
                transition: 'width 0.3s ease'
              }}
            />
          </div>

          {completeness.isComplete ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--diu-success)', fontSize: '0.875rem', fontWeight: 600 }}>
              <CheckCircle2 size={16} />
              All mandatory profile fields and identity documents are complete. You can submit hall seat applications.
            </div>
          ) : (
            <div style={{ fontSize: '0.85rem', color: 'var(--diu-text-secondary)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 600, color: 'var(--diu-warning-text)', marginBottom: '0.4rem' }}>
                <AlertCircle size={15} />
                Complete all mandatory fields ({completeness.missingFields.length} remaining) to unlock seat application submission:
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {completeness.missingFields.map((m) => (
                  <span
                    key={m.key}
                    style={{
                      padding: '0.2rem 0.55rem',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--diu-warning-subtle)',
                      border: '1px solid var(--diu-warning-border)',
                      fontSize: '0.75rem'
                    }}
                  >
                    {m.section}: {m.label}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </Card>

      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        {/* 1. Personal Information */}
        <Card title="1. Personal Information" icon={User}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label">Full Name *</label>
              <input
                type="text"
                className="form-control"
                value={form.name || ''}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Date of Birth</label>
              <input
                type="date"
                className="form-control"
                value={form.dateOfBirth || ''}
                onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Gender *</label>
              <select
                className="form-select"
                value={form.gender || 'male'}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Blood Group</label>
              <select
                className="form-select"
                value={form.bloodGroup || ''}
                onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
              >
                <option value="">Select blood group</option>
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                  <option key={bg} value={bg}>{bg}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Nationality</label>
              <input
                type="text"
                className="form-control"
                value={form.nationality || ''}
                onChange={(e) => setForm({ ...form, nationality: e.target.value })}
              />
            </div>
          </div>
        </Card>

        {/* 2. Academic Information */}
        <Card
          title="2. Academic Information"
          icon={GraduationCap}
          headerActions={
            <Badge variant={locked ? 'info' : 'secondary'}>
              {locked ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Lock size={12} /> Locked ({form.academicDataSource})
                </span>
              ) : (
                'Editable (Student Entry)'
              )}
            </Badge>
          }
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label">DIU Student ID</label>
              <input type="text" className="form-control" value={form.studentId || form.universityId || ''} disabled />
            </div>
            <div className="form-group">
              <label className="form-label">Department *</label>
              <input
                type="text"
                className="form-control"
                value={form.department || ''}
                disabled={locked}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Program *</label>
              <input
                type="text"
                className="form-control"
                value={form.program || ''}
                disabled={locked}
                onChange={(e) => setForm({ ...form, program: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Batch *</label>
              <input
                type="text"
                className="form-control"
                value={form.batch || ''}
                disabled={locked}
                onChange={(e) => setForm({ ...form, batch: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Semester (1-16) *</label>
              <input
                type="number"
                min="1"
                max="16"
                className="form-control"
                value={form.semester || ''}
                disabled={locked}
                onChange={(e) => setForm({ ...form, semester: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">CGPA (0.00 - 4.00) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="4"
                className="form-control"
                value={form.cgpa ?? ''}
                disabled={locked}
                onChange={(e) => setForm({ ...form, cgpa: e.target.value })}
              />
            </div>
          </div>
        </Card>

        {/* 3. Contact Information */}
        <Card title="3. Contact Information" icon={Phone}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label">Mobile Number *</label>
              <input
                type="text"
                className="form-control"
                value={form.phone || ''}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">University Email</label>
              <input type="email" className="form-control" value={form.email || ''} disabled />
            </div>
            <div className="form-group">
              <label className="form-label">Emergency Contact Name</label>
              <input
                type="text"
                className="form-control"
                placeholder="Enter emergency contact name"
                value={form.emergencyContactName || ''}
                onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Emergency Contact Phone</label>
              <input
                type="text"
                className="form-control"
                placeholder="e.g. 017XXXXXXXX"
                value={form.emergencyContactPhone || ''}
                onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })}
              />
            </div>
          </div>
        </Card>

        {/* 4. Guardian Information */}
        <Card title="4. Guardian Information" icon={Users}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label">Guardian Name</label>
              <input
                type="text"
                className="form-control"
                placeholder="Enter guardian full name"
                value={form.guardianName || ''}
                onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Relationship</label>
              <select
                className="form-select"
                value={form.guardianRelationship || ''}
                onChange={(e) => setForm({ ...form, guardianRelationship: e.target.value })}
              >
                <option value="">Select relationship</option>
                <option value="Father">Father</option>
                <option value="Mother">Mother</option>
                <option value="Brother">Brother</option>
                <option value="Sister">Sister</option>
                <option value="Legal Guardian">Legal Guardian</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Guardian Phone</label>
              <input
                type="text"
                className="form-control"
                placeholder="e.g. 017XXXXXXXX"
                value={form.guardianPhone || ''}
                onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Occupation</label>
              <input
                type="text"
                className="form-control"
                placeholder="e.g. Business, Service, Teaching"
                value={form.guardianOccupation || ''}
                onChange={(e) => setForm({ ...form, guardianOccupation: e.target.value })}
              />
            </div>
          </div>
        </Card>

        {/* 5. Home Address */}
        <Card
          title="5. Home Address"
          icon={MapPin}
          headerActions={
            form.distanceCategory ? (
              <Badge variant="primary">
                {form.distanceCategory} ({form.distanceKm} km from DIU Smart City)
              </Badge>
            ) : null
          }
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label">Division</label>
              <select
                className="form-select"
                value={form.homeDivision || ''}
                onChange={(e) => {
                  const nextDiv = e.target.value;
                  const nextDistricts = getDistrictsByDivision(nextDiv);
                  const nextDist = nextDistricts[0] || '';
                  const nextUpazilas = getUpazilasByDistrict(nextDiv, nextDist);
                  setForm({
                    ...form,
                    homeDivision: nextDiv,
                    homeDistrict: nextDist,
                    homeUpazila: nextUpazilas[0] || ''
                  });
                }}
              >
                <option value="">Select division</option>
                {divisions.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">District</label>
              <select
                className="form-select"
                value={form.homeDistrict || ''}
                onChange={(e) => {
                  const nextDist = e.target.value;
                  const nextUpazilas = getUpazilasByDistrict(form.homeDivision, nextDist);
                  setForm({
                    ...form,
                    homeDistrict: nextDist,
                    homeUpazila: nextUpazilas[0] || ''
                  });
                }}
              >
                <option value="">Select district</option>
                {districts.map((dist) => (
                  <option key={dist} value={dist}>{dist}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Upazila</label>
              <select
                className="form-select"
                value={form.homeUpazila || ''}
                onChange={(e) => setForm({ ...form, homeUpazila: e.target.value })}
              >
                <option value="">Select upazila</option>
                {upazilas.map((up) => (
                  <option key={up} value={up}>{up}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Post Office</label>
              <input
                type="text"
                className="form-control"
                placeholder="Enter post office name"
                value={form.postOffice || ''}
                onChange={(e) => setForm({ ...form, postOffice: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Postal Code</label>
              <input
                type="text"
                className="form-control"
                placeholder="e.g. 1341"
                value={form.postalCode || ''}
                onChange={(e) => setForm({ ...form, postalCode: e.target.value })}
              />
            </div>
            <div className="form-group" style={{ gridColumn: '1 / -1' }}>
              <label className="form-label">Detailed Street / Village Address</label>
              <input
                type="text"
                className="form-control"
                placeholder="House, road, village / area details"
                value={form.address || ''}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
          </div>
        </Card>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving Profile...' : 'Save All Profile Sections'}
          </Button>
        </div>
      </form>

      {/* Profile Photograph (Optional) */}
      <Card title="Profile Photograph (Optional)" icon={Upload}>
        <p style={{ fontSize: '0.85rem', color: 'var(--diu-text-muted)', marginTop: 0, marginBottom: '1rem' }}>
          Uploading a profile photograph is optional and is not required to submit a hall seat application.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
          {Object.entries(DOCUMENT_RULES).map(([docType, rule]) => {
            const existing = docByType[docType];
            return (
              <div
                key={docType}
                style={{
                  padding: '1rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--diu-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--diu-navy)' }}>
                    {rule.label}
                  </div>
                  <Badge variant={existing ? 'success' : 'info'}>
                    {existing ? 'Uploaded' : 'Optional'}
                  </Badge>
                </div>

                {existing && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <AuthorizedDocPreview doc={existing} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '0.8rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {existing.originalName}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--diu-text-muted)' }}>
                        {(existing.sizeBytes / 1024).toFixed(1)} KB
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => handleDeleteDocument(existing.id)}
                      title="Remove document"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}

                <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer', textAlign: 'center' }}>
                  {uploadingType === docType
                    ? 'Uploading...'
                    : existing
                      ? `Replace ${rule.label}`
                      : `Upload ${rule.label}`}
                  <input
                    type="file"
                    accept={rule.allowedMimes.join(',')}
                    style={{ display: 'none' }}
                    disabled={uploadingType === docType}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      handleFileChange(docType, file);
                    }}
                  />
                </label>
                <div style={{ fontSize: '0.72rem', color: 'var(--diu-text-muted)' }}>
                  Allowed: {rule.allowedMimes.map((m) => m.split('/')[1].toUpperCase()).join(', ')} · Max {(rule.maxBytes / (1024 * 1024)).toFixed(0)} MB
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import {
  Building2,
  Image as ImageIcon,
  Upload,
  Plus,
  Save,
  Sliders,
  Globe,
  X,
  Search,
  CheckCircle2
} from 'lucide-react';
import Card from '../../../components/common/Card';
import Badge from '../../../components/common/Badge';
import Button from '../../../components/common/Button';
import { apiRequest } from '../../../api/client';
import { useToast } from '../../../context/ToastContext';

const DEFAULT_HALL_IMAGE =
  'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?auto=format&fit=crop&w=900&q=80';

const SUGGESTED_AMENITIES = [
  '24/7 Security & CCTV',
  'Broadband & Wi-Fi',
  'Generator Backup',
  'Housekeeping',
  'Medical Support',
  'Common Room',
  'Study Room',
  'Indoor & Outdoor Sports',
  'Balcony',
  'Filtered Water'
];

export default function AdminAdvancedSettingsPage({
  halls = [],
  sysSettings,
  setSysSettings,
  onSaveSettings,
  onHallsChanged
}) {
  const { showToast } = useToast();
  const [category, setCategory] = useState('halls');
  const [hallSearch, setHallSearch] = useState('');
  const [selectedHallId, setSelectedHallId] = useState(halls[0]?.id || 'new');
  const [isCreating, setIsCreating] = useState(false);
  const [savingHall, setSavingHall] = useState(false);
  const [imageMeta, setImageMeta] = useState('');
  const [isDirty, setIsDirty] = useState(false);
  const [amenityInput, setAmenityInput] = useState('');

  const buildDraftFromHall = (hall) => ({
    name: hall?.name || '',
    code: hall?.code || '',
    genderType: hall?.genderType || (hall?.type?.toLowerCase() === 'female' ? 'female' : 'male'),
    status: hall?.status || 'active',
    campus: hall?.campus || 'Daffodil Smart City, Ashulia',
    capacity: hall?.totalCapacity ?? 400,
    floorsCount: hall?.floorsCount ?? 5,
    roomsCount: hall?.roomsCount ?? 100,
    fixedRentBdt: hall?.trimesterFeeBdt ?? hall?.fixedRentBdt ?? 18000,
    warden: hall?.warden || '',
    contact: hall?.contact || '',
    image: hall?.image || DEFAULT_HALL_IMAGE,
    description: hall?.description || '',
    amenities: Array.isArray(hall?.amenities) ? hall.amenities : ['24/7 Security & CCTV', 'Broadband & Wi-Fi']
  });

  const [hallDraft, setHallDraft] = useState(() => buildDraftFromHall(halls[0]));

  useEffect(() => {
    if (isCreating || isDirty) return;
    const found = halls.find((h) => h.id === selectedHallId) || halls[0];
    if (found) {
      if (found.id !== selectedHallId) setSelectedHallId(found.id);
      setHallDraft(buildDraftFromHall(found));
    }
  }, [halls, selectedHallId, isCreating, isDirty]);

  const filteredHalls = halls.filter((h) => {
    const q = hallSearch.toLowerCase();
    return (
      (h.name || '').toLowerCase().includes(q) ||
      (h.code || '').toLowerCase().includes(q)
    );
  });

  const handleStartNewHall = () => {
    setIsCreating(true);
    setIsDirty(false);
    setImageMeta('');
    setSelectedHallId('new');
    setHallDraft({
      name: '',
      code: '',
      genderType: 'male',
      status: 'active',
      campus: 'Daffodil Smart City, Ashulia',
      capacity: 400,
      floorsCount: 5,
      roomsCount: 100,
      fixedRentBdt: 18000,
      warden: '',
      contact: '+880 1811-458800',
      image: DEFAULT_HALL_IMAGE,
      description: '',
      amenities: ['24/7 Security & CCTV', 'Broadband & Wi-Fi', 'Generator Backup', 'Housekeeping']
    });
  };

  const handleSelectHall = (hall) => {
    setIsCreating(false);
    setIsDirty(false);
    setImageMeta('');
    setSelectedHallId(hall.id);
    setHallDraft(buildDraftFromHall(hall));
  };

  const formatHallCoverImage = (file) =>
    new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const targetW = 960;
          const targetH = 540;
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');

          const srcRatio = img.width / img.height;
          const targetRatio = targetW / targetH;
          let sx = 0;
          let sy = 0;
          let sw = img.width;
          let sh = img.height;

          if (srcRatio > targetRatio) {
            sw = img.height * targetRatio;
            sx = (img.width - sw) / 2;
          } else if (srcRatio < targetRatio) {
            sh = img.width / targetRatio;
            sy = (img.height - sh) / 2;
          }

          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
          let dataUrl = canvas.toDataURL('image/webp', 0.86);
          if (!dataUrl.startsWith('data:image/webp')) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.86);
          }
          const approxKb = Math.round((dataUrl.length * 3) / 4 / 1024);
          URL.revokeObjectURL(objectUrl);
          resolve({ dataUrl, width: targetW, height: targetH, approxKb });
        } catch (err) {
          URL.revokeObjectURL(objectUrl);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Could not decode image file.'));
      };
      img.src = objectUrl;
    });

  const handleImageUpload = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file (JPG, PNG, WebP).', 'danger');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      showToast('Source image must be smaller than 10 MB.', 'danger');
      return;
    }
    try {
      const formatted = await formatHallCoverImage(file);
      setIsDirty(true);
      setHallDraft((prev) => ({ ...prev, image: formatted.dataUrl }));
      setImageMeta(`Formatted ${formatted.width}×${formatted.height} (16:9) · ${formatted.approxKb} KB — click Save Hall Changes`);
      showToast(`Picture formatted (${formatted.width}×${formatted.height}, ${formatted.approxKb} KB). Click Save Hall Changes to store in database.`, 'info');
    } catch (err) {
      showToast(err.message || 'Failed to format image.', 'danger');
    }
  };

  const addAmenity = (label) => {
    const clean = String(label || '').trim();
    if (!clean) return;
    setHallDraft((prev) => ({
      ...prev,
      amenities: prev.amenities.includes(clean) ? prev.amenities : [...prev.amenities, clean]
    }));
    setAmenityInput('');
  };

  const removeAmenity = (label) => {
    setHallDraft((prev) => ({
      ...prev,
      amenities: prev.amenities.filter((a) => a !== label)
    }));
  };

  const handleSaveHall = async (e) => {
    e.preventDefault();
    if (!hallDraft.name.trim()) {
      showToast('Hall name is required.', 'warning');
      return;
    }
    setSavingHall(true);
    try {
      if (isCreating) {
        const res = await apiRequest('/halls', {
          method: 'POST',
          body: JSON.stringify(hallDraft)
        });
        showToast(`Created hall "${res.hall?.name || hallDraft.name}".`, 'success', 'Hall Created');
        setIsCreating(false);
        if (res.hall?.id) setSelectedHallId(res.hall.id);
        if (res.hall) setHallDraft(buildDraftFromHall(res.hall));
      } else {
        const res = await apiRequest(`/halls/${selectedHallId}`, {
          method: 'PATCH',
          body: JSON.stringify(hallDraft)
        });
        if (res.hall) setHallDraft(buildDraftFromHall(res.hall));
        showToast(`Saved changes to "${res.hall?.name || hallDraft.name}".`, 'success', 'Hall Profile Updated');
      }
      setImageMeta('');
      setIsDirty(false);
      if (onHallsChanged) await onHallsChanged();
    } catch (err) {
      showToast(err.message || 'Could not save hall changes.', 'danger');
    } finally {
      setSavingHall(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {[
            { key: 'halls', label: 'Hall Directory & Profiles', icon: Building2 },
            { key: 'policies', label: 'Fee, Eligibility & Automation', icon: Sliders },
            { key: 'display', label: 'Platform & Display Options', icon: Globe }
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                type="button"
                className={`btn btn-sm ${category === tab.key ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setCategory(tab.key)}
              >
                <Icon size={15} />
                {tab.label}
              </button>
            );
          })}
        </div>
        <Badge variant="navy">Advanced Settings</Badge>
      </div>

      {category === 'halls' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 320px) 1fr', gap: '1.5rem', alignItems: 'start' }} className="doc-review-layout">
          <Card
            title={`Residential Halls (${halls.length})`}
            headerActions={
              <Button size="sm" variant="primary" icon={Plus} onClick={handleStartNewHall}>
                New Hall
              </Button>
            }
          >
            <div className="input-with-icon" style={{ marginBottom: '0.85rem' }}>
              <Search size={15} className="input-icon" />
              <input
                type="text"
                className="form-control"
                placeholder="Filter halls..."
                value={hallSearch}
                onChange={(e) => setHallSearch(e.target.value)}
                style={{ fontSize: '0.84rem' }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '560px', overflowY: 'auto' }}>
              {filteredHalls.map((h) => {
                const isSelected = !isCreating && h.id === selectedHallId;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => handleSelectHall(h)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      padding: '0.65rem 0.75rem',
                      borderRadius: 'var(--radius-md)',
                      border: `1px solid ${isSelected ? 'var(--diu-primary)' : 'var(--diu-border)'}`,
                      background: isSelected ? 'var(--diu-primary-subtle)' : '#FFFFFF',
                      textAlign: 'left',
                      width: '100%'
                    }}
                  >
                    <img
                      src={h.image || DEFAULT_HALL_IMAGE}
                      alt={h.name}
                      style={{ width: 42, height: 42, borderRadius: '8px', objectFit: 'cover', flexShrink: 0, border: '1px solid var(--diu-border)' }}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {h.name}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--diu-text-muted)', display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                        <span>{h.code || 'HALL'}</span>
                        <span>·</span>
                        <span>{h.type}</span>
                        <span>·</span>
                        <span>{h.totalCapacity} beds</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card
            title={isCreating ? 'Create New Residential Hall' : `Edit Hall: ${hallDraft.name || 'Hall Profile'}`}
            headerActions={
              <Badge variant={hallDraft.status === 'active' ? 'success' : 'warning'}>
                {hallDraft.status}
              </Badge>
            }
          >
            <form onSubmit={handleSaveHall} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div style={{ padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--diu-border)', background: '#F8FAFC' }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0F172A', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <ImageIcon size={15} color="var(--diu-primary)" />
                  Hall Cover Picture
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 240px) 1fr', gap: '1rem', alignItems: 'center' }} className="doc-review-layout">
                  <div style={{ height: '135px', borderRadius: 'var(--radius-md)', overflow: 'hidden', border: '1px solid var(--diu-border)', background: '#E2E8F0' }}>
                    <img
                      src={hallDraft.image || DEFAULT_HALL_IMAGE}
                      alt={hallDraft.name || 'Hall Preview'}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Image URL</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="https://... or upload an image file"
                        value={hallDraft.image}
                        onChange={(e) => {
                          setIsDirty(true);
                          setHallDraft({ ...hallDraft, image: e.target.value });
                        }}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
                        <Upload size={14} /> Upload Picture
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            handleImageUpload(f);
                          }}
                        />
                      </label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setIsDirty(true);
                          setHallDraft({ ...hallDraft, image: DEFAULT_HALL_IMAGE });
                          setImageMeta('');
                        }}
                      >
                        Reset Default
                      </Button>
                    </div>
                    {imageMeta && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--diu-primary)', fontWeight: 600 }}>
                        {imageMeta}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Hall Name *</label>
                  <input
                    type="text"
                    className="form-control"
                    value={hallDraft.name}
                    onChange={(e) => setHallDraft({ ...hallDraft, name: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Official Code</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. SL/2026/0001"
                    value={hallDraft.code}
                    onChange={(e) => setHallDraft({ ...hallDraft, code: e.target.value })}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Accommodation Type</label>
                  <select
                    className="form-select"
                    value={hallDraft.genderType}
                    onChange={(e) => setHallDraft({ ...hallDraft, genderType: e.target.value })}
                  >
                    <option value="male">Male Residential Hall</option>
                    <option value="female">Female Residential Hall</option>
                  </select>
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Operational Status</label>
                  <select
                    className="form-select"
                    value={hallDraft.status}
                    onChange={(e) => setHallDraft({ ...hallDraft, status: e.target.value })}
                  >
                    <option value="active">Active</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Campus / Location</label>
                  <input
                    type="text"
                    className="form-control"
                    value={hallDraft.campus}
                    onChange={(e) => setHallDraft({ ...hallDraft, campus: e.target.value })}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Total Bed Capacity</label>
                  <input
                    type="number"
                    min="0"
                    className="form-control"
                    value={hallDraft.capacity}
                    onChange={(e) => setHallDraft({ ...hallDraft, capacity: Number(e.target.value) })}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Levels / Floors</label>
                  <input
                    type="number"
                    min="1"
                    className="form-control"
                    value={hallDraft.floorsCount}
                    onChange={(e) => setHallDraft({ ...hallDraft, floorsCount: Number(e.target.value) })}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Residential Rooms</label>
                  <input
                    type="number"
                    min="1"
                    className="form-control"
                    value={hallDraft.roomsCount}
                    onChange={(e) => setHallDraft({ ...hallDraft, roomsCount: Number(e.target.value) })}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Trimester Fee (4 Months, BDT)</label>
                  <input
                    type="number"
                    min="0"
                    className="form-control"
                    value={hallDraft.fixedRentBdt}
                    onChange={(e) => setHallDraft({ ...hallDraft, fixedRentBdt: Number(e.target.value) })}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Warden In-Charge</label>
                  <input
                    type="text"
                    className="form-control"
                    value={hallDraft.warden}
                    onChange={(e) => setHallDraft({ ...hallDraft, warden: e.target.value })}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Emergency Helpline</label>
                  <input
                    type="text"
                    className="form-control"
                    value={hallDraft.contact}
                    onChange={(e) => setHallDraft({ ...hallDraft, contact: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Hall Description</label>
                <textarea
                  className="form-control"
                  rows={3}
                  value={hallDraft.description}
                  onChange={(e) => setHallDraft({ ...hallDraft, description: e.target.value })}
                  placeholder="Describe room facilities, environment, and student amenities..."
                />
              </div>

              <div>
                <label className="form-label" style={{ marginBottom: '0.5rem' }}>Included Amenities</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '0.65rem' }}>
                  {hallDraft.amenities.map((a) => (
                    <span
                      key={a}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        padding: '0.25rem 0.6rem',
                        borderRadius: '9999px',
                        background: 'var(--diu-primary-subtle)',
                        color: 'var(--diu-primary)'
                      }}
                    >
                      {a}
                      <button
                        type="button"
                        aria-label={`Remove ${a}`}
                        onClick={() => removeAmenity(a)}
                        style={{ display: 'inline-flex', color: 'var(--diu-primary)' }}
                      >
                        <X size={13} />
                      </button>
                    </span>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Add custom amenity..."
                    value={amenityInput}
                    onChange={(e) => setAmenityInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addAmenity(amenityInput);
                      }
                    }}
                  />
                  <Button type="button" variant="outline" size="sm" onClick={() => addAmenity(amenityInput)}>
                    Add
                  </Button>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                  {SUGGESTED_AMENITIES.filter((s) => !hallDraft.amenities.includes(s)).map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ fontSize: '0.72rem', padding: '0.2rem 0.5rem', border: '1px dashed var(--diu-border)' }}
                      onClick={() => addAmenity(s)}
                    >
                      + {s}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid var(--diu-border)' }}>
                {isCreating && (
                  <Button type="button" variant="ghost" onClick={() => setIsCreating(false)}>
                    Cancel
                  </Button>
                )}
                <Button type="submit" variant="primary" icon={Save} disabled={savingHall}>
                  {savingHall ? 'Saving...' : isCreating ? 'Create Hall' : 'Save Hall Changes'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {category === 'policies' && sysSettings && (
        <Card title="Global Fee, Eligibility & Automation Policies">
          <form onSubmit={onSaveSettings} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', alignItems: 'end' }}>
            <div className="form-group">
              <label className="form-label">Trimester Fee (4 Months, BDT)</label>
              <input type="number" className="form-control" value={sysSettings.trimesterRentBdt ?? 18000} onChange={(e) => setSysSettings({ ...sysSettings, trimesterRentBdt: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">Registration Fee (BDT)</label>
              <input type="number" className="form-control" value={sysSettings.registrationFeeBdt ?? 5000} onChange={(e) => setSysSettings({ ...sysSettings, registrationFeeBdt: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">Room Change Fee (BDT)</label>
              <input type="number" className="form-control" value={sysSettings.roomChangeFeeBdt ?? 3000} onChange={(e) => setSysSettings({ ...sysSettings, roomChangeFeeBdt: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">Min CGPA Eligibility</label>
              <input type="number" step="0.01" className="form-control" value={sysSettings.minCgpaEligibility ?? 2.5} onChange={(e) => setSysSettings({ ...sysSettings, minCgpaEligibility: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">Offer Validity (Days)</label>
              <input type="number" className="form-control" value={sysSettings.offerValidityDays ?? 3} onChange={(e) => setSysSettings({ ...sysSettings, offerValidityDays: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">Correction Window (Hours)</label>
              <input type="number" className="form-control" value={sysSettings.correctionWindowHours ?? 72} onChange={(e) => setSysSettings({ ...sysSettings, correctionWindowHours: Number(e.target.value) })} />
            </div>
            <div className="form-group">
              <label className="form-label">Max Upload Size (MB)</label>
              <input type="number" className="form-control" value={sysSettings.maxUploadSizeMb ?? 5} onChange={(e) => setSysSettings({ ...sysSettings, maxUploadSizeMb: Number(e.target.value) })} />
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
            <Button type="submit" variant="primary" icon={CheckCircle2}>Save Policy Settings</Button>
          </form>
        </Card>
      )}

      {category === 'display' && sysSettings && (
        <Card title="Public Platform & Display Options">
          <form onSubmit={onSaveSettings} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', alignItems: 'end' }}>
            <div className="form-group">
              <label className="form-label">Platform Name</label>
              <input type="text" className="form-control" value={sysSettings.platformName ?? 'DIU Nest'} onChange={(e) => setSysSettings({ ...sysSettings, platformName: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Brand Tagline</label>
              <input type="text" className="form-control" value={sysSettings.platformTagline ?? 'Smart Hall Platform'} onChange={(e) => setSysSettings({ ...sysSettings, platformTagline: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Active Cycle Banner Label</label>
              <input type="text" className="form-control" value={sysSettings.activeCycleLabel ?? 'Fall 2026 Seat Allocation'} onChange={(e) => setSysSettings({ ...sysSettings, activeCycleLabel: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Provost Support Email</label>
              <input type="email" className="form-control" value={sysSettings.supportEmail ?? 'halloffice@diu.edu.bd'} onChange={(e) => setSysSettings({ ...sysSettings, supportEmail: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Support Helpline</label>
              <input type="text" className="form-control" value={sysSettings.supportPhone ?? '+880 1811-458800'} onChange={(e) => setSysSettings({ ...sysSettings, supportPhone: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Maintenance / Notice Banner</label>
              <input type="text" className="form-control" placeholder="Optional site-wide notice..." value={sysSettings.maintenanceBanner ?? ''} onChange={(e) => setSysSettings({ ...sysSettings, maintenanceBanner: e.target.value })} />
            </div>
            <Button type="submit" variant="primary" icon={Save}>Save Display Options</Button>
          </form>
        </Card>
      )}
    </div>
  );
}

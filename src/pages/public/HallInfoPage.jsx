import React, { useEffect, useState } from 'react';
import { mockHalls, PLATFORM_HALL_METRICS } from '../../data/mockHalls';
import { apiRequest } from '../../api/client';
import {
  Building2,
  Users,
  Layers,
  Home,
  Search,
  Phone,
  Mail,
  MapPin,
  BedDouble,
  Archive,
  BookOpen,
  Fan,
  Trash2,
  Shirt,
  Droplets,
  Stethoscope,
  PhoneCall,
  Utensils,
  ShieldCheck,
  Video,
  UserCheck,
  Clock,
  Sparkles,
  DoorOpen,
  Bath,
  CheckCircle2,
  Zap,
  Plug,
  BatteryCharging,
  Wifi,
  Gamepad2,
  Tv,
  Dices
} from 'lucide-react';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import Modal from '../../components/common/Modal';

const STANDARD_HALL_AMENITIES = [
  {
    category: 'In-room Amenities',
    icon: BedDouble,
    color: '#2563EB',
    bg: '#EFF6FF',
    items: [
      { label: 'One Bed per Student shall be offered', icon: BedDouble },
      { label: 'Fully furnished rooms with beds & underbed drawers', icon: Archive },
      { label: 'Study tables & Chair', icon: BookOpen },
      { label: 'Tube lights & Fan', icon: Fan },
      { label: 'Dustbin in each room', icon: Trash2 }
    ]
  },
  {
    category: 'Self Help Amenities',
    icon: Utensils,
    color: '#0D9488',
    bg: '#F0FDFA',
    items: [
      { label: 'Laundry Service', icon: Shirt },
      { label: 'Filter Water facility to be provided', icon: Droplets },
      { label: 'Medical facility available with first aid/ provided to sick Residents', icon: Stethoscope },
      { label: 'Doctor on call number(s) to be shared with the students', icon: PhoneCall },
      { label: 'Dining area', icon: Utensils }
    ]
  },
  {
    category: 'Security',
    icon: ShieldCheck,
    color: '#1D4ED8',
    bg: '#EEF2FF',
    items: [
      { label: 'CCTV Cameras', icon: Video },
      { label: 'Security Guard', icon: UserCheck },
      { label: '24 Hour Security (incl CCTV)', icon: Clock }
    ]
  },
  {
    category: 'Housekeeping',
    icon: Sparkles,
    color: '#16A34A',
    bg: '#F0FDF4',
    items: [
      { label: 'Rooms', icon: DoorOpen },
      { label: 'Washrooms', icon: Bath },
      { label: 'Common areas are cleaned on a daily basis', icon: CheckCircle2 }
    ]
  },
  {
    category: 'Electricity & Internet',
    icon: Zap,
    color: '#D97706',
    bg: '#FFFBEB',
    items: [
      { label: 'Electricity Facility in each room', icon: Plug },
      { label: 'Generator facility available (Need Based)', icon: BatteryCharging },
      { label: 'Broadband and wifi service', icon: Wifi }
    ]
  },
  {
    category: 'Entertainment',
    icon: Gamepad2,
    color: '#7C3AED',
    bg: '#F5F3FF',
    items: [
      { label: 'Common Room', icon: Tv },
      { label: 'Indoor games like carrom, chess, table tennis etc.', icon: Dices }
    ]
  }
];

export default function HallInfoPage({ onOpenRegister }) {
  const [halls, setHalls] = useState(mockHalls);
  const [searchTerm, setSearchTerm] = useState('');
  const [genderFilter, setGenderFilter] = useState('All');
  const [selectedHall, setSelectedHall] = useState(null);

  useEffect(() => {
    let active = true;
    const loadHalls = () => {
      apiRequest('/halls')
        .then((res) => {
          if (active && res.halls?.length) setHalls(res.halls);
        })
        .catch(() => {});
    };
    loadHalls();
    const onFocus = () => loadHalls();
    window.addEventListener('focus', onFocus);
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') loadHalls();
    }, 10000);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
      clearInterval(interval);
    };
  }, []);

  const maleCount = halls.filter((h) => (h.type || '').toLowerCase() === 'male').length;
  const femaleCount = halls.filter((h) => (h.type || '').toLowerCase() === 'female').length;
  const totalFloorsCount = halls.reduce((sum, h) => sum + Number(h.floorsCount || 0), 0);
  const totalRoomsCount = halls.reduce((sum, h) => sum + Number(h.roomsCount || 0), 0);
  const totalCapacityCount = halls.reduce((sum, h) => sum + Number(h.totalCapacity || 0), 0);
  const totalAvailableCount = halls.reduce((sum, h) => sum + Number(h.availableCount ?? 0), 0);

  const filteredHalls = halls.filter((h) => {
    const q = searchTerm.toLowerCase();
    const matchesSearch = (h.name || '').toLowerCase().includes(q) ||
                          (h.code || '').toLowerCase().includes(q) ||
                          (h.campus || '').toLowerCase().includes(q);
    const matchesGender = genderFilter === 'All' || (h.type || '').toLowerCase() === genderFilter.toLowerCase();
    return matchesSearch && matchesGender;
  });

  return (
    <div className="container" style={{ padding: '3.5rem 1.5rem' }}>

      <div style={{ textAlign: 'center', maxWidth: '720px', margin: '0 auto 2.5rem' }}>
        <Badge variant="navy" style={{ marginBottom: '0.75rem' }}>Campus Hall Directory</Badge>
        <h1 style={{ fontSize: '2.5rem', color: 'var(--diu-navy)', marginBottom: '0.75rem', fontWeight: 800 }}>
          Daffodil Residential Halls & Accommodations
        </h1>
        <p style={{ color: 'var(--diu-text-secondary)', fontSize: '1rem', lineHeight: 1.6 }}>
          Official residential inventory for Daffodil Smart City, Ashulia. Explore seat capacities, floor &amp; room details, amenities, and warden contacts across all 13 halls.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem', marginBottom: '3rem' }}>
        <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '16px', padding: '1.5rem', textAlign: 'center', boxShadow: 'var(--shadow-sm)' }} className="card-hover">
          <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: '#EFF6FF', color: '#2563EB', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 0.75rem' }}>
            <Building2 size={22} />
          </div>
          <div style={{ fontSize: '2.2rem', fontWeight: 800, color: 'var(--diu-navy)', fontFamily: 'var(--font-heading)' }}>
            {halls.length}
          </div>
          <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--diu-navy)', marginTop: '0.2rem' }}>
            Student Halls
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)', marginTop: '0.2rem' }}>
            {maleCount} Male · {femaleCount} Female Residences
          </div>
        </div>

        <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '16px', padding: '1.5rem', textAlign: 'center', boxShadow: 'var(--shadow-sm)' }} className="card-hover">
          <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: '#EFF6FF', color: '#2563EB', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 0.75rem' }}>
            <Layers size={22} />
          </div>
          <div style={{ fontSize: '2.2rem', fontWeight: 800, color: 'var(--diu-navy)', fontFamily: 'var(--font-heading)' }}>
            {totalFloorsCount.toLocaleString()}
          </div>
          <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--diu-navy)', marginTop: '0.2rem' }}>
            Total Levels / Floors
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)', marginTop: '0.2rem' }}>
            Across {halls.length} Residential Blocks
          </div>
        </div>

        <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '16px', padding: '1.5rem', textAlign: 'center', boxShadow: 'var(--shadow-sm)' }} className="card-hover">
          <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: '#EFF6FF', color: '#2563EB', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 0.75rem' }}>
            <Home size={22} />
          </div>
          <div style={{ fontSize: '2.2rem', fontWeight: 800, color: 'var(--diu-navy)', fontFamily: 'var(--font-heading)' }}>
            {totalRoomsCount.toLocaleString()}
          </div>
          <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--diu-navy)', marginTop: '0.2rem' }}>
            Residential Rooms
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)', marginTop: '0.2rem' }}>
            3–4 Student Shared Rooms
          </div>
        </div>

        <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '16px', padding: '1.5rem', textAlign: 'center', boxShadow: 'var(--shadow-sm)' }} className="card-hover">
          <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: '#EFF6FF', color: '#2563EB', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 0.75rem' }}>
            <Users size={22} />
          </div>
          <div style={{ fontSize: '2.2rem', fontWeight: 800, color: 'var(--diu-navy)', fontFamily: 'var(--font-heading)' }}>
            {totalCapacityCount.toLocaleString()}
          </div>
          <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--diu-navy)', marginTop: '0.2rem' }}>
            Total Bed Capacity
          </div>
          <div style={{ fontSize: '0.75rem', color: '#16A34A', fontWeight: 600, marginTop: '0.2rem' }}>
            {totalAvailableCount.toLocaleString()} Active Vacancies Open
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', marginBottom: '2.5rem', background: '#FFF', padding: '1rem 1.25rem', borderRadius: 'var(--radius-lg)', border: '1px solid var(--diu-border)' }}>
        <div className="input-with-icon" style={{ flex: '1 1 300px' }}>
          <Search size={18} className="input-icon" />
          <input
            type="text"
            className="form-control"
            placeholder="Search hall name, serial code (e.g., SL/2026/0009), or block..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          {['All', 'Male', 'Female'].map((f) => (
            <button
              key={f}
              type="button"
              className={`btn btn-sm ${genderFilter === f ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setGenderFilter(f)}
            >
              {f === 'All' ? 'All Halls (13)' : f === 'Male' ? 'Male Halls (7)' : 'Female Halls (6)'}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(350px, 1fr))', gap: '2rem' }}>
        {filteredHalls.map((hall, idx) => (
          <div
            key={hall.id}
            className={`card card-hover animate-fade-in-up stagger-${(idx % 6) + 1}`}
            style={{ display: 'flex', flexDirection: 'column' }}
          >
            <div className="card-img-zoom" style={{ height: '220px' }}>
              <img
                src={hall.image}
                alt={hall.name}
              />
              <div style={{ position: 'absolute', top: '1rem', right: '1rem', zIndex: 2 }}>
                <Badge variant={hall.type === 'Male' ? 'info' : 'warning'}>
                  {hall.type} Accommodation
                </Badge>
              </div>
              <div style={{ position: 'absolute', bottom: '0.75rem', left: '1rem', zIndex: 2, background: 'rgba(15,23,42,0.82)', backdropFilter: 'blur(6px)', padding: '0.25rem 0.65rem', borderRadius: 'var(--radius-sm)', color: '#FFF', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <MapPin size={13} color="var(--diu-accent)" />
                {hall.campus}
              </div>
            </div>

            <div className="card-body" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                <h3 style={{ fontSize: '1.25rem', color: 'var(--diu-navy)', fontWeight: 800 }}>
                  {hall.name}
                </h3>
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--diu-text-muted)', marginBottom: '0.75rem' }}>
                <span style={{ fontWeight: 600, color: 'var(--diu-primary)' }}>Official Code: {hall.code}</span> · {hall.campus}
              </div>

              <p style={{ fontSize: '0.875rem', color: 'var(--diu-text-secondary)', lineHeight: 1.5, marginBottom: '1.25rem', flex: 1 }}>
                {hall.description}
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', background: 'var(--diu-surface-alt)', padding: '0.75rem', borderRadius: 'var(--radius-md)', marginBottom: '1rem', textAlign: 'center', fontSize: '0.8125rem' }}>
                <div>
                  <span style={{ color: 'var(--diu-text-muted)', fontSize: '0.7rem', display: 'block' }}>Capacity</span>
                  <strong style={{ fontSize: '0.95rem', color: 'var(--diu-navy)' }}>{hall.totalCapacity}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--diu-text-muted)', fontSize: '0.7rem', display: 'block' }}>Levels / Floors</span>
                  <strong style={{ fontSize: '0.95rem', color: 'var(--diu-navy)' }}>{hall.floorsCount} Floors</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--diu-text-muted)', fontSize: '0.7rem', display: 'block' }}>Available</span>
                  <strong style={{ color: 'var(--diu-success)', fontSize: '0.95rem' }}>{hall.availableCount} Seats</strong>
                </div>
              </div>

              <div style={{ fontSize: '0.8rem', color: 'var(--diu-text-secondary)', marginBottom: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <div><strong>Warden:</strong> {hall.warden}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Phone size={13} color="var(--diu-primary)" /> {hall.contact}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', marginTop: 'auto' }}>
                <Button variant="outline" size="sm" style={{ flex: 1 }} onClick={() => setSelectedHall(hall)}>
                  View Floor & Room Info
                </Button>
                <Button variant="primary" size="sm" style={{ flex: 1 }} onClick={onOpenRegister}>
                  Apply to this Hall
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <section style={{ marginTop: '4rem' }}>
        <div style={{ textAlign: 'center', maxWidth: '680px', margin: '0 auto 2.25rem' }}>
          <Badge variant="info" style={{ marginBottom: '0.6rem' }}>Standard Facilities</Badge>
          <h2 style={{ fontSize: '1.9rem', color: 'var(--diu-navy)', fontWeight: 800, marginBottom: '0.5rem' }}>
            Residential Hall Amenities & Services
          </h2>
          <p style={{ color: 'var(--diu-text-secondary)', fontSize: '0.95rem', lineHeight: 1.6 }}>
            Every residential hall at Daffodil Smart City is equipped with standardized living, safety, utility, and recreation facilities for residents.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem' }}>
          {STANDARD_HALL_AMENITIES.map((group) => {
            const GroupIcon = group.icon;
            return (
              <div key={group.category} className="card card-hover" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', paddingBottom: '0.85rem', borderBottom: '1px solid var(--diu-border)' }}>
                  <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: group.bg, color: group.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <GroupIcon size={20} />
                  </div>
                  <h3 style={{ fontSize: '1.1rem', color: 'var(--diu-navy)', fontWeight: 700, margin: 0 }}>
                    {group.category}
                  </h3>
                </div>

                <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                  {group.items.map((item) => {
                    const ItemIcon = item.icon;
                    return (
                      <li key={item.label} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem', fontSize: '0.875rem', color: 'var(--diu-text-secondary)', lineHeight: 1.45 }}>
                        <ItemIcon size={16} color={group.color} style={{ marginTop: '2px', flexShrink: 0 }} />
                        <span>{item.label}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      {selectedHall && (() => {
        const hallImage = selectedHall.image || 'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?auto=format&fit=crop&w=900&q=80';
        const hallFloors = selectedHall.floorsCount ?? (selectedHall.floors?.length || '—');
        const hallRooms =
          selectedHall.roomsCount ||
          (selectedHall.floors?.length ? selectedHall.floors.reduce((s, f) => s + (f.rooms?.length || 0), 0) : 0) ||
          Math.max(1, Math.round((selectedHall.totalCapacity || selectedHall.beds || 0) / 4));
        const hallAmenities = selectedHall.amenities?.length
          ? selectedHall.amenities
          : ['24/7 Security & CCTV', 'Broadband & Wi-Fi', 'Generator Backup', 'Housekeeping', 'Medical Support', 'Common & Study Room'];

        return (
        <Modal
          isOpen={!!selectedHall}
          onClose={() => setSelectedHall(null)}
          title={`${selectedHall.name} — Comprehensive Profile`}
          size="lg"
        >
          <div>
            <div className="card-img-zoom" style={{ height: '260px', borderRadius: 'var(--radius-md)', marginBottom: '1.25rem' }}>
              <img
                src={hallImage}
                alt={selectedHall.name}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <span style={{ fontSize: '0.8rem', color: 'var(--diu-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Campus Facility</span>
                <div style={{ fontWeight: 800, color: 'var(--diu-navy)', fontSize: '1.2rem' }}>{selectedHall.campus || 'Daffodil Smart City, Ashulia'}</div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <Badge variant={selectedHall.type === 'Male' ? 'info' : 'warning'}>
                  {selectedHall.type} Residential Hall
                </Badge>
                {selectedHall.code && <Badge variant="navy">{selectedHall.code}</Badge>}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.5rem', background: 'var(--diu-surface-hover)', padding: '1rem', borderRadius: 'var(--radius-md)' }}>
              <div>
                <span style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)' }}>Location</span>
                <div style={{ fontWeight: 600 }}>{selectedHall.campus || 'Daffodil Smart City, Ashulia'}</div>
              </div>
              <div>
                <span style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)' }}>Warden In-Charge</span>
                <div style={{ fontWeight: 600 }}>{selectedHall.warden || 'Hall Provost & Warden Office'}</div>
              </div>
              <div>
                <span style={{ fontSize: '0.75rem', color: 'var(--diu-text-muted)' }}>Emergency Helpline</span>
                <div style={{ fontWeight: 600, color: 'var(--diu-primary)' }}>{selectedHall.contact || '+880 1811-458800'}</div>
              </div>
            </div>

            <h4 style={{ fontSize: '1rem', color: 'var(--diu-navy)', marginBottom: '0.75rem' }}>Floor &amp; Room Information</h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.75rem', padding: '0.9rem', background: 'var(--diu-surface-alt)', borderRadius: 'var(--radius-md)', marginBottom: '1.25rem', textAlign: 'center', border: '1px solid var(--diu-border)' }}>
              <div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--diu-navy)', fontVariantNumeric: 'tabular-nums' }}>{hallFloors}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--diu-text-muted)' }}>Levels / Floors</div>
              </div>
              <div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--diu-navy)', fontVariantNumeric: 'tabular-nums' }}>
                  {hallRooms}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--diu-text-muted)' }}>Residential Rooms</div>
              </div>
              <div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--diu-navy)', fontVariantNumeric: 'tabular-nums' }}>
                  {selectedHall.totalCapacity ?? selectedHall.beds ?? '—'}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--diu-text-muted)' }}>Total Bed Capacity</div>
              </div>
              <div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--diu-success)', fontVariantNumeric: 'tabular-nums' }}>
                  {selectedHall.availableCount ?? 0}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--diu-text-muted)' }}>Available Seats</div>
              </div>
            </div>

            <div style={{ padding: '1rem 1.15rem', border: '1px solid var(--diu-border)', borderRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', background: '#FFF', marginBottom: '1.5rem' }}>
              <div style={{ flex: '1 1 280px' }}>
                <div style={{ fontWeight: 700, color: 'var(--diu-navy)', fontSize: '0.95rem' }}>
                  Shared Hall Room (3–4 Students Per Room)
                </div>
                <p style={{ fontSize: '0.82rem', color: 'var(--diu-text-secondary)', marginTop: '0.25rem', lineHeight: 1.5, marginBottom: 0 }}>
                  300 SFT room with balcony, individual bed, study table, chair, wardrobe/storage space, and broadband Wi-Fi.
                </p>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--diu-primary)', fontVariantNumeric: 'tabular-nums' }}>
                  BDT {(selectedHall.trimesterFeeBdt ?? selectedHall.fixedRentBdt ?? 18000).toLocaleString()}
                </div>
                <span style={{ fontSize: '0.74rem', color: 'var(--diu-text-muted)', fontWeight: 600 }}>
                  Per trimester (4 months)
                </span>
              </div>
            </div>

            <h4 style={{ fontSize: '1rem', color: 'var(--diu-navy)', marginBottom: '0.75rem' }}>Included Amenities</h4>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1.5rem' }}>
              {hallAmenities.map((a, i) => (
                <span key={i} style={{ fontSize: '0.8125rem', background: 'var(--diu-primary-subtle)', color: 'var(--diu-primary)', padding: '0.3rem 0.75rem', borderRadius: 'var(--radius-sm)', fontWeight: 600 }}>
                  ✓ {a}
                </span>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <Button variant="ghost" size="sm" onClick={() => setSelectedHall(null)}>
                Close
              </Button>
              <Button variant="primary" size="sm" onClick={() => { setSelectedHall(null); onOpenRegister(); }}>
                Apply to this Hall
              </Button>
            </div>
          </div>
        </Modal>
        );
      })()}
    </div>
  );
}

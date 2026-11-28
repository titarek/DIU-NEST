import React, { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../api/client';
import { mockHalls } from '../../data/mockHalls';
import { mockApplications } from '../../data/mockApplications';
import {
  Building2,
  CheckCircle,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  Users,
  Award,
  MapPin,
  Wifi,
  Clock,
  Compass,
  FileCheck,
  ChevronDown,
  HelpCircle,
  PhoneCall,
  Search,
  ExternalLink,
  GitBranch,
  Calendar,
  Home,
  Layers,
  Quote
} from 'lucide-react';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import Card from '../../components/common/Card';
import Modal from '../../components/common/Modal';

export default function LandingPage({ onNavigate, onOpenLogin, onOpenRegister }) {
  const [halls, setHalls] = useState(mockHalls);
  const [selectedHall, setSelectedHall] = useState(null);
  const [activeFaq, setActiveFaq] = useState(null);
  const [hallFilter, setHallFilter] = useState('All');

  useEffect(() => {
    let active = true;
    const loadHalls = () => {
      apiRequest('/halls')
        .then((res) => {
          if (active && Array.isArray(res.halls) && res.halls.length > 0) {
            setHalls(res.halls);
          }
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

  const [isTrackerOpen, setIsTrackerOpen] = useState(false);
  const [trackerQuery, setTrackerQuery] = useState('');
  const [trackedApp, setTrackedApp] = useState(null);

  const [visibleQuotes, setVisibleQuotes] = useState({});
  const quoteRefs = useRef([]);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      setVisibleQuotes({ banner: true, 0: true, 1: true, 2: true });
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const key = entry.target.getAttribute('data-quote-key');
            if (key) {
              setVisibleQuotes((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
              observer.unobserve(entry.target);
            }
          }
        });
      },
      { threshold: 0.18, rootMargin: '0px 0px -40px 0px' }
    );

    quoteRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  const campusQuotes = [
    {
      topic: 'Hall Life',
      text: 'A residential hall is more than four walls and a desk—it is where strangers become lifelong companions over late-night study sessions and shared morning tea.',
      author: 'Campus Living Chronicle'
    },
    {
      topic: 'Time & Growth',
      text: 'The quiet hours you invest in your room today build the discipline, clarity, and purpose that carry you far beyond graduation.',
      author: 'University Years Reflection'
    },
    {
      topic: 'Student Life',
      text: 'True education lives not only in lecture halls, but in the late evening conversations, mutual support, and friendships forged after classes end.',
      author: 'DIU Scholar Community'
    }
  ];

  const filteredHalls = hallFilter === 'All'
    ? halls
    : halls.filter((h) => (h.type || '').toLowerCase() === hallFilter.toLowerCase());

  const totalHallsCount = halls.length;
  const totalFloorsCount = halls.reduce((acc, h) => acc + Number(h.floorsCount || 0), 0);
  const totalRoomsCount = halls.reduce((acc, h) => acc + Number(h.roomsCount || 0), 0);
  const totalBedsCount = halls.reduce((acc, h) => acc + Number(h.totalCapacity || 0), 0);
  const totalAvailableCount = halls.reduce((acc, h) => acc + Number(h.availableCount ?? 0), 0);

  const stats = [
    { label: 'Student Halls', value: `${totalHallsCount} Halls`, sub: 'Scholar Garden Campus Residences' },
    { label: 'Total Levels / Floors', value: `${totalFloorsCount.toLocaleString()} Floors`, sub: `Across ${totalHallsCount} Residential Blocks` },
    { label: 'Residential Rooms', value: `${totalRoomsCount.toLocaleString()} Rooms`, sub: 'Standard & Shared Living Units' },
    { label: 'Total Bed Capacity', value: `${totalBedsCount.toLocaleString()} Beds`, sub: `${totalAvailableCount.toLocaleString()} Empty Seats Available` }
  ];

  const workflowSteps = [
    {
      num: '01',
      title: 'Student ID Authentication',
      desc: 'Verify eligibility using DIU student credentials and semester academic status.'
    },
    {
      num: '02',
      title: 'Multi-Step Application',
      desc: 'Submit hall and room preferences, personal information, and required documents.'
    },
    {
      num: '03',
      title: 'Officer Verification',
      desc: 'Official verification committee validates uploaded transcripts and residence proofs.'
    },
    {
      num: '04',
      title: 'Automated Merit Ranking',
      desc: 'Transparent scoring engine evaluates CGPA, distance, and socio-economic criteria.'
    },
    {
      num: '05',
      title: 'Seat Offer & Online Payment',
      desc: 'Shortlisted candidates accept hall offers and pay confirmation fees digitally.'
    },
    {
      num: '06',
      title: 'Digital Check-in',
      desc: 'Collect RFID room key, sign room condition inventory, and move into your hall.'
    }
  ];

  const faqs = [
    {
      q: 'Who is eligible to apply for DIU residential hall accommodation?',
      a: 'Any regular full-time undergraduate or postgraduate student of Daffodil International University with a minimum CGPA of 2.50, at least 15 completed credits, and no active disciplinary infractions is eligible.'
    },
    {
      q: 'How does the merit-based allocation algorithm work?',
      a: 'DIU Nest employs a transparent 100-point merit scoring formula: 40% CGPA, 25% geographic distance from Savar campus, 20% guardian socio-economic evaluation, 10% co-curricular achievements, and 5% special quota bonus. Full scoring breakdowns are visible to applicants.'
    },
    {
      q: 'What happens if my uploaded documents are unclear or rejected?',
      a: 'If a Verification Officer spots an issue (e.g., blurred grade sheet), the application transitions to "Correction Required". You receive an instant notification with specific administrative remarks to re-upload without losing your application priority.'
    },
    {
      q: 'How long do I have to complete payment after seat confirmation?',
      a: 'Per the official DIU Seat Booking Procedure, payment must be completed within 3 working days after seat confirmation. Unconfirmed or unpaid seats are automatically re-allocated to the next waitlisted applicant.'
    },
    {
      q: 'Can I request a room or hall transfer after allocation?',
      a: 'Yes. Once checked in, students can submit a formal Seat Transfer Request through their student dashboard, subject to vacancy and Warden approval.'
    }
  ];

  const handleSearchTracker = (e) => {
    e.preventDefault();
    const query = trackerQuery.trim();
    const found = mockApplications.find(
      (a) => a.studentId === query || a.appNumber.toLowerCase() === query.toLowerCase()
    );
    if (found) {
      setTrackedApp(found);
    } else {
      setTrackedApp(null);
    }
  };

  return (
    <div className="landing-page" style={{ background: '#FFFFFF' }}>

      <section style={{
        background: 'radial-gradient(ellipse 75% 80% at 75% 15%, rgba(167, 243, 208, 0.42), transparent 60%), radial-gradient(ellipse 65% 70% at 15% 25%, rgba(186, 230, 253, 0.35), transparent 60%), linear-gradient(180deg, #F0FDFA 0%, #FFFFFF 100%)',
        padding: '5rem 0 4.5rem',
        position: 'relative',
        overflow: 'hidden'
      }}>
        <div className="container">
          <div className="landing-hero-grid">
            <div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', padding: '0.32rem 0.85rem', background: 'rgba(255, 255, 255, 0.85)', backdropFilter: 'blur(8px)', borderRadius: 'var(--radius-full)', border: '1px solid rgba(15, 23, 42, 0.08)', marginBottom: '1.5rem', boxShadow: 'var(--shadow-xs)' }}>
                <ShieldCheck size={14} color="#059669" />
                <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#0F172A', letterSpacing: '-0.005em' }}>
                  Official Digital Hall Platform · Daffodil International University
                </span>
              </div>

              <h1 className="landing-hero-title">
                Reimagine Campus Living, <span style={{ color: 'var(--diu-primary)' }}>Simple &amp; Fair.</span>
              </h1>

              <p style={{ fontSize: '1.05rem', color: 'var(--diu-text-secondary)', lineHeight: 1.65, marginBottom: '2rem', maxWidth: '520px' }}>
                Welcome to <strong>DIU Nest</strong>. Digitize your entire residential hall experience — from multi-step seat application and verification to transparent merit scoring and online confirmation.
              </p>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '2.5rem' }}>
                <Button
                  variant="primary"
                  size="lg"
                  style={{ background: '#0F172A', borderColor: '#0F172A', borderRadius: '9999px', padding: '0.78rem 1.65rem' }}
                  onClick={onOpenRegister}
                >
                  Apply for Hall Seat
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  icon={ArrowRight}
                  iconPosition="right"
                  style={{ borderRadius: '9999px', padding: '0.78rem 1.5rem' }}
                  onClick={() => onNavigate('halls')}
                >
                  Explore Halls
                </Button>
                <Button
                  variant="ghost"
                  size="md"
                  icon={GitBranch}
                  onClick={() => setIsTrackerOpen(true)}
                >
                  Track Application
                </Button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  {['AK', 'SR', 'MH', 'NT'].map((initials, idx) => (
                    <div
                      key={initials}
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: '50%',
                        background: ['#0F172A', '#2563EB', '#059669', '#1E3A8A'][idx],
                        color: '#FFF',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: '2px solid #FFF',
                        marginLeft: idx === 0 ? 0 : '-8px',
                        boxShadow: 'var(--shadow-xs)'
                      }}
                    >
                      {initials}
                    </div>
                  ))}
                </div>
                <div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0F172A', fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>
                    7,706+ Beds
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--diu-text-muted)' }}>
                    Across 13 residential halls at Daffodil Smart City
                  </div>
                </div>
              </div>
            </div>

            <div className="animate-scale-in" style={{ animationDelay: '0.1s', position: 'relative', padding: '0.5rem 1.25rem 0' }}>
              <div style={{
                position: 'relative',
                maxWidth: '370px',
                margin: '0 auto',
                background: '#FFFFFF',
                borderRadius: '40px',
                border: '8px solid #0F172A',
                padding: '1.1rem 1.25rem 1.5rem',
                boxShadow: '0 28px 60px -16px rgba(15, 23, 42, 0.22), 0 8px 20px -6px rgba(15, 23, 42, 0.08)'
              }}>
                <div style={{ width: '88px', height: '20px', borderRadius: '9999px', background: '#0F172A', margin: '0 auto 1rem' }} />

                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--diu-text-muted)' }}>Fall 2026 Seat Cycle</div>
                    <div style={{ fontSize: '1rem', fontWeight: 700, color: '#0F172A', lineHeight: 1.25 }}>Live Hall Allocation</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#0F172A', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>94.1%</div>
                    <div style={{ fontSize: '0.68rem', fontWeight: 600, color: '#059669' }}>+4.2% capacity</div>
                  </div>
                </div>

                <div style={{ position: 'relative', margin: '0.5rem -0.25rem 0.75rem' }}>
                  <div style={{
                    position: 'absolute',
                    top: '4px',
                    left: '28%',
                    background: '#0F172A',
                    color: '#FFFFFF',
                    fontSize: '0.65rem',
                    fontWeight: 700,
                    padding: '0.2rem 0.5rem',
                    borderRadius: '6px',
                    boxShadow: 'var(--shadow-sm)'
                  }}>
                    457 Open
                  </div>
                  <svg viewBox="0 0 280 86" style={{ width: '100%', height: '86px', display: 'block' }}>
                    <defs>
                      <linearGradient id="heroCurveFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10B981" stopOpacity="0.24" />
                        <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M 8 62 C 42 36, 72 68, 108 56 C 145 44, 178 22, 212 30 C 238 36, 258 24, 274 28 L 274 84 L 8 84 Z"
                      fill="url(#heroCurveFill)"
                    />
                    <path
                      d="M 8 62 C 42 36, 72 68, 108 56 C 145 44, 178 22, 212 30 C 238 36, 258 24, 274 28"
                      fill="none"
                      stroke="#10B981"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                    <circle cx="108" cy="56" r="4" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2.5" />
                  </svg>
                </div>

                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0F172A', marginBottom: '0.6rem' }}>
                  Recent Hall Updates
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.55rem 0.7rem', borderRadius: '12px', background: '#F8FAFC', border: '1px solid var(--diu-border)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                      <div style={{ width: 28, height: 28, borderRadius: '8px', background: '#EFF6FF', color: 'var(--diu-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Building2 size={14} />
                      </div>
                      <div>
                        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0F172A' }}>YKSG-2 · Room 408</div>
                        <div style={{ fontSize: '0.67rem', color: 'var(--diu-text-muted)' }}>3–4 Student · 300 SFT</div>
                      </div>
                    </div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#059669' }}>Verified</span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.55rem 0.7rem', borderRadius: '12px', background: '#F8FAFC', border: '1px solid var(--diu-border)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                      <div style={{ width: 28, height: 28, borderRadius: '8px', background: '#ECFDF5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <ShieldCheck size={14} />
                      </div>
                      <div>
                        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0F172A' }}>Rowshan Ara Hall</div>
                        <div style={{ fontSize: '0.67rem', color: 'var(--diu-text-muted)' }}>24/7 CCTV · Wi-Fi</div>
                      </div>
                    </div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--diu-primary)' }}>Open</span>
                  </div>
                </div>
              </div>

              <div className="landing-hero-floating-left" style={{
                position: 'absolute',
                left: '-12px',
                bottom: '92px',
                background: 'rgba(255, 255, 255, 0.96)',
                backdropFilter: 'blur(10px)',
                borderRadius: '16px',
                padding: '0.85rem 1rem',
                border: '1px solid rgba(15, 23, 42, 0.08)',
                boxShadow: '0 18px 36px -10px rgba(15, 23, 42, 0.16)',
                width: '185px'
              }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 600, color: 'var(--diu-text-muted)', marginBottom: '0.45rem' }}>
                  Seat Allocation Mix
                </div>
                <div style={{ display: 'flex', height: '7px', borderRadius: '9999px', overflow: 'hidden', gap: '2px', marginBottom: '0.45rem' }}>
                  <div style={{ width: '52%', background: '#4F46E5', borderRadius: '9999px' }} />
                  <div style={{ width: '30%', background: '#10B981', borderRadius: '9999px' }} />
                  <div style={{ width: '18%', background: '#38BDF8', borderRadius: '9999px' }} />
                </div>
                <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#0F172A', fontVariantNumeric: 'tabular-nums' }}>
                  7,706 Beds
                </div>
              </div>

              <div className="landing-hero-floating-right" style={{
                position: 'absolute',
                right: '-10px',
                bottom: '132px',
                background: 'rgba(255, 255, 255, 0.96)',
                backdropFilter: 'blur(10px)',
                borderRadius: '16px',
                padding: '0.85rem 1.05rem',
                border: '1px solid rgba(15, 23, 42, 0.08)',
                boxShadow: '0 18px 36px -10px rgba(15, 23, 42, 0.16)',
                minWidth: '165px'
              }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 600, color: 'var(--diu-text-muted)' }}>
                  Merit Cutoff Score
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0F172A', fontVariantNumeric: 'tabular-nums', marginTop: '0.15rem' }}>
                  87.20<span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--diu-text-muted)' }}>/100</span>
                </div>
                <div style={{ fontSize: '0.68rem', color: '#059669', fontWeight: 600, marginTop: '0.1rem' }}>
                  100% Auditable
                </div>
              </div>
            </div>
          </div>
        </div>

        <svg
          viewBox="0 0 1440 36"
          preserveAspectRatio="none"
          aria-hidden="true"
          style={{ position: 'absolute', bottom: 0, left: 0, width: '100%', height: '28px', display: 'block' }}
        >
          <path
            d="M0,0 L420,0 L452,24 L988,24 L1020,0 L1440,0 L1440,36 L0,36 Z"
            fill="#FFFFFF"
          />
          <path
            d="M0,0 L420,0 L452,24 L988,24 L1020,0 L1440,0"
            fill="none"
            stroke="rgba(15, 23, 42, 0.07)"
            strokeWidth="1.5"
          />
        </svg>
      </section>

      <section style={{ padding: '4.5rem 0 5rem', background: '#FFFFFF' }}>
        <div className="container">
          <div
            ref={(el) => { quoteRefs.current[0] = el; }}
            data-quote-key="banner"
            style={{
              textAlign: 'center',
              maxWidth: '680px',
              margin: '0 auto 3.5rem',
              opacity: visibleQuotes.banner ? 1 : 0,
              transform: visibleQuotes.banner ? 'translateY(0)' : 'translateY(14px)',
              transition: 'opacity 520ms cubic-bezier(0.16, 1, 0.3, 1), transform 520ms cubic-bezier(0.16, 1, 0.3, 1)'
            }}
          >
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.3rem 0.85rem',
              borderRadius: '9999px',
              background: '#F8FAFC',
              border: '1px solid var(--diu-border)',
              fontSize: '0.72rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: 'var(--diu-primary)',
              marginBottom: '1rem'
            }}>
              <Quote size={13} />
              <span>Life at DIU Residences</span>
            </div>
            <h2 style={{ fontSize: '2.25rem', color: '#0F172A', fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.15 }}>
              Reflections on Hall, Student Life &amp; Time
            </h2>
            <p style={{ marginTop: '0.85rem', fontSize: '1.02rem', color: 'var(--diu-text-secondary)', lineHeight: 1.65 }}>
              “A good hall room gives you the calm to focus on your goals, the time to grow, and a community that feels like home.”
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem' }}>
            {campusQuotes.map((q, idx) => {
              const isVisible = !!visibleQuotes[idx];
              const isCenter = idx === 1;
              return (
                <div
                  key={q.topic}
                  ref={(el) => { quoteRefs.current[idx + 1] = el; }}
                  data-quote-key={String(idx)}
                  className="card card-hover"
                  style={{
                    padding: '2rem',
                    borderRadius: '22px',
                    background: isCenter
                      ? 'linear-gradient(165deg, #FFFFFF 15%, #ECFDF5 100%)'
                      : '#F8FAFC',
                    borderColor: isCenter ? 'rgba(16, 185, 129, 0.24)' : 'var(--diu-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '1.5rem',
                    opacity: isVisible ? 1 : 0,
                    transform: isVisible ? 'translateY(0)' : 'translateY(18px)',
                    transition: `opacity 550ms cubic-bezier(0.16, 1, 0.3, 1) ${idx * 120}ms, transform 550ms cubic-bezier(0.16, 1, 0.3, 1) ${idx * 120}ms, box-shadow 220ms ease, border-color 220ms ease`
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.35rem' }}>
                      <span style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        color: isCenter ? '#059669' : 'var(--diu-primary)',
                        background: isCenter ? '#FFFFFF' : 'var(--diu-primary-subtle)',
                        border: isCenter ? '1px solid #A7F3D0' : '1px solid transparent',
                        padding: '0.25rem 0.7rem',
                        borderRadius: '9999px'
                      }}>
                        {q.topic}
                      </span>
                      <div style={{
                        width: 34,
                        height: 34,
                        borderRadius: '50%',
                        background: '#FFFFFF',
                        border: '1px solid var(--diu-border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: isCenter ? '#059669' : 'var(--diu-text-muted)'
                      }}>
                        <Quote size={14} />
                      </div>
                    </div>
                    <p style={{ fontSize: '0.98rem', color: '#0F172A', lineHeight: 1.65, fontWeight: 500, margin: 0 }}>
                      “{q.text}”
                    </p>
                  </div>
                  <div style={{
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: 'var(--diu-text-muted)',
                    paddingTop: '1rem',
                    borderTop: '1px solid rgba(15, 23, 42, 0.07)'
                  }}>
                    — {q.author}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section style={{ padding: '4.5rem 0', background: '#FFFFFF' }}>
        <div className="container">
          <div className="landing-split-grid">
            <div>
              <h2 style={{ fontSize: '2.2rem', color: '#0F172A', fontWeight: 800, letterSpacing: '-0.03em', marginBottom: '0.75rem' }}>
                Guaranteed Fairness &amp; Transparent Merit Ranking
              </h2>
              <p style={{ color: 'var(--diu-text-secondary)', marginBottom: '1.75rem', lineHeight: 1.65 }}>
                DIU Nest evaluates every application against institutional weights configured by the Provost Council.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', marginBottom: '1.75rem' }}>
                {[
                  { weight: '40%', title: 'Academic Excellence (CGPA)', desc: 'Direct integration with DIU ERP prevents tampered grades.' },
                  { weight: '25%', title: 'Geographic Distance from Campus', desc: 'Prioritizes students residing outside Dhaka and remote districts.' },
                  { weight: '20%', title: 'Socio-Economic Evaluation', desc: 'Guardian income certification ensures support for deserving students.' },
                  { weight: '15%', title: 'Co-Curriculars & Special Quota', desc: 'Recognizes athletic, cultural, debate, and accessibility requirements.' }
                ].map((item, idx) => (
                  <div key={item.title} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '1rem', padding: '1rem 0', borderBottom: idx < 3 ? '1px solid var(--diu-border)' : 'none' }}>
                    <div>
                      <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '0.95rem' }}>{item.title}</div>
                      <p style={{ fontSize: '0.825rem', marginTop: '0.2rem', color: 'var(--diu-text-muted)' }}>{item.desc}</p>
                    </div>
                    <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--diu-primary)', background: 'var(--diu-primary-subtle)', padding: '0.2rem 0.6rem', borderRadius: '9999px', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                      {item.weight}
                    </span>
                  </div>
                ))}
              </div>

              <Button variant="navy" size="md" style={{ borderRadius: '9999px' }} onClick={() => onNavigate('how-it-works')}>
                Read Full Scoring Guidelines
              </Button>
            </div>

            <div style={{ background: '#F8FAFC', borderRadius: '24px', padding: '1.75rem', border: '1px solid var(--diu-border)' }}>
              <div style={{ background: '#FFF', borderRadius: '18px', padding: '1.75rem', border: '1px solid var(--diu-border)', boxShadow: 'var(--shadow-md)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--diu-border)', paddingBottom: '1rem', marginBottom: '1.25rem' }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--diu-primary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Sample Applicant Ranking</div>
                    <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#0F172A' }}>DIU-NEST-2026-F-0842</div>
                  </div>
                  <Badge variant="success">Shortlist #14</Badge>
                </div>

                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem', marginBottom: '1.25rem' }}>
                  <span style={{ fontSize: '2.5rem', fontWeight: 800, color: '#0F172A', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.03em' }}>87.20</span>
                  <span style={{ color: 'var(--diu-text-muted)', fontSize: '0.95rem' }}>/ 100.00 Total Score</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.85rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--diu-text-secondary)' }}>Academic CGPA (3.82)</span>
                    <strong style={{ fontVariantNumeric: 'tabular-nums' }}>38.20 / 40.0</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--diu-text-secondary)' }}>Distance: Chittagong (265 km)</span>
                    <strong style={{ fontVariantNumeric: 'tabular-nums' }}>25.00 / 25.0</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--diu-text-secondary)' }}>Socio-economic Need</span>
                    <strong style={{ fontVariantNumeric: 'tabular-nums' }}>18.00 / 20.0</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--diu-text-secondary)' }}>Co-curricular (ICPC Contestant)</span>
                    <strong style={{ fontVariantNumeric: 'tabular-nums' }}>6.00 / 10.0</strong>
                  </div>
                </div>

                <div style={{ marginTop: '1.25rem', padding: '0.75rem', background: 'var(--diu-surface-alt)', borderRadius: 'var(--radius-sm)', fontSize: '0.78rem', color: 'var(--diu-text-muted)' }}>
                  Every computation is locked and mathematically auditable by the Office of the Provost.
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section style={{ padding: '4.5rem 0', background: '#F8FAFC', borderTop: '1px solid var(--diu-border)', borderBottom: '1px solid var(--diu-border)' }}>
        <div className="container">
          <div className="landing-split-grid">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
              {stats.slice(0, 3).map((s) => (
                <div key={s.label}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--diu-text-muted)', marginBottom: '0.2rem' }}>
                    {s.label}
                  </div>
                  <div style={{ fontSize: '2.5rem', fontWeight: 800, color: '#0F172A', fontFamily: 'var(--font-heading)', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.03em', lineHeight: 1.1 }}>
                    {s.value}
                  </div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--diu-text-secondary)', marginTop: '0.25rem' }}>
                    {s.sub}
                  </div>
                </div>
              ))}
            </div>

            <div>
              <div style={{ borderRadius: '16px', overflow: 'hidden', border: '1px solid var(--diu-border)', height: '340px' }}>
                <img
                  src="https://images.unsplash.com/photo-1541339907198-e08756dedf3f?auto=format&fit=crop&w=900&q=80"
                  alt="Daffodil International University Residential Hall Campus"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section style={{ padding: '5rem 0', background: '#FFFFFF' }}>
        <div className="container">
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginBottom: '2.75rem' }}>
            <h2 style={{ fontSize: '2.2rem', color: '#0F172A', fontWeight: 800, letterSpacing: '-0.03em', maxWidth: '460px' }}>
              Frequently Asked Questions
            </h2>
            <Button variant="secondary" size="sm" icon={ArrowRight} iconPosition="right" style={{ borderRadius: '9999px' }} onClick={() => onNavigate('faq')}>
              View All FAQs
            </Button>
          </div>

          <div className="landing-faq-grid">
            <div style={{ position: 'relative' }}>
              <div style={{ borderRadius: '20px', overflow: 'hidden', border: '1px solid var(--diu-border)', boxShadow: 'var(--shadow-md)', height: '320px' }}>
                <img
                  src="https://images.unsplash.com/photo-1523050854058-8df90110c9f1?auto=format&fit=crop&w=800&q=80"
                  alt="DIU Students on Campus"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              </div>
              <div style={{
                position: 'absolute',
                bottom: '1rem',
                right: '1rem',
                background: 'rgba(255, 255, 255, 0.95)',
                backdropFilter: 'blur(8px)',
                padding: '0.75rem 1rem',
                borderRadius: '14px',
                border: '1px solid var(--diu-border)',
                boxShadow: 'var(--shadow-md)'
              }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--diu-text-muted)', fontWeight: 600 }}>Digital Verification</div>
                <div style={{ fontSize: '1rem', fontWeight: 800, color: '#059669' }}>100% Online Process</div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {faqs.map((faq, idx) => (
                <div
                  key={idx}
                  style={{
                    borderBottom: '1px solid var(--diu-border)',
                    transition: 'all var(--transition-fast)'
                  }}
                >
                  <button
                    type="button"
                    style={{
                      width: '100%',
                      padding: '1.15rem 0',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '1rem',
                      textAlign: 'left',
                      fontWeight: 600,
                      fontSize: '0.98rem',
                      color: activeFaq === idx ? 'var(--diu-primary)' : '#0F172A'
                    }}
                    onClick={() => setActiveFaq(activeFaq === idx ? null : idx)}
                  >
                    <span style={{ display: 'flex', alignItems: 'baseline', gap: '0.85rem' }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--diu-text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                        0{idx + 1}.
                      </span>
                      <span>{faq.q}</span>
                    </span>
                    <ChevronDown
                      size={18}
                      style={{
                        transform: activeFaq === idx ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 0.2s ease',
                        flexShrink: 0,
                        color: 'var(--diu-text-muted)'
                      }}
                    />
                  </button>
                  {activeFaq === idx && (
                    <div className="animate-fade-in-up" style={{ padding: '0 0 1.15rem 2.2rem', color: 'var(--diu-text-secondary)', fontSize: '0.9rem', lineHeight: 1.65 }}>
                      {faq.a}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="halls-section" style={{ padding: '5rem 0', background: '#F8FAFC', borderTop: '1px solid var(--diu-border)', borderBottom: '1px solid var(--diu-border)' }}>
        <div className="container">
          <div style={{ textAlign: 'center', maxWidth: '640px', margin: '0 auto 3rem' }}>
            <Badge variant="navy" style={{ marginBottom: '0.75rem' }}>Campus Accommodations</Badge>
            <h2 style={{ fontSize: '2.2rem', color: '#0F172A', fontWeight: 800, letterSpacing: '-0.03em' }}>
              Explore DIU Residential Halls
            </h2>
            <p style={{ marginTop: '0.5rem' }}>
              Modern, secure, and fully equipped university residential halls providing conducive living and study environments.
            </p>

            <div style={{ display: 'inline-flex', background: 'var(--diu-surface-alt)', padding: '0.3rem', borderRadius: '9999px', border: '1px solid var(--diu-border)', marginTop: '1.5rem', gap: '0.25rem' }}>
              {['All', 'Male', 'Female'].map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`btn btn-sm ${hallFilter === f ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ borderRadius: '9999px' }}
                  onClick={() => setHallFilter(f)}
                >
                  {f === 'All' ? 'All Halls' : `${f} Halls`}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.75rem' }}>
            {filteredHalls.map((hall, idx) => (
              <div
                key={hall.id}
                className={`card card-hover animate-fade-in-up stagger-${(idx % 6) + 1}`}
                style={{ display: 'flex', flexDirection: 'column', borderRadius: '18px' }}
              >
                <div className="card-img-zoom" style={{ height: '210px' }}>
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
                  <h3 style={{ fontSize: '1.15rem', marginBottom: '0.25rem', color: '#0F172A', fontWeight: 700 }}>
                    {hall.name}
                  </h3>
                  <div style={{ fontSize: '0.825rem', color: 'var(--diu-text-muted)', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <MapPin size={13} style={{ color: 'var(--diu-primary)' }} />
                    <span>{hall.campus}</span>
                  </div>

                  <p style={{ fontSize: '0.85rem', color: 'var(--diu-text-secondary)', marginBottom: '1.25rem', lineHeight: 1.55, flex: 1 }}>
                    {hall.description}
                  </p>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', padding: '0.75rem', background: 'var(--diu-surface-alt)', borderRadius: 'var(--radius-md)', marginBottom: '1.15rem', textAlign: 'center', fontSize: '0.8125rem' }}>
                    <div>
                      <span style={{ color: 'var(--diu-text-muted)', display: 'block', fontSize: '0.7rem' }}>Total Capacity</span>
                      <strong style={{ color: '#0F172A', fontSize: '0.92rem', fontVariantNumeric: 'tabular-nums' }}>{hall.totalCapacity} Seats</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--diu-text-muted)', display: 'block', fontSize: '0.7rem' }}>Levels / Floors</span>
                      <strong style={{ color: '#0F172A', fontSize: '0.92rem', fontVariantNumeric: 'tabular-nums' }}>{hall.floorsCount} Floors</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--diu-text-muted)', display: 'block', fontSize: '0.7rem' }}>Available Now</span>
                      <strong style={{ color: '#059669', fontSize: '0.92rem', fontVariantNumeric: 'tabular-nums' }}>{hall.availableCount} Available</strong>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '1.25rem' }}>
                    {hall.amenities.slice(0, 4).map((amenity, i) => (
                      <span key={i} style={{ fontSize: '0.72rem', background: 'var(--diu-surface-hover)', border: '1px solid var(--diu-border)', padding: '0.18rem 0.5rem', borderRadius: 'var(--radius-sm)', color: 'var(--diu-text-secondary)' }}>
                        ✓ {amenity}
                      </span>
                    ))}
                  </div>

                  <div style={{ display: 'flex', gap: '0.65rem', marginTop: 'auto' }}>
                    <Button
                      variant="outline"
                      size="sm"
                      style={{ flex: 1 }}
                      onClick={() => setSelectedHall(hall)}
                    >
                      View Hall Details
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      style={{ flex: 1 }}
                      onClick={onOpenRegister}
                    >
                      Apply Seat
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section style={{ padding: '4.5rem 0', background: '#FFFFFF' }}>
        <div className="container">
          <div style={{ textAlign: 'center', maxWidth: '640px', margin: '0 auto 3rem' }}>
            <Badge variant="info" style={{ marginBottom: '0.75rem' }}>Step-by-Step Procedure</Badge>
            <h2 style={{ fontSize: '2.1rem', color: '#0F172A', fontWeight: 800, letterSpacing: '-0.03em' }}>
              How the Application Process Works
            </h2>
            <p style={{ marginTop: '0.5rem' }}>
              A fully digitized 6-step lifecycle from student eligibility authentication to physical room check-in.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem' }}>
            {workflowSteps.map((step, idx) => (
              <div key={idx} className="card card-hover" style={{ padding: '1.75rem', borderRadius: '18px', background: '#F8FAFC' }}>
                <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--diu-primary)', opacity: 0.35, lineHeight: 1, marginBottom: '0.75rem', fontFamily: 'var(--font-heading)', fontVariantNumeric: 'tabular-nums' }}>
                  {step.num}
                </div>
                <h4 style={{ fontSize: '1.05rem', color: '#0F172A', marginBottom: '0.45rem', fontWeight: 700 }}>
                  {step.title}
                </h4>
                <p style={{ fontSize: '0.875rem', color: 'var(--diu-text-secondary)', lineHeight: 1.55 }}>
                  {step.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section style={{ padding: '3rem 0 5rem', background: '#FFFFFF' }}>
        <div className="container">
          <div style={{
            padding: '3.25rem 2rem',
            borderRadius: '16px',
            background: '#F8FAFC',
            border: '1px solid var(--diu-border)',
            textAlign: 'center'
          }}>
            <div style={{ maxWidth: '600px', margin: '0 auto' }}>
              <h2 style={{ color: '#0F172A', fontSize: '2.1rem', fontWeight: 800, letterSpacing: '-0.03em', marginBottom: '0.75rem' }}>
                Ready to Secure Your Campus Seat?
              </h2>
              <p style={{ color: 'var(--diu-text-secondary)', fontSize: '1rem', marginBottom: '1.75rem' }}>
                Fall 2026 application cycle is currently active. Submit your preferences before the deadline closes.
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <Button
                  variant="primary"
                  size="lg"
                  onClick={onOpenRegister}
                >
                  Start Hall Application
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={onOpenLogin}
                >
                  Sign In to Account
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {selectedHall && (
        <Modal
          isOpen={!!selectedHall}
          onClose={() => setSelectedHall(null)}
          title={selectedHall.name}
          size="lg"
        >
          <div>
            <div className="card-img-zoom" style={{ height: '260px', borderRadius: 'var(--radius-md)', marginBottom: '1.25rem' }}>
              <img
                src={selectedHall.image}
                alt={selectedHall.name}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <span style={{ fontSize: '0.8rem', color: 'var(--diu-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Residential Facility</span>
                <div style={{ fontWeight: 800, color: 'var(--diu-navy)', fontSize: '1.15rem' }}>{selectedHall.campus}</div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <Badge variant={selectedHall.type === 'Male' ? 'info' : 'warning'}>
                  {selectedHall.type} Residential Hall
                </Badge>
                <Badge variant="navy">{selectedHall.code}</Badge>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem', padding: '0.85rem', background: 'var(--diu-surface-alt)', borderRadius: 'var(--radius-md)', marginBottom: '1.25rem', textAlign: 'center' }}>
              <div>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--diu-navy)' }}>{selectedHall.beds}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--diu-text-muted)' }}>Total Bed Capacity</div>
              </div>
              <div>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--diu-navy)' }}>{selectedHall.floorsCount}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--diu-text-muted)' }}>Levels / Floors</div>
              </div>
              <div>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--diu-navy)' }}>{selectedHall.roomsCount}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--diu-text-muted)' }}>Residential Rooms</div>
              </div>
            </div>

            <p style={{ fontSize: '0.9rem', color: 'var(--diu-text-secondary)', marginBottom: '1.25rem', lineHeight: 1.6 }}>
              {selectedHall.description}
            </p>

            <h4 style={{ fontSize: '0.95rem', color: 'var(--diu-navy)', marginBottom: '0.75rem', fontWeight: 700, letterSpacing: '-0.01em' }}>
              Room Accommodation &amp; Facilities
            </h4>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1.75rem' }}>
              <div style={{ padding: '1.15rem', borderRadius: 'var(--radius-lg)', border: '1px solid var(--diu-border)', background: 'var(--diu-surface)', boxShadow: 'var(--shadow-xs)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, color: 'var(--diu-navy)', fontSize: '0.95rem' }}>
                  <Home size={16} color="var(--diu-primary)" />
                  Shared Hall Room
                </div>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--diu-primary)', margin: '0.35rem 0 0.5rem' }}>
                  3-4 Students Per Room
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--diu-text-secondary)', lineHeight: 1.55 }}>
                  300 SFT room with balcony designed for shared student accommodation.
                </div>
              </div>

              <div style={{ padding: '1.15rem', borderRadius: 'var(--radius-lg)', border: '1px solid var(--diu-border)', background: 'var(--diu-surface)', boxShadow: 'var(--shadow-xs)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, color: 'var(--diu-navy)', fontSize: '0.95rem', marginBottom: '0.6rem' }}>
                  <Layers size={16} color="var(--diu-primary)" />
                  Room Facilities
                </div>
                <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.8rem', color: 'var(--diu-text-secondary)', lineHeight: 1.65 }}>
                  <li>Individual bed</li>
                  <li>Study table</li>
                  <li>Chair</li>
                  <li>Storage space</li>
                  <li>Balcony</li>
                  <li>Wi-Fi access</li>
                </ul>
              </div>

              <div style={{ padding: '1.15rem', borderRadius: 'var(--radius-lg)', border: '1px solid var(--diu-border)', background: 'var(--diu-surface)', boxShadow: 'var(--shadow-xs)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, color: 'var(--diu-navy)', fontSize: '0.95rem', marginBottom: '0.6rem' }}>
                  <ShieldCheck size={16} color="var(--diu-primary)" />
                  Hall Facilities
                </div>
                <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.8rem', color: 'var(--diu-text-secondary)', lineHeight: 1.65 }}>
                  <li>24/7 Security &amp; CCTV</li>
                  <li>Generator Backup</li>
                  <li>Housekeeping</li>
                  <li>Medical Support</li>
                  <li>Common Room</li>
                  <li>Indoor &amp; Outdoor Sports</li>
                </ul>
              </div>
            </div>

            <h4 style={{ fontSize: '0.95rem', color: 'var(--diu-navy)', marginBottom: '0.5rem' }}>
              Hall Facilities & Safety Infrastructure
            </h4>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1.5rem' }}>
              {selectedHall.amenities.map((a, i) => (
                <span key={i} style={{ fontSize: '0.8rem', background: 'var(--diu-primary-subtle)', color: 'var(--diu-primary)', padding: '0.25rem 0.65rem', borderRadius: 'var(--radius-sm)', fontWeight: 600 }}>
                  ✓ {a}
                </span>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', borderTop: '1px solid var(--diu-border)', paddingTop: '1rem' }}>
              <Button variant="ghost" size="sm" onClick={() => setSelectedHall(null)}>
                Close
              </Button>
              <Button variant="primary" size="sm" onClick={() => { setSelectedHall(null); onOpenRegister(); }}>
                Apply to this Hall
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {isTrackerOpen && (
        <Modal
          isOpen={isTrackerOpen}
          onClose={() => setIsTrackerOpen(false)}
          title="Track Hall Seat Application Status"
          size="md"
        >
          <div>
            <form onSubmit={handleSearchTracker} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.25rem' }}>
              <div className="input-with-icon" style={{ flex: 1 }}>
                <Search size={16} className="input-icon" />
                <input
                  type="text"
                  className="form-control"
                  placeholder="Enter Student ID (e.g. 221-15-5842) or App ID..."
                  value={trackerQuery}
                  onChange={(e) => setTrackerQuery(e.target.value)}
                  style={{ fontSize: '0.875rem' }}
                />
              </div>
              <Button type="submit" variant="primary" size="sm">
                Track
              </Button>
            </form>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.25rem', fontSize: '0.75rem', color: 'var(--diu-text-muted)' }}>
              <span>Try sample:</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ padding: '0.15rem 0.45rem', fontSize: '0.72rem' }}
                onClick={() => {
                  setTrackerQuery('221-15-5842');
                  setTrackedApp(mockApplications[0]);
                }}
              >
                221-15-5842 (Offered)
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ padding: '0.15rem 0.45rem', fontSize: '0.72rem' }}
                onClick={() => {
                  setTrackerQuery('222-15-5801');
                  setTrackedApp(mockApplications[1]);
                }}
              >
                222-15-5801 (Verification)
              </button>
            </div>

            {trackedApp ? (
              <div style={{ border: '1px solid var(--diu-border)', borderRadius: 'var(--radius-md)', padding: '1.25rem', background: 'var(--diu-surface-hover)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                  <div>
                    <strong style={{ color: 'var(--diu-navy)', fontSize: '1rem', fontFamily: 'var(--font-mono)' }}>
                      {trackedApp.appNumber}
                    </strong>
                    <div style={{ fontSize: '0.8rem', color: 'var(--diu-text-secondary)', marginTop: '0.15rem' }}>
                      {trackedApp.studentName} ({trackedApp.studentId}) · {trackedApp.deptShort}
                    </div>
                  </div>
                  <Badge variant="auto">{trackedApp.status}</Badge>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: '0.8rem', marginBottom: '1rem' }}>
                  <div>
                    <span style={{ color: 'var(--diu-text-muted)' }}>Preferred Hall:</span>
                    <div style={{ fontWeight: 600 }}>{trackedApp.hallPreferences[0]?.hallName}</div>
                  </div>
                  <div>
                    <span style={{ color: 'var(--diu-text-muted)' }}>Submitted:</span>
                    <div>{trackedApp.submissionDate}</div>
                  </div>
                  {trackedApp.meritScore && (
                    <div>
                      <span style={{ color: 'var(--diu-text-muted)' }}>Merit Score & Rank:</span>
                      <div style={{ color: 'var(--diu-primary)', fontWeight: 700 }}>
                        {trackedApp.meritScore.totalScore.toFixed(2)} pts (Rank #{trackedApp.meritScore.rank})
                      </div>
                    </div>
                  )}
                  {trackedApp.seatOffer && (
                    <div>
                      <span style={{ color: 'var(--diu-text-muted)' }}>Allotted Seat:</span>
                      <div style={{ color: 'var(--diu-success-text)', fontWeight: 700 }}>
                        Room {trackedApp.seatOffer.roomNumber} ({trackedApp.seatOffer.seatNumber})
                      </div>
                    </div>
                  )}
                </div>

                <div style={{ fontSize: '0.78rem', color: 'var(--diu-text-muted)', borderTop: '1px solid var(--diu-border-subtle)', paddingTop: '0.75rem' }}>
                  <strong>Latest Milestone:</strong> {trackedApp.timeline[trackedApp.timeline.length - 1]?.remarks}
                </div>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--diu-text-muted)' }}>
                No active application record found for "{trackerQuery}".
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

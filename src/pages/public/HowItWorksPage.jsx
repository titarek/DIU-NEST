import React, { useState } from 'react';
import {
  UserCheck,
  FileText,
  Search,
  Award,
  CreditCard,
  ShieldCheck,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';

export default function HowItWorksPage({ onOpenRegister }) {
  const [pinnedSteps, setPinnedSteps] = useState({});

  const toggleStep = (idx) => {
    setPinnedSteps((prev) => ({
      ...prev,
      [idx]: !prev[idx]
    }));
  };
  const steps = [
    {
      num: 'Step 1',
      title: 'Student Standing & Eligibility Check',
      icon: UserCheck,
      details: [
        'Must be an actively enrolled undergraduate or master’s student at DIU.',
        'Must maintain a minimum CGPA of 2.50 (no minimum completed credit requirement).',
        'No pending university proctorial disciplinary charges or previous hall code violations.'
      ]
    },
    {
      num: 'Step 2',
      title: '8-Step Online Application Wizard',
      icon: FileText,
      details: [
        'Select priority ranking of residential halls (1st, 2nd, 3rd choice).',
        'For newly admitted students, HSC & SSC GPA will be counted instead of university CGPA like regular students.',
        'Upload required documents: Student ID, latest grade sheet (or HSC/SSC transcripts for new students), guardian income certificate, permanent residence utility bill.',
        'Provide emergency guardian contacts and submit digital honor code declaration.'
      ]
    },
    {
      num: 'Step 3',
      title: 'Faculty Officer Verification',
      icon: Search,
      details: [
        'Designated Verification Officers cross-check submitted CGPA against DIU ERP.',
        'Document clarity is inspected (ID, address proof, quota credentials).',
        'If a document is unclear, application enters "Correction Required" with specific officer feedback.'
      ]
    },
    {
      num: 'Step 4',
      title: 'Merit-Based Automated Scoring & Ranking',
      icon: Award,
      details: [
        'CGPA Score (40 points max) = (CGPA / 4.00) * 40.',
        'Geographic Distance (25 points max) = Graduated tiers based on distance from Savar Campus.',
        'Socio-Economic Need (20 points max) = Evaluated against family income bracket.',
        'Co-curricular Achievements (10 points max) = ICPC, sports, robotics, and club leadership.',
        'Special Quota Bonus (5 points max) = Validated physically challenged or remote hill tracts quota.'
      ]
    },
    {
      num: 'Step 5',
      title: 'Provisional Shortlist & Seat Offer Issuance',
      icon: ShieldCheck,
      details: [
        'Provost Committee reviews and publishes provisional allocation list.',
        'Shortlisted candidates receive seat offer notification with room & bed assignment.',
        'Candidate has a 5-day confirmation window to accept or decline the offer.'
      ]
    },
    {
      num: 'Step 6',
      title: 'Confirmation Fee Payment & Digital Check-in',
      icon: CreditCard,
      details: [
        'Pay seat confirmation fee and refundable security deposit via bKash, Nagad, or Bank deposit.',
        'Receive official electronic payment voucher and admission clearance slip.',
        'Visit hall warden office with digital QR slip, collect RFID smart room key, and move in!'
      ]
    }
  ];

  return (
    <div className="container" style={{ padding: '3.5rem 1.5rem', maxWidth: '960px' }}>
      <div style={{ textAlign: 'center', marginBottom: '3rem' }}>
        <Badge variant="info" style={{ marginBottom: '0.75rem' }}>Complete Lifecycle Guide</Badge>
        <h1 style={{ fontSize: '2.5rem', color: 'var(--diu-navy)', marginBottom: '0.75rem' }}>
          How the DIU Nest Application System Works
        </h1>
        <p style={{ color: 'var(--diu-text-secondary)', fontSize: '1rem', maxWidth: '640px', margin: '0 auto' }}>
          Understand every milestone in the hall seat allocation workflow, from digital eligibility validation to physical check-in.
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', marginBottom: '3.5rem' }}>
        {steps.map((st, idx) => {
          const Icon = st.icon;
          const isExpanded = Boolean(pinnedSteps[idx]);
          return (
            <div
              key={idx}
              role="button"
              tabIndex={0}
              aria-expanded={isExpanded}
              onClick={() => toggleStep(idx)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggleStep(idx);
                }
              }}
              className={`card card-hover animate-fade-in-up stagger-${idx + 1}`}
              style={{
                display: 'flex',
                flexDirection: 'column',
                padding: '1.5rem 1.75rem',
                cursor: 'pointer',
                userSelect: 'none',
                transition: 'all 0.2s ease'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flex: 1 }}>
                  <div style={{ width: 54, height: 54, borderRadius: 'var(--radius-lg)', background: 'var(--diu-primary-subtle)', color: 'var(--diu-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Icon size={26} />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--diu-primary)', textTransform: 'uppercase', letterSpacing: '0.02em', lineHeight: 1.2 }}>
                      {st.num}
                    </span>
                    <h3 style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--diu-navy)', margin: 0, lineHeight: 1.3 }}>
                      {st.title}
                    </h3>
                  </div>
                </div>
                <span style={{ color: 'var(--diu-text-muted)', display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
                  {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </span>
              </div>

              {isExpanded && (
                <ul style={{ paddingLeft: '5.5rem', marginTop: '0.85rem', marginBottom: 0, display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.875rem', color: 'var(--diu-text-secondary)' }}>
                  {st.details.map((d, dIdx) => (
                    <li key={dIdx}>{d}</li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      
      <div style={{ textAlign: 'center', background: 'var(--diu-navy)', color: '#FFF', padding: '3rem 2rem', borderRadius: 'var(--radius-xl)' }}>
        <h3 style={{ fontSize: '1.8rem', color: '#FFF', marginBottom: '0.75rem' }}>Ready to Begin Your Application?</h3>
        <p style={{ color: '#CBD5E1', marginBottom: '1.75rem', maxWidth: '480px', margin: '0 auto 1.5rem' }}>
          Applications for Fall 2026 are actively being processed. Prepare your Student ID and transcripts.
        </p>
        <Button variant="primary" size="lg" onClick={onOpenRegister}>
          Start Online Application Now
        </Button>
      </div>
    </div>
  );
}


import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  FileCheck,
  Building2,
  CreditCard,
  Wrench,
  Sliders,
  ShieldAlert,
  Bell,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Key,
  Printer,
  Send,
  Users,
  Download,
  Upload,
  Sparkles,
  Copy,
  Calendar,
  LogOut as CheckOutIcon,
  Settings
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useApplications } from '../../context/ApplicationContext';
import { useToast } from '../../context/ToastContext';
import { ROLE_LABELS } from '../../data/mockUsers';
import { apiRequest } from '../../api/client';
import PortalShell from '../../components/layouts/PortalShell';
import StatCard from '../../components/common/StatCard';
import Card from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import Modal from '../../components/common/Modal';
import AdminOverviewPage from './admin/AdminOverviewPage';
import AdminApplicationsPage from './admin/AdminApplicationsPage';
import AdminSeatMapPage from './admin/AdminSeatMapPage';
import AdminPaymentsPage from './admin/AdminPaymentsPage';
import AdminRequestsPage from './admin/AdminRequestsPage';
import AdminCyclesPage from './admin/AdminCyclesPage';
import AdminNoticesPage from './admin/AdminNoticesPage';
import AdminUsersPage from './admin/AdminUsersPage';
import AdminAuditLogsPage from './admin/AdminAuditLogsPage';
import AdminAdvancedSettingsPage from './admin/AdminAdvancedSettingsPage';
import VisualSeatMap from '../../components/specific/VisualSeatMap';
import PaymentReceiptModal from '../../components/specific/PaymentReceiptModal';

export default function AdminPortal({ onGoPublic }) {
  const { currentUser, logout } = useAuth();
  const {
    halls,
    applications,
    cycles,
    payments,
    requests,
    notices,
    auditLogs,
    updateVerification,
    checkInStudent,
    checkOutStudent,
    manualRankAdjustment,
    verifyOfflinePayment,
    createCycle,
    cloneCycle,
    extendCycleDeadline,
    runSmartAllocation,
    updateScoringWeights,
    publishMeritList,
    updateStudentRequest,
    publishNotice,
    refreshAll
  } = useApplications();
  const { showToast } = useToast();

  const [activeTab, setActiveTabState] = useState(() => {
    const seg = window.location.pathname.split('/')[2];
    return ['overview', 'applications', 'seat-map', 'payments', 'requests', 'cycles', 'notices', 'users', 'advanced-settings', 'audit-logs'].includes(seg)
      ? seg
      : 'overview';
  });

  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    const targetPath = `/admin/${tab}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  };

  useEffect(() => {
    const onPopState = () => {
      const seg = window.location.pathname.split('/')[2];
      if (['overview', 'applications', 'seat-map', 'payments', 'requests', 'cycles', 'notices', 'users', 'advanced-settings', 'audit-logs'].includes(seg)) {
        setActiveTabState(seg);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [inquiries, setInquiries] = useState([]);

  // Admin Users & Settings state
  const [adminUsers, setAdminUsers] = useState([]);
  const [newStaff, setNewStaff] = useState({ name: '', email: '', role: 'hall_admin', department: 'Hall Administration' });
  const [csvImportText, setCsvImportText] = useState('');
  const [importResult, setImportResult] = useState(null);
  const [sysSettings, setSysSettings] = useState({
    trimesterRentBdt: 18000,
    registrationFeeBdt: 5000,
    offerValidityDays: 3,
    minCgpaEligibility: 2.5,
    autoBookOnApproval: false
  });
  const [paymentSummary, setPaymentSummary] = useState(null);

  // Cycle management state
  const activeCycle = cycles[0];
  const [weights, setWeights] = useState(
    activeCycle?.scoringWeights || {
      cgpaWeight: 40,
      distanceWeight: 25,
      financialNeedWeight: 20,
      extracurricularWeight: 10,
      quotaBonusPoints: 5
    }
  );
  const [newCycleForm, setNewCycleForm] = useState({ title: '', term: 'Spring 2027', totalQuota: 600 });
  const [deadlineExt, setDeadlineExt] = useState({ applicationEnd: activeCycle?.applicationEnd || '', reason: '' });

  // Manual rank modal
  const [rankModalApp, setRankModalApp] = useState(null);
  const [rankForm, setRankForm] = useState({ totalScore: 85, rank: 1, justification: '' });

  const [noticeForm, setNoticeForm] = useState({
    title: '',
    category: 'General',
    content: ''
  });

  useEffect(() => {
    apiRequest('/inquiries')
      .then((res) => {
        if (res.inquiries) setInquiries(res.inquiries);
      })
      .catch(() => {});
    apiRequest('/admin/settings')
      .then((res) => {
        if (res.settings) setSysSettings(res.settings);
      })
      .catch(() => {});
    apiRequest('/payments/summary')
      .then((res) => {
        if (res) setPaymentSummary(res);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (activeTab === 'users') {
      apiRequest('/admin/users')
        .then((res) => { if (res.users) setAdminUsers(res.users); })
        .catch(() => {});
      apiRequest('/admin/settings')
        .then((res) => { if (res.settings) setSysSettings(res.settings); })
        .catch(() => {});
    }
  }, [activeTab]);

  const totalCapacity = halls.reduce((sum, h) => sum + Number(h.totalCapacity || 0), 0);
  const totalAvailable = halls.reduce((sum, h) => sum + Number(h.availableCount || 0), 0);
  const totalRevenue = payments
    .filter((p) => p.status === 'Successful' || p.status === 'success')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const pendingAppsCount = applications.filter((a) =>
    ['Submitted', 'Under Verification'].includes(a.status)
  ).length;
  const openRequestsCount = requests.filter((r) => r.status !== 'Resolved').length;

  const navItems = [
    { key: 'overview', label: 'Operations Overview', icon: LayoutDashboard },
    { key: 'applications', label: 'Applications & Verification', icon: FileCheck },
    { key: 'seat-map', label: 'Visual Seat Map', icon: Building2 },
    { key: 'payments', label: 'Payments & Ledger', icon: CreditCard, badge: payments.length },
    { key: 'requests', label: 'Requests & Inquiries', icon: Wrench, badge: openRequestsCount + inquiries.length },
    { key: 'cycles', label: 'Scoring & Merit Cycle', icon: Sliders },
    { key: 'notices', label: 'Publish Notices', icon: Bell, badge: notices.length },
    { key: 'users', label: 'Users, Import & Settings', icon: Users },
    { key: 'advanced-settings', label: 'Advanced Settings', icon: Settings },
    { key: 'audit-logs', label: 'Audit Trail', icon: ShieldAlert, badge: auditLogs.length }
  ];

  const filteredApps = applications.filter(
    (a) =>
      String(a.studentName || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      String(a.studentId || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      String(a.appNumber || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleVerify = async (appId, decision) => {
    const remarksMap = {
      verify: 'Credentials verified against DIU ERP.',
      correction: 'Please re-upload a clearer copy of your document.',
      reject: 'Application did not meet minimum eligibility criteria.'
    };
    const res = await updateVerification(appId, decision, remarksMap[decision], currentUser?.name, {
      autoBook: Boolean(sysSettings?.autoBookOnApproval)
    });
    if (decision === 'verify' && res?.autoBooking?.booked) {
      showToast(
        `Application approved & Seat ${res.autoBooking.seat?.seat_no || ''} auto-booked exclusively.`,
        'success',
        'Verified & Seat Booked'
      );
    } else if (decision === 'verify' && sysSettings?.autoBookOnApproval && res?.autoBooking && !res.autoBooking.booked) {
      showToast(
        `Application verified, but auto-booking skipped: ${res.autoBooking.reason}`,
        'warning',
        'Verified (No Vacancy)'
      );
    } else {
      showToast(`Application ${decision} action recorded.`, 'success', 'Verification Updated');
    }
  };

  const handleToggleAutoBook = async (enabled) => {
    const next = { ...sysSettings, autoBookOnApproval: Boolean(enabled) };
    setSysSettings(next);
    try {
      await apiRequest('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ autoBookOnApproval: Boolean(enabled) })
      });
      showToast(
        enabled
          ? 'Automatic seat booking on approval is now ENABLED.'
          : 'Automatic seat booking on approval is now DISABLED.',
        'info',
        'Warden Auto-Booking Updated'
      );
    } catch (err) {
      showToast(err.message || 'Failed to update auto-booking setting.', 'danger');
    }
  };

  const handleAutoBookApproved = async () => {
    try {
      const summary = await apiRequest('/applications/auto-book-approved', {
        method: 'POST'
      });
      refreshAll();
      showToast(
        `Booked ${summary.bookedCount} seat(s) across ${summary.totalEligible} approved request(s). ${summary.skippedCount > 0 ? `${summary.skippedCount} skipped due to no vacancy.` : ''}`,
        summary.bookedCount > 0 ? 'success' : 'info',
        'Auto-Booking Complete'
      );
    } catch (err) {
      showToast(err.message || 'Batch auto-booking failed.', 'danger');
    }
  };

  const handleCheckIn = async (app) => {
    const hallId = app.seatOffer?.hallId || 'yksg-01-a';
    const room = app.seatOffer?.roomNumber || '301';
    const seat = app.seatOffer?.seatNumber || 'Seat B';
    await checkInStudent(app.studentId, hallId, room, seat);
    showToast(`${app.studentName} checked in to Room ${room}.`, 'success', 'Check-In Complete');
  };

  const handleCheckOut = async (app) => {
    try {
      await checkOutStudent(app.studentId, 'Term completed / resident checked out');
      showToast(`${app.studentName} checked out and seat released.`, 'success', 'Check-Out Complete');
    } catch (err) {
      showToast(err.message || 'Check-out failed', 'danger');
    }
  };

  const handleSaveManualRank = async (e) => {
    e.preventDefault();
    if (!rankModalApp || !rankForm.justification.trim()) return;
    try {
      await manualRankAdjustment(rankModalApp.id, rankForm);
      showToast('Merit rank updated with audit justification.', 'success', 'Rank Adjusted');
      setRankModalApp(null);
    } catch (err) {
      showToast(err.message || 'Adjustment failed', 'danger');
    }
  };

  const handleSaveWeights = async (e) => {
    e.preventDefault();
    if (!activeCycle) return;
    await updateScoringWeights(activeCycle.id, weights, `Updated by ${currentUser?.name}`);
    showToast('Scoring weights updated in PostgreSQL.', 'success', 'Policy Updated');
  };

  const handleRunSmartAllocation = async () => {
    if (!activeCycle) return;
    try {
      const summary = await runSmartAllocation(activeCycle.id);
      showToast(
        `Processed ${summary.processed} verified apps: ${summary.offersCreated} seat offers sent, ${summary.waitlistedCount} waitlisted.`,
        'success',
        'Smart Allocation Complete'
      );
    } catch (err) {
      showToast(err.message || 'Allocation run failed', 'danger');
    }
  };

  const handleCreateCycle = async (e) => {
    e.preventDefault();
    if (!newCycleForm.title.trim()) return;
    try {
      await createCycle(newCycleForm);
      setNewCycleForm({ title: '', term: 'Spring 2027', totalQuota: 600 });
      showToast('New application cycle created.', 'success', 'Cycle Created');
    } catch (err) {
      showToast(err.message || 'Failed to create cycle', 'danger');
    }
  };

  const handleExtendDeadline = async (e) => {
    e.preventDefault();
    if (!activeCycle || !deadlineExt.reason.trim()) return;
    try {
      await extendCycleDeadline(activeCycle.id, deadlineExt.applicationEnd, deadlineExt.reason);
      setDeadlineExt({ ...deadlineExt, reason: '' });
      showToast('Application deadline extended and logged.', 'success', 'Deadline Updated');
    } catch (err) {
      showToast(err.message || 'Failed to extend deadline', 'danger');
    }
  };

  const handlePublishMerit = async () => {
    if (!activeCycle) return;
    await publishMeritList(activeCycle.id, `Published by ${currentUser?.name}`);
    showToast('Merit list published for student viewing.', 'success', 'Merit Published');
  };

  const handlePublishNotice = async (e) => {
    e.preventDefault();
    if (!noticeForm.title.trim() || !noticeForm.content.trim()) return;
    await publishNotice(noticeForm);
    setNoticeForm({ title: '', category: 'General', content: '' });
    showToast('Notice published to all student portals.', 'success', 'Notice Published');
  };

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/admin/users', { method: 'POST', body: JSON.stringify(newStaff) });
      setAdminUsers((prev) => [res.user, ...prev]);
      setNewStaff({ name: '', email: '', role: 'hall_admin', department: 'Hall Administration' });
      showToast('Staff account created.', 'success', 'User Added');
    } catch (err) {
      showToast(err.message || 'Failed to add user', 'danger');
    }
  };

  const handleToggleUserStatus = async (u) => {
    const nextStatus = u.status === 'suspended' ? 'active' : 'suspended';
    try {
      const res = await apiRequest(`/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus })
      });
      setAdminUsers((prev) => prev.map((x) => (x.id === u.id ? res.user : x)));
      showToast(`User ${u.name} is now ${nextStatus}.`, 'info');
    } catch (err) {
      showToast(err.message || 'Failed to update status', 'danger');
    }
  };

  const handleBulkImport = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/admin/import-students', {
        method: 'POST',
        body: JSON.stringify({ csvText: csvImportText })
      });
      setImportResult(res);
      showToast(`Imported ${res.imported} student record(s).`, 'success', 'CSV Import Complete');
    } catch (err) {
      showToast(err.message || 'CSV import failed', 'danger');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/settings', { method: 'PUT', body: JSON.stringify(sysSettings) });
      showToast('System settings saved.', 'success', 'Settings Updated');
    } catch (err) {
      showToast(err.message || 'Failed to save settings', 'danger');
    }
  };

  const downloadCsv = (type) => {
    window.open(`/api/admin/export/${type}`, '_blank');
  };

  return (
    <PortalShell
      user={currentUser}
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      onGoPublic={onGoPublic}
      onLogout={() => {
        logout();
        onGoPublic();
      }}
    >
      {activeTab === 'overview' && (
        <AdminOverviewPage
          applications={applications}
          pendingAppsCount={pendingAppsCount}
          halls={halls}
          payments={payments}
          paymentSummary={paymentSummary}
          totalRevenue={totalRevenue}
          auditLogs={auditLogs}
          downloadCsv={downloadCsv}
        />
      )}

      {activeTab === 'applications' && (
        <AdminApplicationsPage
          halls={halls}
          filteredApps={filteredApps}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          downloadCsv={downloadCsv}
          handleVerify={handleVerify}
          handleCheckIn={handleCheckIn}
          handleCheckOut={handleCheckOut}
          autoBookOnApproval={Boolean(sysSettings?.autoBookOnApproval)}
          onToggleAutoBook={handleToggleAutoBook}
          onAutoBookApproved={handleAutoBookApproved}
          onOfferSeat={async (app) => {
            try {
              const res = await apiRequest(`/applications/${app.id}/offer-seat`, {
                method: 'POST',
                body: JSON.stringify({
                  hallId: app.preferredHallId || halls[0]?.id,
                  roomType: app.roomType || 'quad'
                })
              });
              showToast(
                `Seat offered to ${app.studentName} (Seat ${res.seat?.seat_no || ''}).`,
                'success',
                'Seat Offered'
              );
              refreshAll();
            } catch (err) {
              showToast(err.message || 'Could not offer seat.', 'danger');
            }
          }}
          onOpenRankModal={(app) => {
            setRankModalApp(app);
            setRankForm({
              totalScore: app.meritScore?.totalScore ?? 80,
              rank: app.meritScore?.rank ?? 1,
              justification: ''
            });
          }}
        />
      )}

      {activeTab === 'seat-map' && <AdminSeatMapPage currentUser={currentUser} />}

      {activeTab === 'payments' && (
        <AdminPaymentsPage
          payments={payments}
          paymentSummary={paymentSummary}
          downloadCsv={downloadCsv}
          handleVerifyOffline={async (id, approved) => {
            await verifyOfflinePayment(id, approved, currentUser?.name);
            apiRequest('/payments/summary').then((res) => res && setPaymentSummary(res)).catch(() => {});
            showToast(`Payment ${approved ? 'approved' : 'rejected'}.`, 'success');
          }}
        />
      )}

      {activeTab === 'requests' && (
        <AdminRequestsPage
          requests={requests}
          inquiries={inquiries}
          handleResolveRequest={async (id, status) => {
            await updateStudentRequest(id, { status });
            showToast(`Request marked as ${status}.`, 'success');
          }}
        />
      )}

      {activeTab === 'cycles' && (
        <AdminCyclesPage
          cycles={cycles}
          halls={halls}
          onRunAllocation={async (cycleId) => {
            try {
              const summary = await runSmartAllocation(cycleId);
              showToast(
                `Processed ${summary.processed} verified apps: ${summary.offersCreated} seat offers sent, ${summary.waitlistedCount} waitlisted.`,
                'success',
                'Smart Allocation Complete'
              );
            } catch (err) {
              showToast(err.message || 'Allocation run failed', 'danger');
            }
          }}
          onPublishMerit={async (cycleId) => {
            await publishMeritList(cycleId, `Published by ${currentUser?.name}`);
            showToast('Merit list published for student viewing.', 'success', 'Merit Published');
          }}
          onCyclesChanged={refreshAll}
        />
      )}

      {activeTab === 'notices' && (
        <AdminNoticesPage
          noticeForm={noticeForm}
          setNoticeForm={setNoticeForm}
          notices={notices}
          handlePublishNotice={handlePublishNotice}
        />
      )}

      {activeTab === 'users' && (
        <AdminUsersPage
          adminUsers={adminUsers}
          newUserForm={newStaff}
          setNewUserForm={setNewStaff}
          csvText={csvImportText}
          setCsvText={setCsvImportText}
          sysSettings={sysSettings}
          setSysSettings={setSysSettings}
          handleCreateStaffUser={handleCreateStaff}
          handleToggleUserStatus={handleToggleUserStatus}
          handleImportCsv={handleBulkImport}
          handleSaveSettings={handleSaveSettings}
        />
      )}

      {activeTab === 'advanced-settings' && (
        <AdminAdvancedSettingsPage
          halls={halls}
          sysSettings={sysSettings}
          setSysSettings={setSysSettings}
          onSaveSettings={handleSaveSettings}
          onHallsChanged={refreshAll}
        />
      )}

      {activeTab === 'audit-logs' && <AdminAuditLogsPage auditLogs={auditLogs} />}

      <Modal isOpen={Boolean(rankModalApp)} onClose={() => setRankModalApp(null)} title={`Manual Rank Override: ${rankModalApp?.studentName || ''}`} size="sm">
        <form onSubmit={handleSaveManualRank} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div className="form-group">
            <label className="form-label">Total Merit Score (0 - 100)</label>
            <input type="number" step="0.01" className="form-control" value={rankForm.totalScore} onChange={(e) => setRankForm({ ...rankForm, totalScore: e.target.value })} required />
          </div>
          <div className="form-group">
            <label className="form-label">Assigned Rank (#)</label>
            <input type="number" className="form-control" value={rankForm.rank} onChange={(e) => setRankForm({ ...rankForm, rank: e.target.value })} required />
          </div>
          <div className="form-group">
            <label className="form-label">Mandatory Written Justification (BR-08)</label>
            <textarea className="form-control" rows={3} placeholder="Explain why this manual override is authorized..." value={rankForm.justification} onChange={(e) => setRankForm({ ...rankForm, justification: e.target.value })} required />
          </div>
          <Button type="submit" variant="primary">Save Override & Log Audit</Button>
        </form>
      </Modal>

      <PaymentReceiptModal isOpen={Boolean(selectedReceipt)} onClose={() => setSelectedReceipt(null)} transaction={selectedReceipt} />
    </PortalShell>
  );
}

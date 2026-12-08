import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  FileText,
  CreditCard,
  Wrench,
  User,
  Bell
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useApplications } from '../../context/ApplicationContext';
import { useToast } from '../../context/ToastContext';
import PortalShell from '../../components/layouts/PortalShell';
import AcknowledgementSlipModal from '../../components/specific/AcknowledgementSlipModal';
import PaymentReceiptModal from '../../components/specific/PaymentReceiptModal';
import { apiRequest } from '../../api/client';
import {
  DEFAULT_TRIMESTER_FEE_BDT,
  computeNextTrimesterPeriod,
  getOccupancyPaymentStatus,
  getTrimesterPeriod
} from '../../../shared/trimester';

import StudentOverviewPage from './student/StudentOverviewPage';
import StudentApplicationPage from './student/StudentApplicationPage';
import StudentPaymentsPage from './student/StudentPaymentsPage';
import StudentRequestsPage from './student/StudentRequestsPage';
import StudentNoticesPage from './student/StudentNoticesPage';
import StudentProfilePage from './student/StudentProfilePage';

export default function StudentPortal({ onGoPublic }) {
  const { currentUser, logout } = useAuth();
  const {
    halls,
    applications,
    payments,
    requests,
    notices,
    submitApplication,
    withdrawApplication,
    acceptSeatOffer,
    declineSeatOffer,
    processPayment,
    renewTrimester,
    submitOfflinePayment,
    submitStudentRequest,
    refreshAll
  } = useApplications();
  const { showToast } = useToast();

  const [activeTab, setActiveTabState] = useState(() => {
    const seg = window.location.pathname.split('/')[2];
    return ['overview', 'application', 'payments', 'requests', 'notices', 'profile'].includes(seg)
      ? seg
      : 'overview';
  });

  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    const targetPath = `/student/${tab}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  };

  useEffect(() => {
    const onPopState = () => {
      const seg = window.location.pathname.split('/')[2];
      if (['overview', 'application', 'payments', 'requests', 'notices', 'profile'].includes(seg)) {
        setActiveTabState(seg);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [slipOpen, setSlipOpen] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [declineReason, setDeclineReason] = useState('');
  const [showDeclineBox, setShowDeclineBox] = useState(false);

  const studentApps = applications.filter((a) => a.studentId === currentUser?.studentId);
  const activeApp = studentApps[0] || null;
  const studentPayments = payments.filter((p) => p.studentId === currentUser?.studentId);
  const studentRequests = requests.filter((r) => r.studentId === currentUser?.studentId);

  const eligibleHalls = halls.filter(
    (h) => !currentUser?.gender || h.type?.toLowerCase() === currentUser.gender.toLowerCase()
  );

  const [appForm, setAppForm] = useState({
    hallId: eligibleHalls[0]?.id || '',
    roomType: 'quad',
    homeDistrict: currentUser?.homeDistrict || '',
    distanceKm: currentUser?.distanceKm ?? '',
    annualFamilyIncome: ''
  });

  const [offlineSlip, setOfflineSlip] = useState({
    bankName: '',
    slipNumber: '',
    amount: DEFAULT_TRIMESTER_FEE_BDT
  });

  const [reqForm, setReqForm] = useState({
    type: 'Maintenance',
    category: 'Electrical',
    title: '',
    description: '',
    priority: 'Medium'
  });

  const [profileCompleteness, setProfileCompleteness] = useState({
    percentage: 0,
    isComplete: false,
    missingFields: []
  });
  const [correctionData, setCorrectionData] = useState(null);
  const [studentNotifications, setStudentNotifications] = useState([]);

  const loadStudentExtras = () => {
    apiRequest('/profile')
      .then((data) => {
        if (data?.completeness) setProfileCompleteness(data.completeness);
      })
      .catch(() => {});
    apiRequest('/verification/my-corrections')
      .then((data) => setCorrectionData(data))
      .catch(() => {});
    apiRequest('/notifications')
      .then((data) => setStudentNotifications(data?.notifications || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadStudentExtras();
    const tick = () => {
      if (document.visibilityState === 'visible') {
        loadStudentExtras();
        refreshAll();
      }
    };
    const interval = setInterval(tick, 5000);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', tick);
    };
  }, [currentUser?.id, activeTab]);

  const handleResubmitDoc = async (applicationId, docId, file) => {
    if (!file) return;
    try {
      const dataBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });
      await apiRequest(`/verification/resubmit/${applicationId}/documents/${docId}`, {
        method: 'POST',
        body: JSON.stringify({ fileName: file.name, mimeType: file.type, dataBase64 })
      });
      showToast('Document resubmitted and routed back for verification.', 'success');
      loadStudentExtras();
    } catch (err) {
      showToast(err.message || 'Resubmission failed.', 'danger');
    }
  };

  const formatStatusBadge = (status) => {
    const map = {
      draft: 'Draft',
      submitted: 'Submitted',
      under_verification: 'Review',
      needs_correction: 'Fix Docs',
      verified: 'Verified',
      shortlisted_merit: 'Shortlisted',
      waitlisted: 'Waitlisted',
      seat_offered: 'Offered',
      seat_accepted_payment: 'Pay Fee',
      allocated: 'Allocated',
      allocated_checked_in: 'Checked In',
      rejected: 'Rejected',
      declined: 'Declined',
      withdrawn: 'Withdrawn'
    };
    return map[status] || status;
  };

  const navItems = [
    { key: 'overview', label: 'Dashboard Home', icon: LayoutDashboard },
    { key: 'application', label: 'My Seat Application', icon: FileText, badge: activeApp ? formatStatusBadge(activeApp.status) : 'Apply' },
    { key: 'payments', label: 'Payments & Receipts', icon: CreditCard, badge: studentPayments.length },
    { key: 'requests', label: 'Requests & Support', icon: Wrench, badge: studentRequests.length },
    { key: 'notices', label: 'Hall Notices', icon: Bell, badge: notices.length },
    { key: 'profile', label: 'My Profile', icon: User }
  ];

  const handleSubmitApplication = async (e) => {
    e.preventDefault();
    const chosenHall = halls.find((h) => h.id === appForm.hallId) || halls[0];
    try {
      await submitApplication({
        studentId: currentUser.studentId,
        studentName: currentUser.name,
        gender: currentUser.gender || 'Male',
        department: currentUser.department,
        deptShort: currentUser.deptShort,
        cgpa: currentUser.cgpa ?? 3.75,
        semester: currentUser.semester || '8th',
        homeDistrict: appForm.homeDistrict,
        distanceKm: Number(appForm.distanceKm),
        annualFamilyIncome: Number(appForm.annualFamilyIncome),
        hallPreferences: [
          {
            priority: 1,
            hallId: chosenHall?.id,
            hallName: chosenHall?.name,
            roomType: appForm.roomType
          }
        ]
      });
      showToast('Application submitted to DIU Nest.', 'success', 'Application Submitted');
      setActiveTab('overview');
    } catch (err) {
      showToast(err.message || 'Could not submit application.', 'danger', 'Submission Blocked');
    }
  };

  const handleWithdrawApplication = async () => {
    if (!activeApp) return;
    await withdrawApplication(activeApp.id, 'Withdrawn by student');
    showToast('Your application has been withdrawn.', 'info', 'Application Withdrawn');
  };

  const handleAcceptOffer = async () => {
    if (!activeApp) return;
    await acceptSeatOffer(activeApp.id);
    showToast('Seat offer accepted! Please complete fee payment.', 'success', 'Offer Accepted');
  };

  const handleDeclineOffer = async () => {
    if (!activeApp) return;
    await declineSeatOffer(activeApp.id, declineReason || 'Declined by student');
    setShowDeclineBox(false);
    setDeclineReason('');
    showToast('Seat offer declined.', 'info', 'Offer Declined');
  };

  const handlePayNow = async (method) => {
    try {
      const trimester = getTrimesterPeriod();
      const amount = activeApp?.seatOffer?.trimesterRent || DEFAULT_TRIMESTER_FEE_BDT;
      const tx = await processPayment({
        studentId: currentUser.studentId,
        studentName: currentUser.name,
        hallName: activeApp?.seatOffer?.hallName || 'Yunus Khan Scholar Garden- 01 (BLOCK-A)',
        amount,
        feeType: 'trimester_rent',
        trimesterName: trimester.trimesterName,
        method,
        purpose: `Trimester Seat Fee (${trimester.trimesterName})`
      });
      await refreshAll();
      showToast(
        `Trimester payment of BDT ${amount.toLocaleString()} succeeded (${tx?.trxId || 'Confirmed'}).`,
        'success',
        'Trimester Payment Confirmed'
      );
    } catch (err) {
      showToast(err.message || 'Payment failed.', 'danger', 'Payment Error');
    }
  };

  const handleRenewTrimester = async (method = 'bKash Gateway') => {
    try {
      const amount = activeApp?.seatOffer?.trimesterRent || DEFAULT_TRIMESTER_FEE_BDT;
      const nextPeriod = computeNextTrimesterPeriod(seatValidUntil);
      const tx = await renewTrimester({
        studentId: currentUser.studentId,
        amount,
        method,
        trimesterName: nextPeriod.trimesterName
      });
      await refreshAll();
      showToast(
        `Seat renewed for ${nextPeriod.trimesterName} (Valid until ${nextPeriod.seatValidUntil}). Trx: ${tx?.trxId || 'Confirmed'}`,
        'success',
        'Seat Renewed'
      );
    } catch (err) {
      showToast(err.message || 'Trimester renewal failed.', 'danger', 'Renewal Error');
    }
  };

  const handleOfflinePaymentSubmit = async (e) => {
    e.preventDefault();
    try {
      const trimester = getTrimesterPeriod();
      await submitOfflinePayment({
        studentId: currentUser.studentId,
        studentName: currentUser.name,
        hallName: activeApp?.seatOffer?.hallName || 'Yunus Khan Scholar Garden- 01 (BLOCK-A)',
        feeType: 'trimester_rent',
        trimesterName: trimester.trimesterName,
        ...offlineSlip
      });
      await refreshAll();
      setOfflineSlip({ bankName: 'Dutch-Bangla Bank', slipNumber: '', amount: DEFAULT_TRIMESTER_FEE_BDT });
      showToast('Offline bank deposit slip submitted for Accounts verification.', 'success', 'Slip Recorded');
    } catch (err) {
      showToast(err.message || 'Failed to record slip.', 'danger');
    }
  };

  const handleCreateRequest = async (e) => {
    e.preventDefault();
    await submitStudentRequest({
      ...reqForm,
      studentId: currentUser.studentId,
      studentName: currentUser.name,
      hallName: currentUser?.activeAllocation?.hallName || activeApp?.seatOffer?.hallName || 'Yunus Khan Scholar Garden- 01 (BLOCK-A)',
      roomNumber: currentUser?.activeAllocation?.roomNumber || activeApp?.seatOffer?.roomNumber || 'TBA'
    });
    setReqForm({ type: 'Maintenance', category: 'Electrical', title: '', description: '', priority: 'Medium' });
    showToast('Support request submitted.', 'success', 'Request Logged');
  };

  const totalPaid = studentPayments
    .filter((p) => p.status === 'Successful' || p.status === 'success')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const latestPaidPayment = studentPayments.find(
    (p) => (p.status === 'Successful' || p.status === 'success') && p.seatValidUntil
  );
  const currentTrimester = getTrimesterPeriod();
  const seatValidUntil = latestPaidPayment?.seatValidUntil || currentUser?.activeAllocation?.seatValidUntil || null;
  const trimesterPaymentStatus = getOccupancyPaymentStatus(seatValidUntil);
  const nextPeriod = computeNextTrimesterPeriod(seatValidUntil);
  const trimesterSummary = {
    currentTrimesterName: latestPaidPayment?.trimesterName || currentTrimester.trimesterName,
    seatValidUntil,
    nextPaymentDueDate: seatValidUntil ? nextPeriod.paymentPeriodStart : currentTrimester.paymentPeriodStart,
    nextTrimesterName: nextPeriod.trimesterName,
    status: trimesterPaymentStatus,
    feeAmount: activeApp?.seatOffer?.trimesterRent || DEFAULT_TRIMESTER_FEE_BDT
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
        <StudentOverviewPage
          currentUser={currentUser}
          activeApp={activeApp}
          totalPaid={totalPaid}
          trimesterSummary={trimesterSummary}
          studentPayments={studentPayments}
          profileCompleteness={profileCompleteness}
          correctionData={correctionData}
          studentNotifications={studentNotifications}
          showDeclineBox={showDeclineBox}
          setShowDeclineBox={setShowDeclineBox}
          declineReason={declineReason}
          setDeclineReason={setDeclineReason}
          handleAcceptOffer={handleAcceptOffer}
          handleDeclineOffer={handleDeclineOffer}
          handlePayNow={handlePayNow}
          handleResubmitDoc={handleResubmitDoc}
          onOpenSlip={() => setSlipOpen(true)}
          onNavigateTab={setActiveTab}
        />
      )}

      {activeTab === 'application' && (
        <StudentApplicationPage
          activeApp={activeApp}
          eligibleHalls={eligibleHalls}
          profileCompleteness={profileCompleteness}
          onOpenSlip={() => setSlipOpen(true)}
          onGoToProfile={() => setActiveTab('profile')}
          onAcceptOffer={handleAcceptOffer}
          onDeclineOffer={handleDeclineOffer}
          onPayNow={handlePayNow}
          onRefreshData={() => {
            loadStudentExtras();
            refreshAll();
          }}
        />
      )}

      {activeTab === 'payments' && (
        <StudentPaymentsPage
          studentPayments={studentPayments}
          offlineSlip={offlineSlip}
          setOfflineSlip={setOfflineSlip}
          handlePayNow={handlePayNow}
          handleRenewTrimester={handleRenewTrimester}
          trimesterSummary={trimesterSummary}
          handleOfflinePaymentSubmit={handleOfflinePaymentSubmit}
          onSelectReceipt={setSelectedReceipt}
        />
      )}

      {activeTab === 'requests' && (
        <StudentRequestsPage
          reqForm={reqForm}
          setReqForm={setReqForm}
          studentRequests={studentRequests}
          handleCreateRequest={handleCreateRequest}
        />
      )}

      {activeTab === 'notices' && <StudentNoticesPage notices={notices} />}

      {activeTab === 'profile' && (
        <StudentProfilePage
          onProfileUpdated={(data) => {
            if (data?.completeness) setProfileCompleteness(data.completeness);
          }}
        />
      )}

      <AcknowledgementSlipModal isOpen={slipOpen} onClose={() => setSlipOpen(false)} application={activeApp} />
      <PaymentReceiptModal isOpen={Boolean(selectedReceipt)} onClose={() => setSelectedReceipt(null)} transaction={selectedReceipt} />
    </PortalShell>
  );
}

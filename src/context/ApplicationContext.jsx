import React, { createContext, useContext, useEffect, useState } from 'react';
import { mockHalls } from '../data/mockHalls';
import { mockApplications, APPLICATION_STATUS } from '../data/mockApplications';
import { mockCycles } from '../data/mockCycles';
import { mockPayments } from '../data/mockPayments';
import { mockRequests, mockNotices } from '../data/mockRequests';
import { mockAuditLogs } from '../data/mockAuditLogs';
import { apiRequest } from '../api/client';

const ApplicationContext = createContext(null);

export function ApplicationProvider({ children }) {
  const [halls, setHalls] = useState(mockHalls);
  const [applications, setApplications] = useState(mockApplications);
  const [cycles, setCycles] = useState(mockCycles);
  const [payments, setPayments] = useState(mockPayments);
  const [requests, setRequests] = useState(mockRequests);
  const [notices, setNotices] = useState(mockNotices);
  const [auditLogs, setAuditLogs] = useState(mockAuditLogs);

  const refreshAll = async () => {
    try {
      const [hRes, aRes, cRes, pRes, rRes, nRes, lRes] = await Promise.all([
        apiRequest('/halls'),
        apiRequest('/applications'),
        apiRequest('/cycles'),
        apiRequest('/payments'),
        apiRequest('/requests'),
        apiRequest('/notices'),
        apiRequest('/audit-logs')
      ]);
      if (hRes.halls?.length) setHalls(hRes.halls);
      if (aRes.applications) setApplications(aRes.applications);
      if (cRes.cycles?.length) setCycles(cRes.cycles);
      if (pRes.payments) setPayments(pRes.payments);
      if (rRes.requests) setRequests(rRes.requests);
      if (nRes.notices) setNotices(nRes.notices);
      if (lRes.auditLogs) setAuditLogs(lRes.auditLogs);
    } catch {
      // Keep mock defaults if backend is offline
    }
  };

  useEffect(() => {
    refreshAll();
    const tick = () => {
      if (document.visibilityState === 'visible') {
        refreshAll();
      }
    };
    const interval = setInterval(tick, 5000);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  const studentApplication = applications.find((a) => a.studentId === '221-15-5842') || applications[0];

  const addAuditLog = (action, target, user, role, justification) => {
    const newLog = {
      id: `log_${Date.now()}`,
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
      user: user || 'Authorized User',
      role: role || 'Administrator',
      action,
      target,
      ipAddress: '10.20.14.32 (Authorized Subnet)',
      justification: justification || 'Administrative system operation.'
    };
    setAuditLogs((prev) => [newLog, ...prev]);
  };

  const submitApplication = async (appData) => {
    const { application } = await apiRequest('/applications', {
      method: 'POST',
      body: JSON.stringify(appData)
    });
    setApplications((prev) => [application, ...prev]);
    return application;
  };

  const editApplication = async (appId, updates) => {
    const { application } = await apiRequest(`/applications/${appId}`, {
      method: 'PATCH',
      body: JSON.stringify(updates)
    });
    setApplications((prev) => prev.map((a) => (a.id === appId ? application : a)));
    return application;
  };

  const withdrawApplication = async (appId, reason) => {
    const { application } = await apiRequest(`/applications/${appId}/withdraw`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
    setApplications((prev) => prev.map((a) => (a.id === appId ? application : a)));
    return application;
  };

  const resubmitApplication = async (appId, payload) => {
    const { application } = await apiRequest(`/applications/${appId}/resubmit`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    setApplications((prev) => prev.map((a) => (a.id === appId ? application : a)));
    return application;
  };

  const manualRankAdjustment = async (appId, payload) => {
    const { application } = await apiRequest(`/applications/${appId}/rank`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
    setApplications((prev) => prev.map((a) => (a.id === appId ? application : a)));
    return application;
  };

  const acceptSeatOffer = async (appId) => {
    try {
      const { application } = await apiRequest(`/applications/${appId}/accept`, { method: 'POST' });
      setApplications((prev) => prev.map((a) => (a.id === appId ? application : a)));
      return application;
    } catch {
      setApplications((prev) =>
        prev.map((app) =>
          app.id === appId
            ? { ...app, status: APPLICATION_STATUS.ACCEPTED, currentStepIndex: 8 }
            : app
        )
      );
    }
  };

  const declineSeatOffer = async (appId, reason) => {
    try {
      const { application, promotedApplication } = await apiRequest(`/applications/${appId}/decline`, {
        method: 'POST',
        body: JSON.stringify({ reason })
      });
      setApplications((prev) =>
        prev.map((a) => {
          if (a.id === appId) return application;
          if (promotedApplication && a.id === promotedApplication.id) return promotedApplication;
          return a;
        })
      );
      return { application, promotedApplication };
    } catch {
      setApplications((prev) =>
        prev.map((app) =>
          app.id === appId ? { ...app, status: APPLICATION_STATUS.DECLINED } : app
        )
      );
    }
  };

  const processPayment = async (paymentData) => {
    const { payment } = await apiRequest('/payments', {
      method: 'POST',
      body: JSON.stringify(paymentData)
    });
    setPayments((prev) => [payment, ...prev]);
    const { applications: refreshed } = await apiRequest('/applications');
    setApplications(refreshed);
    return payment;
  };

  const renewTrimester = async (renewalData) => {
    const { payment } = await apiRequest('/payments/renew', {
      method: 'POST',
      body: JSON.stringify(renewalData)
    });
    setPayments((prev) => [payment, ...prev]);
    const { applications: refreshed } = await apiRequest('/applications');
    setApplications(refreshed);
    return payment;
  };

  const submitOfflinePayment = async (paymentData) => {
    const { payment } = await apiRequest('/payments/offline', {
      method: 'POST',
      body: JSON.stringify(paymentData)
    });
    setPayments((prev) => [payment, ...prev]);
    return payment;
  };

  const verifyOfflinePayment = async (paymentId, decision) => {
    const { payment } = await apiRequest(`/payments/${paymentId}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ decision })
    });
    setPayments((prev) => prev.map((p) => (p.id === paymentId ? payment : p)));
    return payment;
  };

  const submitStudentRequest = async (reqData) => {
    try {
      const { request } = await apiRequest('/requests', {
        method: 'POST',
        body: JSON.stringify(reqData)
      });
      setRequests((prev) => [request, ...prev]);
      return request;
    } catch {
      const newReq = {
        id: `req_${Date.now()}`,
        ...reqData,
        submittedAt: new Date().toISOString().replace('T', ' ').substring(0, 16),
        status: 'Open'
      };
      setRequests((prev) => [newReq, ...prev]);
      return newReq;
    }
  };

  const updateVerification = async (appId, decision, remarks, officerName, options = {}) => {
    try {
      const payload = { decision, remarks, officerName };
      if (typeof options.autoBook === 'boolean') {
        payload.autoBook = options.autoBook;
      }
      const { application, autoBooking } = await apiRequest(`/applications/${appId}/verify`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });
      setApplications((prev) => prev.map((a) => (a.id === appId ? application : a)));
      if (autoBooking?.booked) {
        refreshAll();
      }
      return { application, autoBooking };
    } catch {
      addAuditLog(`VERIFICATION_${decision.toUpperCase()}`, `App ${appId}`, officerName, 'Verification Officer', remarks);
      return null;
    }
  };

  const updateSeatStatus = async (hallId, floorNumber, roomNumber, seatId, newStatus, extraData = {}) => {
    try {
      const { hall } = await apiRequest(`/halls/${hallId}/seats`, {
        method: 'PATCH',
        body: JSON.stringify({ floorNumber, roomNumber, seatId, newStatus, extraData })
      });
      setHalls((prev) => prev.map((h) => (h.id === hallId ? hall : h)));
      return hall;
    } catch {
      addAuditLog('SEAT_STATUS_UPDATED', `${hallId} Room ${roomNumber} Seat ${seatId}`, 'Engr. M. A. Hasan', 'Hall Warden', `Changed to ${newStatus}`);
    }
  };

  const checkInStudent = async (studentId, hallId, roomNumber, seatId) => {
    try {
      await apiRequest('/applications/check-in', {
        method: 'POST',
        body: JSON.stringify({ studentId, hallId, roomNumber, seatId })
      });
      const { applications: refreshed } = await apiRequest('/applications');
      setApplications(refreshed);
    } catch {
      addAuditLog('STUDENT_CHECKED_IN', `Student ${studentId}`, 'Engr. M. A. Hasan', 'Hall Warden', `Allocated Room ${roomNumber}`);
    }
  };

  const checkOutStudent = async (studentId, reason) => {
    await apiRequest('/applications/check-out', {
      method: 'POST',
      body: JSON.stringify({ studentId, reason })
    });
    await refreshAll();
  };

  const createCycle = async (cycleData) => {
    const { cycle } = await apiRequest('/cycles', {
      method: 'POST',
      body: JSON.stringify(cycleData)
    });
    setCycles((prev) => [cycle, ...prev]);
    return cycle;
  };

  const cloneCycle = async (cycleId) => {
    const { cycle } = await apiRequest(`/cycles/${cycleId}/clone`, {
      method: 'POST',
      body: JSON.stringify({})
    });
    setCycles((prev) => [cycle, ...prev]);
    return cycle;
  };

  const extendCycleDeadline = async (cycleId, applicationEnd, reason) => {
    const { cycle } = await apiRequest(`/cycles/${cycleId}/deadline`, {
      method: 'PATCH',
      body: JSON.stringify({ applicationEnd, reason })
    });
    setCycles((prev) => prev.map((c) => (c.id === cycleId ? cycle : c)));
    return cycle;
  };

  const runSmartAllocation = async (cycleId) => {
    const res = await apiRequest(`/cycles/${cycleId}/run-allocation`, {
      method: 'POST'
    });
    if (res.applications) setApplications(res.applications);
    if (res.halls) setHalls(res.halls);
    return res.summary;
  };

  const updateScoringWeights = async (cycleId, newWeights, justification) => {
    try {
      const { cycle } = await apiRequest(`/cycles/${cycleId}/weights`, {
        method: 'PATCH',
        body: JSON.stringify({ scoringWeights: newWeights, justification })
      });
      setCycles((prev) => prev.map((c) => (c.id === cycleId ? cycle : c)));
    } catch {
      setCycles((prev) => prev.map((c) => (c.id === cycleId ? { ...c, scoringWeights: newWeights } : c)));
    }
  };

  const publishMeritList = async (cycleId, justification) => {
    try {
      const { cycle } = await apiRequest(`/cycles/${cycleId}/publish-merit`, {
        method: 'POST',
        body: JSON.stringify({ justification })
      });
      setCycles((prev) => prev.map((c) => (c.id === cycleId ? cycle : c)));
    } catch {
      setCycles((prev) => prev.map((c) => (c.id === cycleId ? { ...c, status: 'Merit Published' } : c)));
    }
  };

  const updateStudentRequest = async (reqId, updates) => {
    try {
      const { request } = await apiRequest(`/requests/${reqId}`, {
        method: 'PATCH',
        body: JSON.stringify(updates)
      });
      setRequests((prev) => prev.map((r) => (r.id === reqId ? request : r)));
      return request;
    } catch {
      setRequests((prev) => prev.map((r) => (r.id === reqId ? { ...r, ...updates } : r)));
    }
  };

  const publishNotice = async (noticeData) => {
    try {
      const { notice } = await apiRequest('/notices', {
        method: 'POST',
        body: JSON.stringify(noticeData)
      });
      setNotices((prev) => [notice, ...prev]);
      return notice;
    } catch {
      const fallback = {
        id: `notice_${Date.now()}`,
        ...noticeData,
        publishedAt: new Date().toISOString().replace('T', ' ').substring(0, 16)
      };
      setNotices((prev) => [fallback, ...prev]);
      return fallback;
    }
  };

  return (
    <ApplicationContext.Provider
      value={{
        halls,
        applications,
        cycles,
        payments,
        requests,
        notices,
        auditLogs,
        studentApplication,
        refreshAll,
        submitApplication,
        editApplication,
        withdrawApplication,
        resubmitApplication,
        manualRankAdjustment,
        acceptSeatOffer,
        declineSeatOffer,
        processPayment,
        renewTrimester,
        submitOfflinePayment,
        verifyOfflinePayment,
        submitStudentRequest,
        updateStudentRequest,
        publishNotice,
        updateVerification,
        updateSeatStatus,
        checkInStudent,
        checkOutStudent,
        createCycle,
        cloneCycle,
        extendCycleDeadline,
        runSmartAllocation,
        updateScoringWeights,
        publishMeritList,
        addAuditLog,
        refreshAll
      }}
    >
      {children}
    </ApplicationContext.Provider>
  );
}

export function useApplications() {
  const context = useContext(ApplicationContext);
  if (!context) {
    throw new Error('useApplications must be used within an ApplicationProvider');
  }
  return context;
}

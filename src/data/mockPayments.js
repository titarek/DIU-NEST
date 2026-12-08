export const mockPayments = [
  {
    id: 'tx_9841',
    trxId: 'TXN-BK-20261102-841',
    studentId: '221-15-5842',
    studentName: 'Tanvir Ahmed',
    hallName: 'Yunus Khan Scholar Garden- 01 (BLOCK-A)',
    seatLabel: 'Rm 301 (B)',
    trimesterName: 'Fall 2026',
    paymentPeriodStart: '2026-09-01',
    paymentPeriodEnd: '2026-12-31',
    seatValidUntil: '2026-12-31',
    isPeriodActive: false,
    occupancyStatus: 'unpaid',
    amount: 21000,
    feeType: 'trimester_rent',
    purpose: 'Trimester Seat Fee & Caution Deposit (Fall 2026 — 4 Months)',
    paymentMethod: 'bKash Gateway',
    paymentDate: '2026-11-09 14:22',
    status: 'Pending',
    receiptNumber: 'DIU-REC-2026-9841',
    breakdown: [
      { item: 'Trimester Seat Fee (Fall 2026 · 4 Months)', amount: 18000 },
      { item: 'Refundable Security Deposit', amount: 3000 }
    ]
  },
  {
    id: 'tx_9612',
    trxId: 'TXN-NAGAD-20261028-612',
    studentId: '213-15-4819',
    studentName: 'Fahim Shahriar',
    hallName: 'Yunus Khan Scholar Garden- 01 (BLOCK-A)',
    seatLabel: 'Rm 204 (A)',
    trimesterName: 'Fall 2026',
    paymentPeriodStart: '2026-09-01',
    paymentPeriodEnd: '2026-12-31',
    seatValidUntil: '2026-12-31',
    isPeriodActive: true,
    occupancyStatus: 'active',
    amount: 22000,
    feeType: 'trimester_rent',
    purpose: 'Trimester Seat Fee & Caution Deposit (Fall 2026 — 4 Months)',
    paymentMethod: 'Nagad Online',
    paymentDate: '2026-10-28 11:15',
    status: 'Successful',
    receiptNumber: 'DIU-REC-2026-9612',
    breakdown: [
      { item: 'Trimester Seat Fee (Fall 2026 · 4 Months)', amount: 18000 },
      { item: 'Caution Deposit', amount: 4000 }
    ]
  },
  {
    id: 'tx_9501',
    trxId: 'TXN-BANK-20261015-501',
    studentId: '211-15-4301',
    studentName: 'Sabbir Ahmed',
    hallName: 'Yunus Khan Scholar Garden- 01 (BLOCK-A)',
    seatLabel: 'Rm 105 (C)',
    trimesterName: 'Fall 2026',
    paymentPeriodStart: '2026-09-01',
    paymentPeriodEnd: '2026-12-31',
    seatValidUntil: '2026-12-31',
    isPeriodActive: true,
    occupancyStatus: 'active',
    amount: 18000,
    feeType: 'trimester_rent',
    purpose: 'Trimester Seat Fee (Fall 2026 — 4 Months)',
    paymentMethod: 'DBBL Nexus Gateway',
    paymentDate: '2026-10-15 09:30',
    status: 'Successful',
    receiptNumber: 'DIU-REC-2026-9501',
    breakdown: [
      { item: 'Trimester Seat Fee (Fall 2026 · 4 Months)', amount: 18000 }
    ]
  },
  {
    id: 'tx_9410',
    trxId: 'TXN-MANUAL-20261108-410',
    studentId: '223-15-6012',
    studentName: 'Al Amin',
    hallName: 'Yunus Khan Scholar Garden- 01 (BLOCK-A)',
    seatLabel: 'Rm 201 (A)',
    trimesterName: 'Fall 2026',
    paymentPeriodStart: '2026-09-01',
    paymentPeriodEnd: '2026-12-31',
    seatValidUntil: '2026-12-31',
    isPeriodActive: false,
    occupancyStatus: 'unpaid',
    amount: 18000,
    feeType: 'trimester_rent',
    purpose: 'Trimester Seat Fee (Fall 2026 — 4 Months)',
    paymentMethod: 'Bank Deposit Slip (Offline)',
    paymentDate: '2026-11-08 15:40',
    status: 'Under Verification',
    receiptNumber: 'DIU-REC-PENDING-410',
    slipImageUrl: 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=600&q=80',
    bankBranch: 'Uttara Bank Ltd, Daffodil Smart City Branch',
    slipNumber: 'DEP-8849102'
  }
];

export const mockFeeStructure = [
  { id: 'fee_1', title: '4-Bed Shared Room Fee', type: 'Trimester (4 Months)', amount: 16000, hallType: 'All Halls', status: 'Active' },
  { id: 'fee_2', title: '2-Bed Standard Room Fee', type: 'Trimester (4 Months)', amount: 18000, hallType: 'All Halls', status: 'Active' },
  { id: 'fee_3', title: 'Single Deluxe Room Fee', type: 'Trimester (4 Months)', amount: 18000, hallType: 'Male Halls', status: 'Active' },
  { id: 'fee_4', title: 'Single Premium (Female) Room Fee', type: 'Trimester (4 Months)', amount: 19200, hallType: 'Female Halls', status: 'Active' },
  { id: 'fee_5', title: 'Hall Security Caution Deposit', type: 'One-time (Refundable)', amount: 5000, hallType: 'All Halls', status: 'Active' },
  { id: 'fee_6', title: 'Hall Identity & RFID Smart Card Fee', type: 'One-time', amount: 300, hallType: 'All Halls', status: 'Active' }
];

export const mockStudentDues = [
  { studentId: '221-15-5842', studentName: 'Tanvir Ahmed', hallName: 'Yunus Khan Scholar Garden- 01 (BLOCK-A)', roomNo: '301-B', totalDue: 21000, dueReason: 'Fall 2026 Trimester Fee & Security Deposit', deadline: '2026-11-14', status: 'Unpaid' },
  { studentId: '223-15-6012', studentName: 'Al Amin', hallName: 'Yunus Khan Scholar Garden- 01 (BLOCK-A)', roomNo: '201-A', totalDue: 18000, dueReason: 'Fall 2026 Trimester Fee (Bank Slip Awaiting Approval)', deadline: '2026-11-10', status: 'Processing' },
  { studentId: '212-15-4422', studentName: 'Mahmudul Hasan', hallName: 'Yunus Khan Scholar Garden- 01 (BLOCK-A)', roomNo: 'G01-B', totalDue: 18000, dueReason: 'Trimester Renewal Overdue', deadline: '2026-11-09', status: 'Overdue' }
];

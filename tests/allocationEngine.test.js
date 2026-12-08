import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkEligibility,
  computeMeritScore,
  runSmartAllocation
} from '../server/services/allocationEngine.js';

const sampleCycle = {
  id: 'cycle_fall_2026',
  title: 'Fall 2026',
  eligibilityRules: { minCgpa: 2.5 },
  scoringWeights: {
    cgpaWeight: 40,
    distanceWeight: 25,
    financialNeedWeight: 20,
    extracurricularWeight: 10,
    quotaBonusPoints: 5
  }
};

const sampleHalls = [
  {
    id: 'yksg-01-a',
    name: 'Yunus Khan Scholar Garden-01',
    type: 'Male',
    totalCapacity: 2,
    allocatedCount: 1,
    availableCount: 1,
    floors: [
      {
        floorNumber: 1,
        floorName: '1st Floor',
        rooms: [
          {
            roomNumber: '101',
            type: '4-Bed Shared',
            monthlyRent: 3200,
            beds: [
              { id: 'b1', label: 'Bed A', status: 'available' },
              { id: 'b2', label: 'Bed B', status: 'occupied' }
            ]
          }
        ]
      }
    ]
  },
  {
    id: 'rasg-01',
    name: 'Rowshan Ara Scholar Garden-01',
    type: 'Female',
    totalCapacity: 1,
    allocatedCount: 0,
    availableCount: 1,
    floors: [
      {
        floorNumber: 1,
        floorName: '1st Floor',
        rooms: [
          {
            roomNumber: '201',
            type: '4-Bed Shared',
            monthlyRent: 3200,
            beds: [{ id: 'f1', label: 'Bed A', status: 'maintenance' }]
          }
        ]
      }
    ]
  }
];

test('checkEligibility enforces min CGPA, duplicate application (BR-01), and gender-hall match (BR-02)', () => {
  const lowCgpa = checkEligibility(
    { studentId: '221-15-0001', cgpa: 2.1, gender: 'Male', hallPreferences: [{ hallId: 'yksg-01-a' }] },
    sampleCycle,
    [],
    sampleHalls
  );
  assert.equal(lowCgpa.eligible, false);
  assert.match(lowCgpa.reasons[0], /below the cycle minimum/i);

  const wrongGenderHall = checkEligibility(
    { studentId: '221-15-0002', cgpa: 3.6, gender: 'Female', hallPreferences: [{ hallId: 'yksg-01-a' }] },
    sampleCycle,
    [],
    sampleHalls
  );
  assert.equal(wrongGenderHall.eligible, false);
  assert.match(wrongGenderHall.reasons[0], /Male students only/i);

  const duplicate = checkEligibility(
    { studentId: '221-15-5842', cgpa: 3.8, gender: 'Male', hallPreferences: [{ hallId: 'yksg-01-a' }] },
    sampleCycle,
    [{ studentId: '221-15-5842', cycleId: 'cycle_fall_2026', appNumber: 'DIU-100', status: 'Submitted' }],
    sampleHalls
  );
  assert.equal(duplicate.eligible, false);
  assert.match(duplicate.reasons[0], /already exists/i);
});

test('computeMeritScore calculates deterministic weighted breakdown out of 100', () => {
  const score = computeMeritScore(
    {
      cgpa: 4.0,
      distanceKm: 250,
      annualFamilyIncome: 0,
      extracurricularScore: 10,
      specialCategory: 'Scholarship'
    },
    sampleCycle.scoringWeights
  );
  assert.equal(score.cgpaScore, 40);
  assert.equal(score.distanceScore, 25);
  assert.equal(score.financialNeedScore, 20);
  assert.equal(score.extracurricularScore, 10);
  assert.equal(score.quotaBonus, 5);
  assert.equal(score.totalScore, 100);
});

test('runSmartAllocation ranks verified applicants, avoids maintenance beds (BR-10), and waitlists overflow', () => {
  const apps = [
    {
      id: 'app_1',
      appNumber: 'DIU-1',
      studentId: '221-15-1001',
      studentName: 'Applicant Low',
      gender: 'Male',
      cgpa: 3.1,
      distanceKm: 40,
      annualFamilyIncome: 500000,
      status: 'Verified',
      submissionDate: '2026-10-01 10:00',
      hallPreferences: [{ hallId: 'yksg-01-a', roomType: '4-Bed Shared' }]
    },
    {
      id: 'app_2',
      appNumber: 'DIU-2',
      studentId: '221-15-1002',
      studentName: 'Applicant High',
      gender: 'Male',
      cgpa: 3.9,
      distanceKm: 260,
      annualFamilyIncome: 200000,
      status: 'Verified',
      submissionDate: '2026-10-02 10:00',
      hallPreferences: [{ hallId: 'yksg-01-a', roomType: '4-Bed Shared' }]
    },
    {
      id: 'app_3',
      appNumber: 'DIU-3',
      studentId: '221-15-1003',
      studentName: 'Applicant Maintenance',
      gender: 'Female',
      cgpa: 3.95,
      distanceKm: 200,
      annualFamilyIncome: 200000,
      status: 'Verified',
      submissionDate: '2026-10-01 09:00',
      hallPreferences: [{ hallId: 'rasg-01', roomType: '4-Bed Shared' }]
    }
  ];

  const result = runSmartAllocation(apps, sampleHalls, sampleCycle);
  assert.equal(result.summary.processed, 3);
  assert.equal(result.summary.offersCreated, 1);
  assert.equal(result.summary.waitlistedCount, 2);

  const high = result.applications.find((a) => a.id === 'app_2');
  const low = result.applications.find((a) => a.id === 'app_1');
  const female = result.applications.find((a) => a.id === 'app_3');

  assert.equal(high.status, 'Seat Offered');
  assert.equal(high.seatOffer.seatId, 'b1');
  assert.equal(low.status, 'Waitlisted');
  assert.equal(female.status, 'Waitlisted'); // Only bed in rasg-01 is in maintenance (BR-10)
});

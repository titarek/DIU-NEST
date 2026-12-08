/**
 * DIU Nest — Deterministic & Explainable Smart Allocation Engine (SRS Section 9.3)
 * Implements FR-APP-04/05, FR-RANK-01..05, FR-SEAT-02..04, and Business Rules BR-01..10.
 */

export function checkEligibility(applicant, cycle, existingApplications = [], halls = []) {
  const reasons = [];
  const minCgpa = cycle?.eligibilityRules?.minCgpa ?? 2.5;

  if (Number(applicant.cgpa ?? 3.5) < minCgpa) {
    reasons.push(`CGPA (${applicant.cgpa}) is below the cycle minimum of ${minCgpa.toFixed(2)}.`);
  }

  if (applicant.hasBlockingDues) {
    reasons.push('Student has blocking outstanding university dues (BR-03).');
  }

  const activeStatuses = [
    'Draft',
    'Submitted',
    'Under Verification',
    'Correction Required',
    'Verified',
    'Scored & Ranked',
    'Shortlisted',
    'Waitlisted',
    'Seat Offered',
    'Accepted',
    'Allocated',
    'Checked-in'
  ];

  const duplicate = existingApplications.find(
    (a) =>
      a.studentId === applicant.studentId &&
      a.cycleId === (cycle?.id || applicant.cycleId) &&
      activeStatuses.includes(a.status)
  );
  if (duplicate) {
    reasons.push(`Active application (${duplicate.appNumber}) already exists for this cycle (BR-01).`);
  }

  const prefHallId = applicant.hallPreferences?.[0]?.hallId;
  if (prefHallId && halls.length > 0 && applicant.gender) {
    const hall = halls.find((h) => h.id === prefHallId);
    if (hall && hall.type && hall.type.toLowerCase() !== applicant.gender.toLowerCase()) {
      reasons.push(`${hall.name} is designated for ${hall.type} students only (BR-02).`);
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons
  };
}

export function computeMeritScore(app, weights = {}) {
  const w = {
    cgpaWeight: Number(weights.cgpaWeight ?? 40),
    distanceWeight: Number(weights.distanceWeight ?? 25),
    financialNeedWeight: Number(weights.financialNeedWeight ?? 20),
    extracurricularWeight: Number(weights.extracurricularWeight ?? 10),
    quotaBonusPoints: Number(weights.quotaBonusPoints ?? 5)
  };

  const cgpa = Math.min(4.0, Math.max(0, Number(app.cgpa ?? 3.5)));
  const distanceKm = Math.min(250, Math.max(0, Number(app.distanceKm ?? 45)));
  const income = Math.max(0, Number(app.annualFamilyIncome ?? 360000));

  const cgpaScore = Number(((cgpa / 4.0) * w.cgpaWeight).toFixed(2));
  const distanceScore = Number(((distanceKm / 250) * w.distanceWeight).toFixed(2));
  const incomeRatio = 1 - Math.min(1, income / 800000);
  const financialNeedScore = Number((incomeRatio * w.financialNeedWeight).toFixed(2));
  const extracurricularScore = Number(
    (app.extracurricularScore !== undefined
      ? Math.min(w.extracurricularWeight, Number(app.extracurricularScore))
      : cgpa >= 3.7
        ? w.extracurricularWeight * 0.85
        : w.extracurricularWeight * 0.55
    ).toFixed(2)
  );
  const quotaBonus =
    app.specialCategory && app.specialCategory !== 'None' ? w.quotaBonusPoints : 0;

  const totalScore = Number(
    (cgpaScore + distanceScore + financialNeedScore + extracurricularScore + quotaBonus).toFixed(2)
  );

  return {
    cgpaScore,
    distanceScore,
    financialNeedScore,
    extracurricularScore,
    quotaBonus,
    totalScore
  };
}

export function findAvailableBedInHalls(halls, preferredHallId, gender, preferredRoomType) {
  const sameGenderHalls = halls.filter(
    (h) => !gender || !h.type || h.type.toLowerCase() === gender.toLowerCase()
  );

  const orderedHalls = [
    ...sameGenderHalls.filter((h) => h.id === preferredHallId),
    ...sameGenderHalls.filter((h) => h.id !== preferredHallId)
  ];

  for (const hall of orderedHalls) {
    for (const floor of hall.floors || []) {
      for (const room of floor.rooms || []) {
        if (preferredRoomType && room.type !== preferredRoomType) continue;
        const bed = (room.beds || []).find((b) => b.status === 'available');
        if (bed) {
          return { hall, floor, room, bed };
        }
      }
    }
    // Fallback to any room type in same hall
    for (const floor of hall.floors || []) {
      for (const room of floor.rooms || []) {
        const bed = (room.beds || []).find((b) => b.status === 'available');
        if (bed) {
          return { hall, floor, room, bed };
        }
      }
    }
  }

  return null;
}

export function recalculateHallCounts(hall) {
  let available = 0;
  let allocated = 0;
  let total = 0;

  for (const floor of hall.floors || []) {
    for (const room of floor.rooms || []) {
      for (const bed of room.beds || []) {
        total += 1;
        if (bed.status === 'available') available += 1;
        if (bed.status === 'occupied' || bed.status === 'reserved') allocated += 1;
      }
    }
  }

  if (total === 0) return hall;

  return {
    ...hall,
    availableCount: available,
    allocatedCount: allocated
  };
}

export function runSmartAllocation(applications, halls, cycle, { actorName = 'Smart Allocation Engine', now } = {}) {
  const timestamp = now || new Date().toISOString().replace('T', ' ').substring(0, 16);
  const weights = cycle?.scoringWeights || {};
  const rankableStatuses = ['Verified', 'Scored & Ranked', 'Waitlisted', 'Shortlisted'];

  const updatedHalls = halls.map((h) => JSON.parse(JSON.stringify(h)));
  const pool = applications
    .filter((a) => rankableStatuses.includes(a.status))
    .map((a) => ({
      ...a,
      meritScore: computeMeritScore(a, weights)
    }));

  // BR-06 Tie-breaking: totalScore DESC -> distanceScore DESC -> cgpa DESC -> submissionDate ASC
  pool.sort((a, b) => {
    if (b.meritScore.totalScore !== a.meritScore.totalScore) {
      return b.meritScore.totalScore - a.meritScore.totalScore;
    }
    if (b.meritScore.distanceScore !== a.meritScore.distanceScore) {
      return b.meritScore.distanceScore - a.meritScore.distanceScore;
    }
    if (Number(b.cgpa || 0) !== Number(a.cgpa || 0)) {
      return Number(b.cgpa || 0) - Number(a.cgpa || 0);
    }
    return String(a.submissionDate || '').localeCompare(String(b.submissionDate || ''));
  });

  const expiryDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().substring(0, 10);
  const totalApplicants = pool.length;
  const allocatedApps = [];
  let offersCreated = 0;
  let waitlistedCount = 0;

  pool.forEach((app, idx) => {
    const rank = idx + 1;
    const pref = app.hallPreferences?.[0] || {};
    const match = findAvailableBedInHalls(updatedHalls, pref.hallId, app.gender, pref.roomType);

    if (match) {
      match.bed.status = 'reserved';
      match.bed.reservedFor = app.studentId;
      offersCreated += 1;

      const updatedApp = {
        ...app,
        status: 'Seat Offered',
        currentStepIndex: 7,
        meritScore: {
          ...app.meritScore,
          rank,
          totalApplicants,
          meritCategory: 'Shortlisted'
        },
        seatOffer: {
          hallId: match.hall.id,
          hallName: match.hall.name,
          floorName: match.floor.floorName,
          roomNumber: match.room.roomNumber,
          roomType: match.room.type,
          seatId: match.bed.id,
          seatNumber: match.bed.label,
          trimesterRent: match.room.trimesterRent || match.room.monthlyRent * 4 || 18000,
          totalInitialPayable: (match.room.trimesterRent || 18000) + 5000,
          expiryDate,
          status: 'Pending Acceptance'
        },
        timeline: [
          ...(app.timeline || []),
          {
            status: 'Scored & Ranked',
            timestamp,
            actor: actorName,
            remarks: `Computed merit score ${app.meritScore.totalScore}/100 (Rank #${rank}).`
          },
          {
            status: 'Seat Offered',
            timestamp,
            actor: actorName,
            remarks: `Provisional offer generated for ${match.hall.name}, Room ${match.room.roomNumber} (${match.bed.label}).`
          }
        ]
      };
      allocatedApps.push(updatedApp);
    } else {
      waitlistedCount += 1;
      allocatedApps.push({
        ...app,
        status: 'Waitlisted',
        currentStepIndex: 6,
        meritScore: {
          ...app.meritScore,
          rank,
          totalApplicants,
          meritCategory: 'Waitlisted'
        },
        timeline: [
          ...(app.timeline || []),
          {
            status: 'Waitlisted',
            timestamp,
            actor: actorName,
            remarks: `Ranked #${rank} (${app.meritScore.totalScore}/100). Placed on waitlist pending seat vacancy.`
          }
        ]
      });
    }
  });

  const finalizedHalls = updatedHalls.map(recalculateHallCounts);
  const appMap = new Map(allocatedApps.map((a) => [a.id, a]));
  const mergedApplications = applications.map((a) => appMap.get(a.id) || a);

  return {
    applications: mergedApplications,
    halls: finalizedHalls,
    summary: {
      processed: pool.length,
      offersCreated,
      waitlistedCount
    }
  };
}

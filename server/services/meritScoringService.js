/**
 * Computes deterministic weighted merit score for a verified application
 * using the cycle's `scoring_rules` and persists `score_breakdowns` + `applications.total_score`.
 */
export async function computeAndPersistMeritScoreInTx(client, applicationId) {
  const { rows: appRows } = await client.query(
    `SELECT app.id, app.cycle_id, app.student_id, app.special_category,
            app.co_curricular_level, app.co_curricular_details,
            sp.cgpa, sp.distance_km, sp.income_band, sp.semester
     FROM applications app
     LEFT JOIN student_profiles sp ON sp.user_id = app.student_id
     WHERE app.id = $1::uuid`,
    [applicationId]
  );
  if (appRows.length === 0) return null;
  const app = appRows[0];

  const { rows: ruleRows } = await client.query(
    'SELECT criterion, weight FROM scoring_rules WHERE cycle_id = $1::uuid',
    [app.cycle_id]
  );

  const weights = {
    academic_cgpa: 40,
    home_distance: 30,
    financial_need: 20,
    semester_seniority: 10
  };
  for (const r of ruleRows) {
    weights[r.criterion] = Number(r.weight);
  }

  const cgpa = Math.min(4.0, Math.max(0, Number(app.cgpa ?? 3.5)));
  const cgpaNorm = Number(((cgpa / 4.0) * 100).toFixed(2));
  const cgpaWeighted = Number(((cgpaNorm * weights.academic_cgpa) / 100).toFixed(2));

  const distanceKm = Math.min(250, Math.max(0, Number(app.distance_km ?? 30)));
  const distNorm = Number(((distanceKm / 250) * 100).toFixed(2));
  const distWeighted = Number(((distNorm * weights.home_distance) / 100).toFixed(2));

  const incomeNormMap = {
    below_15k: 100,
    '15k_30k': 80,
    '30k_50k': 60,
    '50k_100k': 35,
    above_100k: 15
  };
  const finNorm = incomeNormMap[app.income_band] ?? 50;
  const finWeighted = Number(((finNorm * weights.financial_need) / 100).toFixed(2));

  const sem = Math.min(12, Math.max(1, Number(app.semester ?? 4)));
  const semNorm = Number(((sem / 12) * 100).toFixed(2));
  const semWeighted = Number(((semNorm * weights.semester_seniority) / 100).toFixed(2));

  const coCurricularNormMap = {
    none: 0,
    club_member: 40,
    club_executive: 70,
    university_team: 85,
    national_award: 100
  };
  const coLevel = app.co_curricular_level || 'none';
  const coNorm = coCurricularNormMap[coLevel] ?? 0;
  const coWeight = Number(weights.co_curricular ?? weights.extracurricular ?? 10);
  const coWeighted = Number(((coNorm * coWeight) / 100).toFixed(2));

  const totalScore = Number(
    Math.min(100, cgpaWeighted + distWeighted + finWeighted + semWeighted + (weights.co_curricular || weights.extracurricular ? coWeighted : 0)).toFixed(2)
  );

  const breakdowns = [
    ['academic_cgpa', String(cgpa.toFixed(2)), cgpaNorm, weights.academic_cgpa, cgpaWeighted],
    ['home_distance', `${distanceKm} km`, distNorm, weights.home_distance, distWeighted],
    ['financial_need', app.income_band || 'standard', finNorm, weights.financial_need, finWeighted],
    ['semester_seniority', String(sem), semNorm, weights.semester_seniority, semWeighted],
    ['co_curricular', coLevel, coNorm, coWeight, coWeighted]
  ];

  for (const [criterion, rawVal, normPts, weight, weighted] of breakdowns) {
    await client.query(
      `INSERT INTO score_breakdowns (
         application_id, criterion, raw_value, normalized_points, weight, weighted_score
       ) VALUES ($1::uuid, $2, $3, $4, $5, $6)
       ON CONFLICT (application_id, criterion) DO UPDATE
       SET raw_value = EXCLUDED.raw_value,
           normalized_points = EXCLUDED.normalized_points,
           weight = EXCLUDED.weight,
           weighted_score = EXCLUDED.weighted_score,
           calculated_at = NOW()`,
      [applicationId, criterion, rawVal, normPts, weight, weighted]
    );
  }

  await client.query(
    'UPDATE applications SET total_score = $1, updated_at = NOW() WHERE id = $2::uuid',
    [totalScore, applicationId]
  );

  // Recalculate cycle ranks for verified/scored applications
  await client.query(
    `WITH ranked AS (
       SELECT id, ROW_NUMBER() OVER (ORDER BY total_score DESC NULLS LAST, submitted_at ASC) AS rnk
       FROM applications
       WHERE cycle_id = $1::uuid
         AND status IN ('verified', 'scored_ranked', 'shortlisted', 'seat_offered', 'seat_accepted_payment', 'allocated_checked_in')
     )
     UPDATE applications a
     SET rank = ranked.rnk
     FROM ranked
     WHERE a.id = ranked.id`,
    [app.cycle_id]
  );

  return { totalScore, cgpaScore: cgpaWeighted, distanceScore: distWeighted, financialNeedScore: finWeighted };
}

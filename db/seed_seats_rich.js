import { withTransaction, neonPool } from '../server/db/neonClient.js';

export async function seedRichSeatHierarchy() {
  return withTransaction(async (client) => {
    const { rows: halls } = await client.query('SELECT id, name, gender_type FROM halls ORDER BY name ASC');
    const seatLabels = ['A', 'B', 'C', 'D'];
    const roomTemplates = [
      { suffix: '01', type: 'quad', capacity: 4, rent: 4500 },
      { suffix: '02', type: 'double', capacity: 2, rent: 6500 },
      { suffix: '03', type: 'single', capacity: 1, rent: 8500 }
    ];

    let floorsCreated = 0;
    let roomsCreated = 0;
    let seatsCreated = 0;

    for (const hall of halls) {
      const code = hall.name
        .split(/\s+/)
        .map((w) => w[0])
        .join('')
        .toUpperCase()
        .slice(0, 6);

      await client.query(
        `UPDATE halls
         SET code = COALESCE(code, $1),
             description = COALESCE(description, $2)
         WHERE id = $3::uuid`,
        [code, `${hall.name} (${hall.gender_type} residential hall) at DIU Smart City, Birulia.`, hall.id]
      );

      for (const floorNo of [1, 2, 3]) {
        const { rows: fRows } = await client.query(
          `INSERT INTO floors (hall_id, floor_no, label)
           VALUES ($1::uuid, $2, $3)
           ON CONFLICT (hall_id, floor_no) DO UPDATE SET label = EXCLUDED.label
           RETURNING id`,
          [hall.id, floorNo, `Floor ${floorNo}`]
        );
        const floorId = fRows[0].id;
        floorsCreated += 1;

        for (const tpl of roomTemplates) {
          const roomNo = `${floorNo}${tpl.suffix}`;
          const { rows: rRows } = await client.query(
            `INSERT INTO rooms (hall_id, floor_id, floor_no, room_no, room_type, capacity, monthly_rent, status)
             VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, 'available')
             ON CONFLICT (hall_id, room_no) DO UPDATE SET floor_id = EXCLUDED.floor_id
             RETURNING id`,
            [hall.id, floorId, floorNo, roomNo, tpl.type, tpl.capacity, tpl.rent]
          );
          const roomId = rRows[0].id;
          roomsCreated += 1;

          for (let i = 0; i < tpl.capacity; i += 1) {
            const seatNo = seatLabels[i] || `S${i + 1}`;
            const status =
              floorNo === 3 && tpl.type === 'single'
                ? 'maintenance'
                : 'available';
            const reason = status === 'maintenance' ? 'Scheduled painting & AC servicing' : null;
            const res = await client.query(
              `INSERT INTO seats (room_id, seat_no, status, maintenance_reason)
               VALUES ($1::uuid, $2, $3::seat_status, $4)
               ON CONFLICT (room_id, seat_no) DO NOTHING`,
              [roomId, seatNo, status, reason]
            );
            if (res.rowCount > 0) seatsCreated += 1;
          }
        }
      }
    }

    const [{ rows: hCnt }, { rows: fCnt }, { rows: rCnt }, { rows: sCnt }] = await Promise.all([
      client.query('SELECT COUNT(*)::int AS c FROM halls'),
      client.query('SELECT COUNT(*)::int AS c FROM floors'),
      client.query('SELECT COUNT(*)::int AS c FROM rooms'),
      client.query('SELECT COUNT(*)::int AS c FROM seats')
    ]);

    return {
      floorsProcessed: floorsCreated,
      roomsProcessed: roomsCreated,
      newSeatsAdded: seatsCreated,
      totals: {
        halls: hCnt[0].c,
        floors: fCnt[0].c,
        rooms: rCnt[0].c,
        seats: sCnt[0].c
      }
    };
  });
}

if (process.argv[1]?.endsWith('seed_seats_rich.js')) {
  seedRichSeatHierarchy()
    .then(async (summary) => {
      console.log('Rich Seat Hierarchy Seeded on Neon:', summary);
      await neonPool.end();
    })
    .catch(async (err) => {
      console.error('Rich seed failed:', err.message);
      await neonPool.end();
      process.exit(1);
    });
}

import pg from "pg";
import { config as loadEnv } from "dotenv";
import path from "node:path";

loadEnv({ path: path.join(__dirname, "..", "..", ".env") });

/** Direct DB access for e2e tests: read OTPs the mock adapters "sent", assert state, and fast-forward time-bound steps. */
export async function withDb<T>(fn: (q: (sql: string, params?: unknown[]) => Promise<Record<string, any>[]>) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    return await fn(async (sql, params = []) => (await client.query(sql, params as unknown[])).rows);
  } finally {
    await client.end();
  }
}

export const latestOtp = (target: string) =>
  withDb(async (q) => (await q(`select code from otp_codes where target = $1 order by created_at desc limit 1`, [target]))[0]?.code as string | undefined);

/**
 * Fast-forwards an enrolled student through the academic years so the degree step can be tested in one run:
 * backdates the enrolment past the minimum duration, records every semester as passed and published,
 * clears fee dues and marks the student DEGREE_ELIGIBLE. Learning, exams and results themselves are covered
 * by the stage specs (stage-06…stage-10); this only compresses calendar time.
 */
export async function fastForwardToDegree(enrolmentId: string) {
  await withDb(async (q) => {
    const [e] = await q(`select e.*, p.duration_semesters from enrolments e join programs p on p.id = e.program_id where e.id = $1`, [enrolmentId]);
    await q(`update enrolments set created_at = now() - interval '3 years', current_semester = $2 where id = $1`, [enrolmentId, e.duration_semesters]);
    for (let n = 1; n <= e.duration_semesters; n++) {
      const [sem] = await q(`select id from semesters where program_id = $1 and number = $2`, [e.program_id, n]);
      const semId = sem?.id ?? (await q(`insert into semesters(program_id, number, credits_required) values ($1,$2,24) returning id`, [e.program_id, n]))[0].id;
      const [bs] = await q(`select id from batch_semesters where batch_id = $1 and semester_id = $2`, [e.batch_id, semId]);
      const bsId = bs?.id ?? (await q(`insert into batch_semesters(batch_id, semester_id, start_date, end_date) values ($1,$2, current_date - ($3 * 180), current_date - ($3 * 180) + 170) returning id`, [e.batch_id, semId, e.duration_semesters - n + 1]))[0].id;
      await q(`insert into semester_results(enrolment_id, batch_semester_id, sgpa, credits_earned, backlogs, outcome, published_at) values ($1,$2,8.2,24,0,'promoted', now())
               on conflict (enrolment_id, batch_semester_id) do update set outcome = 'promoted', published_at = now()`, [enrolmentId, bsId]);
    }
    await q(`update invoices set status = 'paid', paid_at = coalesce(paid_at, now()) where (enrolment_id = $1 or student_id = $2) and status in ('due','overdue')`, [enrolmentId, e.student_id]);
    await q(`update enrolments set cgpa = 8.2, credits_earned = 24 * $2 where id = $1`, [enrolmentId, e.duration_semesters]);
    await q(`select transition_enrolment($1, 'DEGREE_ELIGIBLE', 'e2e fast-forward of academic years', null)`, [enrolmentId]);
  });
}

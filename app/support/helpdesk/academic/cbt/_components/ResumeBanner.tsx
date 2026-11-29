"use client";

import { useEffect, useState } from "react";
import { CBT_BASE, formatClock, listSavedExams, type PaperOverview, type SavedExam } from "@/lib/cbt";

/** Shows unfinished mock exams saved on this device. */
export default function ResumeBanner({ papers }: { papers: Pick<PaperOverview, "id" | "slug" | "title">[] }) {
  const [saved, setSaved] = useState<SavedExam[]>([]);
  useEffect(() => { setSaved(listSavedExams()); }, []);
  const rows = saved.flatMap((s) => {
    const p = papers.find((x) => x.id === s.paperId);
    return p ? [{ s, p }] : [];
  });
  if (!rows.length) return null;
  return (
    <div className="notice cbtx-resume" role="status">
      <div>
        <strong>Unfinished mock exam{rows.length > 1 ? "s" : ""}</strong>
        {rows.map(({ s, p }) => (
          <p key={p.id}>{p.title}: {Object.keys(s.answers).length} answered, {formatClock(s.remaining)} left</p>
        ))}
      </div>
      <div className="actions" style={{ marginTop: 0 }}>
        {rows.map(({ p }) => <a key={p.id} className="btn primary" href={`${CBT_BASE}/exam/${p.slug}`}>Resume {rows.length > 1 ? p.title : ""} →</a>)}
      </div>
    </div>
  );
}

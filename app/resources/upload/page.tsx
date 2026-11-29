"use client";

import { FormMessage } from "../../components/States";
import PageShell from "../../components/PageShell";
import AcademicSelectors from "../../components/AcademicSelectors";
import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { CUSAT_DEPARTMENT_BY_ID, CUSAT_PROGRAMMES } from "@/lib/cusat-catalog";
import { RESOURCE_TYPE_LABELS, type ResourceType } from "@/lib/resources";

const MAX_BYTES = 25 * 1024 * 1024;
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  FileText,
  Layers3,
  Send,
  ShieldCheck,
  Tag,
  UploadCloud,
  X,
} from "lucide-react";

export default function Upload() {
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState("");
  const [fileSize, setFileSize] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [programmeId, setProgrammeId] = useState("");
  const [courseName, setCourseName] = useState("");
  const [semester, setSemester] = useState("");

  const handleFile = (file?: File) => {
    if (!file) return;
    setFile(file);
    setError(file.size > MAX_BYTES ? "That file is over 25 MB. Please upload a smaller file." : null);
    setFileName(file.name);
    setFileSize(file.size < 1024 * 1024
      ? `${(file.size / 1024).toFixed(0)} KB`
      : `${(file.size / (1024 * 1024)).toFixed(1)} MB`);
  };

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (!file) return setError("Please choose a file to upload.");
    if (file.size > MAX_BYTES) return setError("That file is over 25 MB. Please upload a smaller file.");
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setBusy(false);
      return setError("Please sign in before uploading. Your file was not uploaded.");
    }
    const safeName = file.name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-120);
    const path = `${user.id}/${Date.now()}-${safeName}`;
    const up = await supabase.storage.from("resources").upload(path, file, { contentType: file.type || undefined, upsert: false });
    if (up.error) {
      setBusy(false);
      return setError(/bucket not found/i.test(up.error.message)
        ? "Uploads are not set up on the server yet. Your file was not uploaded."
        : `The file could not be uploaded: ${up.error.message}`);
    }
    const type = String(f.get("resource_type")) as ResourceType;
    const programme = CUSAT_PROGRAMMES.find((p) => p.id === programmeId);
    const semesterNumber = Number(semester);
    const text = (key: string) => String(f.get(key) ?? "").trim() || null;
    const { error: insertError } = await supabase.from("resources").insert({
      title: String(f.get("title")).trim(),
      resource_type: type,
      category: RESOURCE_TYPE_LABELS[type],
      department_name: CUSAT_DEPARTMENT_BY_ID[departmentId]?.name ?? null,
      programme_name: programme?.name ?? null,
      subject: courseName.trim() || null,
      course_code: text("course_code"),
      semester: Number.isFinite(semesterNumber) && semesterNumber > 0 ? semesterNumber : null,
      scheme_year: text("scheme_year") ?? text("resource_year"),
      file_path: path,
      uploader_id: user.id,
      rights_confirmed: true,
      status: "pending",
    });
    if (insertError) {
      await supabase.storage.from("resources").remove([path]);
      setBusy(false);
      return setError(friendlyError(insertError));
    }
    setBusy(false);
    setSubmitted(true);
  }

  if (submitted) {
    return (
      <PageShell>
        <section className="upload-success">
          <div className="shell upload-page-shell">
            <div className="upload-success-card">
              <div className="upload-success-icon"><Check size={28} strokeWidth={3} /></div>
              <span className="upload-kicker">Abhimanyu Learning Space · Upload</span>
              <h1>Resource <em>submitted.</em></h1>
              <p>Your contribution has been queued for moderation. Once approved, students will be able to discover it through the Learning Space.</p>
              <div className="upload-success-meta">
                <span><ShieldCheck size={15} /> Moderation required</span>
                {fileName && <span><FileText size={15} /> {fileName}</span>}
              </div>
              <a className="upload-primary-btn" href="/resources">
                Back to Learning Space <ArrowRight size={17} />
              </a>
            </div>
          </div>
        </section>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <div className="upload-page">
        <section className="upload-hero">
          <div className="shell upload-page-shell">
            <div className="upload-hero-grid">
              <div>
                <div className="upload-kicker">
                  <span className="upload-kicker-dot" />
                  Abhimanyu Learning Space
                </div>
                <h1>Share knowledge.<br /><em>Help someone learn.</em></h1>
                <p>Upload notes, question papers and useful study material so CUSAT students can find the right resource at the right time.</p>
                <div className="upload-hero-tags">
                  <span><ShieldCheck size={14} /> Reviewed before publishing</span>
                  <span><BookOpen size={14} /> Course organised</span>
                </div>
              </div>
              <div className="upload-hero-art" aria-hidden="true">
                <div className="upload-art-orbit upload-art-orbit-one" />
                <div className="upload-art-orbit upload-art-orbit-two" />
                <div className="upload-art-stack">
                  <span /><span /><span />
                  <BookOpen size={54} strokeWidth={1.5} />
                </div>
                <div className="upload-art-badge"><UploadCloud size={17} /> Share a resource</div>
              </div>
            </div>
          </div>
        </section>

        <section className="upload-section">
          <div className="shell upload-page-shell">
            <div className="upload-layout">
              <div className="upload-form-card">
                <div className="upload-form-heading">
                  <div className="upload-section-icon"><Layers3 size={22} /></div>
                  <div>
                    <span>01 · Resource details</span>
                    <h2>Tell us about the resource</h2>
                    <p>This helps students discover it through the right department, programme, semester and course.</p>
                  </div>
                </div>

                <form onSubmit={submit}>
                  <div className="upload-form-grid">
                    <AcademicSelectors
                      departmentId={departmentId}
                      programmeId={programmeId}
                      onDepartmentChange={(value) => {
                        setDepartmentId(value);
                        setProgrammeId("");
                      }}
                      onProgrammeChange={setProgrammeId}
                      showCourseName
                      courseName={courseName}
                      onCourseNameChange={setCourseName}
                      courseNameRequired
                      showSemester
                      semester={semester}
                      onSemesterChange={setSemester}
                      semesterRequired
                    />

                    <label className="upload-field">
                      <span><CalendarDays size={16} /> Academic year / batch</span>
                      <input name="scheme_year" maxLength={20} placeholder="2026–27" />
                    </label>

                    <label className="upload-field">
                      <span><Tag size={16} /> Course code</span>
                      <input name="course_code" maxLength={30} placeholder="e.g. STA101" />
                    </label>

                    <label className="upload-field">
                      <span><FileText size={16} /> Resource type <b>*</b></span>
                      <div className="upload-control-wrap">
                        <select name="resource_type" required defaultValue="notes">
                          <option value="notes">Notes</option>
                          <option value="question_paper">Question Paper</option>
                          <option value="syllabus">Syllabus</option>
                          <option value="academic_update">Academic Update</option>
                        </select>
                        <ChevronDown size={17} />
                      </div>
                    </label>

                    <label className="upload-field">
                      <span><CalendarDays size={16} /> Exam / resource year</span>
                      <input name="resource_year" maxLength={10} placeholder="2026" />
                    </label>

                    <label className="upload-field upload-field-full">
                      <span><FileText size={16} /> Resource title <b>*</b></span>
                      <input name="title" required maxLength={200} placeholder="e.g. Probability Theory — Unit 1 Notes" />
                    </label>
                  </div>

                  <div className="upload-divider" />

                  <div className="upload-file-heading">
                    <div>
                      <span className="upload-step">02 · Upload file</span>
                      <h3>Add the material students will use</h3>
                    </div>
                    {fileName && <span className="upload-file-ready"><Check size={14} /> Ready</span>}
                  </div>

                  <label
                    className={`upload-dropzone ${fileName ? "has-file" : ""}`}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => { e.preventDefault(); handleFile(e.dataTransfer.files?.[0]); }}
                  >
                    <input
                      type="file"
                      required
                      accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt"
                      onChange={(e) => handleFile(e.target.files?.[0])}
                    />
                    {fileName ? (
                      <>
                        <div className="upload-file-icon"><FileText size={25} /></div>
                        <div className="upload-drop-copy">
                          <strong>{fileName}</strong>
                          <span>{fileSize} · File selected successfully</span>
                        </div>
                        <button type="button" className="upload-remove" onClick={(e) => { e.preventDefault(); setFile(null); setFileName(""); setFileSize(""); }}>
                          <X size={17} />
                        </button>
                      </>
                    ) : (
                      <>
                        <div className="upload-cloud"><UploadCloud size={27} /></div>
                        <div className="upload-drop-copy">
                          <strong>Choose a file</strong>
                          <span>or drag and drop it here</span>
                          <small>PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX or TXT</small>
                        </div>
                        <span className="upload-browse">Browse</span>
                      </>
                    )}
                  </label>

                  <label className="upload-consent">
                    <input name="rights_confirmed" type="checkbox" required />
                    <span className="upload-check"><Check size={14} /></span>
                    <span>I have the right to share this material and it does not contain unauthorised copyrighted content.</span>
                  </label>

                  {error && <FormMessage kind="error">{error}</FormMessage>}
                  <div className="upload-submit-row">
                    <div>
                      <span className="upload-submit-note"><ShieldCheck size={14} /> Your upload will be reviewed before it appears publicly.</span>
                    </div>
                    <button className="upload-primary-btn" type="submit" disabled={busy} aria-busy={busy}>
                      {busy ? "Uploading…" : <>Submit for moderation <Send size={17} /></>}
                    </button>
                  </div>
                </form>
              </div>

              <aside className="upload-side">
                <div className="upload-side-card upload-side-guide">
                  <span className="upload-side-number">03</span>
                  <div className="upload-side-icon"><BookOpen size={21} /></div>
                  <span className="upload-side-kicker">Make it useful</span>
                  <h3>Help another student find it quickly.</h3>
                  <p>Use the official department and programme, then add the exact course/subject name. Good metadata makes the Learning Space much easier to search and later powers subject-specific AI.</p>
                  <div className="upload-tips">
                    <div><Check size={15} /> Choose the official department</div>
                    <div><Check size={15} /> Choose the matching programme</div>
                    <div><Check size={15} /> Add the exact course / subject</div>
                    <div><Check size={15} /> Mention the semester and year</div>
                  </div>
                </div>

                <div className="upload-side-card upload-side-moderation">
                  <ShieldCheck size={22} />
                  <div>
                    <strong>Why moderation?</strong>
                    <p>Uploads are checked before publication to keep the shared library useful and trustworthy.</p>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </section>
      </div>
    </PageShell>
  );
}

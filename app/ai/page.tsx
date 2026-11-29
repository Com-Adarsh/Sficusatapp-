"use client";
import { NoticeIcon } from "@/app/components/FeatureIcon";

import PageShell from "../components/PageShell";
import { useAcademicProfile } from "@/lib/hooks/use-academic-profile";
import { createClient as createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Camera, ImageIcon, Lightbulb, LogIn, SendHorizontal, Sparkles } from "lucide-react";
import { ProgressBar } from "../components/Progress";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

const starterPrompts = [
  "Explain this topic from first principles.",
  "Give me a step-by-step solution approach.",
  "What are the key formulas I should remember?",
  "Quiz me with 5 questions on this topic.",
];

function AIPageContent() {
  const searchParams = useSearchParams();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const profileState = useAcademicProfile();
  const profile = profileState.status === "ready" ? profileState.profile : null;
  const [subject, setSubject] = useState(searchParams.get("subject") ?? "");
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [image, setImage] = useState<{ data: string; mediaType: "image/jpeg" | "image/png" | "image/gif" | "image/webp"; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);

  // Keep the newest message in view.
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages, busy]);

  useEffect(() => {
    createSupabaseBrowserClient().auth.getUser().then(({ data }) => {
      setSignedIn(Boolean(data.user));
    });
  }, []);

  useEffect(() => {
    const fromUrl = searchParams.get("subject");
    if (fromUrl) setSubject(fromUrl);
  }, [searchParams]);

  async function send(text = input) {
    const question = text.trim();
    if (!question || !subject.trim() || busy) return;

    const nextMessages: ChatMessage[] = [...messages, { role: "user", content: question }];
    setMessages(nextMessages);
    setInput("");
    setError("");
    setBusy(true);

    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: subject.trim(),
          messages: nextMessages,
          image: image ? { data: image.data, mediaType: image.mediaType } : null,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Unable to get an answer.");
      }

      setMessages((current) => [...current, { role: "assistant", content: data.text }]);
      setRemaining(typeof data.remaining === "number" ? data.remaining : null);
      setImage(null);
      if (fileRef.current) fileRef.current.value = "";
    } catch (err) {
      setMessages(messages);
      setError(err instanceof Error ? err.message : "Unable to get an answer.");
    } finally {
      setBusy(false);
    }
  }

  async function handleImage(file: File | undefined) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/gif", "image/webp"].includes(file.type)) {
      setError("Please choose a JPEG, PNG, GIF or WebP image.");
      return;
    }
    if (file.size > 3.75 * 1024 * 1024) {
      setError("Please choose an image under 3.75 MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const data = result.includes(",") ? result.split(",")[1] : result;
      setImage({
        data,
        mediaType: file.type as "image/jpeg" | "image/png" | "image/gif" | "image/webp",
        name: file.name,
      });
      setError("");
    };
    reader.readAsDataURL(file);
  }

  const DAILY_LIMIT = 20;
  return (
    <PageShell>
      <section className="hero compact">
        <div className="shell">
          <div className="eyebrow"><i className="dot" /> Study Assistant</div>
          <h1>Ask, understand, <em>learn.</em></h1>
          <p>
            A student-run AI assistant for step-by-step explanations of your subjects. Grounding in your notes and syllabus is coming next.
          </p>
          <div className="chips">
            <span className="chip">Not official CUSAT</span>
            <span className="chip">{DAILY_LIMIT} messages a day</span>
            {profile?.programme && <span className="chip chip-active">{profile.programme}{profile.semester ? ` · Semester ${profile.semester}` : ""}</span>}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="shell">
          {signedIn === null ? (
            <div className="goal-card skeleton chat-card" aria-busy="true" aria-label="Checking your student session"><span className="skeleton-ring" /><span className="skeleton-lines"><i /><i /><i /></span></div>
          ) : signedIn === false ? (
            <div className="authcard" style={{ textAlign: "center" }}>
              <span className="icon tone-violet" aria-hidden="true" style={{ margin: "0 auto 12px" }}><Sparkles size={22} /></span>
              <h2>Sign in to use the Study Assistant</h2>
              <p>Your questions are tied to your student account and a daily limit keeps it free for everyone.</p>
              <a className="btn primary" href="/sign-in?next=/ai" style={{ marginTop: 12 }}><LogIn size={17} aria-hidden="true" /> Sign in</a>
            </div>
          ) : (
            <div className="card chat-card">
              <div className="chat-head">
                <label>
                  Subject
                  <input
                    className="field"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Probability & Random Variables"
                  />
                </label>
                {remaining !== null && (
                  <div className="quota">
                    <span>{remaining} of {DAILY_LIMIT} messages left today</span>
                    <ProgressBar value={(remaining / DAILY_LIMIT) * 100} label="Messages left today" />
                  </div>
                )}
              </div>

              <div className="chat-log" ref={logRef} aria-live="polite" aria-busy={busy}>
                {messages.length === 0 ? (
                  <div className="chat-empty">
                    <span className="icon tone-violet" aria-hidden="true"><Lightbulb size={22} /></span>
                    <h2>What are you studying?</h2>
                    <p className="muted">{subject.trim() ? `Pick a starter for ${subject.trim()}, or type your own question.` : "Add a subject above, then pick a starter or type your own question."}</p>
                    <div className="starter-grid">
                      {starterPrompts.map((prompt) => (
                        <button
                          key={prompt}
                          className="starter"
                          type="button"
                          onClick={() => { setInput(prompt); inputRef.current?.focus(); }}
                        >
                          <Sparkles size={17} aria-hidden="true" />{prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="messages">
                    {messages.map((message, index) => (
                      <div key={index} className={`bubble ${message.role === "user" ? "bubble-user" : "bubble-ai"}`}>
                        <small>{message.role === "user" ? "You" : "Study Assistant"}</small>
                        {message.content}
                      </div>
                    ))}
                    {busy && <div className="bubble bubble-ai typing" role="status" aria-label="Study Assistant is writing"><i /><i /><i /></div>}
                  </div>
                )}
              </div>

              <div className="chat-compose">
                {image && (
                  <div className="chip attachment">
                    <ImageIcon size={15} aria-hidden="true" /> {image.name}
                    <button type="button" onClick={() => setImage(null)} aria-label={`Remove attached image ${image.name}`}>Remove</button>
                  </div>
                )}
                {error && <div className="notice" style={{ marginBottom: 12 }}><NoticeIcon kind="alert" /><div><strong>Could not send</strong><p>{error}</p></div></div>}
                <div className="chat-row">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/gif,image/webp"
                    hidden
                    onChange={(e) => handleImage(e.target.files?.[0])}
                  />
                  <button className="btn icon-btn" type="button" onClick={() => fileRef.current?.click()} disabled={busy} aria-label="Attach a photo of your question" title="Attach a photo">
                    <Camera size={20} aria-hidden="true" />
                  </button>
                  <label htmlFor="ai-question" className="sr-only">Your question</label>
                  <textarea
                    id="ai-question"
                    ref={inputRef}
                    className="field"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void send();
                      }
                    }}
                    placeholder={subject ? `Ask about ${subject}…` : "Add a subject first…"}
                    rows={2}
                  />
                  <button className="btn primary" type="button" onClick={() => void send()} disabled={busy || !input.trim() || !subject.trim()} aria-busy={busy}>
                    {busy ? "Sending" : <><SendHorizontal size={17} aria-hidden="true" /><span className="send-label">Ask</span></>}
                  </button>
                </div>
                <div className="chat-foot">
                  <span>Enter to send, Shift + Enter for a new line. Don&apos;t share passwords or contact details.</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </PageShell>
  );
}

export default function AIPage() {
  return (
    <Suspense fallback={<PageShell><section className="section"><div className="shell"><div className="card" role="status">Loading Study Assistant…</div></div></section></PageShell>}>
      <AIPageContent />
    </Suspense>
  );
}

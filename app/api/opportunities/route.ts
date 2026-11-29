import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { parseCategory, safeHttpUrl } from "@/lib/opportunities";
import { verifyTurnstile } from "@/lib/turnstile";

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

/**
 * Submit an opportunity for moderation. The row is stored as a draft owned by
 * the signed-in user (RLS enforces created_by = auth.uid()); moderators publish it.
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const captcha = await verifyTurnstile(body.turnstileToken, ip);
  if (!captcha.ok) return NextResponse.json({ error: captcha.error }, { status: 400 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in to submit an opportunity." }, { status: 401 });

  const category = parseCategory(typeof body.category === "string" ? body.category : null);
  const title = text(body.title, 200);
  const organisation = text(body.organisation, 200);
  const applyUrl = safeHttpUrl(text(body.applyUrl, 1000));
  if (!category || !title || !organisation) {
    return NextResponse.json({ error: "Title, organisation and type are required." }, { status: 400 });
  }
  if (!applyUrl) return NextResponse.json({ error: "Please add a valid official https:// link." }, { status: 400 });

  const deadlineRaw = text(body.deadline, 10);
  let deadline: string | null = null;
  if (deadlineRaw) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deadlineRaw)) return NextResponse.json({ error: "Invalid deadline." }, { status: 400 });
    // End of the chosen day, Indian Standard Time.
    deadline = new Date(`${deadlineRaw}T23:59:59+05:30`).toISOString();
  }

  const tags = [
    text(body.departmentId, 80) && `department:${text(body.departmentId, 80)}`,
    text(body.programmeId, 80) && `programme:${text(body.programmeId, 80)}`,
  ].filter((t): t is string => Boolean(t));

  const { data, error } = await supabase
    .from("opportunities")
    .insert({
      title,
      category,
      organisation,
      description: text(body.description, 5000),
      eligibility: text(body.eligibility, 2000),
      location: text(body.location, 200),
      amount: text(body.amount, 200),
      apply_url: applyUrl,
      deadline,
      tags,
      status: "draft",
      verified: false,
      created_by: user.id,
    })
    .select("id")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ id: data.id }, { status: 201 });
}

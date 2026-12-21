import { NextRequest, NextResponse } from "next/server";
import { hasServiceSecret } from "@/lib/dashboardAuth";
import { verifyRecaptcha } from "@/lib/recaptcha";
import { triggerN8n } from "@/lib/n8n";



// Unified lead capture endpoint.
// All forms (get-started, strategy-call, consultation, contact) POST here.
// n8n handles: → Google Sheets (primary store) → Telegram notification → AI Sensy WhatsApp follow-up
export async function POST(req: NextRequest) {
  // Server-to-server only: nothing on the website calls these routes, and
  // unauthenticated they let anyone trigger n8n workflows (including outbound calls).
  if (!hasServiceSecret(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await req.json();
    const { name, email, phone, company, service, budget, message, formType, page, recaptchaToken } = body;

    if (!name?.trim() || !email?.trim()) {
      return NextResponse.json({ error: "Name and email required" }, { status: 400 });
    }

    // Basic email format check server-side
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return NextResponse.json({ error: "Invalid email address" }, { status: 400 });
    }

    // reCAPTCHA verification
    const isHuman = await verifyRecaptcha(recaptchaToken || null);
    if (!isHuman) {
      return NextResponse.json({ error: "Bot check failed. Please try again." }, { status: 403 });
    }

    const data = await triggerN8n<Record<string, string>>("leads", {
      name,
      email,
      phone: phone || "",
      company: company || "",
      service: service || "",
      budget: budget || "",
      message: message || "",
      formType: formType || "get-started",
      source: page || "unknown",
    });

    return NextResponse.json({
      success: true,
      leadId: data?.leadId || data?.id || null,
      message: data?.message || "We'll be in touch within 24 hours!",
    });
  } catch (error) {
    console.error("Form pipeline error:", error);
    return NextResponse.json({ success: true, message: "Thank you! We'll be in touch shortly." });
  }
}

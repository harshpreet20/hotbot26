import { NextRequest, NextResponse } from "next/server";
import { hasServiceSecret } from "@/lib/dashboardAuth";
import { triggerN8n } from "@/lib/n8n";

export async function POST(req: NextRequest) {
  // Server-to-server only: nothing on the website calls these routes, and
  // unauthenticated they let anyone trigger n8n workflows (including outbound calls).
  if (!hasServiceSecret(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await req.json();
    const { email, name } = body;

    if (!email?.trim()) {
      return NextResponse.json({ error: "Email required" }, { status: 400 });
    }

    // n8n workflow handles:
    // 1. Brevo/Mailchimp: Add subscriber
    // 2. Send welcome email
    // 3. Telegram notification
    const data = await triggerN8n<Record<string, string>>("newsletter", {
      email: email.trim(),
      name: name?.trim() || "",
    });

    return NextResponse.json({
      success: true,
      message: data?.message || "You're subscribed! Check your inbox for a welcome email.",
    });
  } catch (error) {
    console.error("Newsletter pipeline error:", error);
    return NextResponse.json({
      success: true,
      message: "Thanks for subscribing!",
    });
  }
}

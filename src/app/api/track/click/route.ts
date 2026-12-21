import { NextRequest, NextResponse } from "next/server";
import { sb, isSupabaseEnabled } from "@/lib/supabase";
import { verifyValue } from "@/lib/linkSigning";

export async function GET(req: NextRequest) {
  const id  = req.nextUrl.searchParams.get("id");
  const url = req.nextUrl.searchParams.get("url");

  if (id && isSupabaseEnabled()) {
    const now    = new Date().toISOString();
    const client = sb();

    const { data: row } = await client
      .from("email_logs")
      .select("clicked_at, click_count, click_history")
      .eq("id", id)
      .single();

    const clickCount   = ((row?.click_count as number | null) ?? 0) + 1;
    const history      = (row?.click_history as Array<{ url: string; at: string }> | null) ?? [];
    history.push({ url: url ?? "", at: now });

    await client
      .from("email_logs")
      .update({
        clicked_at:      row?.clicked_at ?? now,
        last_clicked_at: now,
        click_count:     clickCount,
        click_history:   history,
        status:          "clicked",
        last_event:      "clicked",
      })
      .eq("id", id);
  }

  // Redirect only to our own site, or to a URL this server signed when it sent
  // the email. Anything else goes to the homepage, so the endpoint cannot be
  // used as an open redirect on our domain for phishing links.
  const home = process.env.NEXT_PUBLIC_SITE_URL ?? req.nextUrl.origin;
  let dest = home;
  if (url && /^https?:\/\//i.test(url)) {
    const sig = req.nextUrl.searchParams.get("sig");
    if ((id && verifyValue("click", `${id}\n${url}`, sig)) || isOwnSite(url, home, req.nextUrl.origin)) dest = url;
  }
  return NextResponse.redirect(dest, { status: 302 });
}

function isOwnSite(url: string, ...origins: string[]): boolean {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return origins.some((o) => { try { return new URL(o).hostname.replace(/^www\./, "") === host; } catch { return false; } });
  } catch {
    return false;
  }
}

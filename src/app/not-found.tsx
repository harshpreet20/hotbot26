import Link from "next/link";

export const metadata = { title: "Page not found | HotBot Studios", robots: { index: false } };

export default function NotFound() {
  return (
    <main id="main-content" tabIndex={-1} className="min-h-[100dvh] flex items-center px-6 py-16 focus:outline-none" style={{ background: "#0a0e1a" }}>
      <div className="max-w-xl mx-auto w-full">
        <p className="font-mono text-sm text-sky-300">404</p>
        <h1 className="mt-3 text-3xl md:text-4xl font-semibold tracking-tight text-white">This page doesn&apos;t exist.</h1>
        <p className="mt-4 text-base leading-relaxed text-slate-300 max-w-[52ch]">
          The link may be old or mistyped. Try the homepage, or tell us what you were looking for.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/" className="px-4 py-2.5 rounded-lg text-sm font-medium text-white bg-sky-600 hover:bg-sky-500 active:scale-[0.98] transition">
            Go to homepage
          </Link>
          <Link href="/contact" className="px-4 py-2.5 rounded-lg text-sm font-medium text-slate-200 border border-white/15 hover:border-white/30 transition">
            Contact us
          </Link>
        </div>
      </div>
    </main>
  );
}

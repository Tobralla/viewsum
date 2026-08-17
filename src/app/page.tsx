"use client";

import { useState } from "react";
import { AutoPanel } from "@/components/AutoPanel";
import { FaqSection } from "@/components/FaqSection";
import { ManualPanel } from "@/components/ManualPanel";

export default function Home() {
  const [mode, setMode] = useState<"auto" | "manual">("auto");

  return (
    <div className="page">
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="/" aria-label="ViewSum home">
            ViewSum<span className="pink">.</span>
          </a>
          <nav className="topnav" aria-label="Main navigation">
            <a className="header-link" href="/pricing">
              Pricing
            </a>
            <a className="header-link" href="#faq">
              FAQ <span aria-hidden="true">↓</span>
            </a>
          </nav>
        </div>
      </header>

      <main className="shell">
        <section className="hero">
          <h1 className="display">
            Every view. <em>One total.</em>
          </h1>
          <p className="lede">
            Enter a public TikTok account. ViewSum finds every visible video and adds up the views—no estimates.
          </p>
        </section>

        <section className="tool-card" aria-label="View calculator">
          <div className="modes" role="tablist" aria-label="Counting mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "auto"}
              aria-controls="calculator-panel"
              className="mode-btn"
              onClick={() => setMode("auto")}
            >
              TikTok account
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "manual"}
              aria-controls="calculator-panel"
              className="mode-btn"
              onClick={() => setMode("manual")}
            >
              Paste counts
            </button>
          </div>

          <div className="tool-body" id="calculator-panel" role="tabpanel">
            {mode === "auto" ? <AutoPanel /> : <ManualPanel />}
          </div>
        </section>

        <FaqSection />
      </main>

      <footer className="footer">
        <a
          className="goblin-credit"
          href="https://goblin.industries"
          target="_blank"
          rel="noopener noreferrer"
        >
          <img src="/goblin-industries-logo.png" alt="Goblin Industries logo" width="44" height="44" />
          <span>
            Product of <strong>GOBLIN Industries</strong>
          </span>
        </a>
        <p className="footer-disclaimer">
          Independent from TikTok. Counts reflect publicly visible videos at the time of lookup.
        </p>
      </footer>
    </div>
  );
}

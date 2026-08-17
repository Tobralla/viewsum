import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Pricing — ViewSum",
  description: "Simple pricing for ViewSum TikTok account lookups.",
};

const plans = [
  {
    name: "Free",
    price: "$0",
    qualifier: "for smaller accounts",
    description: "Count any public account with up to 500 videos.",
    features: ["Up to 500 videos per account", "Exact visible view total", "CSV report included"],
    cta: "Start free",
    featured: false,
  },
  {
    name: "Unlimited",
    price: "$2",
    qualifier: "unlimited access",
    description: "Use ViewSum without paying separately for each large account.",
    features: ["Unlimited account lookups", "Large accounts included", "Exact totals and CSV reports"],
    cta: "Choose unlimited",
    featured: false,
  },
];

export default function PricingPage() {
  return (
    <div className="page">
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="/" aria-label="ViewSum home">
            ViewSum<span className="pink">.</span>
          </a>
          <nav className="topnav" aria-label="Main navigation">
            <a className="header-link" href="/">
              Calculator
            </a>
            <a className="header-link header-link-active" href="/pricing" aria-current="page">
              Pricing
            </a>
          </nav>
        </div>
      </header>

      <main className="pricing-shell">
        <section className="pricing-hero" aria-labelledby="pricing-title">
          <span className="eyebrow">Simple pricing</span>
          <h1 id="pricing-title">Pay for the size you need.</h1>
          <p>Free for accounts with up to 500 videos, or go unlimited for larger jobs.</p>
        </section>

        <section className="pricing-grid" aria-label="ViewSum plans">
          {plans.map((plan) => (
            <article className={`price-card ${plan.featured ? "price-card-featured" : ""}`} key={plan.name}>
              {plan.featured && <span className="price-popular">For large accounts</span>}
              <div className="price-card-head">
                <h2>{plan.name}</h2>
                <div className="price-line">
                  <strong>{plan.price}</strong>
                  <span>{plan.qualifier}</span>
                </div>
                <p>{plan.description}</p>
              </div>

              <ul className="price-features">
                {plan.features.map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>

              <a className={`price-cta ${plan.featured ? "price-cta-featured" : ""}`} href="/">
                {plan.cta} <span aria-hidden="true">→</span>
              </a>
            </article>
          ))}
        </section>

        <p className="pricing-note">
          Prices are shown in USD. Payment checkout and automatic usage limits are not connected yet.
        </p>
      </main>

      <footer className="footer pricing-footer">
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
        <p className="footer-disclaimer">Straightforward pricing. No hidden fees.</p>
      </footer>
    </div>
  );
}

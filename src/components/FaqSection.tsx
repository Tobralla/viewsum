const FAQS = [
  {
    question: "How is the total calculated?",
    answer:
      "ViewSum finds every publicly visible video on the account and adds the current play counts together. It never multiplies an average by the profile's video count.",
  },
  {
    question: "Why can the counted and reported video totals differ?",
    answer:
      "TikTok's profile total can include videos its public list no longer exposes. Deleted, private, age-restricted, or region-restricted videos cannot be included.",
  },
  {
    question: "What does a partial total mean?",
    answer:
      "A partial total means TikTok stopped returning pages before the end of the profile. ViewSum shows exactly what it counted instead of inventing an estimate.",
  },
  {
    question: "Can ViewSum count private accounts?",
    answer:
      "No. Only videos visible on a public TikTok profile can be counted.",
  },
  {
    question: "Does ViewSum store usernames or uploaded files?",
    answer:
      "No. Lookups are processed on the server, manual files stay in your browser, and results are not saved to a database.",
  },
];

export function FaqSection() {
  return (
    <section className="faq-section" id="faq" aria-labelledby="faq-title">
      <div className="faq-heading">
        <span className="eyebrow">Good to know</span>
        <h2 id="faq-title">Frequently asked questions</h2>
        <p>Only the details you need, when you need them.</p>
      </div>

      <div className="faq-list">
        {FAQS.map((item) => (
          <details className="faq-item" key={item.question}>
            <summary>
              <span>{item.question}</span>
              <span className="faq-icon" aria-hidden="true" />
            </summary>
            <div className="faq-answer">
              <p>{item.answer}</p>
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}

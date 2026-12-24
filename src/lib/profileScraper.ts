/**
 * Where profile text from a protected site, such as LinkedIn, would plug in.
 *
 * Nothing here fetches one today, on purpose. Those sites forbid scraping and block it, so a scraper needs an external
 * proxy service (for example DataImpulse, see DATAIMPULSE_PROXY_URL in .env.example), breaks often, and needs the
 * site's permission. The setup page asks people to paste their profile or resume instead, which is always accurate.
 *
 * To enable a source: implement ProfileScraper, check that its terms allow it, add it to `scrapers`, and treat what it
 * returns like a resume: untrusted, never logged, and shown to the candidate before it is used.
 */
export interface ProfileScraper {
  readonly source: string;
  /** Whether this scraper handles the URL. It must match on the exact host. */
  accepts(url: URL): boolean;
  /** Plain text for the resume field, or an error whose message can be shown to the candidate. */
  scrape(url: URL): Promise<{ text: string }>;
}

const scrapers: ProfileScraper[] = [];

/** The scraper for this URL, or null when the text has to be pasted. */
export const scraperFor = (url: URL): ProfileScraper | null => scrapers.find((s) => s.accepts(url)) ?? null;

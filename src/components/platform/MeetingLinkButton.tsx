import { ExternalLink } from "lucide-react";

export default function MeetingLinkButton({ savedLink }: { savedLink?: string | null }) {
  if (!savedLink) return null;
  let url: URL;
  try { url = new URL(savedLink.trim()); } catch { return null; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  return (
    <a
      href={url.href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex w-full mb-3 items-center justify-center gap-2 h-10 px-3 rounded-lg border border-primary/20 bg-primary/5 text-primary text-xs font-semibold whitespace-nowrap hover:bg-primary/10 hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:ring-offset-2 transition-colors"
    >
      <ExternalLink size={14} aria-hidden="true" />
      Open link
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

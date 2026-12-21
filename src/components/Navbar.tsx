import { useState } from "react";
import { Menu, X, Globe, LogIn } from "lucide-react";
import { Link } from "react-router-dom";
import { useLanguage } from "@/i18n/LanguageContext";
import type { Lang } from "@/i18n/translations";
import logo from "@/assets/logo.png";

const navKeys = [
  { key: "nav.inicio", href: "#inicio" },
  { key: "nav.beneficios", href: "#beneficios" },
  { key: "nav.sobre", href: "#sobre" },
  { key: "nav.cursos", href: "#cursos" },
  { key: "nav.metodologia", href: "#metodologia" },
  { key: "nav.depoimentos", href: "#depoimentos" },
  { key: "nav.contato", href: "#contato" },
];

const languages: { code: Lang; label: string; flag: string }[] = [
  { code: "pt", label: "PT", flag: "🇧🇷" },
  { code: "en", label: "EN", flag: "🇺🇸" },
  { code: "es", label: "ES", flag: "🇪🇸" },
];

const socials = [
  { label: "Instagram", href: "https://instagram.com/languagenowpa", icon: (
    <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/></svg>
  )},
  { label: "TikTok", href: "https://tiktok.com/@languagenowpa", icon: (
    <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5"><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg>
  )},
  { label: "LinkedIn", href: "https://www.linkedin.com/company/languagenow-pa/", icon: (
    <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>
  )},
  { label: "Facebook", href: "https://www.facebook.com/profile.php?id=61560973617683", icon: (
    <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
  )},
];

const Navbar = () => {
  const [open, setOpen] = useState(false);
  const { lang, setLang, t } = useLanguage();
  const [langOpen, setLangOpen] = useState(false);

  return (
    <nav
      className="fixed top-0 left-0 right-0 z-50 backdrop-blur-[10px]"
      style={{
        background: "rgba(255,255,255,0.8)",
        borderBottom: "1px solid rgba(0,0,0,0.06)",
      }}
    >
      <div className="container flex items-center justify-between min-h-[80px] md:min-h-[90px] py-2 md:px-10">
        <a href="#inicio" className="logo flex items-center shrink-0 overflow-visible" aria-label="LanguageNow!">
          <img
            src={logo}
            alt="LanguageNow!"
            className="w-auto max-w-none"
            style={{ height: "clamp(70px, 9vw, 95px)", maxHeight: "none", width: "auto" }}
          />
        </a>

        {/* Desktop */}
        <div className="hidden md:flex items-center" style={{ gap: "28px" }}>
          {navKeys.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="text-sm hover:text-primary transition-colors"
              style={{ fontWeight: 500, color: "#1f2937" }}
            >
              {t(l.key)}
            </a>
          ))}
        </div>

        {/* Social + Language (desktop) */}
        <div className="hidden md:flex items-center" style={{ gap: "16px" }}>
          {socials.map((s) => (
            <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer" aria-label={s.label} className="text-foreground/60 hover:text-primary transition-colors">
              {s.icon}
            </a>
          ))}

          <div className="relative ml-2">
            <button onClick={() => setLangOpen(!langOpen)} className="flex items-center gap-1.5 text-sm font-medium text-foreground/70 hover:text-primary transition-colors border border-border rounded-lg px-2.5 py-1.5">
              <Globe size={16} />
              {languages.find((l) => l.code === lang)?.flag} {lang.toUpperCase()}
            </button>
            {langOpen && (
              <div className="absolute right-0 top-full mt-1 bg-card border border-border rounded-lg shadow-lg overflow-hidden z-50">
                {languages.map((l) => (
                  <button
                    key={l.code}
                    onClick={() => { setLang(l.code); setLangOpen(false); }}
                    className={`flex items-center gap-2 w-full px-4 py-2 text-sm hover:bg-primary/10 transition-colors ${lang === l.code ? "text-primary font-semibold" : "text-foreground/70"}`}
                  >
                    {l.flag} {l.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <Link
            to="/platform/login"
            className="ml-1 flex items-center gap-1.5 text-sm font-semibold text-primary border border-primary/30 hover:bg-primary hover:text-primary-foreground transition-all rounded-lg px-3 py-1.5"
          >
            <LogIn size={15} />
            Login
          </Link>
        </div>

        <button className="md:hidden text-foreground" onClick={() => setOpen(!open)}>
          {open ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {open && (
        <div className="md:hidden bg-card border-b border-border pb-4">
          {navKeys.map((l) => (
            <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="block px-6 py-2 text-sm font-medium text-foreground/70 hover:text-primary transition-colors">
              {t(l.key)}
            </a>
          ))}

          <div className="flex items-center gap-4 px-6 pt-3">
            {socials.map((s) => (
              <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer" aria-label={s.label} className="text-foreground/60 hover:text-primary transition-colors">
                {s.icon}
              </a>
            ))}
          </div>

          <div className="flex items-center gap-2 px-6 pt-3">
            {languages.map((l) => (
              <button
                key={l.code}
                onClick={() => { setLang(l.code); setOpen(false); }}
                className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm border transition-colors ${lang === l.code ? "border-primary text-primary font-semibold bg-primary/10" : "border-border text-foreground/70 hover:border-primary"}`}
              >
                {l.flag} {l.label}
              </button>
            ))}
          </div>

          <div className="px-6 pt-3 pb-1">
            <Link
              to="/platform/login"
              onClick={() => setOpen(false)}
              className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
            >
              <LogIn size={16} />
              Login
            </Link>
          </div>
        </div>
      )}
    </nav>
  );
};

export default Navbar;

/**
 * Who writes the journal. Named people with a role and a short bio are what search engines and AI answers read as
 * expertise (docs/SEO-JOURNAL.md): add yourself and your experts here, and name them in each article's `author`.
 * `team` is the fallback for pieces written by the editorial team as a whole.
 */
export interface Author {
  id: string;
  name: string;
  role: string;
  bio: string;
  /** Person for a human, Organization for the team. */
  kind: "person" | "team";
  /** Public pages that confirm the person: a site, Telegram, Instagram. `rel` when the link is user content. */
  links?: Array<{ href: string; label: string; rel?: string }>;
  /** A square photo under public/journal/authors (or a full URL for a reader); omitted = an initial on kraft. */
  photo?: string;
  /** Where the name leads, when not to /journal/authors/<id>: a reader-author's own profile. */
  href?: string;
}

/** The page an author's name leads to. */
export const authorHref = (a: Author) => a.href ?? `/journal/authors/${a.id}`;

export const EDITORIAL_AUTHOR: Author = {
  id: "adam-sherkaui",
  name: "Адам Шеркауи",
  role: "Редакция ichiba",
  bio: "",
  kind: "person",
};

export const AUTHORS: Author[] = [
  EDITORIAL_AUTHOR,
  {
    id: "team",
    name: "Редакция ichiba",
    role: "команда маркетплейса",
    bio: "Мы делаем ichiba — маркетплейс одежды, обуви и аксессуаров в Беларуси — и пишем о том, что видим в данных площадки и в разговорах с продавцами и покупателями: как продавать честно, покупать осознанно и дольше носить хорошие вещи.",
    kind: "team",
    links: [{ href: "/contacts", label: "Контакты" }],
  },
];

export const authorById = (id: string) => AUTHORS.find((a) => a.id === id);

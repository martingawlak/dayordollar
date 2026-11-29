import about from "../data/about.json";
import { allPosts } from "./content";

/**
 * "About this page" (Martin, 2026-11-27): a plain, visible rundown at the
 * bottom of every page for people and AI alike: what the page is, who it is
 * for, what you can do there, and what is nearby. Facts only; AI-facing
 * wording belongs in /llms.txt, not here.
 */
export interface About {
  what: string;
  who: string;
  do: string;
  nearby: [string, string][];
}

const pages = about as unknown as Record<string, About>;
const posts = new Map(allPosts.map((p) => [`/${p.slug}/`, p.title]));

/** The facts for a path, or null when the page has none (it then shows no section). */
export function aboutFor(pathname: string): About | null {
  const path = pathname.endsWith("/") ? pathname : `${pathname}/`;
  if (pages[path]) return pages[path];
  const title = posts.get(path);
  if (title) {
    return {
      what: `An article in the Marketing Library, Martin Gawlak Company's blog: "${title}".`,
      who: "Owners and marketers of small and medium sized companies.",
      do: "Read the article, then contact us for help putting it to work.",
      nearby: [["Marketing Library", "/marketing-library/"], ["Services", "/services/"], ["Contact", "/contact/"]],
    };
  }
  return null;
}

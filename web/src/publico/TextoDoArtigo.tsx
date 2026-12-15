import Markdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';

// Images are saved with the dashboard's address. Here they come from the site that shows them.
export const local = (url: string) =>
  url.replace(/^https?:\/\/[^/]+(?=\/api\/publico\/imagens\/)/, '');

/** What rehype-sanitize puts before every id, so that a text cannot take the id of something else. */
const PREFIXO = 'user-content-';

/**
 * The Markdown of an article, with the simple HTML that GitHub accepts in a README. Scripts,
 * styles, forms, frames and event handlers are taken out. The editor preview uses this too, so it
 * shows exactly what goes to the site.
 */
export function TextoDoArtigo({ texto }: { texto: string }) {
  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      // The sanitizer is the one that adds the prefix. It has to be the last plugin.
      remarkRehypeOptions={{ clobberPrefix: '', footnoteLabel: 'Notas' }}
      rehypePlugins={[rehypeRaw, rehypeSanitize]}
      components={{
        a: ({ node: _, href, ...resto }) => (
          <a
            href={href?.replace(/^#(?=.)/, `#${PREFIXO}`)}
            // Only links to other sites open in a new tab.
            {...(/^https?:/.test(href ?? '') ? { target: '_blank', rel: 'noreferrer' } : {})}
            {...resto}
          />
        ),
        img: ({ node: _, src, alt, ...resto }) => (
          <img src={src && local(src)} alt={alt ?? ''} loading="lazy" {...resto} />
        ),
      }}
    >
      {texto}
    </Markdown>
  );
}

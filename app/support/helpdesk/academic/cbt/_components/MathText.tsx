import katex from "katex";
import "katex/dist/katex.min.css";

type Part = { math: boolean; display: boolean; text: string };

/** Splits text on $...$ (inline) and $$...$$ (display) maths. */
function split(source: string): Part[] {
  const parts: Part[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let last = 0;
  for (let m = re.exec(source); m; m = re.exec(source)) {
    if (m.index > last) parts.push({ math: false, display: false, text: source.slice(last, m.index) });
    parts.push({ math: true, display: m[1] !== undefined, text: (m[1] ?? m[2]).trim() });
    last = re.lastIndex;
  }
  if (last < source.length) parts.push({ math: false, display: false, text: source.slice(last) });
  return parts;
}

/** Renders question text with KaTeX maths. Plain text stays as React text, so it is escaped. */
export default function MathText({ text, as: Tag = "span", className }: { text: string; as?: "span" | "div" | "p"; className?: string }) {
  return (
    <Tag className={className}>
      {split(text).map((part, i) =>
        part.math ? (
          <span
            key={i}
            dangerouslySetInnerHTML={{
              __html: katex.renderToString(part.text, { displayMode: part.display, throwOnError: false, strict: "ignore", trust: false, output: "htmlAndMathml" }),
            }}
          />
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </Tag>
  );
}

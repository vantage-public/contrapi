// The code block's languages and their Prism grammars. The core bundle brings markup, css,
// clike and javascript; the rest are imported here after prism.ts made Prism global.
import Prism from "./prism";
import "prismjs/components/prism-typescript";
import "prismjs/components/prism-jsx";
import "prismjs/components/prism-tsx";
import "prismjs/components/prism-json";
import "prismjs/components/prism-bash";
import "prismjs/components/prism-python";
import "prismjs/components/prism-sql";
import "prismjs/components/prism-yaml";
import "prismjs/components/prism-markdown";

export const CODE_LANGUAGES: { value: string; label: string }[] = [
  { value: "plaintext", label: "Plain text" },
  { value: "bash", label: "Bash" },
  { value: "css", label: "CSS" },
  { value: "markup", label: "HTML" },
  { value: "javascript", label: "JavaScript" },
  { value: "json", label: "JSON" },
  { value: "jsx", label: "JSX" },
  { value: "markdown", label: "Markdown" },
  { value: "python", label: "Python" },
  { value: "sql", label: "SQL" },
  { value: "tsx", label: "TSX" },
  { value: "typescript", label: "TypeScript" },
  { value: "yaml", label: "YAML" },
];

export const grammarOf = (language: string | undefined) =>
  language && language !== "plaintext" ? Prism.languages[language] : undefined;

export { Prism };

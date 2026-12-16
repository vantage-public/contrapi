// Prism for the Blocks editor's code blocks. Prism's language files read a global `Prism`, so
// this module sets it before languages.ts imports them (imports run in order).
import Prism from "prismjs";

(globalThis as unknown as { Prism: typeof Prism }).Prism = Prism;

export default Prism;

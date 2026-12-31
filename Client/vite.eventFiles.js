// Writes the names of the event page's files into index.html, so a visitor who
// opens an event link downloads them together with the app, not after it.
const MARK = "/*event-files*/[]";
const PAGE = "/user/EventInfo.jsx";

function withImports(bundle, fileName, seen = new Set()) {
  if (seen.has(fileName) || !bundle[fileName]) return seen;
  seen.add(fileName);
  (bundle[fileName].imports ?? []).forEach((name) => withImports(bundle, name, seen));
  return seen;
}

export function eventFilesOf(bundle, entry) {
  const page = Object.values(bundle).find((chunk) => chunk.facadeModuleId?.endsWith(PAGE));
  if (!page) return [];
  const already = withImports(bundle, entry);
  const scripts = [...withImports(bundle, page.fileName)].filter((name) => !already.has(name));
  const styles = scripts.flatMap((name) => [...(bundle[name].viteMetadata?.importedCss ?? [])]);
  return [...new Set([...scripts, ...styles])].map((name) => `/${name}`);
}

export default function eventFiles() {
  return {
    name: "paysso-event-files",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, { bundle, chunk }) {
        if (!bundle || !chunk || !html.includes(MARK)) return html;
        const files = eventFilesOf(bundle, chunk.fileName);
        // Better a failed build than a slow page nobody notices.
        if (files.length === 0) throw new Error("The event page's files were not found");
        return html.replace(MARK, JSON.stringify(files));
      },
    },
  };
}

// Assembles pages/<name>.html + base.css + base.js + links.json into out/<name>.html.
// A page file is: <title>…</title> first, a <style> with /*BASE_CSS*/ in it, its markup, then <script>/*BASE_JS*/</script>
// and its own <script>. <!--SIBS:name--> becomes the family links with `name` as the current page.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const dir = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(dir, "base.css"), "utf8");
const js = readFileSync(join(dir, "base.js"), "utf8");
const links = existsSync(join(dir, "links.json")) ? JSON.parse(readFileSync(join(dir, "links.json"), "utf8")) : {};
const FAMILY = [["hub", "The Fun Pair"], ["handshake", "Handshake"], ["bell", "The Noon Bell"], ["haggle", "Haggle"]];
const sibs = (cur) => '<nav class="sibs" aria-label="The Fun Pair pages">' + FAMILY.map(([k, label]) =>
  k === cur ? `<span aria-current="page">${label}</span>` : links[k] ? `<a href="${links[k]}">${label}</a>` : `<span>${label}</span>`).join("") + "</nav>";
const only = process.argv.slice(2);
mkdirSync(join(dir, "out"), { recursive: true });   // out/ is not committed: the published artifacts are the built copies
for (const f of readdirSync(join(dir, "pages")).filter((f) => f.endsWith(".html"))) {
  const name = f.replace(/\.html$/, "");
  if (only.length && !only.includes(name)) continue;
  let src = readFileSync(join(dir, "pages", f), "utf8");
  src = src.replace("/*BASE_CSS*/", () => css).replace("/*BASE_JS*/", () => js)
    .replace(/<!--SIBS:(\w+)-->/g, (_, cur) => sibs(cur))
    .replace(/\{\{link:(\w+)\}\}/g, (_, k) => links[k] || "#");
  writeFileSync(join(dir, "out", f), src);
  console.log("built", f, (src.length / 1024).toFixed(1) + " KB");
}

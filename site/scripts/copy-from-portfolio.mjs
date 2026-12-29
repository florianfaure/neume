#!/usr/bin/env node
// Copie les fichiers du portfolio vers site/, à l'identique (octet pour octet).
//
//   node scripts/copy-from-portfolio.mjs [chemin-du-portfolio]          refait la copie
//   node scripts/copy-from-portfolio.mjs [chemin-du-portfolio] --check  échoue si une copie diffère
//
// Le --check compare chaque copie au portfolio TEL QU'IL ÉTAIT au commit noté dans COPIES.md, pas à son état
// du jour : il refuse une copie retouchée ici, ou recopiée sans que le commit ait suivi. Les fichiers que le
// portfolio a changés depuis sont signalés, sans faire échouer : reprendre une version plus récente se décide.
//
// Chemin par défaut : $PORTFOLIO_PATH, sinon le dossier `portfolio` voisin du dépôt (../../portfolio depuis site/). Le mode --check, sans
// portfolio présent sur la machine (CI), saute proprement avec un avertissement.
// Règle (site/COPIES.md) : on ne modifie jamais une copie ici, on corrige dans le portfolio puis on recopie.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Le même chemin à la source et à l'arrivée, sauf indication contraire.
export const COPIES = [
  "styles/globals.css",
  "styles/tokens/primitives.css",
  "styles/tokens/semantic.css",
  "public/fonts/geist-latin.woff2",
  "public/fonts/geist-latin-ext.woff2",
  "public/fonts/geist-mono-latin.woff2",
  "public/fonts/pixelify-sans.woff2",
  "public/fonts/geist-OFL.txt",
  "public/fonts/geist-mono-OFL.txt",
  "public/fonts/pixelify-sans-OFL.txt",
  "public/portrait-florian.jpeg",
  "lib/cn.ts",
  "lib/new-tab.tsx",
  "lib/shortcut.ts",
  "lib/toast.ts",
  "lib/use-copy-feedback.ts",
  "lib/use-keyboard-focus.ts",
  ...[
    "announcement", "author-line", "button", "chip", "chip-group", "code-block", "command-palette", "copy-button",
    "dialog", "empty-state", "exhibit", "feature-card", "footer", "icon", "icon-sheet", "inline-code", "kbd", "list", "list-row", "logo",
    "nav-bar", "nav-item", "pixel-preview", "progress-bar", "reveal", "search-field", "segmented-track",
    "slider", "subscribe-form", "tab", "table-of-contents", "tag", "text-area", "text-field", "file-field", "text-link", "theme-selector", "tile", "toaster",
    "toggle-button", "toggle-group", "tooltip",
  ].map((n) => `components/ui/${n}.tsx`),
];

const args = process.argv.slice(2);
const check = args.includes("--check");
const given = args.find((a) => !a.startsWith("--"));
const portfolio = resolve(given ?? process.env.PORTFOLIO_PATH ?? resolve(SITE, "..", "..", "portfolio"));

if (!existsSync(portfolio)) {
  if (check) {
    console.warn(`copy-from-portfolio --check : portfolio introuvable (${portfolio}), contrôle sauté.`);
    process.exit(0);
  }
  console.error(`Portfolio introuvable : ${portfolio}`);
  process.exit(1);
}

// Un fichier du portfolio à un commit donné, ou null s'il n'y existe pas.
const at = (commit, rel) => {
  try {
    return execFileSync("git", ["-C", portfolio, "show", `${commit}:${rel}`], {
      maxBuffer: 1 << 28,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
};

let source = null;
if (check) {
  source = readFileSync(join(SITE, "COPIES.md"), "utf8").match(/^Commit du portfolio.*`([0-9a-f]{40})`/m)?.[1];
  if (!source) {
    console.error("COPIES.md ne dit pas de quel commit du portfolio viennent les copies.");
    process.exit(1);
  }
  try {
    execFileSync("git", ["-C", portfolio, "cat-file", "-e", `${source}^{commit}`], { stdio: "ignore" });
  } catch {
    console.error(`Le commit ${source} (COPIES.md) est introuvable dans ${portfolio}.`);
    process.exit(1);
  }
}

let bad = 0;
const moved = [];
for (const rel of COPIES) {
  const from = join(portfolio, rel);
  const to = join(SITE, rel);
  const original = check ? at(source, rel) : null;
  if (check ? !original : !existsSync(from)) {
    console.error(`SOURCE ABSENTE  ${rel}`);
    bad++;
    continue;
  }
  if (check) {
    if (!existsSync(to)) {
      console.error(`COPIE ABSENTE   ${rel}`);
      bad++;
    } else if (!original.equals(readFileSync(to))) {
      console.error(`DIFFÈRE         ${rel}`);
      bad++;
    }
    if (!existsSync(from) || !original.equals(readFileSync(from))) moved.push(rel);
  } else {
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
  }
}

// Le dossier components/ui ne doit contenir que des copies déclarées.
if (check) {
  const dir = join(SITE, "components/ui");
  if (existsSync(dir)) {
    for (const f of readdirSync(dir)) {
      if (!COPIES.includes(`components/ui/${f}`)) {
        console.error(`NON DÉCLARÉ     components/ui/${f}`);
        bad++;
      }
    }
  }
}

if (check) {
  if (bad) {
    console.error(`\n${bad} écart(s). Corrige dans le portfolio puis relance sans --check.`);
    process.exit(1);
  }
  console.log(`copy-from-portfolio --check : ${COPIES.length} copies identiques au portfolio, commit ${source.slice(0, 7)}.`);
  if (moved.length) console.log(`Le portfolio a changé depuis (${moved.length}) : ${moved.join(", ")}.`);
} else if (bad) {
  process.exit(1);
} else {
  console.log(`${COPIES.length} fichiers copiés depuis ${portfolio}. Note le commit d'origine dans COPIES.md.`);
}

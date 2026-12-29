import type { Metadata } from "next";
import Link from "next/link";
import styles from "./credits.module.css";

export const metadata: Metadata = { title: "Artwork credits · Go-Stop" };

export default function CreditsPage() {
  return (
    <main className={styles.page}>
      <Link className={styles.back} href="/">
        Back to Go-Stop
      </Link>
      <article className="panel">
        <h1>Artwork credits</h1>
        <h2>Hodu and friends</h2>
        <p>
          The eight companions, their expressions and seven landscapes were created for this game
          with OpenAI image generation, using artwork supplied by the game’s creator.
        </p>
        <h2>Standard Hwatu deck</h2>
        <p>
          Artwork by Marcus Richert, based on Hanafuda illustrations by Louie Mantia, Jr., with SVG
          optimization credited to Spenĉjo.
        </p>
        <p>
          The 48 card faces are adapted from{" "}
          <a href="https://commons.wikimedia.org/wiki/File:Hwatu_overview.svg">
            Hwatu overview.svg
          </a>
          . We extracted individual cards, preserved their vector artwork and white backgrounds,
          normalized their viewports, and assigned filenames in Korean month order.
        </p>
        <p>
          The source and adapted artwork are licensed under{" "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/">
            Creative Commons Attribution-ShareAlike 4.0 International
          </a>
          .
        </p>
      </article>
    </main>
  );
}

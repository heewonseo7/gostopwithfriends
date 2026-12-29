import Image from "next/image";
import { artworkName, expressions, type Companion, type Expression } from "../lib/companions.ts";
import styles from "./companion.module.css";

export function CompanionArt({
  id,
  expression = "idle",
  size = "seat",
}: {
  id: Companion;
  expression?: Expression;
  size?: "seat" | "player" | "hero" | "sample";
}) {
  const sample = size === "sample";
  const src =
    "/assets/mochi/characters/" + artworkName(id) + (sample ? "-idle.png" : "-expressions.png");
  const index = sample ? 0 : expressions.indexOf(expression);
  const grid = sample ? 1 : 3;
  return (
    <span
      aria-hidden="true"
      data-companion={id}
      data-expression={expression}
      className={styles.cell}
    >
      <Image
        alt=""
        draggable={false}
        src={src}
        width={1254}
        height={1254}
        sizes={
          size === "hero"
            ? "(max-width: 680px) 120vw, 840px"
            : size === "player"
              ? "420px"
              : sample
                ? "60px"
                : "192px"
        }
        loading={size === "hero" ? "eager" : "lazy"}
        fetchPriority={size === "hero" ? "high" : "auto"}
        style={{
          width: grid * 100 + "%",
          height: grid * 100 + "%",
          left: -(index % grid) * 100 + "%",
          top: -Math.floor(index / grid) * 100 + "%",
        }}
      />
    </span>
  );
}

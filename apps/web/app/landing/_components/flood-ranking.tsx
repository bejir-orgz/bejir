"use client";

import Link from "next/link";
import { IconArrowUpRight } from "@tabler/icons-react";
import { useRegionSelection } from "@/features/regions/region-selection";
import { AnimatedNumber, MotionDataBar, MotionReveal } from "./landing-motion";
import { topFloodRegions } from "./flood-data";
import styles from "./landing.module.css";

export function InteractiveFloodRanking() {
  const { tree, toMapIds } = useRegionSelection();
  const regencies = tree[0]?.children ?? [];

  return (
    <ol className={styles.regionList} role="list" aria-label="Peringkat kejadian banjir">
      {topFloodRegions.map((region, index) => {
        const match = regencies.find((node) => node.name === region.name);
        const mapId = match ? toMapIds([match.id])[0] : undefined;
        const href = mapId ? `/map?region=${encodeURIComponent(mapId)}` : "/map";
        const delay = index * 0.06;

        return (
          <MotionReveal as="li" key={region.name} delay={delay}>
            <Link href={href} className={styles.regionLink} aria-label={`${region.name}, ${region.count} kejadian banjir. Buka wilayah ini di Map Interaktif`}>
              <span className={styles.regionRank} aria-hidden="true">{index + 1}</span>
              <span className={styles.regionName}>
                {region.name}
                <span className={styles.regionJump}>Buka peta <IconArrowUpRight size={13} aria-hidden="true" /></span>
              </span>
              <strong className={styles.regionCount}>
                <AnimatedNumber value={region.count} delay={delay} />
                <small>kejadian</small>
              </strong>
              <div className={styles.regionBar} aria-hidden="true">
                <div style={{ width: `${(region.count / topFloodRegions[0].count) * 100}%` }}>
                  <MotionDataBar />
                </div>
              </div>
            </Link>
          </MotionReveal>
        );
      })}
    </ol>
  );
}

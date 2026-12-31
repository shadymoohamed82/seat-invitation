"use client";

/**
 * Motion (MIT) integrated as the platform's spring/layout engine —
 * lazy features only (LazyMotion strict + domAnimation), never the
 * full motion component, never on guest/door first load.
 * MotionConfig reducedMotion="user" disables transform/layout
 * animation for people who ask for less motion (opacity kept).
 * Study reference: docs/motion-libraries-evaluation.md.
 */
import type { ReactNode } from "react";
import { LazyMotion, MotionConfig, domAnimation, m } from "motion/react";

export default function MotionReveal({
  children,
  index = 0,
  className,
}: {
  children: ReactNode;
  index?: number;
  className?: string;
}) {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation} strict>
        <m.div
          className={className}
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-40px" }}
          transition={{
            type: "spring",
            stiffness: 260,
            damping: 30,
            delay: Math.min(index, 6) * 0.06,
          }}
        >
          {children}
        </m.div>
      </LazyMotion>
    </MotionConfig>
  );
}

'use client';
import { motion, useReducedMotion } from 'motion/react';
export function Entrance({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0.75, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : 0.42 }}
    >
      {children}
    </motion.div>
  );
}

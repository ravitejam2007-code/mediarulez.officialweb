import React from 'react';
import { motion, type HTMLMotionProps } from 'framer-motion';

export const ONE_UI_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface OneUIRevealProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode;
  delay?: number;
  yOffset?: number;
  scaleFrom?: number;
  className?: string;
}

/**
 * Samsung One UI 10 smooth spring scroll-reveal container.
 */
export const OneUIReveal: React.FC<OneUIRevealProps> = ({
  children,
  delay = 0,
  yOffset = 28,
  scaleFrom = 0.975,
  className = '',
  ...rest
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: yOffset, scale: scaleFrom }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount: 0.16 }}
      transition={{
        duration: 0.72,
        delay,
        ease: ONE_UI_EASE,
      }}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
};

interface OneUIStaggerGridProps {
  children: React.ReactNode;
  className?: string;
  staggerDelay?: number;
}

export const OneUIStaggerGrid: React.FC<OneUIStaggerGridProps> = ({
  children,
  className = '',
  staggerDelay = 0.08,
}) => {
  return (
    <motion.div
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.14 }}
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: staggerDelay,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export const oneUIChildVariant = {
  hidden: { opacity: 0, y: 24, scale: 0.97 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.65,
      ease: ONE_UI_EASE,
    },
  },
};

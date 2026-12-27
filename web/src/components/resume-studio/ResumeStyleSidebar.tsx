"use client";

import { DesignControls, type DesignControlsProps } from "./design/DesignControls";

/**
 * Reusable "Design & Style" control panel shared by the master Resume Studio
 * and the per-job Tailored Resume Studio. Fully controlled: all theme mutations
 * flow up through `onThemeChange`; all persona persistence flows through the
 * provided callbacks.
 */
export default function ResumeStyleSidebar(props: DesignControlsProps) {
  return <DesignControls {...props} />;
}

// نقطة الاستيراد للوكلاء الآخرين. BodyViewer نفسه يُستورد كسولًا:
//   const BodyViewer = dynamic(() => import("@/components/body/body-viewer"), { ssr: false });
export { MUSCLE_NAMES, MUSCLE_SIDE, muscleName, isMuscleId } from "./muscle-names";
export { MuscleList, type MuscleListProps } from "./muscle-list";
export { BODY_MODEL_ATTRIBUTION } from "./attribution";
export type { BodyColors, BodyHighlight, BodySide, BodyViewProps } from "./body-types";
export type { BodyViewerProps } from "./body-viewer";
export type { BodyRenderMode, FallbackReason } from "./body-capability";

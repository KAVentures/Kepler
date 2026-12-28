import { createFileRoute } from "@tanstack/react-router";

import { StudyGuestPage } from "../kepler/StudyGuestPage";

export const Route = createFileRoute("/study")({
  component: StudyGuestPage,
});

// Deterministic aggregation. The LLM never sorts dates - code does, so the result is verifiable.
export function computeSchedule(deadlinesByCourse, courses, today) {
  const items = [];
  for (const courseId of courses) {
    for (const d of deadlinesByCourse[courseId] ?? []) {
      items.push({
        course_id: courseId,
        date: d.date,
        title: d.title,
        days_left: Math.round((Date.parse(d.date) - Date.parse(today)) / 86_400_000),
      });
    }
  }
  items.sort((a, b) => a.date.localeCompare(b.date) || a.course_id.localeCompare(b.course_id));
  const missingCourses = courses.filter((c) => !Object.hasOwn(deadlinesByCourse, c));
  return { items, missingCourses };
}

export function renderPlanText(items, missingCourses = []) {
  const lines = ['Study plan (chronological):'];
  for (const it of items) {
    const when = it.days_left < 0 ? `${-it.days_left} days overdue` : `in ${it.days_left} days`;
    lines.push(`- ${it.date} - ${it.course_id}: ${it.title} (${when})`);
  }
  if (missingCourses.length) lines.push(`Could not retrieve deadlines for: ${missingCourses.join(', ')}.`);
  return lines.join('\n');
}

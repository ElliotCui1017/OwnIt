// A weekday planner chooses whether a courtyard activity can start.
export function chooseStart(slots, durationMinutes, rainFromMinute) {
  // Slots arrive in time order. A slot end and rain start are both exclusive limits.
  for (const slot of slots) {
    if (slot.kind !== "outdoors" || slot.booked) continue;
    const finish = slot.start + durationMinutes;
    if (finish <= slot.end && finish <= rainFromMinute) {
      return { start: slot.start, finish };
    }
  }
  return null;
}

// All times are minutes after noon. null means keep the activity indoors.

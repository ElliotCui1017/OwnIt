// An authored fictional brief. All amounts and limits belong to one week.
import { workshopSource as source, options, roomPlaces } from "../public/workshop-brief.js";
export const pilot = {
  artifact: {
    name: "North Quay · workshop decision",
    goal: "Choose a workshop and defend the choice if room capacity changes",
    source,
  },
  map: {
    summary: "A fictional studio has one week and one room. Decide which workshop pays for its setup and leaves the most money.",
    concepts: [
      { title: "Choosing a workshop", sourceLine: 6, requires: [], importance: "core", taskType: "Predict",
        question: "With the original 12-place room, which option leaves the most money this week? Explain how you compared the options.",
        treatment: "essential", why: "You own the choice even if the room changes.", target: "adapt",
        impact: "A popular workshop may leave less after materials and setup.", effort: "small", effortReason: "Compare two seat totals and subtract each setup once." },
      { title: "What the estimate includes", sourceLine: 7, requires: [], importance: "supporting", taskType: "Explain",
        question: "A colleague calls the winning weekly contribution the studio's final profit. What assumption in the brief would you point out, and why?",
        treatment: "learn", why: "When presenting the choice, you need to explain what the estimate covers.", target: "explain",
        impact: "Uncounted costs could matter to a full profit forecast.", effort: "small", effortReason: "Read the stated scope of the pilot." },
      { title: "Checking the booking sheet", sourceLine: 8, requires: [], importance: "supporting", taskType: "Apply",
        question: "An AI-produced booking sheet lists ten Clay attendees. Which figures would you check before using it?",
        treatment: "delegate", why: "A coordinator or AI can draft the sheet. Check the count against confirmed demand and room capacity.", target: "explain",
        impact: "An inflated seat count makes the workshop look more attractive.", effort: "small", effortReason: "Check one total against two limits." },
    ],
  },
};
export function workshopTask(step) {
  // The overflow room changes the capacity constraint for Print only.
  const [printTerms, clayTerms] = options;
  const printCapacity = roomPlaces + (step === 0 ? 0 : 8);
  const demand = step === 0 ? printTerms.buyers : 18;
  const print = Math.min(printCapacity, demand) * printTerms.perSeat - printTerms.setup;
  const clay = Math.min(roomPlaces, clayTerms.buyers) * clayTerms.perSeat - clayTerms.setup;
  return {
    task: {
      kind: step === 0 ? "Predict" : "Transfer",
      context: step === 0 ? "" : "Next week Print has 18 confirmed buyers. The original room still holds 12. Only Print may also use a free overflow room with 8 extra places. Clay demand, prices, materials and setup costs are unchanged. All booked seats can be served in the same week.",
      question: step === 0 ? pilot.map.concepts[0].question : "Which workshop would you choose now? Show how access to the extra room affects the decision.",
      predictionOptions: [{ value: "print", label: "Print workshop" }, { value: "clay", label: "Clay workshop" }, { value: "neither", label: "Run neither" }],
    },
    change: "An overflow room is available only for Print when its demand exceeds the original capacity.",
    expected: print > clay ? "print" : "clay",
    witness: `Print leaves $${print} from ${Math.min(printCapacity, demand)} seats after setup. Clay leaves $${clay} from 8 seats after setup.`,
  };
}

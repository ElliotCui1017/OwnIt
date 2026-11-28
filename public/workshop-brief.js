// Original brief only. Changed scenarios and their outcomes stay on the server.
export const roomPlaces = 12;
export const options = [
  { name:"Print", buyers:12, perSeat:8, setup:24 },
  { name:"Clay", buyers:8, perSeat:14, setup:32 },
];
const [print, clay] = options;
export const workshopSource = `North Quay Studio · fictional pilot decision
Choose one of two workshops for next week, or run neither for a contribution of $0.
Confirmed demand: Print ${print.buyers} seats, Clay ${clay.buyers} seats. Each attendee buys one seat.
Per seat after materials: Print contributes $${print.perSeat}, Clay contributes $${clay.perSeat}.
Weekly setup: Print costs $${print.setup} and Clay costs $${clay.setup}, paid once only for the chosen workshop.
The room holds ${roomPlaces} people. Sell the smaller of confirmed demand and available places.
Aim: choose the highest weekly contribution after setup. Ignore all other costs for this pilot.
A coordinator can prepare the booking sheet. Check its seat total against demand and the room limit.`;

export function briefView(source, escape, label = message => message) {
  if (source !== workshopSource) return '<pre class="anchor">' + escape(source) + '</pre>';
  return `<div class="workshop-facts"><table><caption>${label("Original weekly estimates")}</caption>
    <thead><tr><th scope="col">${label("Workshop")}</th><th scope="col">${label("Buyers")}</th><th scope="col">${label("Per seat after materials")}</th><th scope="col">${label("Setup once")}</th></tr></thead>
    <tbody>${options.map(o => '<tr><th scope="row">' + label(o.name) + '</th><td>' + o.buyers + '</td><td>$' + o.perSeat + '</td><td>$' + o.setup + '</td></tr>').join("")}</tbody></table>
    <p>${label("The room holds")} ${roomPlaces}${label(". Each buyer takes one seat. Pick one workshop or run neither for $0. Compare what remains after setup. Ignore other costs for this pilot.")}</p>
    <details><summary>${label("Read the original brief")}</summary><pre class="anchor">${escape(source)}</pre></details></div>`;
}

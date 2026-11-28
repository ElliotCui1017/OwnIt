export const cases = {
  kit:["Field kit booking","A field kit can be promised if usable stock minus units already promised is at least the requested quantity. Equality is sufficient.\nRecord the pickup desk after deciding."],
  stage:["Theatre programme","Offer a rehearsal slot only if the minutes left after the compulsory room reset cover the whole scene. An exact fit qualifies.\nWrite the stage name on the call sheet."],
  curfew:["Restricted rehearsal","Offer a rehearsal slot only if the minutes left after the compulsory room reset cover the whole scene AND the scene finishes by the noise curfew. An exact fit qualifies.\nWrite the stage name on the call sheet."],
  counter:["Scan counter","Usable stock is a counter of units scanned today, including units already sent away. Promise a kit only on direct physical confirmation of each requested unit.\nRecord the pickup desk after deciding."]
};
const rule=cases.kit[1].split("\n")[0];
cases.v2=["Field kit booking, V2",rule+"\nAfter deciding, record the pickup desk and the collection date."];
cases.v3=["Field kit booking, V3",rule+"\nAfter deciding, record the pickup desk, the collection date and the receiver."];
export const goal="Explain and make the allocation decision, including its boundary.";

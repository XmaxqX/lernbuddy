// Only the ids are needed; signatures protect routes the demo doesn't have.
export const randomUUID = () => crypto.randomUUID();
function unavailable(): never {
  throw new Error("Not part of the demo.");
}
export const createHash = unavailable;
export const createHmac = unavailable;
export const timingSafeEqual = unavailable;

// People who have entered: the whole order once it is checked in, otherwise
// the ones who came in separately with their own QR.
export const PEOPLE_IN = {
  $cond: [
    "$checked.checkedIn",
    { $ifNull: ["$quantity", 1] },
    { $size: { $ifNull: ["$seatCheckIns", []] } },
  ],
};
